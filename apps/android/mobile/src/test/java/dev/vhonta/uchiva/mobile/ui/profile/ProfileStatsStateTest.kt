package dev.vhonta.uchiva.mobile.ui.profile

import dev.vhonta.uchiva.mobile.data.stats.ProfileStatsSummary
import dev.vhonta.uchiva.mobile.data.stats.ProfileStreak
import dev.vhonta.uchiva.mobile.data.stats.parseProfileStatsSummary
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ProfileStatsStateTest {
    @Test
    fun parsesSummaryWithStreakAndForm() {
        val summary = parseProfileStatsSummary(
            JSONObject(
                """
                {
                  "wins": 14,
                  "losses": 6,
                  "totalGames": 20,
                  "winRate": 0.7,
                  "currentStreak": { "outcome": "win", "count": 3 },
                  "recentForm": ["W", "W", "L", "W", "W"]
                }
                """.trimIndent(),
            ),
        )
        assertEquals(14, summary.wins)
        assertEquals(6, summary.losses)
        assertEquals(20, summary.totalGames)
        assertEquals(0.7, summary.winRate!!, 0.0001)
        assertEquals(ProfileStreak(won = true, count = 3), summary.currentStreak)
        assertEquals(listOf(true, true, false, true, true), summary.recentForm)
    }

    @Test
    fun parsesEmptyZeroGameSummaryWithNullRateAndStreak() {
        val summary = parseProfileStatsSummary(
            JSONObject(
                """
                {
                  "wins": 0,
                  "losses": 0,
                  "totalGames": 0,
                  "winRate": null,
                  "currentStreak": null,
                  "recentForm": []
                }
                """.trimIndent(),
            ),
        )
        assertEquals(0, summary.wins)
        assertEquals(0, summary.losses)
        assertEquals(0, summary.totalGames)
        assertNull(summary.winRate)
        assertNull(summary.currentStreak)
        assertEquals(emptyList<Boolean>(), summary.recentForm)
    }

    @Test
    fun ignoresStaleResponseAfterViewerSwitch() = runBlocking {
        var viewer = "viewer-a"
        var version = 1
        val firstGate = CompletableDeferred<ProfileStatsSummary>()
        val secondSummary = ProfileStatsSummary(
            wins = 2,
            losses = 1,
            totalGames = 3,
            winRate = 2.0 / 3.0,
            currentStreak = ProfileStreak(won = false, count = 1),
            recentForm = listOf(false, true, true),
        )
        val state = ProfileStatsState(
            scope = this,
            accountId = { viewer },
            sessionVersion = { version },
            fetchSummary = {
                if (viewer == "viewer-a") firstGate.await() else secondSummary
            },
            onSessionError = {},
        )

        state.refresh()
        viewer = "viewer-b"
        version = 2
        state.refresh()
        firstGate.complete(
            ProfileStatsSummary(
                wins = 99,
                losses = 0,
                totalGames = 99,
                winRate = 1.0,
                currentStreak = ProfileStreak(won = true, count = 99),
                recentForm = listOf(true),
            ),
        )
        // Wait briefly for coroutine on this scope to settle.
        kotlinx.coroutines.yield()
        assertEquals(secondSummary, state.summary)
    }
}
