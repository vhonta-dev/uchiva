package dev.vhonta.uchiva.wear.ui

import dev.vhonta.uchiva.wear.BuildConfig

import android.util.Log
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.systemGestureExclusion
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerEvent
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.pointerInput
import kotlin.math.abs
import org.json.JSONObject

/**
 * One scoring surface over the whole first page. A tap scores for the wearer and a right-to-left swipe for the opponent.
 * The surface reads events before the pager, and consumes them only once a right-to-left swipe is clear,
 * so vertical drags still move the pager and score nothing.
 */
@Composable
internal fun Modifier.scoringSurface(
    enabled: Boolean,
    operatorMode: Boolean = false,
    gate: () -> ScoringGate,
    pagerMoved: () -> Boolean,
    onGesture: (GestureOutcome) -> Unit,
): Modifier {
    val currentOperatorMode by rememberUpdatedState(operatorMode)
    val currentGate by rememberUpdatedState(gate)
    val currentPagerMoved by rememberUpdatedState(pagerMoved)
    val currentOnGesture by rememberUpdatedState(onGesture)
    if (!enabled) return this
    return systemGestureExclusion().pointerInput(Unit) {
        // Read the latest callbacks on each gesture without restarting the pointer handler.
        detectScoring({ currentOperatorMode }, { currentGate() }, { currentPagerMoved() }) { currentOnGesture(it) }
    }
}

private suspend fun PointerInputScope.detectScoring(
    operatorMode: () -> Boolean,
    gate: () -> ScoringGate,
    pagerMoved: () -> Boolean,
    onGesture: (GestureOutcome) -> Unit,
) {
    val touchSlopDp = viewConfiguration.touchSlop / density
    awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        val started = gate()
        val isOperator = operatorMode()
        val widthDp = size.width / density
        val samples = mutableListOf(TouchSample(down.uptimeMillis, down.position.x / density, down.position.y / density))
        var pointers = 1
        var touchMajor = currentEvent.touchMajorDp(density)
        var released = false
        var claimed = false
        while (true) {
            val event = awaitPointerEvent(PointerEventPass.Initial)
            pointers = maxOf(pointers, event.changes.count { it.pressed })
            touchMajor = maxOf(touchMajor, event.touchMajorDp(density))
            val change = event.changes.firstOrNull { it.id == down.id } ?: break
            samples += TouchSample(change.uptimeMillis, change.position.x / density, change.position.y / density)
            val dx = (change.position.x - down.position.x) / density
            val dy = (change.position.y - down.position.y) / density
            if (!isOperator && !claimed && -dx > touchSlopDp && abs(dx) >= ScoringGestureThresholds.SWIPE_AXIS_RATIO * abs(dy)) {
                claimed = true
            }
            if (claimed) change.consume()
            if (!change.pressed) {
                released = true
                break
            }
        }
        val ending = gate()
        val trace = GestureTrace(samples, pointers, touchMajor, released && !pagerMoved() && !ending.ambient && !ending.settling)
        val result = ScoringGesture.classify(trace, widthDp, started, touchSlopDp, operatorMode = isOperator)
        if (BuildConfig.DEBUG) logGesture(result, trace, widthDp)
        if (result.outcome != GestureOutcome.Ignored) onGesture(result.outcome)
    }
}

private fun PointerEvent.touchMajorDp(density: Float): Float {
    val motion = motionEvent ?: return 0f
    return (0 until motion.pointerCount).maxOfOrNull { motion.getTouchMajor(it) / density } ?: 0f
}

// Log measurements for the device trial, without the gesture's path over time.
private fun logGesture(result: GestureResult, trace: GestureTrace, widthDp: Float) {
    val down = trace.samples.first()
    val up = trace.samples.last()
    val event = JSONObject()
        .put("outcome", result.outcome.name)
        .put("reason", result.reason)
        .put("durationMs", up.timeMillis - down.timeMillis)
        .put("dxDp", (up.xDp - down.xDp).toDouble())
        .put("dyDp", (up.yDp - down.yDp).toDouble())
        .put("widthDp", widthDp.toDouble())
        .put("velocityDpS", ScoringGesture.releaseVelocityX(trace.samples).toDouble())
        .put("pointers", trace.maxPointers)
        .put("touchMajorDp", trace.maxTouchMajorDp.toDouble())
    Log.i("UchivaGesture", event.toString())
}
