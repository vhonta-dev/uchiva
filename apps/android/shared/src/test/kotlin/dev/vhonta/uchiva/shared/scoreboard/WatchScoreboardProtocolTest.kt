package dev.vhonta.uchiva.shared.scoreboard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WatchScoreboardProtocolTest {
    @Test
    fun courtsideScoringModeRoundTripsInWatchSnapshot() {
        val game = WatchGame(
            accountId = "11111111-1111-4111-8111-111111111111",
            competitionId = "22222222-2222-4222-8222-222222222222",
            gameId = "33333333-3333-4333-8333-333333333333",
        )
        val snapshot = WatchSnapshot(
            game = game,
            revision = 4L,
            players = listOf(
                WatchPlayer("44444444-4444-4444-8444-444444444444", "Charlie", 7, isGuest = true),
                WatchPlayer("55555555-5555-4555-8555-555555555555", "Dave", 5, isGuest = true),
            ),
            result = null,
            organizer = true,
            canScore = false,
            historyVersion = 12L,
            undo = null,
            redo = null,
            scoringMode = ScoringMode.Courtside,
            modeVersion = 1L,
            viewerRole = WatchViewerRole.Operator,
        )

        val decoded = WatchSnapshot.read(snapshot.json())
        assertEquals(4, WatchScoreboardProtocol.scoringVersion)
        assertEquals(ScoringMode.Courtside, decoded.scoringMode)
        assertTrue(decoded.isCourtside)
        assertTrue(decoded.isOperator)
        assertFalse(decoded.canScore)
    }
}
