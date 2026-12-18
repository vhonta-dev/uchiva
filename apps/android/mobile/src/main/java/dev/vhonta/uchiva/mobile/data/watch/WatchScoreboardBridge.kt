package dev.vhonta.uchiva.mobile.data.watch

import android.content.Context
import android.os.SystemClock
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.Wearable
import dev.vhonta.uchiva.mobile.data.competitions.Competition
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionEvent
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGame
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGameStatus
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionRepository
import dev.vhonta.uchiva.mobile.data.competitions.CorrectionAction
import dev.vhonta.uchiva.mobile.data.competitions.CorrectionDirection
import dev.vhonta.uchiva.mobile.data.competitions.CorrectionTarget
import dev.vhonta.uchiva.mobile.data.competitions.PointAction
import dev.vhonta.uchiva.mobile.data.competitions.ScoringModeAction
import dev.vhonta.uchiva.mobile.data.network.applicationSessions
import dev.vhonta.uchiva.mobile.data.competitions.canFinish
import dev.vhonta.uchiva.mobile.data.invitations.GameInvitation
import dev.vhonta.uchiva.mobile.data.invitations.GameInvitationRepository
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.ui.session.SessionState
import dev.vhonta.uchiva.shared.scoreboard.WatchCommand
import dev.vhonta.uchiva.shared.scoreboard.WatchCommandKind
import dev.vhonta.uchiva.shared.scoreboard.WatchCorrection
import dev.vhonta.uchiva.shared.scoreboard.WatchGame
import dev.vhonta.uchiva.shared.scoreboard.WatchPlayer
import dev.vhonta.uchiva.shared.scoreboard.WatchScoreboardProtocol
import dev.vhonta.uchiva.shared.scoreboard.WatchSnapshot
import dev.vhonta.uchiva.shared.scoreboard.WatchRematch
import dev.vhonta.uchiva.mobile.data.competitions.RematchAction
import dev.vhonta.uchiva.shared.scoreboard.uuid
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlin.coroutines.resume
import org.json.JSONException
import org.json.JSONObject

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
    private val capabilities = Wearable.getCapabilityClient(context)
    private val readinessLock = Mutex()
    private var lastReadyReport: Pair<Int, Long>? = null
    private data class Subscription(val game: WatchGame, val job: Job)
    private val subscriptions = mutableMapOf<String, Subscription>()
    private var warmedAt: Long? = null

    fun publish(competitionId: String, saved: CompetitionGame) {
        val accountId = session.account?.player?.id ?: return
        val game = WatchGame(accountId, competitionId, saved.id)
        references.edit().putString(accountId, game.json().toString()).apply()
    }

    fun clearSubscriptions() {
        subscriptions.values.forEach { it.job.cancel() }
        subscriptions.clear()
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
                    reply("rejected").put("code", error.code).put("message", error.message)
                else -> reply("unavailable")
            }
        } catch (_: Exception) {
            reply("unavailable")
        }
    }

    suspend fun reportReadiness() = readinessLock.withLock {
        if (!applicationSessions || session.account?.player == null) return@withLock
        val version = session.version
        val now = SystemClock.elapsedRealtime()
        if (lastReadyReport?.let { it.first == version && now - it.second < 60_000L } == true) return@withLock
        val ready = withTimeoutOrNull(4_000L) {
            suspendCancellableCoroutine<Boolean?> { continuation ->
                capabilities.getCapability(WatchScoreboardProtocol.twoWatchCapability, CapabilityClient.FILTER_REACHABLE)
                    .addOnCompleteListener { result ->
                        continuation.resume(if (result.isSuccessful) result.result.nodes.isNotEmpty() else null)
                    }
            }
        } ?: return@withLock
        if (version != session.version) return@withLock
        try {
            session.authenticated { token -> competitions.reportWatchReadiness(token, ready) }
            lastReadyReport = version to now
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
        if (path == "$prefix/offers" || path == "$prefix/snapshot") {
            warmUp()
            scope.launch { reportReadiness() }
        }
        return when (path) {
            "$prefix/offers" -> offers(accountId)
            "$prefix/snapshot" -> {
                val (game, version) = decode(payload) { WatchGame.read(it) to it.optInt("version", 1) }
                    ?: return reply("invalid")
                if (game.accountId != accountId) reply("account_changed") else snapshot(nodeId, game, version)
            }
            "$prefix/command" -> {
                val command = decode(payload, WatchCommand::read) ?: return reply("invalid")
                if (command.game.accountId != accountId) reply("account_changed") else submit(command)
            }
            "$prefix/open_on_phone" -> {
                val (game, invitationId) = decode(payload) { WatchGame.read(it) to it.uuid("invitationId") }
                    ?: return reply("invalid")
                if (game.accountId != accountId) reply("account_changed") else openOnPhone(game, invitationId)
            }
            else -> reply("unavailable")
        }
    }

    // Start the API container while the watch opens a game, so its first point does not wait for a cold start.
    private fun warmUp() {
        val now = SystemClock.elapsedRealtime()
        if (warmedAt?.let { now - it < 60_000L } == true) return
        warmedAt = now
        scope.launch {
            try {
                session.authenticated { token -> WatchScoreboardApiClient(token).warmUp() }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // The watch request that follows reports its own failure.
            }
        }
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

    private suspend fun offers(accountId: String): JSONObject {
        val remembered = references.getString(accountId, null)?.let {
            WatchGame.read(JSONObject(it)).takeIf { game -> game.accountId == accountId }
        }
        val active = try {
            session.authenticated { token -> WatchScoreboardApiClient(token).activeGames() }
        } catch (error: ApiFailure) {
            if (error.status != 404) throw error
            null // Older backends only offer phone-created games and invitations.
        }
        val invitation = session.authenticated(invitations::list).firstOrNull()
        if (session.account?.player?.id != accountId) return reply("account_changed")
        val created = if (active == null) remembered else if (active.length() > 0) {
            val game = active.getJSONObject(0)
            WatchGame(accountId, game.uuid("competitionId"), game.uuid("gameId"))
        } else null
        return reply("ok").put("accountId", accountId).put("created", created?.json())
            .put("activeGames", active)
            .put("invited", invitation?.let {
                WatchGame(accountId, it.competitionId, it.gameId).json()
                    .put("invitationId", it.id).put("competitionName", it.competitionName)
            })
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
            if ((saved.modeVersion ?: 0L) > 0 && version < WatchScoreboardProtocol.scoringVersion) {
                return reply("rejected").put("message", "Update Uchiva on your watch to score this game.")
            }
            return reply("ok").put("snapshot", saved.json())
        }
        val competition = loadCompetition(reference)
        val game = competition.viewableGame(reference) ?: return reply("missing")
        if (competition.summary.isOpen) subscribe(nodeId, reference, competition.revision)

        val players = game.scores.map { score ->
            val name = competition.summary.roster.firstOrNull { it.id == score.playerId }?.displayName
                ?: return reply("unavailable")
            WatchPlayer(score.playerId, name, score.points)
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
        val view = WatchSnapshot(
            reference, competition.revision, players, result, organizer,
            organizer && competition.summary.isOpen && game.status == CompetitionGameStatus.InProgress,
            game.historyVersion, history?.undo?.let { WatchCorrection(it.targetId, it.label) },
            history?.redo?.let { WatchCorrection(it.targetId, it.label) },
            game.dismissalRevision, competition.canFinish(game, reference.accountId),
            switchHands = game.switchHands,
            target = game.target,
            organizerId = game.creatorId,
            organizerName = organizerName,
            // Backends without the scoreboard route have no takeover route either.
            canTakeOver = false,
            firstServerId = game.firstServerId,
            winnerId = game.winnerId,
        )
        return reply("ok").put("snapshot", view.json())
    }

    private suspend fun submit(command: WatchCommand): JSONObject {
        val reference = command.game

        // NestJS resolves an existing action ID before testing the current score or history.
        // Forward the original request even if its first delivery already finished or corrected the game.
        return session.authenticated { token ->
            when (command.kind) {
                WatchCommandKind.Rematch -> {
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
                WatchCommandKind.Abandon -> {
                    require(command.targetId == reference.gameId)
                    competitions.abandonGame(token, reference.competitionId, reference.gameId)
                }
                WatchCommandKind.Finish -> competitions.dismissGame(
                    token, reference.competitionId, reference.gameId, requireNotNull(command.expectedSequence),
                )
                WatchCommandKind.Point -> competitions.awardPoint(
                    token, reference.competitionId, reference.gameId, PointAction(command.targetId, command.actionId, command.modeVersion, command.expectedSequence),
                )
                WatchCommandKind.TakeOver -> competitions.takeOverScoring(
                    token, reference.competitionId, reference.gameId, command.modeVersion,
                )
                WatchCommandKind.ScoringMode -> {
                    require(command.targetId == reference.gameId)
                    competitions.changeScoringMode(token, reference.competitionId, reference.gameId,
                        ScoringModeAction(requireNotNull(command.scoringMode), requireNotNull(command.modeVersion), command.actionId))
                }
                WatchCommandKind.Undo, WatchCommandKind.Redo -> {
                    val direction = if (command.kind == WatchCommandKind.Undo) CorrectionDirection.Undo else CorrectionDirection.Redo
                    val action = CorrectionAction(
                        direction, command.actionId, requireNotNull(command.expectedSequence),
                        CorrectionTarget(command.targetId, ""), command.modeVersion,
                    )
                    competitions.correctGame(token, reference.competitionId, reference.gameId, action)
                }
            }
            if (session.account?.player?.id != reference.accountId) return@authenticated reply("account_changed")
            WatchScoreboardApiClient(token).saved(reference, command.actionId)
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
        val active = subscriptions[nodeId]
        if (active?.game == game && active.job.isActive) return
        active?.job?.cancel()
        val version = session.version
        val subscription = scope.launch {
            // Foreground watch reads renew this short-lived stream. Reads recover from missed hints.
            withTimeoutOrNull(20_000L) {
                try {
                    var lastRevision = revision
                    session.authenticated { token ->
                        competitions.events(token, game.competitionId).collect { event ->
                            if (session.version != version) return@collect
                            if (event is CompetitionEvent.Changed) {
                                if (event.revision <= lastRevision) return@collect
                                lastRevision = event.revision
                            }
                            messages.sendMessage(nodeId, WatchScoreboardProtocol.changed, byteArrayOf())
                        }
                    }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    // The watch still refreshes from the saved snapshot.
                }
            }
        }
        subscriptions[nodeId] = Subscription(game, subscription)
        subscription.invokeOnCompletion {
            scope.launch {
                if (subscriptions[nodeId]?.job == subscription) subscriptions.remove(nodeId)
            }
        }
    }

    private fun reply(status: String) = JSONObject().put("status", status)
}
