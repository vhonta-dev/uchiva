package dev.vhonta.uchiva.mobile.data.watch

import android.content.Context
import android.net.Uri
import android.os.SystemClock
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import dev.vhonta.uchiva.mobile.data.competitions.Competition
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionEvent
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGame
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGameStatus
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionRepository
import dev.vhonta.uchiva.mobile.data.competitions.CorrectionKind
import dev.vhonta.uchiva.mobile.data.competitions.RematchAction
import dev.vhonta.uchiva.mobile.data.competitions.canFinish
import dev.vhonta.uchiva.mobile.data.invitations.GameInvitation
import dev.vhonta.uchiva.mobile.data.invitations.GameInvitationRepository
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.ui.session.SessionState
import dev.vhonta.uchiva.shared.scoreboard.ScoringMode
import dev.vhonta.uchiva.shared.scoreboard.WatchBridgeError
import dev.vhonta.uchiva.shared.scoreboard.WatchCommand
import dev.vhonta.uchiva.shared.scoreboard.WatchCommandKind
import dev.vhonta.uchiva.shared.scoreboard.WatchCorrection
import dev.vhonta.uchiva.shared.scoreboard.WatchCorrectionKind
import dev.vhonta.uchiva.shared.scoreboard.WatchCreateGame
import dev.vhonta.uchiva.shared.scoreboard.WatchGame
import dev.vhonta.uchiva.shared.scoreboard.WatchPlayer
import dev.vhonta.uchiva.shared.scoreboard.WatchRematch
import dev.vhonta.uchiva.shared.scoreboard.WatchScoreboardProtocol
import dev.vhonta.uchiva.shared.scoreboard.WatchSnapshot
import dev.vhonta.uchiva.shared.scoreboard.WatchViewerRole
import dev.vhonta.uchiva.shared.scoreboard.uuid
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONException
import org.json.JSONObject
import kotlin.coroutines.resume

private const val READINESS_THROTTLE_MILLIS = 600_000L
private const val WATCH_STREAM_IDLE_MILLIS = 600_000L

