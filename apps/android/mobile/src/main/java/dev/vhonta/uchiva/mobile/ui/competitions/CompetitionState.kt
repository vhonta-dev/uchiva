package dev.vhonta.uchiva.mobile.ui.competitions

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.vhonta.uchiva.mobile.data.competitions.Competition
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGame
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGameStatus
import dev.vhonta.uchiva.mobile.data.competitions.CorrectionAction
import dev.vhonta.uchiva.mobile.data.competitions.GameHistory
import dev.vhonta.uchiva.mobile.data.competitions.PointAction

internal class CompetitionState {
    var detail by mutableStateOf<Competition?>(null)
        private set
    var selectedGameId by mutableStateOf<String?>(null)
        private set
    private var scoreboardRevision: Long? = null
    var pendingPoints by mutableStateOf<Map<String, PointAction>>(emptyMap())
    var savingPoint by mutableStateOf(false)
    var pendingCorrections by mutableStateOf<Map<String, CorrectionAction>>(emptyMap())
    var rejectedCorrectionVersions by mutableStateOf<Map<String, Long>>(emptyMap())
    var savingCorrection by mutableStateOf(false)

    fun open(saved: Competition) {
        detail = saved
        selectGame(null)
    }

    fun selectGame(id: String?, revision: Long? = null) {
        selectedGameId = id
        scoreboardRevision = revision
    }

    fun applySnapshot(saved: Competition, viewerId: String?) {
        val current = detail ?: return
        if (saved.summary.id == current.summary.id && saved.revision >= current.revision &&
            (current.summary.isOpen || !saved.summary.isOpen)) {
            val visibleIds = saved.games.mapTo(mutableSetOf()) { it.id }
            if (selectedGameId?.let { it !in visibleIds } == true) selectGame(null)
            pendingPoints = pendingPoints.filterKeys { it in visibleIds }
            pendingCorrections = pendingCorrections.filterKeys { it in visibleIds }
            rejectedCorrectionVersions = rejectedCorrectionVersions.filterKeys { it in visibleIds }
            followGameNavigation(saved, viewerId)
            if (!saved.summary.isOpen) {
                detail = saved
                return
            }
            val games = saved.games.associateByTo(linkedMapOf()) { it.id }
            for (known in current.games) {
                val incoming = games[known.id]
                if (incoming != null && !incoming.covers(known)) games[known.id] = known
            }
            detail = saved.copy(games = games.values.toList())
        }
    }

    private fun followGameNavigation(saved: Competition, viewerId: String?) {
        val sourceId = selectedGameId ?: return
        val baseline = scoreboardRevision
        if (baseline == null) {
            scoreboardRevision = saved.revision
            return
        }
        val source = saved.games.find { it.id == sourceId } ?: return
        if (source.creatorId != viewerId && source.scores.none { it.playerId == viewerId }) return
        val rematch = saved.games
            .filter { it.rematchOfId == sourceId && (it.createdRevision ?: 0) in (baseline + 1)..saved.revision }
            .maxByOrNull { it.createdRevision ?: 0 }
        if (rematch != null) {
            selectGame(rematch.id, saved.revision)
        } else if (source.dismissalRevision?.let { it > baseline && it <= saved.revision } == true) {
            selectGame(null)
        }
    }

    fun applyEnd(saved: Competition) {
        val current = detail ?: return
        if (saved.summary.id == current.summary.id && current.summary.isOpen && !saved.summary.isOpen) {
            detail = saved.copy(revision = maxOf(saved.revision, current.revision))
        }
    }

    fun applyGame(competitionId: String, saved: CompetitionGame, fallbackHistory: GameHistory? = null) {
        val current = detail ?: return
        if (current.summary.id != competitionId || !current.summary.isOpen) return
        val known = current.games.find { it.id == saved.id }
        val resolvedHistory = saved.history
            ?: fallbackHistory
            ?: known?.history?.takeIf {
                saved.historyVersion == it.version &&
                    saved.modeVersion == known.modeVersion &&
                    saved.creatorId == known.creatorId
            }
        val merged = saved.copy(history = resolvedHistory)
        if (known != null && !merged.covers(known)) return
        val games = if (known != null) {
            current.games.map { if (it.id == merged.id) merged else it }
        } else {
            current.games + merged
        }
        val nextRevision = saved.competitionRevision?.let { maxOf(current.revision, it) } ?: current.revision
        detail = current.copy(games = games, revision = nextRevision)
    }

    fun clear() {
        detail = null
        selectGame(null)
        pendingPoints = emptyMap()
        pendingCorrections = emptyMap()
        rejectedCorrectionVersions = emptyMap()
    }
}

private fun CompetitionGame.covers(previous: CompetitionGame): Boolean {
    if ((modeVersion ?: 0L) < (previous.modeVersion ?: 0L)) return false
    if (historyVersion != null || previous.historyVersion != null) {
        return (historyVersion ?: -1L) >= (previous.historyVersion ?: -1L)
    }
    return previous.status == CompetitionGameStatus.InProgress &&
        previous.scores.all { saved ->
            (scores.find { it.playerId == saved.playerId }?.points ?: -1) >= saved.points
        }
}
