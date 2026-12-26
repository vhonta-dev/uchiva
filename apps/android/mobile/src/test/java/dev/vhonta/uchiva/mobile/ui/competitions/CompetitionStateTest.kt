package dev.vhonta.uchiva.mobile.ui.competitions

import dev.vhonta.uchiva.mobile.data.competitions.Competition
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGame
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGameStatus
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionSummary
import dev.vhonta.uchiva.mobile.data.competitions.PointAction
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CompetitionStateTest {
    @Test
    fun snapshotRemovesAnUnavailableGameAtTheSameRevision() {
        val date = "2026-12-26T14:00:00Z"
        val game = CompetitionGame(
            id = "selected", creatorId = "organizer", target = 11,
            status = CompetitionGameStatus.InProgress, tied = false, winnerId = null,
            scores = emptyList(), createdAt = date, endedAt = null, rematchOfId = null,
            createdRevision = null, historyVersion = 2L, history = null,
        )
        val otherGame = game.copy(id = "other")
        val competition = Competition(
            CompetitionSummary("competition", "Club night", null, emptyList(), date, true),
            listOf(game, otherGame),
            revision = 5L,
        )
        val state = CompetitionState()
        state.open(competition)
        state.selectGame(game.id, competition.revision)
        state.pendingPoints = mapOf(game.id to PointAction("organizer", "pending"))

        state.applySnapshot(competition.copy(games = listOf(otherGame)), "organizer")

        assertNull(state.selectedGameId)
        assertEquals(listOf(otherGame), state.detail?.games)
        assertEquals(emptyMap<String, PointAction>(), state.pendingPoints)
    }
}
