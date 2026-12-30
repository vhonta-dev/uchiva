package dev.vhonta.uchiva.wear.ui

import android.content.SharedPreferences
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.vhonta.uchiva.shared.scoreboard.GameOutcome
import dev.vhonta.uchiva.shared.scoreboard.GameRules
import dev.vhonta.uchiva.shared.scoreboard.ScoringMode
import dev.vhonta.uchiva.shared.scoreboard.WatchActiveGame
import dev.vhonta.uchiva.shared.scoreboard.WatchBridgeError
import dev.vhonta.uchiva.shared.scoreboard.WatchCommand
import dev.vhonta.uchiva.shared.scoreboard.WatchCommandKind
import dev.vhonta.uchiva.shared.scoreboard.WatchCompetitionSetup
import dev.vhonta.uchiva.shared.scoreboard.WatchCorrectionKind
import dev.vhonta.uchiva.shared.scoreboard.WatchCreateGame
import dev.vhonta.uchiva.shared.scoreboard.WatchGame
import dev.vhonta.uchiva.shared.scoreboard.WatchOpponentOption
import dev.vhonta.uchiva.shared.scoreboard.WatchRematch
import dev.vhonta.uchiva.shared.scoreboard.WatchSnapshot
import dev.vhonta.uchiva.shared.scoreboard.uuid
import dev.vhonta.uchiva.wear.R
import dev.vhonta.uchiva.wear.data.InvitationPhone
import dev.vhonta.uchiva.wear.data.PendingWatchCommand
import dev.vhonta.uchiva.wear.data.PendingWatchCommandStore
import dev.vhonta.uchiva.wear.data.ScoreboardPhone
import dev.vhonta.uchiva.wear.data.WatchSnapshotBus
import dev.vhonta.uchiva.wear.ui.i18n.WatchErrorMapper
import dev.vhonta.uchiva.wear.ui.i18n.WatchUiText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import java.util.UUID

internal data class WatchInvitation(val id: String, val phoneId: String, val game: WatchGame?, val name: String?)
private val REFRESHING_SCORE = WatchUiText.Resource(R.string.conn_refreshing_score)
private const val OFFERS_POLL_MILLIS = 5_000L
private const val LIVE_GAME_POLL_MILLIS = 20_000L

