package dev.vhonta.uchiva.wear.ui

import kotlin.math.abs
import kotlin.math.hypot

// Estimates from the design. Tune them after the device trial with both owners.
internal object ScoringGestureThresholds {
    const val TAP_MAX_MILLIS = 350L
    const val UNDO_HOLD_MILLIS = 600L
    const val DEFAULT_TOUCH_SLOP_DP = 8f
    const val SWIPE_MIN_WIDTH_FRACTION = 0.28f
    const val SWIPE_FLING_FREE_WIDTH_FRACTION = 0.45f
    const val SWIPE_MIN_VELOCITY_DP_PER_SECOND = 250f
    const val SWIPE_MAX_MILLIS = 600L
    // Within 30° of horizontal.
    const val SWIPE_AXIS_RATIO = 1.7f
    // About 18 mm, the contact size of a palm or sleeve.
    const val PALM_TOUCH_MAJOR_DP = 113f
    const val LOCKOUT_MILLIS = 1_000L
    const val VELOCITY_WINDOW_MILLIS = 100L
    const val OPERATOR_LEFT_MAX_FRACTION = 0.45f
    const val OPERATOR_RIGHT_MIN_FRACTION = 0.55f
}

internal enum class GestureOutcome { Tap, TapLeft, TapRight, Swipe, Hold, Ignored }

internal data class GestureResult(val outcome: GestureOutcome, val reason: String)

internal data class TouchSample(val timeMillis: Long, val xDp: Float, val yDp: Float)

/** One pointer gesture on the scoring surface, from the first down to the release, in dp. */
internal data class GestureTrace(
    val samples: List<TouchSample>,
    val maxPointers: Int = 1,
    val maxTouchMajorDp: Float = 0f,
    // False when the gesture was cancelled, or the pager or system claimed it.
    val released: Boolean = true,
)

/** Conditions outside the trace that stop a gesture from scoring. */
internal data class ScoringGate(
    val lastPointAtMillis: Long? = null,
    val settling: Boolean = false,
    val ambient: Boolean = false,
)

internal object ScoringGesture {
    fun classify(
        trace: GestureTrace,
        widthDp: Float,
        gate: ScoringGate = ScoringGate(),
        touchSlopDp: Float = ScoringGestureThresholds.DEFAULT_TOUCH_SLOP_DP,
        operatorMode: Boolean = false,
    ): GestureResult {
        val thresholds = ScoringGestureThresholds
        val down = trace.samples.firstOrNull() ?: return ignored("empty")
        val up = trace.samples.last()
        when {
            gate.ambient -> return ignored("ambient")
            gate.settling -> return ignored("settling")
            !trace.released -> return ignored("cancelled")
            trace.maxPointers > 1 -> return ignored("multi_pointer")
            trace.maxTouchMajorDp > thresholds.PALM_TOUCH_MAJOR_DP -> return ignored("palm")
        }

        val duration = up.timeMillis - down.timeMillis
        val travel = trace.samples.maxOf { hypot(it.xDp - down.xDp, it.yDp - down.yDp) }
        if (travel <= touchSlopDp && duration >= thresholds.UNDO_HOLD_MILLIS) {
            return GestureResult(GestureOutcome.Hold, "hold")
        }
        if (gate.lastPointAtMillis?.let { down.timeMillis - it < thresholds.LOCKOUT_MILLIS } == true) {
            return ignored("lockout")
        }
        if (travel <= touchSlopDp) {
            if (duration > thresholds.TAP_MAX_MILLIS) return ignored("long_press")
            if (!operatorMode) return GestureResult(GestureOutcome.Tap, "tap")
            if (widthDp <= 0f) return ignored("invalid_width")
            val xFraction = down.xDp / widthDp
            return when {
                xFraction < thresholds.OPERATOR_LEFT_MAX_FRACTION -> GestureResult(GestureOutcome.TapLeft, "tap_left")
                xFraction > thresholds.OPERATOR_RIGHT_MIN_FRACTION -> GestureResult(GestureOutcome.TapRight, "tap_right")
                else -> ignored("center_seam")
            }
        }
        if (operatorMode) return ignored("operator_swipe_disabled")

        val dx = up.xDp - down.xDp
        val dy = up.yDp - down.yDp
        return when {
            abs(dx) < thresholds.SWIPE_AXIS_RATIO * abs(dy) -> ignored("not_horizontal")
            dx > 0 -> ignored("left_to_right")
            duration > thresholds.SWIPE_MAX_MILLIS -> ignored("slow")
            -dx < thresholds.SWIPE_MIN_WIDTH_FRACTION * widthDp -> ignored("short")
            -dx < thresholds.SWIPE_FLING_FREE_WIDTH_FRACTION * widthDp &&
                -releaseVelocityX(trace.samples) < thresholds.SWIPE_MIN_VELOCITY_DP_PER_SECOND -> ignored("drag")
            else -> GestureResult(GestureOutcome.Swipe, "swipe")
        }
    }

    /** Horizontal velocity over the last 100 ms before the release, in dp per second. */
    fun releaseVelocityX(samples: List<TouchSample>): Float {
        val up = samples.lastOrNull() ?: return 0f
        val window = samples.filter { up.timeMillis - it.timeMillis <= ScoringGestureThresholds.VELOCITY_WINDOW_MILLIS }
        val from = window.firstOrNull { it.timeMillis < up.timeMillis }
            ?: samples.lastOrNull { it.timeMillis < up.timeMillis }
            ?: return 0f
        return (up.xDp - from.xDp) * 1_000f / (up.timeMillis - from.timeMillis)
    }

    private fun ignored(reason: String) = GestureResult(GestureOutcome.Ignored, reason)
}
