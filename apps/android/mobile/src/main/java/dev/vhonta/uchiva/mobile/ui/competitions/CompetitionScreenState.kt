package dev.vhonta.uchiva.mobile.ui.competitions

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.competitions.Competition
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionEvent
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGame
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGameSetup
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGameStatus
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionRepository
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionSummary
import dev.vhonta.uchiva.mobile.data.competitions.CorrectionAction
import dev.vhonta.uchiva.mobile.data.competitions.CorrectionDirection
import dev.vhonta.uchiva.mobile.data.competitions.CorrectionKind
import dev.vhonta.uchiva.mobile.data.competitions.CorrectionTarget
import dev.vhonta.uchiva.mobile.data.competitions.FirstServeStrategy
import dev.vhonta.uchiva.mobile.data.competitions.GameHistory
import dev.vhonta.uchiva.mobile.data.competitions.PointAction
import dev.vhonta.uchiva.mobile.data.competitions.RematchAction
import dev.vhonta.uchiva.mobile.data.competitions.ScoringModeAction
import dev.vhonta.uchiva.mobile.data.competitions.canFinish
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.data.players.RosterRole
import dev.vhonta.uchiva.mobile.ui.RequestState
import dev.vhonta.uchiva.mobile.ui.i18n.ApiErrorMapper
import dev.vhonta.uchiva.mobile.ui.i18n.UiText
import dev.vhonta.uchiva.mobile.ui.session.SessionState
import dev.vhonta.uchiva.shared.scoreboard.ScoringMode
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.UUID
import kotlin.random.Random

internal enum class CompetitionDestination { Detail, Scoreboard }

private data class ConfirmedPoint(val game: CompetitionGame, val playerId: String)

