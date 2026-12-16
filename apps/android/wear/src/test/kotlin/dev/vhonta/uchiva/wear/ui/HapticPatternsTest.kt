package dev.vhonta.uchiva.wear.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class HapticPatternsTest {
    private fun shape(pattern: HapticPattern) = pattern.pulses to pattern.durationMillis

    @Test
    fun everyPatternDiffersByCountAndLength() {
        for (amplitudeControl in listOf(true, false)) {
            val patterns = listOf(
                HapticPatterns.wearerPoint(amplitudeControl),
                HapticPatterns.opponentPoint(amplitudeControl),
                HapticPatterns.rollback(amplitudeControl),
                HapticPatterns.switchHands(amplitudeControl),
            )
            assertEquals(listOf(1, 2, 6, 3), patterns.map { it.pulses.size })
            assertEquals(patterns.size, patterns.map(::shape).toSet().size)
            // Nothing else is longer than 40 ms, so the switch-hands pulses cannot be mistaken for a point.
            assertTrue(HapticPatterns.switchHands(amplitudeControl).pulses.all { it == 400L })
            assertTrue(patterns.take(3).all { pattern -> pattern.pulses.all { it <= 40L } })
        }
    }

    @Test
    fun amplitudeFollowsTheDevice() {
        assertEquals(listOf(200), HapticPatterns.wearerPoint(true).amplitudes.filter { it != 0 })
        assertEquals(listOf(-1), HapticPatterns.wearerPoint(false).amplitudes.filter { it != 0 })
        assertEquals(HapticUsage.Touch, HapticPatterns.opponentPoint(true).usage)
        assertEquals(HapticUsage.Alarm, HapticPatterns.rollback(true).usage)
        assertEquals(HapticUsage.Alarm, HapticPatterns.switchHands(true).usage)
    }

    @Test
    fun switchHandsStartsAfterThePointHaptic() {
        val combined = HapticPatterns.pointThenSwitchHands(ScoringSide.Opponent, amplitudeControl = true)
        val point = HapticPatterns.opponentPoint(true)
        val switchHands = HapticPatterns.switchHands(true)
        assertEquals(point.pulses + switchHands.pulses, combined.pulses)
        assertEquals(
            point.durationMillis + HapticPatterns.SWITCH_HANDS_DELAY_MILLIS + switchHands.durationMillis,
            combined.durationMillis,
        )
        assertEquals(HapticUsage.Alarm, combined.usage)
        assertNotEquals(shape(combined), shape(switchHands))
    }
}
