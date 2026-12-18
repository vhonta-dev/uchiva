package dev.vhonta.uchiva.wear.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import dev.vhonta.uchiva.shared.theme.UchivaTokens
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

private val rose = Color(UchivaTokens.rose)
private val ice = Color(UchivaTokens.headerText)

@Composable
internal fun Modifier.scoreboardCues(switchHands: Boolean, sequence: Int): Modifier {
    if (!switchHands) return this
    val progress = remember { Animatable(1f) }
    LaunchedEffect(sequence) {
        progress.snapTo(0f)
        progress.animateTo(1f, tween(820, easing = LinearOutSlowInEasing))
    }
    return semantics {
        stateDescription = "Switch hands"
        liveRegion = LiveRegionMode.Polite
    }.drawWithContent {
        drawContent()
        val radius = size.minDimension / 2 - 3.dp.toPx()
        drawCircle(rose.copy(alpha = 0.72f), radius, style = Stroke(1.5.dp.toPx()))
        val phase = progress.value
        if (phase < 1f) {
            val sweep = Brush.sweepGradient(
                0f to Color.Transparent,
                0.52f to Color.Transparent,
                0.76f to rose.copy(alpha = 0.4f),
                0.93f to ice,
                1f to Color.Transparent,
                center = center,
            )
            rotate(phase * 360f - 90f) {
                drawCircle(sweep, radius - 1.dp.toPx(), style = Stroke(7.dp.toPx()))
                drawCircle(sweep, radius, style = Stroke(3.dp.toPx()))
            }
        }
    }
}

/** A single short radial burst around the result, drawn behind the score and controls. */
@Composable
internal fun Modifier.victoryCue(visible: Boolean): Modifier {
    if (!visible) return this
    val progress = remember { Animatable(1f) }
    LaunchedEffect(Unit) {
        progress.snapTo(0f)
        progress.animateTo(1f, tween(1_100, easing = LinearOutSlowInEasing))
    }
    return drawWithContent {
        val phase = progress.value
        if (phase < 1f) {
            val radius = size.minDimension * (0.25f + 0.21f * phase)
            val alpha = (1f - phase) * 0.7f
            drawCircle(rose.copy(alpha = alpha * 0.7f), radius, style = Stroke(1.5.dp.toPx()))
            repeat(12) { index ->
                val angle = (index * 30 + 15) * PI / 180
                val direction = Offset(cos(angle).toFloat(), sin(angle).toFloat())
                val start = center + direction * radius
                val end = center + direction * (radius + 7.dp.toPx() * (1f - phase))
                drawLine(
                    color = (if (index % 3 == 0) ice else rose).copy(alpha = alpha),
                    start = start, end = end, strokeWidth = 2.dp.toPx(), cap = StrokeCap.Round,
                )
            }
        }
        drawContent()
    }
}