internal class WatchScoreboardBridge(
    context: Context,
    private val scope: CoroutineScope,
    private val session: SessionState,
    private val competitions: CompetitionRepository,
    private val invitations: GameInvitationRepository,
    private val openInvitation: suspend (String, GameInvitation) -> String,
) {
    private val references = context.getSharedPreferences("watch-scoreboard", Context.MODE_PRIVATE)
    private val messages = Wearable.getMessageClient(context)
    private val dataClient = Wearable.getDataClient(context)
    private val capabilities = Wearable.getCapabilityClient(context)
    private val readinessLock = Mutex()
    private data class ReadinessReport(val version: Int, val ready: Boolean, val reportedAt: Long)
    private var lastReadyReport: ReadinessReport? = null
    private class StreamState(var lastRevision: Long, var lastActiveAt: Long)
    private data class Subscription(val game: WatchGame, val state: StreamState, val job: Job)
    private val subscriptions = mutableMapOf<String, Subscription>()

    fun publish(competitionId: String, saved: CompetitionGame) {
        if (saved.scoringMode == ScoringMode.Courtside) return
        val accountId = session.account?.player?.id ?: return
        val game = WatchGame(accountId, competitionId, saved.id)
        references.edit().putString(accountId, game.json().toString()).apply()
    }

    fun clearSubscriptions() {
        subscriptions.values.forEach { it.job.cancel() }
        subscriptions.clear()
        clearLiveSnapshotDataItem()
    }

    private fun pushSnapshot(nodeId: String, snapshot: WatchSnapshot) {
        val json = snapshot.json().toString()
        val bytes = json.encodeToByteArray()
        messages.sendMessage(nodeId, WatchScoreboardProtocol.snapshotPush, bytes)
        runCatching {
            val request = PutDataMapRequest.create(WatchScoreboardProtocol.liveSnapshotDataPath).apply {
                dataMap.putString("snapshot", json)
                dataMap.putLong("revision", snapshot.revision)
                dataMap.putLong("updatedAt", System.currentTimeMillis())
            }.asPutDataRequest().setUrgent()
            dataClient.putDataItem(request)
        }
    }

    private fun clearLiveSnapshotDataItem() {
        runCatching {
            dataClient.deleteDataItems(Uri.parse("wear://*${WatchScoreboardProtocol.liveSnapshotDataPath}"))
        }
    }

    suspend fun request(nodeId: String, path: String, payload: ByteArray): JSONObject {
        return try {
            dispatch(nodeId, path, payload)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: ApiFailure) {
            when {
                error.requiresSignIn || error.code == "REGISTRATION_REQUIRED" -> reply("signed_out")
                error.status in 400..499 && error.status != 408 && error.status != 429 ->
                    WatchBridgeError(
                        status = "rejected",
                        code = error.code,
                        messageKey = error.messageKey,
                        params = error.params,
                        legacyMessage = error.message,
                    ).writeTo()
                else -> reply("unavailable")
            }
        } catch (_: Exception) {
            reply("unavailable")
        }
    }

    suspend fun reportReadiness() = readinessLock.withLock {
        if (session.account?.player == null) return@withLock
        val version = session.version
        val ready = withTimeoutOrNull(4_000L) {
            suspendCancellableCoroutine<Boolean?> { continuation ->
                capabilities.getCapability(WatchScoreboardProtocol.twoWatchCapability, CapabilityClient.FILTER_REACHABLE)
                    .addOnCompleteListener { result ->
                        continuation.resume(if (result.isSuccessful) result.result.nodes.isNotEmpty() else null)
                    }
            }
        } ?: return@withLock
        if (version != session.version) return@withLock
        val now = SystemClock.elapsedRealtime()
        val previous = lastReadyReport
        if (previous != null && previous.version == version && previous.ready == ready &&
            now - previous.reportedAt < READINESS_THROTTLE_MILLIS
        ) {
            return@withLock
        }
        try {
            session.authenticated { token -> competitions.reportWatchReadiness(token, ready) }
            lastReadyReport = ReadinessReport(version, ready, now)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // Game setup can use the manual choice if the report is unavailable.
        }
    }

    private suspend fun dispatch(nodeId: String, path: String, payload: ByteArray): JSONObject {
        session.loadProfile(onlyIfMissing = true)
        val accountId = session.account?.player?.id ?: return reply("signed_out")
        val prefix = WatchScoreboardProtocol.path
        if (path == "$prefix/offers" || path == "$prefix/snapshot" || path == "$prefix/watch_setup") {
            scope.launch { reportReadiness() }
        }
        return when (path) {
            "$prefix/offers" -> {
                val version = decode(payload) { it.optInt("version", 1) } ?: 1
                offers(accountId, version)
            }
            "$prefix/watch_setup" -> watchSetup(accountId)
            "$prefix/create_game" -> {
                val create = decode(payload, WatchCreateGame::read) ?: return reply("invalid")
                if (create.accountId != accountId) reply("account_changed") else createGame(nodeId, create)
            }
            "$prefix/snapshot" -> {
                val (game, version) = decode(payload) { WatchGame.read(it) to it.optInt("version", 1) }
                    ?: return reply("invalid")
                if (game.accountId != accountId) reply("account_changed") else gameRequest(game, snapshot = true) {
                    snapshot(nodeId, game, version)
                }
            }
            "$prefix/command" -> {
                val command = decode(payload, WatchCommand::read) ?: return reply("invalid")
                if (command.game.accountId != accountId) reply("account_changed") else gameRequest(command.game) {
                    submit(nodeId, command)
                }
            }
            "$prefix/open_on_phone" -> {
                val (game, invitationId) = decode(payload) { WatchGame.read(it) to it.uuid("invitationId") }
                    ?: return reply("invalid")
                if (game.accountId != accountId) reply("account_changed") else openOnPhone(game, invitationId)
            }
            else -> reply("unavailable")
        }
    }

    private suspend fun gameRequest(
        game: WatchGame,
        snapshot: Boolean = false,
        request: suspend () -> JSONObject,
    ): JSONObject = try {
        request()
    } catch (error: ApiFailure) {
        if (error.code != "COMPETITION_GAME_NOT_FOUND" && error.code != "COMPETITION_NOT_FOUND" &&
            !(snapshot && error.code == "NOT_GAME_PARTICIPANT")) throw error
        val saved = references.getString(game.accountId, null)
        if (saved != null && decode(saved.encodeToByteArray(), WatchGame::read) == game) {
            references.edit().remove(game.accountId).apply()
        }
        WatchBridgeError(
            status = "missing",
            code = error.code,
            messageKey = "watch.game_unavailable",
            legacyMessage = "This game is unavailable on the watch.",
        ).writeTo()
    }

    private fun <T> decode(payload: ByteArray, read: (JSONObject) -> T): T? = try {
        read(JSONObject(payload.decodeToString()))
    } catch (_: JSONException) {
        null
    } catch (_: IllegalArgumentException) {
        null
    }

    private suspend fun openOnPhone(game: WatchGame, invitationId: String): JSONObject {
        val invitation = session.authenticated(invitations::list).find {
            it.id == invitationId && it.competitionId == game.competitionId && it.gameId == game.gameId
        } ?: return reply("missing")
        return reply(openInvitation(game.accountId, invitation))
    }

    private suspend fun offers(accountId: String, version: Int): JSONObject = coroutineScope {
        val remembered = references.getString(accountId, null)?.let {
            WatchGame.read(JSONObject(it)).takeIf { game -> game.accountId == accountId }
        }
        val activeDeferred = async {
            try {
                session.authenticated { token -> WatchScoreboardApiClient(token).activeGames() }
            } catch (error: ApiFailure) {
                if (error.status != 404) throw error
                null // Older backends only offer phone-created games and invitations.
            }
        }
        val setupDeferred = async {
            if (version < 5) null else try {
                session.authenticated { token -> WatchScoreboardApiClient(token).watchSetup() }
            } catch (error: ApiFailure) {
                if (error.status != 404) throw error
                null
            }
        }
        val invitationsDeferred = async { session.authenticated(invitations::list) }
        val active = activeDeferred.await()
        val openCompetitions = setupDeferred.await()
        val invitation = invitationsDeferred.await().firstOrNull()
        if (session.account?.player?.id != accountId) return@coroutineScope reply("account_changed")
        val created = if (active == null) remembered else if (active.length() > 0) {
            val game = active.getJSONObject(0)
            WatchGame(accountId, game.uuid("competitionId"), game.uuid("gameId"))
        } else null
        reply("ok").put("accountId", accountId).put("created", created?.json())
            .put("activeGames", active)
            .put("openCompetitions", openCompetitions)
            .put("invited", invitation?.let {
                WatchGame(accountId, it.competitionId, it.gameId).json()
                    .put("invitationId", it.id).put("competitionName", it.competitionName)
            })
    }

    private suspend fun watchSetup(accountId: String): JSONObject {
        val competitions = try {
            session.authenticated { token -> WatchScoreboardApiClient(token).watchSetup() }
        } catch (error: ApiFailure) {
            if (error.status != 404) throw error
            org.json.JSONArray()
        }
        if (session.account?.player?.id != accountId) return reply("account_changed")
        return reply("ok").put("accountId", accountId).put("competitions", competitions)
    }

    private suspend fun createGame(nodeId: String, create: WatchCreateGame): JSONObject {
        val read = session.authenticated { token ->
            WatchScoreboardApiClient(token).createGameScoreboard(create)
        }
        if (session.account?.player?.id != create.accountId) return reply("account_changed")
        val saved = read.snapshot
        references.edit().putString(create.accountId, saved.game.json().toString()).apply()
        if (read.competitionOpen) {
            subscribe(nodeId, saved.game, saved.revision)
        }
        pushSnapshot(nodeId, saved)
        return reply("saved")
            .put("actionId", create.actionId)
            .put("snapshot", saved.json())
    }

    private suspend fun snapshot(nodeId: String, reference: WatchGame, version: Int): JSONObject {
        val compact = try {
            session.authenticated { token -> WatchScoreboardApiClient(token).load(reference) }
        } catch (error: ApiFailure) {
            if (error.status != 404 || error.code == "COMPETITION_GAME_NOT_FOUND" ||
                error.code == "COMPETITION_NOT_FOUND"
            ) throw error
            null // Older backends do not expose the selected-game route.
        }
        if (compact != null) {
            if (compact.competitionOpen) subscribe(nodeId, reference, compact.snapshot.revision)
            val saved = compact.snapshot
            if (saved.isCourtside && version < 4) {
                return WatchBridgeError(
                    status = "rejected",
                    code = "WATCH_COURTSIDE_ONLY",
                    messageKey = "watch.courtside_only",
                    legacyMessage = "This game is scored on a courtside device.",
                ).writeTo()
            }
            if (saved.isOperator && version < 3) {
                return WatchBridgeError(
                    status = "rejected",
                    code = "WATCH_UPDATE_REQUIRED",
                    messageKey = "watch.update_to_operate",
                    legacyMessage = "Update Uchiva on your watch to operate this game.",
                ).writeTo()
            }
            if ((saved.modeVersion ?: 0L) > 0 && version < 2) {
                return WatchBridgeError(
                    status = "rejected",
                    code = "WATCH_UPDATE_REQUIRED",
                    messageKey = "watch.update_to_score",
                    legacyMessage = "Update Uchiva on your watch to score this game.",
                ).writeTo()
            }
            return reply("ok").put("snapshot", saved.json())
        }
        val competition = loadCompetition(reference)
        val game = competition.viewableGame(reference) ?: return reply("missing")
        if (competition.summary.isOpen) subscribe(nodeId, reference, competition.revision)

        val players = game.scores.map { score ->
            val member = competition.summary.roster.firstOrNull { it.id == score.playerId }
                ?: return reply("unavailable")
            WatchPlayer(score.playerId, member.displayName, score.points, member.isGuest)
        }
        val viewerRole = if (players.any { it.id == reference.accountId }) WatchViewerRole.Player else WatchViewerRole.Operator
        if (game.scoringMode == ScoringMode.Courtside && version < 4) {
            return WatchBridgeError(
                status = "rejected",
                code = "WATCH_COURTSIDE_ONLY",
                messageKey = "watch.courtside_only",
                legacyMessage = "This game is scored on a courtside device.",
            ).writeTo()
        }
        if (viewerRole == WatchViewerRole.Operator && version < 3) {
            return WatchBridgeError(
                status = "rejected",
                code = "WATCH_UPDATE_REQUIRED",
                messageKey = "watch.update_to_operate",
                legacyMessage = "Update Uchiva on your watch to operate this game.",
            ).writeTo()
        }
        val organizer = game.creatorId == reference.accountId
        val organizerName = competition.summary.roster.firstOrNull { it.id == game.creatorId }?.displayName
        val history = game.history.takeIf {
            organizer && competition.summary.isOpen && competition.games.none { it.rematchOfId == game.id }
        }
        val result = when (game.status) {
            CompetitionGameStatus.InProgress -> null
            CompetitionGameStatus.Abandoned -> "Game abandoned"
            CompetitionGameStatus.Finished -> when {
                game.tied -> "Game tied"
                else -> players.firstOrNull { it.id == game.winnerId }?.let { "${it.name} wins" } ?: "Game finished"
            }
        }
        val isCourtside = game.scoringMode == ScoringMode.Courtside
        val view = WatchSnapshot(
            reference, competition.revision, players, result, organizer,
            !isCourtside && organizer && competition.summary.isOpen && game.status == CompetitionGameStatus.InProgress,
            game.historyVersion,
            history?.undo?.let {
                WatchCorrection(
                    targetId = it.targetId,
                    label = it.label,
                    kind = it.kind?.toWatchKind(),
                    playerName = it.playerName,
                )
            },
            history?.redo?.let {
                WatchCorrection(
                    targetId = it.targetId,
                    label = it.label,
                    kind = it.kind?.toWatchKind(),
                    playerName = it.playerName,
                )
            },
            game.dismissalRevision, competition.canFinish(game, reference.accountId),
            switchHands = game.switchHands,
            target = game.target,
            organizerId = game.creatorId,
            organizerName = organizerName,
            // Backends without the scoreboard route have no takeover route either.
            canTakeOver = false,
            firstServerId = game.firstServerId,
            winnerId = game.winnerId,
            viewerRole = viewerRole,
        )
        return reply("ok").put("snapshot", view.json())
    }

    private suspend fun submit(nodeId: String, command: WatchCommand): JSONObject {
        val reference = command.game

        // NestJS resolves an existing action ID before testing the current score or history.
        // Forward the original request even if its first delivery already finished or corrected the game.
        return session.authenticated { token ->
            if (command.kind == WatchCommandKind.Rematch) {
                require(command.targetId == reference.gameId)
                val game = competitions.rematch(
                    token, reference.competitionId, reference.gameId,
                    RematchAction(command.actionId, requireNotNull(command.expectedSequence)),
                )
                check(game.rematchOfId == reference.gameId && session.account?.player?.id == reference.accountId)
                val link = WatchRematch(game.id, requireNotNull(game.createdRevision))
                publish(reference.competitionId, game)
                return@authenticated reply("saved").put("actionId", command.actionId)
                    .put("source", reference.json()).put("rematch", link.json())
            }

            val (actionPath, body) = when (command.kind) {
                WatchCommandKind.Abandon -> {
                    require(command.targetId == reference.gameId)
                    "abandon" to JSONObject()
                }
                WatchCommandKind.Finish -> "dismiss" to JSONObject()
                    .put("expectedHistoryVersion", requireNotNull(command.expectedSequence))
                WatchCommandKind.Point -> "points" to JSONObject()
                    .put("playerId", command.targetId)
                    .put("actionId", command.actionId)
                    .put("modeVersion", command.modeVersion)
                    .put("expectedSequence", command.expectedSequence)
                WatchCommandKind.TakeOver -> "scorer" to JSONObject()
                    .put("modeVersion", command.modeVersion)
                WatchCommandKind.ScoringMode -> {
                    require(command.targetId == reference.gameId)
                    "scoring-mode" to JSONObject()
                        .put("mode", requireNotNull(command.scoringMode).wireValue)
                        .put("modeVersion", requireNotNull(command.modeVersion))
                        .put("actionId", command.actionId)
                }
                WatchCommandKind.Undo, WatchCommandKind.Redo -> {
                    val endpoint = if (command.kind == WatchCommandKind.Undo) "undo" else "redo"
                    endpoint to JSONObject()
                        .put("actionId", command.actionId)
                        .put("expectedSequence", requireNotNull(command.expectedSequence))
                        .put("targetId", command.targetId)
                        .put("modeVersion", command.modeVersion)
                }
                WatchCommandKind.Rematch -> error("Handled above")
            }

            val read = WatchScoreboardApiClient(token).submitScoreboard(reference, actionPath, body)
            if (session.account?.player?.id != reference.accountId) {
                return@authenticated reply("account_changed")
            }
            if (read.competitionOpen) {
                subscribe(nodeId, reference, read.snapshot.revision)
            }
            pushSnapshot(nodeId, read.snapshot)
            reply("saved")
                .put("actionId", command.actionId)
                .put("snapshot", read.snapshot.json())
        }
    }

    private suspend fun loadCompetition(game: WatchGame) = session.authenticated {
        competitions.competition(it, game.competitionId)
    }

    private fun Competition.viewableGame(reference: WatchGame) = games.firstOrNull { game ->
        game.id == reference.gameId &&
            (game.creatorId == reference.accountId || game.scores.any { it.playerId == reference.accountId })
    }

    private fun subscribe(nodeId: String, game: WatchGame, revision: Long) {
        val now = SystemClock.elapsedRealtime()
        val active = subscriptions[nodeId]
        if (active?.game == game && active.job.isActive) {
            active.state.lastActiveAt = now
            if (revision > active.state.lastRevision) active.state.lastRevision = revision
            return
        }
        active?.job?.cancel()
        val version = session.version
        val streamState = StreamState(revision, now)
        val job = scope.launch {
            var retryMs = 1_000L
            while (session.version == version &&
                SystemClock.elapsedRealtime() - streamState.lastActiveAt < WATCH_STREAM_IDLE_MILLIS
            ) {
                try {
                    session.authenticated { token ->
                        competitions.events(token, game.competitionId).collect { event ->
                            if (session.version != version) return@collect
                            when (event) {
                                is CompetitionEvent.Ready -> {
                                    retryMs = 1_000L
                                    val eventRev = event.revision
                                    if (eventRev != null && eventRev <= streamState.lastRevision) return@collect
                                    if (eventRev != null) streamState.lastRevision = eventRev
                                    fetchAndPushSnapshot(nodeId, game, streamState)
                                }
                                CompetitionEvent.Heartbeat -> {
                                    retryMs = 1_000L
                                    if (SystemClock.elapsedRealtime() - streamState.lastActiveAt >= WATCH_STREAM_IDLE_MILLIS) {
                                        throw CancellationException("Watch stream idle timeout")
                                    }
                                }
                                is CompetitionEvent.Changed -> {
                                    if (event.revision <= streamState.lastRevision) return@collect
                                    streamState.lastRevision = event.revision
                                    fetchAndPushSnapshot(nodeId, game, streamState)
                                }
                            }
                        }
                    }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: ApiFailure) {
                    if (error.requiresSignIn || error.code == "REGISTRATION_REQUIRED") break
                    if (error.status == 404) {
                        messages.sendMessage(nodeId, WatchScoreboardProtocol.changed, byteArrayOf())
                        break
                    }
                } catch (_: Exception) {
                    // Reconnect with capped exponential backoff while the watch remains active.
                }
                if (session.version != version ||
                    SystemClock.elapsedRealtime() - streamState.lastActiveAt >= WATCH_STREAM_IDLE_MILLIS
                ) {
                    break
                }
                delay(retryMs)
                retryMs = (retryMs * 2).coerceAtMost(30_000L)
            }
        }
        subscriptions[nodeId] = Subscription(game, streamState, job)
        job.invokeOnCompletion {
            scope.launch {
                if (subscriptions[nodeId]?.job == job) subscriptions.remove(nodeId)
            }
        }
    }

    private suspend fun fetchAndPushSnapshot(nodeId: String, game: WatchGame, streamState: StreamState) {
        try {
            val read = session.authenticated { token -> WatchScoreboardApiClient(token).load(game) }
            if (read.snapshot.revision > streamState.lastRevision) {
                streamState.lastRevision = read.snapshot.revision
            }
            pushSnapshot(nodeId, read.snapshot)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // Fall back to lightweight changed hint if snapshot fetch fails transiently.
            messages.sendMessage(nodeId, WatchScoreboardProtocol.changed, byteArrayOf())
        }
    }

    private fun reply(status: String) = JSONObject().put("status", status)
}

private fun CorrectionKind.toWatchKind(): WatchCorrectionKind = when (this) {
    CorrectionKind.AwardPoint -> WatchCorrectionKind.AwardPoint
    CorrectionKind.Abandon -> WatchCorrectionKind.Abandon
}
