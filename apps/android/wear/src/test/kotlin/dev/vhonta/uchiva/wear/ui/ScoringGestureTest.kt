package dev.vhonta.uchiva.wear.ui

import kotlin.math.tan
import org.junit.Assert.assertEquals
import org.junit.Test

class ScoringGestureTest {
    private val width = 200f

    // A straight gesture sampled every few milliseconds, as a touch screen would report it.
    private fun line(
        dx: Float,
        dy: Float = 0f,
        millis: Long = 150L,
        start: Long = 10_000L,
        pointers: Int = 1,
        touchMajorDp: Float = 8f,
    ): GestureTrace {
        val steps = 12
        val samples = List(steps + 1) { step ->
            val fraction = step.toFloat() / steps
            TouchSample(start + millis * step / steps, 100f + dx * fraction, 100f + dy * fraction)
        }
        return GestureTrace(samples, pointers, touchMajorDp)
    }

    private fun classify(trace: GestureTrace, gate: ScoringGate = ScoringGate()) =
        ScoringGesture.classify(trace, width, gate).outcome

    @Test
    fun tapsStayWithinTheTouchSlop() {
        assertEquals(GestureOutcome.Tap, classify(line(0f, millis = 80L)))
        assertEquals(GestureOutcome.Tap, classify(line(-8f, millis = 80L)))
        assertEquals(GestureOutcome.Ignored, classify(line(-9f, millis = 80L)))
    }

    @Test
    fun longPressIsNotATap() {
        assertEquals(GestureOutcome.Tap, classify(line(0f, millis = 349L)))
        assertEquals(GestureOutcome.Ignored, classify(line(0f, millis = 351L)))
        assertEquals(GestureOutcome.Hold, classify(line(0f, millis = 600L)))
        assertEquals(GestureOutcome.Hold, classify(line(0f, millis = 600L), ScoringGate(lastPointAtMillis = 9_900L)))
        assertEquals(GestureOutcome.Ignored, classify(line(12f, millis = 650L)))
        assertEquals(GestureOutcome.Ignored, classify(line(0f, millis = 650L, pointers = 2)))
        assertEquals(GestureOutcome.Ignored, classify(line(0f, millis = 650L), ScoringGate(ambient = true)))
    }

    @Test
    fun swipeNeedsTwentyEightPercentOfTheWidth() {
        assertEquals(GestureOutcome.Ignored, classify(line(-0.27f * width)))
        assertEquals(GestureOutcome.Swipe, classify(line(-0.29f * width)))
    }

    @Test
    fun fastFlingBelowTheDistanceLimitIsIgnored() {
        val fling = line(-0.2f * width, millis = 60L)
        assertEquals(true, -ScoringGesture.releaseVelocityX(fling.samples) >= 250f)
        assertEquals(GestureOutcome.Ignored, classify(fling))
    }

    @Test
    fun slowDragNeedsNearlyHalfTheWidth() {
        assertEquals(GestureOutcome.Ignored, classify(line(-0.35f * width, millis = 580L)))
        assertEquals(GestureOutcome.Swipe, classify(line(-0.46f * width, millis = 580L)))
        assertEquals(GestureOutcome.Ignored, classify(line(-0.6f * width, millis = 650L)))
    }

    @Test
    fun swipeStaysWithinThirtyDegreesOfHorizontal() {
        val dx = -0.4f * width
        fun angled(degrees: Double) = line(dx, dy = (-dx * tan(Math.toRadians(degrees))).toFloat())
        assertEquals(GestureOutcome.Swipe, classify(angled(29.0)))
        assertEquals(GestureOutcome.Ignored, classify(angled(31.0)))
    }

    @Test
    fun otherDirectionsScoreNothing() {
        assertEquals(GestureOutcome.Ignored, classify(line(0.4f * width)))
        assertEquals(GestureOutcome.Ignored, classify(line(0f, dy = -0.4f * width)))
        assertEquals(GestureOutcome.Ignored, classify(line(0f, dy = 0.4f * width)))
    }

    @Test
    fun multiFingerAndPalmTouchesScoreNothing() {
        assertEquals(GestureOutcome.Ignored, classify(line(0f, millis = 80L, pointers = 2)))
        assertEquals(GestureOutcome.Ignored, classify(line(-0.4f * width, pointers = 2)))
        assertEquals(GestureOutcome.Ignored, classify(line(0f, millis = 80L, touchMajorDp = 120f)))
    }

    @Test
    fun lockoutFollowsEachPoint() {
        val tap = line(0f, millis = 80L, start = 10_000L)
        assertEquals(GestureOutcome.Ignored, classify(tap, ScoringGate(lastPointAtMillis = 10_000L - 999L)))
        assertEquals(GestureOutcome.Tap, classify(tap, ScoringGate(lastPointAtMillis = 10_000L - 1_001L)))
    }

    @Test
    fun gesturesDuringPageSettlingOrAmbientScoreNothing() {
        assertEquals(GestureOutcome.Ignored, classify(line(0f, millis = 80L), ScoringGate(settling = true)))
        assertEquals(GestureOutcome.Ignored, classify(line(0f, millis = 80L), ScoringGate(ambient = true)))
        val cancelled = line(-0.4f * width).copy(released = false)
        assertEquals(GestureOutcome.Ignored, classify(cancelled))
    }

    @Test
    fun operatorModeClassifiesLeftRightTapsWithDeadzoneAndDisablesSwipe() {
        fun tapAt(x: Float, millis: Long = 80L) = GestureTrace(
            listOf(TouchSample(10_000L, x, 100f), TouchSample(10_000L + millis, x, 100f)),
        )
        assertEquals(
            GestureOutcome.TapLeft,
            ScoringGesture.classify(tapAt(40f), width, operatorMode = true).outcome,
        )
        assertEquals(
            GestureOutcome.TapRight,
            ScoringGesture.classify(tapAt(160f), width, operatorMode = true).outcome,
        )
        assertEquals(
            GestureOutcome.Ignored,
            ScoringGesture.classify(tapAt(100f), width, operatorMode = true).outcome,
        )
        assertEquals(
            GestureOutcome.Hold,
            ScoringGesture.classify(tapAt(100f, millis = 650L), width, operatorMode = true).outcome,
        )
        assertEquals(
            GestureOutcome.Ignored,
            ScoringGesture.classify(line(-0.4f * width), width, operatorMode = true).outcome,
        )
    }
}
