package dev.vhonta.uchiva.shared.scoreboard

import java.io.File
import org.json.JSONArray
import org.junit.Assert.assertEquals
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
}