internal class CompetitionScreenState(
    private val scope: CoroutineScope,
    private val repository: CompetitionRepository,
    private val session: SessionState,
    private val requests: RequestState,
    private val gameStarted: (String, CompetitionGame) -> Unit,
    private val navigate: (CompetitionDestination) -> Unit,
) {
    var competitions by mutableStateOf<List<CompetitionSummary>?>(null)
        private set
    private val savedCompetition = CompetitionState()
    val competition get() = savedCompetition.detail
    private val competitionGameId get() = savedCompetition.selectedGameId
    private var unconfirmedPoints
        get() = savedCompetition.pendingPoints
        set(value) { savedCompetition.pendingPoints = value }
    val savingPoint get() = savedCompetition.savingPoint
    val savingCorrection get() = savedCompetition.savingCorrection
    val pendingPoint get() = unconfirmedPoints[competitionGameId]
    private var confirmedPoint by mutableStateOf<ConfirmedPoint?>(null)
    var refreshingCompetition by mutableStateOf(false)
        private set
    var competitionRefreshProblem by mutableStateOf<UiText?>(null)
        private set
    var liveConnected by mutableStateOf(false)
        private set
    var foreground by mutableStateOf(false)
        private set
    private var refreshJob: Job? = null
    private var refreshAgain = false
    private var refreshGeneration = 0
    private var wantedRevision = -1L
    private var activeSubscription: Any? = null
    private var watchJob: Job? = null

    private var viewingDetail = false
    val busy get() = requests.busy

    val competitionGame: CompetitionGame?
        get() = competition?.games?.find { it.id == competitionGameId }
    val canRetryPoint: Boolean
        get() = pendingPoint != null
    val pendingCorrection: CorrectionAction?
        get() = savedCompetition.pendingCorrections[competitionGameId]

    fun lastPointPlayer(game: CompetitionGame): String? = confirmedPoint?.takeIf {
        it.game.id == game.id && it.game.historyVersion == game.historyVersion && it.game.scores == game.scores
    }?.playerId

    private var modeAction: Pair<String, ScoringModeAction>? = null
    var scoringModeNotice by mutableStateOf<Pair<String, Long>?>(null)
        private set
    var courtsideLocked by mutableStateOf(false)

    suspend fun watchReadiness(first: String, second: String): Boolean {
        val current = competition ?: return false
        return try {
            session.authenticated { repository.watchReadiness(it, current.summary.id, first, second) }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            false
        }
    }

    fun changeScoringMode(displayed: CompetitionGame, targetMode: ScoringMode? = null) = requests.run {
        val current = competition ?: return@run
        val game = competitionGame ?: return@run
        val viewerId = session.account?.player?.id ?: return@run
        val hasGuest = game.scores.any { score -> current.summary.roster.find { it.id == score.playerId }?.isGuest == true }
        val isParticipant = game.scores.any { it.playerId == viewerId }
        val mode = targetMode ?: if (game.scoringMode == ScoringMode.Single) ScoringMode.TwoWatch else ScoringMode.Single
        if (game.id != displayed.id || game.modeVersion != displayed.modeVersion || !current.summary.isOpen ||
            game.creatorId != viewerId || game.status != CompetitionGameStatus.InProgress ||
            game.scoringMode == mode || (mode == ScoringMode.TwoWatch && (!isParticipant || hasGuest))) return@run
        val version = game.modeVersion ?: 0L
        val action = modeAction?.takeIf { it.first == game.id && it.second.mode == mode && it.second.modeVersion == version }
            ?.second ?: ScoringModeAction(mode, version, UUID.randomUUID().toString())
        modeAction = game.id to action
        try {
            val saved = session.authenticated { repository.changeScoringMode(it, current.summary.id, game.id, action) }
            modeAction = null
            if (saved.scoringMode != ScoringMode.Courtside) courtsideLocked = false
            scoringModeNotice = saved.modeVersion?.takeIf { saved.scoringMode == ScoringMode.Single }?.let { game.id to it }
            applyMutation(current.summary.id, saved, forceRefresh = saved.competitionRevision == null || saved.history == null)
        } catch (error: Exception) {
            if (error !is CancellationException) requestCompetitionRefresh()
            throw error
        }
    }

    fun canCorrect(game: CompetitionGame): Boolean {
        val current = competition ?: return false
        val viewerId = session.account?.player?.id ?: return false
        return (game.creatorId == viewerId || (game.scoringMode == ScoringMode.TwoWatch &&
            game.scores.any { it.playerId == viewerId })) && current.summary.isOpen &&
            current.games.none { it.rematchOfId == game.id }
    }

    // A registered participant or roster operator can take over scoring of a single or courtside live game.
    fun canTakeOver(game: CompetitionGame): Boolean {
        val viewerId = session.account?.player?.id ?: return false
        val current = competition ?: return false
        val isParticipant = game.scores.any { it.playerId == viewerId }
        val isOperator = current.summary.roster.any { it.id == viewerId && it.role == RosterRole.Operator }
        return current.summary.isOpen && game.status == CompetitionGameStatus.InProgress &&
            (game.scoringMode == ScoringMode.Single || game.scoringMode == ScoringMode.Courtside) &&
            game.creatorId != viewerId && (isParticipant || isOperator)
    }

    fun takeOverScoring(displayed: CompetitionGame) = requests.run {
        val current = competition ?: return@run
        val game = competitionGame ?: return@run
        if (game.id != displayed.id || !canTakeOver(game)) return@run
        try {
            val saved = session.authenticated { repository.takeOverScoring(it, current.summary.id, game.id, game.modeVersion) }
            applyMutation(current.summary.id, saved, forceRefresh = saved.competitionRevision == null || saved.history == null)
        } catch (error: ApiFailure) {
            if (error.status == 403 || error.status == 409) requestCompetitionRefresh()
            throw error
        }
    }

    fun canFinish(game: CompetitionGame) =
        competition?.canFinish(game, session.account?.player?.id) == true

    fun finishGame(game: CompetitionGame) = requests.run(UiText.Resource(R.string.error_finish_unconfirmed)) {
        val current = competition ?: return@run
        val version = game.historyVersion ?: return@run
        val sessionVersion = session.version
        if (game.id != competitionGameId || !canFinish(game)) return@run
        try {
            val saved = session.authenticated { repository.dismissGame(it, current.summary.id, game.id, version) }
            applyMutation(current.summary.id, saved, forceRefresh = saved.competitionRevision == null)
            if (session.version == sessionVersion && competition?.summary?.id == current.summary.id &&
                competitionGameId == game.id) {
                courtsideLocked = false
                savedCompetition.selectGame(null)
                navigate(CompetitionDestination.Detail)
            }
        } catch (error: Exception) {
            if (error !is CancellationException) requestCompetitionRefresh()
            throw error
        }
    }

    fun correctionTarget(game: CompetitionGame, direction: CorrectionDirection) =
        game.history?.takeIf {
            canCorrect(game) && it.version != savedCompetition.rejectedCorrectionVersions[game.id]
        }?.target(direction)

    fun openCompetition(id: String) = requests.run {
        val saved = session.authenticated { repository.competition(it, id) }
        openDetail(saved)
    }

    fun createCompetition(
        name: String,
        playerIds: List<String>,
        operatorIds: List<String>,
        guests: List<String>,
        strategy: FirstServeStrategy,
    ) = requests.run {
        val saved = session.authenticated {
            repository.createCompetition(it, name, playerIds, operatorIds, guests, strategy)
        }
        openDetail(saved)
    }

    fun joinAsOperator() = requests.run {
        val id = competition?.summary?.id ?: return@run
        val saved = session.authenticated { repository.joinAsOperator(it, id) }
        savedCompetition.applySnapshot(saved, session.account?.player?.id)
    }

    fun leaveOperator() = requests.run {
        val id = competition?.summary?.id ?: return@run
        val saved = session.authenticated { repository.leaveOperator(it, id) }
        savedCompetition.applySnapshot(saved, session.account?.player?.id)
    }

    fun addGuest(name: String) = requests.run {
        val id = competition?.summary?.id ?: return@run
        val saved = session.authenticated { repository.addGuest(it, id, name.trim()) }
        savedCompetition.applySnapshot(saved, session.account?.player?.id)
    }

    private fun openDetail(saved: Competition) {
        stopCompetitionRefresh()
        savedCompetition.open(saved)
        viewingDetail = true
        navigate(CompetitionDestination.Detail)
        startCompetitionWatch()
    }

    fun leaveDetail() {
        courtsideLocked = false
        viewingDetail = false
        stopCompetitionRefresh()
    }

    fun clear() {
        courtsideLocked = false
        leaveDetail()
        confirmedPoint = null
        savedCompetition.clear()
        competitions = null
    }

    suspend fun load() {
        competitions = session.authenticated(repository::competitions)
    }

    fun updateForeground(active: Boolean) {
        foreground = active
        if (active) {
            startCompetitionWatch()
            requestCompetitionRefresh()
        } else {
            stopCompetitionWatch()
            cancelCompetitionRefresh()
        }
    }

    private fun startCompetitionWatch() {
        val current = competition ?: return
        if (!foreground || !viewingDetail || watchJob?.isActive == true) return
        // Closed competitions are immutable; never open SSE or poll them.
        if (!current.summary.isOpen) return
        val subscription = Any()
        activeSubscription = subscription
        watchJob = scope.launch { watchCompetition(current.summary.id, subscription) }
    }

    private fun stopCompetitionWatch() {
        activeSubscription = null
        liveConnected = false
        watchJob?.cancel()
        watchJob = null
    }

    private fun cancelCompetitionRefresh() {
        refreshGeneration++
        refreshJob?.cancel()
        refreshJob = null
        refreshAgain = false
        refreshingCompetition = false
    }

    private fun stopCompetitionRefresh() {
        cancelCompetitionRefresh()
        wantedRevision = -1
        competitionRefreshProblem = null
        stopCompetitionWatch()
    }

    private fun applyMutation(
        competitionId: String,
        saved: CompetitionGame,
        fallbackHistory: GameHistory? = null,
        forceRefresh: Boolean = false,
    ) {
        cancelCompetitionRefresh()
        savedCompetition.applyGame(competitionId, saved, fallbackHistory)
        if (forceRefresh || saved.competitionRevision == null) {
            requestCompetitionRefresh()
        }
    }

    fun refreshCompetition() = requestCompetitionRefresh(reportError = true)

    suspend fun gameHistory(competitionId: String, gameId: String) = try {
        session.authenticated { repository.gameHistory(it, competitionId, gameId) }
    } catch (error: ApiFailure) {
        if (error.status == 404 && competition?.summary?.id == competitionId) requestCompetitionRefresh()
        throw error
    }

    private fun requestCompetitionRefresh(revision: Long? = null, reportError: Boolean = false) {
        val id = competition?.summary?.id ?: return
        if (session.credential == null) return
        val sessionVersion = session.version
        if (!foreground || !viewingDetail) return
        if (revision != null) {
            if (revision <= maxOf(competition?.revision ?: -1, wantedRevision)) return
            wantedRevision = revision
        }
        if (refreshJob?.isActive == true) {
            refreshAgain = true
            return
        }
        val generation = refreshGeneration
        refreshJob = scope.launch {
            refreshingCompetition = true
            try {
                var remainingRetries = 3
                do {
                    refreshAgain = false
                    val snapshot = session.authenticated { repository.competition(it, id) }
                    if (refreshGeneration != generation || session.version != sessionVersion ||
                        !foreground || !viewingDetail) return@launch
                    if (snapshot.revision >= wantedRevision) {
                        val wasOpen = competition?.summary?.isOpen == true
                        val selected = competitionGameId
                        savedCompetition.applySnapshot(snapshot, session.account?.player?.id)
                        if (selected != null && snapshot.games.none { it.id == selected }) {
                            courtsideLocked = false
                            confirmedPoint = null
                            requests.showMessage(UiText.Resource(R.string.error_game_unavailable))
                        }
                        if (selected != null && competitionGameId == null) {
                            navigate(CompetitionDestination.Detail)
                        }
                        competitionRefreshProblem = null
                        if (wasOpen && !snapshot.summary.isOpen) {
                            stopCompetitionWatch()
                            break
                        }
                    } else if (remainingRetries > 0) {
                        delay(200L shl (3 - remainingRetries--))
                        refreshAgain = true
                    }
                } while (refreshAgain && competition?.summary?.id == id)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (refreshGeneration == generation && session.version == sessionVersion &&
                    competition?.summary?.id == id && viewingDetail) {
                    if (error is ApiFailure && (error.requiresSignIn || error.code == "REGISTRATION_REQUIRED")) {
                        requests.handleError(error, UiText.Resource(R.string.error_competition_refresh))
                    } else if (error is ApiFailure && error.status == 404) {
                        courtsideLocked = false
                        confirmedPoint = null
                        competitions = competitions?.filterNot { it.id == id }
                        savedCompetition.clear()
                        stopCompetitionWatch()
                        requests.showMessage(UiText.Resource(R.string.error_competition_unavailable))
                    } else if (reportError) {
                        competitionRefreshProblem = if (error is ApiFailure) {
                            ApiErrorMapper.map(error, UiText.Resource(R.string.error_competition_refresh))
                        } else {
                            UiText.Resource(R.string.error_competition_refresh)
                        }
                    }
                }
            } finally {
                if (refreshGeneration == generation) refreshingCompetition = false
            }
        }
    }

    private suspend fun watchCompetition(id: String, subscription: Any) = coroutineScope {
        if (session.credential == null) return@coroutineScope
        val sessionVersion = session.version
        val polling = launch {
            while (activeSubscription === subscription) {
                delay(Random.nextLong(27_000, 33_001))
                // Fallback polling only runs while SSE is disconnected.
                if (activeSubscription === subscription && !liveConnected) requestCompetitionRefresh()
            }
        }
        var retryMs = 1_000L
        try {
            while (activeSubscription === subscription && foreground && viewingDetail &&
                competition?.summary?.id == id && competition?.summary?.isOpen == true &&
                session.version == sessionVersion) {
                try {
                    session.authenticated { token ->
                        repository.events(token, id).collect { event ->
                            if (activeSubscription !== subscription) return@collect
                            when (event) {
                                is CompetitionEvent.Ready -> {
                                    liveConnected = true
                                    retryMs = 1_000
                                    val eventRev = event.revision
                                    val currentRev = competition?.revision ?: -1L
                                    if (eventRev == null || eventRev > currentRev) {
                                        requestCompetitionRefresh(eventRev)
                                    }
                                }
                                CompetitionEvent.Heartbeat -> {
                                    liveConnected = true
                                }
                                is CompetitionEvent.Changed -> requestCompetitionRefresh(event.revision)
                            }
                        }
                    }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: ApiFailure) {
                    if (error.requiresSignIn || error.code == "REGISTRATION_REQUIRED") {
                        requests.handleError(error, UiText.Resource(R.string.error_live_updates))
                        break
                    }
                    if (error.status == 404) {
                        requestCompetitionRefresh()
                        break
                    }
                } catch (_: Exception) {
                    // The snapshot read and reconnect below recover from a dropped stream.
                }
                if (activeSubscription !== subscription) break
                liveConnected = false
                requestCompetitionRefresh()
                delay(Random.nextLong(retryMs * 8 / 10, retryMs * 12 / 10 + 1))
                retryMs = (retryMs * 2).coerceAtMost(30_000)
            }
        } finally {
            polling.cancel()
            if (activeSubscription === subscription) {
                activeSubscription = null
                liveConnected = false
            }
        }
    }

    fun backToCompetition() {
        if (busy || courtsideLocked) return
        savedCompetition.selectGame(null)
        requests.clearMessage()
        navigate(CompetitionDestination.Detail)
        if (!liveConnected && competition?.summary?.isOpen == true) {
            requestCompetitionRefresh()
        }
    }

    fun addCompetitionGame(setup: CompetitionGameSetup) = requests.run {
        val current = competition ?: return@run
        val added = try {
            session.authenticated { repository.addCompetitionGame(it, current.summary.id, setup) }
        } catch (error: ApiFailure) {
            if (error.status == 409 || error.code == "INVALID_GAME_PLAYERS") {
                requestCompetitionRefresh()
            }
            throw error
        }
        if (added.scoringMode != ScoringMode.Courtside) {
            gameStarted(current.summary.id, added)
        }
        val initialHistory = added.historyVersion?.let { GameHistory(version = it, undo = null, redo = null) }
        applyMutation(current.summary.id, added, fallbackHistory = initialHistory)
        savedCompetition.selectGame(added.id, competition?.revision)
        navigate(CompetitionDestination.Scoreboard)
    }

    fun openCompetitionGame(id: String) = requests.run {
        val current = competition ?: return@run
        savedCompetition.selectGame(id, current.revision)
        navigate(CompetitionDestination.Scoreboard)
        startCompetitionWatch()
        if (!liveConnected && current.summary.isOpen) {
            requestCompetitionRefresh()
        }
    }

    suspend fun openInvitedGame(competitionId: String, gameId: String) {
        val saved = session.authenticated { repository.competition(it, competitionId) }
        if (saved.games.none { it.id == gameId }) {
            throw ApiFailure(404, "COMPETITION_GAME_NOT_FOUND", "This game could not be found.")
        }
        stopCompetitionRefresh()
        savedCompetition.open(saved)
        savedCompetition.selectGame(gameId, saved.revision)
        viewingDetail = true
        navigate(CompetitionDestination.Scoreboard)
        startCompetitionWatch()
    }

    fun awardCompetitionPoint(playerId: String) {
        val gameId = competitionGameId ?: return
        if (gameId in unconfirmedPoints) return
        val game = competitionGame ?: return
        if (game.scoringMode != ScoringMode.Single && game.scoringMode != ScoringMode.Courtside) return
        sendCompetitionPoint(gameId, PointAction(playerId, UUID.randomUUID().toString(), game.modeVersion))
    }

    fun retryCompetitionPoint() {
        val gameId = competitionGameId ?: return
        val action = unconfirmedPoints[gameId] ?: return
        sendCompetitionPoint(gameId, action)
    }

    private fun sendCompetitionPoint(gameId: String, action: PointAction) = requests.run(
        fallback = UiText.Resource(R.string.error_point_unconfirmed),
    ) {
        val current = competition ?: return@run
        confirmedPoint = null
        savedCompetition.savingPoint = true
        unconfirmedPoints = unconfirmedPoints + (gameId to action)
        try {
            val saved = session.authenticated { repository.awardPoint(it, current.summary.id, gameId, action) }
            val synthesizedHistory = if (saved.history == null && saved.historyVersion != null) {
                val playerName = current.summary.roster.firstOrNull { it.id == action.playerId }?.displayName
                GameHistory(
                    version = saved.historyVersion,
                    undo = CorrectionTarget(
                        targetId = action.actionId,
                        label = if (playerName != null) "Point for $playerName" else "Point",
                        kind = CorrectionKind.AwardPoint,
                        playerName = playerName,
                    ),
                    redo = null,
                )
            } else {
                null
            }
            applyMutation(current.summary.id, saved, fallbackHistory = synthesizedHistory)
            confirmedPoint = ConfirmedPoint(saved, action.playerId)
            unconfirmedPoints = unconfirmedPoints - gameId
        } catch (error: ApiFailure) {
            if (error.status in 400..499) {
                unconfirmedPoints = unconfirmedPoints - gameId
                if (error.status == 409 || error.code == "NOT_GAME_ORGANIZER") requestCompetitionRefresh()
            }
            throw error
        } finally {
            savedCompetition.savingPoint = false
        }
    }

    fun correctCompetitionGame(displayed: CompetitionGame, direction: CorrectionDirection) {
        val game = competitionGame ?: return
        val history = displayed.history ?: return
        val target = correctionTarget(displayed, direction) ?: return
        if (game.id != displayed.id || game.history?.version != history.version || game.modeVersion != displayed.modeVersion ||
            pendingCorrection != null || canRetryPoint) return
        sendCorrection(game.id, CorrectionAction(direction, UUID.randomUUID().toString(), history.version, target, game.modeVersion))
    }

    fun retryCompetitionCorrection() {
        val game = competitionGame ?: return
        val action = pendingCorrection ?: return
        sendCorrection(game.id, action)
    }

    private fun sendCorrection(gameId: String, action: CorrectionAction) = requests.run(
        fallback = UiText.Resource(R.string.error_correction_unconfirmed),
    ) {
        val current = competition ?: return@run
        val game = competitionGame ?: return@run
        if (game.id != gameId || !canCorrect(game)) return@run
        savedCompetition.savingCorrection = true
        savedCompetition.pendingCorrections += gameId to action
        try {
            val saved = session.authenticated { repository.correctGame(it, current.summary.id, gameId, action) }
            applyMutation(current.summary.id, saved)
            savedCompetition.rejectedCorrectionVersions -= gameId
            savedCompetition.pendingCorrections -= gameId
        } catch (error: ApiFailure) {
            if (error.status in 400..499 || error.requiresSignIn) {
                savedCompetition.pendingCorrections -= gameId
                if (error.code == "STALE_GAME_HISTORY" || error.code == "GAME_HISTORY_LOCKED") {
                    savedCompetition.rejectedCorrectionVersions += gameId to action.expectedSequence
                }
            }
            requestCompetitionRefresh()
            throw error
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            requestCompetitionRefresh()
            throw error
        } finally {
            savedCompetition.savingCorrection = false
        }
    }

    fun canRematch(game: CompetitionGame): Boolean = competition?.let { current ->
        val viewerId = session.account?.player?.id
        val eligible = viewerId != null && (
            game.scores.any { it.playerId == viewerId } ||
                current.summary.roster.any { it.id == viewerId && it.role == RosterRole.Operator }
            )
        current.summary.isOpen && game.creatorId == viewerId && eligible &&
            game.status == CompetitionGameStatus.Finished && game.winnerId != null &&
            current.games.none { it.rematchOfId == game.id }
    } == true

    private var rematchRequest: Pair<String, RematchAction>? = null

    fun rematchCompetitionGame() = requests.run {
        val current = competition ?: return@run
        val source = competitionGame ?: return@run
        if (!canRematch(source)) return@run
        val action = source.historyVersion?.let { version ->
            rematchRequest?.takeIf { it.first == source.id && it.second.version == version }?.second
                ?: RematchAction(UUID.randomUUID().toString(), version).also { rematchRequest = source.id to it }
        }
        val created = try {
            session.authenticated { repository.rematch(it, current.summary.id, source.id, action) }
        } catch (error: ApiFailure) {
            if (error.status == 409 || error.code == "NOT_GAME_ORGANIZER") requestCompetitionRefresh()
            throw error
        }
        rematchRequest = null
        gameStarted(current.summary.id, created)
        val initialHistory = created.historyVersion?.let { GameHistory(version = it, undo = null, redo = null) }
        applyMutation(current.summary.id, created, fallbackHistory = initialHistory)
        savedCompetition.selectGame(created.id, competition?.revision)
    }

    fun abandonCompetitionGame() = requests.run {
        val current = competition ?: return@run
        val game = competitionGame ?: return@run
        if (!current.summary.isOpen || game.status != CompetitionGameStatus.InProgress) return@run
        try {
            val saved = session.authenticated { repository.abandonGame(it, current.summary.id, game.id) }
            applyMutation(current.summary.id, saved, forceRefresh = saved.competitionRevision == null || saved.history == null)
            unconfirmedPoints = unconfirmedPoints - game.id
        } catch (error: ApiFailure) {
            if (error.status == 409) {
                requestCompetitionRefresh()
                unconfirmedPoints = unconfirmedPoints - game.id
            }
            throw error
        }
    }

    fun endCompetition() = requests.run {
        val id = competition?.summary?.id ?: return@run
        savedCompetition.applyEnd(session.authenticated { repository.endCompetition(it, id) })
        stopCompetitionRefresh()
    }
}
