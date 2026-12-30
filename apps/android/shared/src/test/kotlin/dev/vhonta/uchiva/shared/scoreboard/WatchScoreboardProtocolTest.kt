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
        assertEquals(5, WatchScoreboardProtocol.scoringVersion)
        assertEquals(ScoringMode.Courtside, decoded.scoringMode)
        assertTrue(decoded.isCourtside)
        assertTrue(decoded.isOperator)
        assertFalse(decoded.canScore)
    }

    @Test
    fun watchCompetitionSetupAndCreateGameRoundTrip() {
        val compId = "22222222-2222-4222-8222-222222222222"
        val oppId = "44444444-4444-4444-8444-444444444444"
        val accountId = "11111111-1111-4111-8111-111111111111"
        val actionId = "55555555-5555-4555-8555-555555555555"

        val setup = WatchCompetitionSetup(
            competitionId = compId,
            competitionName = "Saturday Party",
            defaultTarget = 21,
            viewerRole = WatchViewerRole.Player,
            lastOpponentId = oppId,
            opponents = listOf(
                WatchOpponentOption(oppId, "Liam", "player", wins = 3, inActiveGame = false, twoWatchEligible = true),
            ),
        )
        val decodedSetup = WatchCompetitionSetup.read(setup.json())
        assertEquals(setup, decodedSetup)
        assertEquals(1, decodedSetup.availableCount)
        assertEquals("LI", decodedSetup.opponents.first().initials)

        val create = WatchCreateGame(
            accountId = accountId,
            actionId = actionId,
            competitionId = compId,
            opponentId = oppId,
            target = 11,
            scoringMode = ScoringMode.TwoWatch,
        )
        assertEquals(create, WatchCreateGame.read(create.json()))
    }

    @Test
    fun watchCorrectionAndBridgeErrorRoundTripAndRemainBackwardCompatible() {
        val targetId = "44444444-4444-4444-8444-444444444444"
        val playerId = "55555555-5555-4555-8555-555555555555"
        val structured = WatchCorrection(
            targetId = targetId,
            label = "Point for Maya",
            playerId = playerId,
            kind = WatchCorrectionKind.AwardPoint,
            playerName = "Maya",
        )
        assertEquals(structured, WatchCorrection.read(structured.json()))

        val legacyJson = org.json.JSONObject()
            .put("targetId", targetId)
            .put("label", "Abandon game")
        val decodedLegacy = WatchCorrection.read(legacyJson)
        assertEquals(targetId, decodedLegacy.targetId)
        assertEquals("Abandon game", decodedLegacy.label)
        assertEquals(null, decodedLegacy.kind)
        assertEquals(null, decodedLegacy.playerName)

        val error = WatchBridgeError(
            status = "rejected",
            code = "INVALID_ROSTER",
            messageKey = "roster.min_competitors",
            params = mapOf("min" to "2"),
            legacyMessage = "Choose at least two competitors for the roster.",
        )
        val decodedError = WatchBridgeError.read(error.writeTo())
        assertEquals(error, decodedError)
    }
}
