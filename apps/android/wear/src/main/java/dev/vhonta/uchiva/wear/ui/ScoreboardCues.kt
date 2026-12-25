package dev.vhonta.uchiva.wear.ui

import android.provider.Settings
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import dev.vhonta.uchiva.shared.theme.UchivaTokens

private val rose = Color(UchivaTokens.rose)
private val cranberry = Color(UchivaTokens.Dark.action)
private val ice = Color(UchivaTokens.headerText)

@Composable
internal fun Modifier.scoreboardCues(switchHands: Boolean, sequence: Int): Modifier {
    if (!switchHands) return this
    val context = LocalContext.current
    val progress = remember { Animatable(1f) }
    LaunchedEffect(sequence) {
        val scale = Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
        if (scale > 0f) {
            progress.snapTo(0f)
            progress.animateTo(1f, tween(820, easing = LinearOutSlowInEasing))
        } else {
            progress.snapTo(1f)
        }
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

/**
 * Championship Shimmer & Rim Sweep: a single luminous cranberry→rose→ice perimeter light
 * sweeping once around the round watch bezel on a confirmed wearer victory.
 */
@Composable
internal fun Modifier.victoryCue(visible: Boolean): Modifier {
    if (!visible) return this
    val context = LocalContext.current
    val progress = remember { Animatable(1f) }
    LaunchedEffect(Unit) {
        val scale = Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
        if (scale > 0f) {
            progress.snapTo(0f)
            progress.animateTo(1f, tween(1_150, easing = FastOutSlowInEasing))
        } else {
            progress.snapTo(1f)
        }
    }
    return drawWithContent {
        drawContent()
        val radius = size.minDimension / 2 - 3.dp.toPx()
        val phase = progress.value
        drawCircle(cranberry.copy(alpha = 0.6f), radius, style = Stroke(1.5.dp.toPx()))
        if (phase < 1f) {
            val fade = if (phase < 0.78f) 1f else (1f - phase) / 0.22f
            val sweep = Brush.sweepGradient(
                0f to Color.Transparent,
                0.55f to Color.Transparent,
                0.76f to cranberry.copy(alpha = 0.85f * fade),
                0.90f to ice.copy(alpha = 0.95f * fade),
                1f to Color.Transparent,
                center = center,
            )
            rotate(phase * 360f - 90f) {
                drawCircle(sweep, radius - 1.dp.toPx(), style = Stroke(6.dp.toPx()))
                drawCircle(sweep, radius, style = Stroke(2.5.dp.toPx()))
            }
        }
    }
}
