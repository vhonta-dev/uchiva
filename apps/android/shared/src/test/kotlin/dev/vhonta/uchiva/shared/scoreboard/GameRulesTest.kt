package dev.vhonta.uchiva.shared.scoreboard

import java.io.File
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class GameRulesTest {
    private val cases by lazy {
        val path = requireNotNull(System.getProperty("uchiva.switchHandsFixture")) {
            "Run the test through Gradle so it can find deploy/fixtures/switch-hands.json."
        }
        val rows = JSONArray(File(path).readText())
        List(rows.length()) { rows.getJSONObject(it) }
    }

    @Test
    fun matchesTheSharedSwitchHandsTable() {
        assertTrue("The shared table is empty", cases.size >= 20)
        for (case in cases) {
            val first = case.getLong("first")
            val second = case.getLong("second")
            val target = case.getInt("target")
            val label = "$first–$second to $target"
            assertEquals(label, case.getString("outcome"), GameRules.outcome(first, second, target).wireValue)
            assertEquals(label, case.getBoolean("switchHands"), GameRules.switchHands(first, second, target))
            val firstServes = if (case.isNull("nextServerIsFirst")) null else case.getBoolean("nextServerIsFirst")
            assertEquals(label, firstServes, GameRules.nextServerIsFirst(first, second, target))
        }
    }

    @Test
    fun ruleIsSymmetric() {
        for (case in cases) {
            val first = case.getLong("first")
            val second = case.getLong("second")
            val target = case.getInt("target")
            assertEquals(GameRules.outcome(first, second, target), GameRules.outcome(second, first, target))
            assertEquals(GameRules.switchHands(first, second, target), GameRules.switchHands(second, first, target))
        }
    }

    @Test
    fun tracksServeTurnsAndMatchPoint() {
        assertEquals(ServeTurn(2, 2), GameRules.serveTurn(0, 0, 11))
        assertEquals(ServeTurn(2, 1), GameRules.serveTurn(1, 0, 11))
        assertEquals(ServeTurn(2, 2), GameRules.serveTurn(8, 6, 11))
        assertEquals(ServeTurn(1, 1), GameRules.serveTurn(10, 10, 11))
        assertNull(GameRules.serveTurn(11, 9, 11))
        assertEquals(ServeTurn(5, 3), GameRules.serveTurn(1, 1, 21))

        assertFalse(GameRules.isMatchPoint(9, 8, 11))
        assertTrue(GameRules.isMatchPoint(10, 9, 11))
        assertFalse(GameRules.isMatchPoint(10, 10, 11))
        assertTrue(GameRules.isMatchPoint(11, 10, 11))
        assertFalse(GameRules.isMatchPoint(12, 10, 11))
    }
}