internal class WatchScoreboardState(
    private val scope: CoroutineScope,
    private val phone: ScoreboardPhone,
    private val invitations: InvitationPhone,
    private val commandStore: PendingWatchCommandStore,
    private val cues: ScoreboardCues,
    private val clock: () -> Long,
    private val gesturePreferences: SharedPreferences? = null,
) {
    var activeGames by mutableStateOf<List<WatchActiveGame>?>(null)
        private set
    var openCompetitions by mutableStateOf<List<WatchCompetitionSetup>>(emptyList())
        private set
    var rosterCompetitionId by mutableStateOf<String?>(null)
        private set
    var loadingSetup by mutableStateOf(false)
        private set
    var startingMatch by mutableStateOf(false)
        private set
    var created by mutableStateOf<WatchGame?>(null)
        private set
    var invitation by mutableStateOf<WatchInvitation?>(null)
        private set
    var selected by mutableStateOf<WatchGame?>(null)
        private set
    var snapshot by mutableStateOf<WatchSnapshot?>(null)
        private set
    var connection by mutableStateOf<WatchUiText?>(WatchUiText.Resource(R.string.conn_connecting_phone))
        private set
    var feedback by mutableStateOf<WatchUiText?>(null)
        private set
    var busy by mutableStateOf(false)
        private set
    var switchHandsVisible by mutableStateOf(false)
        private set
    var switchHandsSequence by mutableStateOf(0)
        private set
    var victoryVisible by mutableStateOf(false)
        private set
    var victoryHaptics by mutableStateOf(gesturePreferences?.getBoolean("victoryHaptics", true) != false)
        private set
    var lastPointAt by mutableStateOf<Long?>(null)
        private set
    var ambient by mutableStateOf(false)
        private set
    var reconcilingOnWake by mutableStateOf(false)
        private set
    var ambientSyncGlint by mutableStateOf(false)
        private set

    var swipeForPoint by mutableStateOf(gesturePreferences?.getBoolean("swipeForPoint", false) == true)
        private set
    var swappedSides by mutableStateOf(false)
        private set
    private var awaitingClaimSnapshot by mutableStateOf<WatchGame?>(null)
    private var phoneId: String? = null
    private var lastFreshSyncAt: Long? = null
    private var pendingCreateGame: WatchCreateGame? = commandStore.loadCreateGame()
    private var bufferedWakeExpectedSequence: Long? = null
    private var wakeGuardJob: Job? = null
    private var ambientGlintJob: Job? = null
    private var pushedCollector: Job? = null

    fun competitionSetup(competitionId: String): WatchCompetitionSetup? =
        openCompetitions.firstOrNull { it.competitionId == competitionId }

    fun openRoster(competitionId: String) {
        rosterCompetitionId = competitionId
        feedback = null
        refreshWatchSetup()
    }

    fun closeRoster() {
        rosterCompetitionId = null
    }

    fun startMatch(
        competitionId: String,
        opponent: WatchOpponentOption,
        target: Int,
        autoTwoWatch: Boolean,
    ) {
        val owner = accountId ?: return
        if (startingMatch || opponent.inActiveGame) return
        val mode = if (autoTwoWatch && opponent.twoWatchEligible) ScoringMode.TwoWatch else ScoringMode.Single
        val request = WatchCreateGame(
            accountId = owner,
            actionId = UUID.randomUUID().toString(),
            competitionId = competitionId,
            opponentId = opponent.id,
            target = if (target == 21) 21 else 11,
            scoringMode = mode,
        )
        pendingCreateGame = request
        feedback = null
        deliverPendingCreateGame(persistFirst = true)
    }

    fun toggleSwapSides() {
        swappedSides = !swappedSides
    }

    fun displayedPlayers(saved: WatchSnapshot) = if (saved.isOperator) {
        if (swappedSides) saved.players.reversed() else saved.players
    } else {
        saved.players.sortedBy { it.id != saved.game.accountId }
    }

    fun toggleVictoryHaptics() {
        victoryHaptics = !victoryHaptics
        gesturePreferences?.edit()?.putBoolean("victoryHaptics", victoryHaptics)?.apply()
    }

    fun setPointGesture(swipe: Boolean) {
        swipeForPoint = swipe
        gesturePreferences?.edit()?.putBoolean("swipeForPoint", swipe)?.apply()
    }

    fun scoreGesture(swipe: Boolean) {
        if (snapshot?.scoringMode == ScoringMode.TwoWatch) {
            if (swipe == swipeForPoint) record(ScoringSide.Wearer)
        } else record(if (swipe) ScoringSide.Opponent else ScoringSide.Wearer)
    }
    private var phoneReachable = false
    private var accountId by mutableStateOf<String?>(null)
    // Undo, Redo, Finish and TakeOver. Points use the queue.
    private var pending by mutableStateOf(commandStore.load())
    private val queue = PointQueue(scope, phone, commandStore, paused = { busy }, onEvent = ::onQueueEvent)
    private var rejectedCorrection by mutableStateOf<Pair<WatchGame, Long>?>(null)
    private var requestedUndo by mutableStateOf<WatchCommand?>(null)
    private var reconcile = pending != null
    private var generation = 0
    private var viewRevision: Long? = null
    private var highestViewedPoints = 0L
    private var poll: Job? = null
    private var reading: Job? = null
    private var action: Job? = null
    private var switchHandsTimer: Job? = null
    private var victoryTimer: Job? = null
    private var stopListening: (() -> Unit)? = null
    private val refresh = Channel<Unit>(Channel.CONFLATED)

    val pendingGame: WatchGame?
        get() = pending?.command?.game?.takeIf { it.accountId == accountId }
    private val canSend get() = connection == null && !busy && pending == null
    // Corrections and Finish use confirmed state, so they wait for queued points.
    val canWrite get() = canSend && requestedUndo == null && queue.points.isEmpty()
    val rematchPending get() = pending?.command?.kind == WatchCommandKind.Rematch && pendingGame == selected
    val canRetry get() = connection == null && !busy && pendingGame == selected && pendingGame != null
    /** The confirmed score with the queued points applied in order. */
    val displayed: WatchSnapshot?
        get() = snapshot?.withQueued(queue.points.map { it.command })

    /** An in-progress game is selected, so the screen stays on and the Ongoing Activity runs. */
    val liveGame: WatchGame?
        get() = snapshot?.takeIf { it.game == selected && it.result == null }?.game

    /** Unconfirmed points still need the process after the player leaves the game. */
    val sendingInBackground get() = queue.points.isNotEmpty()

    val queuedPoints: Int get() = selected?.let(queue::count) ?: 0

    // Gestures need a confirmed game the wearer scores. They wait for neither the phone nor earlier points.
    val canRecord: Boolean
        get() {
            val saved = snapshot ?: return false
            if (saved.game != selected || saved.game.accountId != accountId || !saved.canScore) return false
            if (requestedUndo?.game == saved.game || pendingGame == saved.game || awaitingClaimSnapshot == saved.game) return false
            if (queue.points.any {
                it.command.game == saved.game && (it.command.modeVersion ?: 0L) != (saved.modeVersion ?: 0L)
            }) return false
            if (saved.scoringMode == ScoringMode.TwoWatch &&
                (saved.historyVersion == null || queuedPoints > 0)) return false
            return !locallyFinished(saved)
        }

    val canTakeOver: Boolean
        get() = snapshot?.let { it.canTakeOver && !it.organizer && it.game == selected } == true && canSend

    val canChangeScoringMode get() = canSend && snapshot?.canChangeScoringMode == true
    val modeChangePending get() = pending?.command?.kind == WatchCommandKind.ScoringMode && pendingGame == selected

    fun changeScoringMode(saved: WatchSnapshot) {
        if (saved != snapshot || !canChangeScoringMode) return
        val mode = if (saved.scoringMode == ScoringMode.Single) ScoringMode.TwoWatch else ScoringMode.Single
        submit(saved, WatchCommandKind.ScoringMode, saved.game.gameId, scoringMode = mode)
    }

    val waitingForUndo get() = selected != null && (requestedUndo?.game == selected || (pendingGame == selected && pending?.command?.kind == WatchCommandKind.Undo))
    val hasQueuedUndo: Boolean
        get() = snapshot?.canScore == true && latestPoint != null && pending == null && requestedUndo == null
    private val latestPoint get() = queue.points.lastOrNull { it.command.game == selected }

    val queueStatus: WatchUiText?
        get() {
            val count = queuedPoints
            if (count == 0) return null
            return if (queue.retrying) {
                WatchUiText.Plural(R.plurals.plural_points_waiting, count)
            } else {
                WatchUiText.Plural(R.plurals.plural_points_saving, count)
            }
        }

    fun scoringGate() = ScoringGate(lastPointAtMillis = lastPointAt, ambient = ambient)

    fun updateAmbient(active: Boolean) {
        if (ambient == active) return
        ambient = active
        if (active) {
            clearVictory()
            cancelWakeGuard()
        } else {
            val stale = lastFreshSyncAt?.let { clock() - it > 10_000L } ?: true
            if (selected != null && snapshot?.result == null && (!phoneReachable || stale)) {
                beginWakeGuard()
            }
            refresh.trySend(Unit)
        }
    }

    private fun beginWakeGuard() {
        wakeGuardJob?.cancel()
        reconcilingOnWake = true
        bufferedWakeExpectedSequence = null
        wakeGuardJob = scope.launch {
            delay(1_200L)
            endWakeGuard(snapshotSettled = false)
        }
    }

    private fun endWakeGuard(snapshotSettled: Boolean) {
        wakeGuardJob?.cancel()
        wakeGuardJob = null
        val bufferedSeq = bufferedWakeExpectedSequence
        bufferedWakeExpectedSequence = null
        reconcilingOnWake = false
        if (bufferedSeq == null || ambient) return
        val saved = snapshot ?: return
        if (saved.scoringMode != ScoringMode.TwoWatch) return
        if (snapshotSettled && saved.historyVersion != bufferedSeq) {
            feedback = WatchUiText.Resource(R.string.feedback_score_updated)
        } else {
            record(ScoringSide.Wearer)
        }
    }

    private fun cancelWakeGuard() {
        wakeGuardJob?.cancel()
        wakeGuardJob = null
        bufferedWakeExpectedSequence = null
        reconcilingOnWake = false
    }

    private fun triggerAmbientGlint() {
        ambientGlintJob?.cancel()
        ambientSyncGlint = true
        ambientGlintJob = scope.launch {
            delay(1_600L)
            ambientSyncGlint = false
        }
    }

    fun applyPushedSnapshot(saved: WatchSnapshot) {
        val currentGame = selected ?: return
        if (saved.game != currentGame || saved.game.accountId != accountId) return
        val previous = snapshot
        if (previous != null && saved.revision <= previous.revision) return
        lastFreshSyncAt = clock()
        if (ambient) {
            applySnapshot(saved, followCue = false)
            triggerAmbientGlint()
        } else {
            applySnapshot(saved, followCue = true)
            endWakeGuard(snapshotSettled = true)
        }
    }

    fun record(side: ScoringSide): Boolean {
        val saved = snapshot ?: return false
        if (saved.isOperator) return false
        if (saved.scoringMode == ScoringMode.TwoWatch && side != ScoringSide.Wearer) return false
        if (saved.scoringMode == ScoringMode.TwoWatch && reconcilingOnWake && canRecord && !ambient) {
            bufferedWakeExpectedSequence = saved.historyVersion
            feedback = WatchUiText.Resource(R.string.feedback_checking_latest_score)
            return true
        }
        val playerId = when (side) {
            ScoringSide.Wearer -> saved.players.firstOrNull { it.id == saved.game.accountId }?.id
            ScoringSide.Opponent -> saved.players.firstOrNull { it.id != saved.game.accountId }?.id
        } ?: return false
        return recordForPlayer(saved, playerId, side)
    }

    fun recordOperatorSlot(left: Boolean): Boolean {
        val saved = snapshot ?: return false
        if (!saved.isOperator) return false
        val target = displayedPlayers(saved).getOrNull(if (left) 0 else 1) ?: return false
        return recordForPlayer(saved, target.id, if (left) ScoringSide.Wearer else ScoringSide.Opponent)
    }

    private fun recordForPlayer(saved: WatchSnapshot, playerId: String, cueSide: ScoringSide): Boolean {
        val game = saved.game
        if (game != selected || game.accountId != accountId || ambient) return false
        val now = clock()
        if (!canRecord || lastPointAt?.let { now - it < ScoringGestureThresholds.LOCKOUT_MILLIS } == true) return false
        val device = phoneId ?: return false
        val command = WatchCommand(
            game, UUID.randomUUID().toString(), WatchCommandKind.Point, playerId,
            expectedSequence = saved.historyVersion.takeIf { saved.scoringMode == ScoringMode.TwoWatch },
            modeVersion = saved.modeVersion?.takeIf { it > 0 },
        )
        if (!queue.append(PendingWatchCommand(device, command))) {
            cues.rollback()
            feedback = if (queue.points.size >= POINT_QUEUE_LIMIT) {
                WatchUiText.Resource(R.string.feedback_queue_full)
            } else WatchUiText.Resource(R.string.feedback_could_not_keep_point)
            return false
        }
        feedback = null
        lastPointAt = now
        val shown = displayed ?: saved
        val total = shown.players.sumOf { it.score }
        val target = saved.target
        // Without a target, an older phone sent the snapshot. Wait for the saved flag instead.
        val boundary = target != null && GameRules.switchHands(shown.players[0].score, shown.players[1].score, target)
        val cue = boundary && total > highestViewedPoints
        if (target != null) highestViewedPoints = maxOf(highestViewedPoints, total)
        cues.point(cueSide, cue)
        if (cue) showSwitchHands(announce = false)
        return true
    }

    private fun locallyFinished(saved: WatchSnapshot): Boolean {
        val target = saved.target ?: return false
        val shown = displayed ?: return false
        return GameRules.outcome(shown.players[0].score, shown.players[1].score, target) == GameOutcome.Finished
    }

    private fun showSwitchHands(announce: Boolean) {
        switchHandsTimer?.cancel()
        switchHandsVisible = true
        switchHandsSequence++
        if (announce) cues.switchHands()
        switchHandsTimer = scope.launch {
            delay(3_000)
            switchHandsVisible = false
        }
    }

    private fun clearSwitchHands() {
        switchHandsTimer?.cancel()
        switchHandsVisible = false
    }

    private fun showVictory() {
        victoryTimer?.cancel()
        victoryVisible = true
        victoryTimer = scope.launch {
            delay(120)
            if (victoryHaptics && !ambient) cues.victory()
            delay(1_580)
            victoryVisible = false
        }
    }

    private fun clearVictory() {
        victoryTimer?.cancel()
        victoryVisible = false
    }

    fun start() {
        queue.start()
        if (pushedCollector?.isActive != true) {
            pushedCollector = scope.launch {
                WatchSnapshotBus.snapshots.collect { pushed ->
                    applyPushedSnapshot(pushed)
                }
            }
        }
        if (poll?.isActive == true) return
        stopListening = phone.listen { source ->
            if (source == phoneId && selected != null) refresh.trySend(Unit)
        }
        poll = scope.launch {
            while (true) {
                val started = generation
                if (!busy && !ambient) {
                    val read = launch {
                        try {
                            readPhone(started)
                        } catch (_: TimeoutCancellationException) {
                            if (started == generation) disconnected()
                        } catch (cancelled: CancellationException) {
                            throw cancelled
                        } catch (_: Exception) {
                            if (started == generation) disconnected()
                        }
                    }
                    reading = read
                    read.join()
                    reading = null
                }
                val intervalMillis = if (selected == null) OFFERS_POLL_MILLIS else LIVE_GAME_POLL_MILLIS
                withTimeoutOrNull(intervalMillis) { refresh.receive() }
            }
        }
    }

    /** Stops reads. Queued points keep sending while the live-game service keeps the process in the foreground. */
    fun stop(keepSending: Boolean = false) {
        generation++
        clearSwitchHands()
        clearVictory()
        cancelWakeGuard()
        poll?.cancel()
        phoneReachable = false
        action?.cancel()
        if (!keepSending) {
            queue.stop()
            pushedCollector?.cancel()
            pushedCollector = null
        }
        stopListening?.invoke()
        stopListening = null
        connection = WatchUiText.Resource(R.string.conn_connecting_phone)
        if (pending != null) reconcile = true
    }

    fun select(game: WatchGame) {
        if (busy || game.accountId != accountId || connection != null) return
        rosterCompetitionId = null
        generation++
        reading?.cancel()
        clearSwitchHands()
        clearVictory()
        cancelWakeGuard()
        requestedUndo = null
        selected = game
        snapshot = null
        swappedSides = false
        highestViewedPoints = 0L
        viewRevision = null
        lastFreshSyncAt = null
        feedback = null
        lastPointAt = null
        connection = WatchUiText.Resource(R.string.status_loading_game)
        refresh.trySend(Unit)
    }

    fun showOffers() {
        if (busy) return
        rosterCompetitionId = null
        generation++
        reading?.cancel()
        clearSwitchHands()
        clearVictory()
        cancelWakeGuard()
        requestedUndo = null
        selected = null
        snapshot = null
        swappedSides = false
        viewRevision = null
        lastFreshSyncAt = null
        created = null
        activeGames = null
        invitation = null
        feedback = null
        connection = WatchUiText.Resource(R.string.conn_connecting_phone)
        refresh.trySend(Unit)
    }

    private suspend fun readPhone(started: Int) {
        val queuedPhone = queue.points.firstOrNull()?.phoneId
        val current = phoneId.takeIf { selected != null && phoneReachable }
            ?: phone.find(phoneId ?: pending?.phoneId ?: queuedPhone)
        if (started != generation) return
        if (current == null) {
            val legacy = invitations.pending()
            if (started == generation) {
                val legacyPhone = legacy.phoneId
                if (legacyPhone == null) {
                    disconnected()
                } else if (selected != null) {
                    disconnected()
                } else {
                    accountId = null
                    created = null
                    activeGames = null
                    invitation = legacy.invitationId?.let { WatchInvitation(it, legacyPhone, null, null) }
                    connection = WatchUiText.Resource(R.string.conn_update_phone_scoreboard)
                }
            }
            return
        }
        val previousPhone = phoneId ?: pending?.phoneId ?: queuedPhone
        if (previousPhone != null && previousPhone != current) clearAccount()
        phoneId = current
        phoneReachable = true
        if (pendingCreateGame != null && !startingMatch) {
            deliverPendingCreateGame(persistFirst = false)
            return
        }
        val game = selected
        if (game == null) {
            val reply = phone.request(current, "offers")
            if (started == generation) {
                readOffers(current, reply)
                reconcilePending(current)
            }
            return
        }

        val reply = phone.request(current, "snapshot", game.json())
        if (started != generation) return
        when (reply.getString("status")) {
            "ok" -> {
                val saved = WatchSnapshot.read(reply.getJSONObject("snapshot"))
                lastFreshSyncAt = clock()
                if (!applySnapshot(saved) || selected != game) return
                endWakeGuard(snapshotSettled = true)
                if (queue.retrying) queue.retryNow()
                reconcilePending(current)
            }
            "missing", "rejected" -> {
                endWakeGuard(snapshotSettled = false)
                clearUnavailableGame(
                    game,
                    WatchErrorMapper.map(
                        WatchBridgeError.read(reply),
                        WatchUiText.Resource(R.string.error_game_unavailable),
                    ),
                )
            }
            else -> {
                endWakeGuard(snapshotSettled = false)
                handleStatus(reply)
            }
        }
    }

    private fun refreshWatchSetup() {
        val current = phoneId ?: return
        if (loadingSetup) return
        loadingSetup = true
        scope.launch {
            try {
                val reply = phone.request(current, "watch_setup")
                if (reply.getString("status") == "ok") {
                    val owner = reply.uuid("accountId")
                    if (accountId == null || accountId == owner) {
                        accountId = owner
                        reply.optJSONArray("competitions")?.let { list ->
                            openCompetitions = List(list.length()) { index ->
                                WatchCompetitionSetup.read(list.getJSONObject(index))
                            }
                        }
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // Keep previously loaded open competitions if refresh fails transiently.
            } finally {
                loadingSetup = false
            }
        }
    }

    private fun deliverPendingCreateGame(persistFirst: Boolean) {
        val request = pendingCreateGame ?: return
        val device = phoneId
        if (device == null || startingMatch) {
            if (device == null) feedback = WatchUiText.Resource(R.string.feedback_waiting_phone_start)
            return
        }
        startingMatch = true
        scope.launch {
            try {
                if (persistFirst && !commandStore.commitCreateGame(request)) {
                    pendingCreateGame = null
                    feedback = WatchUiText.Resource(R.string.feedback_could_not_save_match)
                    return@launch
                }
                val reply = phone.request(device, "create_game", request.json())
                if (pendingCreateGame?.actionId != request.actionId) return@launch
                when (reply.getString("status")) {
                    "saved" -> {
                        val saved = reply.savedWatchSnapshot()
                        if (saved != null) {
                            pendingCreateGame = null
                            commandStore.clearCreateGame()
                            rosterCompetitionId = null
                            selected = saved.game
                            snapshot = null
                            viewRevision = null
                            highestViewedPoints = 0L
                            swappedSides = false
                            lastPointAt = null
                            feedback = null
                            connection = null
                            lastFreshSyncAt = clock()
                            applySnapshot(saved, followCue = false)
                        } else {
                            feedback = WatchUiText.Resource(R.string.feedback_match_unconfirmed)
                        }
                    }
                    "rejected", "missing", "invalid" -> {
                        pendingCreateGame = null
                        commandStore.clearCreateGame()
                        cues.rollback()
                        feedback = WatchErrorMapper.map(
                            WatchBridgeError.read(reply),
                            WatchUiText.Resource(R.string.error_could_not_start_match),
                        )
                        refreshWatchSetup()
                    }
                    "account_changed", "signed_out" -> {
                        pendingCreateGame = null
                        commandStore.clearCreateGame()
                        handleStatus(reply)
                    }
                    else -> {
                        feedback = WatchUiText.Resource(R.string.feedback_match_unconfirmed)
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                feedback = WatchUiText.Resource(R.string.feedback_match_unconfirmed)
            } finally {
                startingMatch = false
            }
        }
    }

    private fun clearUnavailableGame(game: WatchGame, message: WatchUiText) {
        if (requestedUndo?.game == game) requestedUndo = null
        if (pending?.command?.game == game) clearPending()
        if (queue.dropGame(game) > 0) cues.rollback()
        if (selected == game) {
            clearSwitchHands()
            snapshot = null
            connection = message
        }
    }

    private fun reconcilePending(current: String) {
        val unconfirmed = pending ?: return
        if (connection == null && reconcile && unconfirmed.phoneId == current &&
            unconfirmed.command.game.accountId == accountId) {
            reconcile = false
            send(unconfirmed, automatic = true)
        }
    }

    private fun applySnapshot(saved: WatchSnapshot, followCue: Boolean = true): Boolean {
        val game = selected ?: return false
        val previous = snapshot
        if (saved.game != game || game.accountId != accountId || saved.revision < (previous?.revision ?: 0L)) return false
        val baseline = viewRevision ?: saved.revision.also { viewRevision = it }
        val dismissed = saved.dismissalRevision?.takeIf { it > baseline && it <= saved.revision }
        val successor = saved.rematch?.takeIf {
            it.gameId != game.gameId && it.createdRevision <= saved.revision &&
                (it.createdRevision > baseline || rematchPending)
        }
        if (dismissed != null && (successor == null || dismissed < successor.createdRevision) && !rematchPending) {
            if (pending?.command?.kind == WatchCommandKind.Finish && pendingGame == game) clearPending()
            showOffers()
            return true
        }
        if (successor != null) {
            followRematch(game, successor)
            return true
        }
        val followingGame = previous != null && saved.revision > previous.revision &&
            (connection == null || connection == REFRESHING_SCORE)
        // A read that already contains an in-flight point removes it from the overlay, so it never counts twice.
        queue.confirm(game, saved.recentActionIds)
        snapshot = saved
        if (awaitingClaimSnapshot == saved.game) awaitingClaimSnapshot = null
        connection = null
        val totalPoints = saved.players.sumOf { it.score }
        if (previous != null && totalPoints < previous.players.sumOf { it.score }) {
            clearSwitchHands()
            highestViewedPoints = totalPoints
        }
        if (previous != null && !previous.canScore && saved.canScore) feedback = null
        if (previous != null && previous.organizer && !saved.organizer && saved.result == null &&
            saved.scoringMode == ScoringMode.Single) {
            // Another participant took over scoring. Points recorded here can no longer be saved.
            feedback = saved.organizerName?.takeIf { it.isNotBlank() }?.let {
                WatchUiText.Resource(R.string.feedback_now_scoring, it)
            } ?: WatchUiText.Resource(R.string.error_scoring_mode_changed)
            if (queue.dropGame(game) > 0) {
                cues.rollback()
                clearSwitchHands()
                highestViewedPoints = totalPoints
            }
        }
        if (saved.result != null) {
            clearSwitchHands()
            if (previous?.result == null && !ambient) refreshWatchSetup()
            if (!saved.confirmedWearerWin) clearVictory()
            else if (followingGame && previous?.result == null && !ambient && followCue) showVictory()
        } else {
            clearVictory()
        }
        if (saved.result == null && followCue && followingGame && saved.switchHands && totalPoints > highestViewedPoints) {
            showSwitchHands(announce = true)
        }
        highestViewedPoints = maxOf(highestViewedPoints, totalPoints)
        resolveQueuedUndo(saved)
        return true
    }

    private fun onQueueEvent(event: PointQueueEvent) {
        when (event) {
            is PointQueueEvent.Saved -> {
                val confirmed = event.snapshot
                if (event.point.command.game != selected) return
                if (confirmed == null || !applySnapshot(confirmed)) {
                    if (event.point.command.expectedSequence != null) awaitingClaimSnapshot = event.point.command.game
                    refresh.trySend(Unit)
                }
            }
            is PointQueueEvent.RolledBack -> {
                cues.rollback()
                if (event.game != selected) return
                if (event.snapshot == null) {
                    clearUnavailableGame(event.game, WatchUiText.Resource(R.string.error_game_unavailable))
                    return
                }
                requestedUndo = null
                clearSwitchHands()
                if (snapshot?.scoringMode == ScoringMode.TwoWatch) awaitingClaimSnapshot = event.game
                applySnapshot(event.snapshot, followCue = false)
                feedback = event.message
                // Re-arm the cue for the next boundary after the confirmed score.
                highestViewedPoints = snapshot?.players?.sumOf { it.score } ?: 0L
                refresh.trySend(Unit)
            }
            is PointQueueEvent.AccountChanged -> handleStatus(event.reply)
        }
    }

    private fun readOffers(currentPhoneId: String, reply: JSONObject) {
        if (reply.getString("status") != "ok") {
            handleStatus(reply)
            return
        }
        val owner = reply.uuid("accountId")
        if ((accountId != null && accountId != owner) ||
            pending?.command?.game?.accountId?.let { it != owner } == true ||
            queue.points.any { it.command.game.accountId != owner }
        ) clearAccount()
        accountId = owner
        activeGames = reply.optJSONArray("activeGames")?.let { games ->
            List(games.length()) { index -> WatchActiveGame.read(owner, games.getJSONObject(index)) }
        }
        reply.optJSONArray("openCompetitions")?.let { competitions ->
            openCompetitions = List(competitions.length()) { index ->
                WatchCompetitionSetup.read(competitions.getJSONObject(index))
            }
        }
        created = if (activeGames == null) {
            reply.optJSONObject("created")?.let(WatchGame::read)?.takeIf { it.accountId == owner }
        } else null
        invitation = reply.optJSONObject("invited")?.let {
            val game = WatchGame.read(it)
            if (game.accountId != owner) null
            else WatchInvitation(it.uuid("invitationId"), currentPhoneId, game, it.getString("competitionName"))
        }
        connection = null
    }

    fun openOnPhone(invitation: WatchInvitation) {
        if (busy || this.invitation != invitation) return
        if (invitation.game != null && connection != null) return
        busy = true
        generation++
        action = scope.launch {
            try {
                val result = if (invitation.game != null) {
                    val reply = phone.request(
                        invitation.phoneId, "open_on_phone", invitation.game.json().put("invitationId", invitation.id),
                    )
                    reply.getString("status")
                } else invitations.open(invitation.phoneId, invitation.id)
                if (result == "opened") this@WatchScoreboardState.invitation = null
                feedback = when (result) {
                    "opened" -> WatchUiText.Resource(R.string.feedback_opened_on_phone)
                    "queued" -> WatchUiText.Resource(R.string.feedback_queued_on_phone)
                    "account_changed", "signed_out" -> {
                        clearAccount()
                        null
                    }
                    else -> WatchUiText.Resource(R.string.feedback_open_phone_failed)
                }
            } catch (_: TimeoutCancellationException) {
                feedback = WatchUiText.Resource(R.string.feedback_open_phone_failed)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                feedback = WatchUiText.Resource(R.string.feedback_open_phone_failed)
            } finally {
                busy = false
                queue.wake()
                refresh.trySend(Unit)
            }
        }
    }

    fun correct(displayed: WatchSnapshot, kind: WatchCommandKind) {
        if (displayed != snapshot || !canWrite) return
        val target = correctionTarget(displayed, kind) ?: return
        val version = displayed.historyVersion ?: return
        submit(displayed, kind, target.targetId, version)
    }

    fun undoLatest(hold: Boolean) {
        val saved = snapshot ?: return
        if (saved.game != selected || saved.game.accountId != accountId || waitingForUndo) return
        if (!saved.organizer && saved.scoringMode != ScoringMode.TwoWatch) return
        if (hold && (ambient || !saved.canScore)) return
        val point = latestPoint
        if (point == null) {
            val isAbandonUndo = saved.undo?.let { undo ->
                if (undo.kind != null) undo.kind == WatchCorrectionKind.Abandon
                else undo.label == "Abandon game"
            } == true
            if (hold && (isAbandonUndo ||
                (saved.scoringMode == ScoringMode.TwoWatch && saved.undo?.playerId != saved.game.accountId))) return
            correct(saved, WatchCommandKind.Undo)
            return
        }
        if (!point.attempted) {
            if (!queue.removeLatestUnsent(point)) {
                feedback = WatchUiText.Resource(R.string.feedback_remove_waiting_failed)
                return
            }
            clearSwitchHands()
            highestViewedPoints = displayed?.players?.sumOf { it.score } ?: highestViewedPoints
            lastPointAt = null
            cues.undo()
            return
        }
        requestedUndo = point.command
        queue.retryNow()
        refresh.trySend(Unit)
    }

    private fun resolveQueuedUndo(saved: WatchSnapshot) {
        val point = requestedUndo ?: return
        if (point.game != saved.game || (!saved.organizer && saved.scoringMode != ScoringMode.TwoWatch)) {
            requestedUndo = null
            return
        }
        if (queue.points.isNotEmpty()) return
        requestedUndo = null
        if ((point.modeVersion ?: 0L) == (saved.modeVersion ?: 0L) &&
            correctionTarget(saved, WatchCommandKind.Undo)?.targetId == point.actionId) {
            correct(saved, WatchCommandKind.Undo)
        } else feedback = WatchUiText.Resource(R.string.feedback_last_point_changed)
    }

    fun abandon(displayed: WatchSnapshot) {
        if (displayed != snapshot || !displayed.canAbandon || !canWrite) return
        submit(displayed, WatchCommandKind.Abandon, displayed.game.gameId)
    }

    fun finish(displayed: WatchSnapshot) {
        val version = displayed.historyVersion ?: return
        if (displayed != snapshot || !displayed.canFinish || !canWrite) return
        submit(displayed, WatchCommandKind.Finish, displayed.game.gameId, version)
    }

    fun rematch(displayed: WatchSnapshot) {
        val version = displayed.historyVersion ?: return
        if (displayed != snapshot || !displayed.canRematch || displayed.result == null || !canWrite) return
        submit(displayed, WatchCommandKind.Rematch, displayed.game.gameId, version)
    }

    private fun followRematch(source: WatchGame, successor: WatchRematch) {
        if (source != selected || source.accountId != accountId || successor.gameId == source.gameId) return
        if (pendingGame == source && (rematchPending || pending?.command?.kind == WatchCommandKind.Finish)) clearPending()
        connection = null
        select(source.copy(gameId = successor.gameId))
    }

    fun takeOver(displayed: WatchSnapshot) {
        if (displayed != snapshot || !canTakeOver) return
        submit(displayed, WatchCommandKind.TakeOver, displayed.game.gameId)
    }

    fun correctionTarget(displayed: WatchSnapshot, kind: WatchCommandKind) =
        if (rejectedCorrection == (displayed.game to displayed.historyVersion)) null
        else when (kind) {
            WatchCommandKind.Undo -> displayed.undo
            WatchCommandKind.Redo -> displayed.redo
            WatchCommandKind.Point, WatchCommandKind.Finish, WatchCommandKind.TakeOver, WatchCommandKind.Rematch, WatchCommandKind.ScoringMode, WatchCommandKind.Abandon -> null
        }

    private fun submit(
        displayed: WatchSnapshot, kind: WatchCommandKind, targetId: String,
        version: Long? = null, scoringMode: ScoringMode? = null,
    ) {
        val device = phoneId ?: return
        if (!canSend || displayed.game != selected || displayed.game.accountId != accountId) return
        val modeVersion = if (kind == WatchCommandKind.ScoringMode) displayed.modeVersion ?: 0L
            else displayed.modeVersion?.takeIf { it > 0 }
        val command = WatchCommand(displayed.game, UUID.randomUUID().toString(), kind, targetId, version, modeVersion, scoringMode)
        val unconfirmed = PendingWatchCommand(device, command)
        pending = unconfirmed
        send(unconfirmed, automatic = false, persistFirst = true)
    }

    fun retry() {
        val unconfirmed = pending ?: return
        if (!canRetry || unconfirmed.phoneId != phoneId) return
        send(unconfirmed, automatic = false)
    }

    private fun send(unconfirmed: PendingWatchCommand, automatic: Boolean, persistFirst: Boolean = false) {
        busy = true
        generation++
        if (!automatic) reading?.cancel()
        feedback = null
        action = scope.launch {
            var confirmed: WatchSnapshot? = null
            var successor: WatchRematch? = null
            var persistFailed = false
            try {
                if (persistFirst && !commandStore.commitPending(unconfirmed)) {
                    persistFailed = true
                    if (pending == unconfirmed) pending = null
                    feedback = WatchUiText.Resource(R.string.feedback_could_not_save_action)
                    return@launch
                }
                val reply = phone.request(unconfirmed.phoneId, "command", unconfirmed.command.json())
                when (reply.getString("status")) {
                    "saved" -> {
                        if (reply.optString("actionId") == unconfirmed.command.actionId) {
                            val command = unconfirmed.command
                            if (command.kind == WatchCommandKind.Rematch) {
                                successor = runCatching {
                                    check(WatchGame.read(reply.getJSONObject("source")) == command.game)
                                    WatchRematch.read(reply.getJSONObject("rematch")).also {
                                        check(it.gameId != command.game.gameId)
                                    }
                                }.getOrNull()
                                if (successor == null) uncertain(automatic)
                                else if (selected != command.game) clearPending()
                            } else {
                                clearPending()
                                confirmed = reply.savedWatchSnapshot()
                                if (command.kind == WatchCommandKind.ScoringMode && command.scoringMode == ScoringMode.Single) {
                                    feedback = WatchUiText.Resource(R.string.feedback_check_pending_rally)
                                }
                                if (command.kind == WatchCommandKind.ScoringMode && confirmed == null) {
                                    awaitingClaimSnapshot = command.game
                                }
                            }
                            if (unconfirmed.command.kind == WatchCommandKind.Undo && selected == unconfirmed.command.game) {
                                clearSwitchHands()
                                clearVictory()
                                lastPointAt = null
                                cues.undo()
                            }
                        } else uncertain(automatic)
                    }
                    "missing" -> clearUnavailableGame(
                        unconfirmed.command.game,
                        WatchErrorMapper.map(
                            WatchBridgeError.read(reply),
                            WatchUiText.Resource(R.string.error_game_unavailable),
                        ),
                    )
                    "invalid", "rejected" -> {
                        val command = unconfirmed.command
                        val bridgeError = WatchBridgeError.read(reply)
                        if (bridgeError.code == "STALE_GAME_HISTORY" || bridgeError.code == "GAME_HISTORY_LOCKED") {
                            command.expectedSequence?.let { rejectedCorrection = command.game to it }
                        }
                        clearPending()
                        feedback = if (command.kind == WatchCommandKind.TakeOver && bridgeError.status == "invalid") {
                            WatchUiText.Resource(R.string.feedback_update_phone_score)
                        } else {
                            WatchErrorMapper.map(
                                bridgeError,
                                WatchUiText.Resource(R.string.error_score_change_unavailable),
                            )
                        }
                    }
                    "account_changed", "signed_out" -> handleStatus(reply)
                    else -> uncertain(automatic)
                }
            } catch (_: TimeoutCancellationException) {
                uncertain(automatic)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                uncertain(automatic)
            } finally {
                busy = false
                queue.wake()
                if (!persistFailed) {
                    val rematch = successor
                    if (rematch != null && selected == unconfirmed.command.game) followRematch(unconfirmed.command.game, rematch)
                    else if (confirmed?.let { applySnapshot(it) } != true) {
                        if (connection == null) connection = REFRESHING_SCORE
                        refresh.trySend(Unit)
                    }
                }
            }
        }
    }

    private fun handleStatus(reply: JSONObject) {
        when (reply.getString("status")) {
            "signed_out" -> {
                clearAccount()
                connection = WatchUiText.Resource(R.string.conn_sign_in_phone)
            }
            "account_changed" -> {
                clearAccount()
                connection = WatchUiText.Resource(R.string.conn_connecting_phone)
                refresh.trySend(Unit)
            }
            else -> disconnected()
        }
    }

    private fun uncertain(automatic: Boolean) {
        if (!automatic) reconcile = true
        feedback = WatchUiText.Resource(
            when (pending?.command?.kind) {
                WatchCommandKind.Rematch -> R.string.feedback_rematch_unconfirmed
                WatchCommandKind.Finish -> R.string.feedback_finish_unconfirmed
                WatchCommandKind.Abandon -> R.string.feedback_abandon_unconfirmed
                WatchCommandKind.TakeOver -> R.string.feedback_scoring_unconfirmed
                else -> R.string.feedback_change_unconfirmed
            },
        )
        connection = WatchUiText.Resource(R.string.conn_checking)
    }

    private fun disconnected() {
        phoneReachable = false
        clearSwitchHands()
        if (connection == null && pending != null) reconcile = true
        connection = WatchUiText.Resource(
            if (snapshot == null) R.string.conn_phone_unreachable else R.string.conn_phone_disconnected,
        )
        if (selected == null) {
            created = null
            activeGames = null
            invitation = null
        }
    }

    private fun clearAccount() {
        clearSwitchHands()
        clearVictory()
        cancelWakeGuard()
        requestedUndo = null
        accountId = null
        selected = null
        rosterCompetitionId = null
        openCompetitions = emptyList()
        pendingCreateGame = null
        commandStore.clearCreateGame()
        snapshot = null
        viewRevision = null
        lastFreshSyncAt = null
        created = null
        activeGames = null
        invitation = null
        feedback = null
        rejectedCorrection = null
        lastPointAt = null
        clearPending()
        queue.clear()
    }

    private fun clearPending() {
        reconcile = false
        pending = null
        commandStore.clear()
    }
}

internal fun JSONObject.savedWatchSnapshot(): WatchSnapshot? =
    optJSONObject("snapshot")?.let { runCatching { WatchSnapshot.read(it) }.getOrNull() }
