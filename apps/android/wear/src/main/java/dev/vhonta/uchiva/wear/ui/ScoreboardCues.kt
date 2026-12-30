package dev.vhonta.uchiva.wear.ui

import android.provider.Settings
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.Text
import dev.vhonta.uchiva.shared.theme.UchivaTokens
import dev.vhonta.uchiva.wear.R
import dev.vhonta.uchiva.wear.ui.theme.WatchPlusJakartaSans
import kotlin.math.sin

private val rose = Color(UchivaTokens.rose)
private val cranberry = Color(UchivaTokens.Dark.action)
private val ice = Color(UchivaTokens.Dark.text)
private val darkCanvas = Color(0xFF060A14)

/**
 * Center floating switch-hands cue: pulses a soft inner rose glow and crisp centered pill
 * without colliding with the outer DualArcBezelGauge progress arcs.
 */
@Composable
internal fun SwitchHandsBanner(visible: Boolean, sequence: Int) {
    if (!visible) return
    val context = LocalContext.current
    val progress = remember { Animatable(1f) }
    LaunchedEffect(sequence) {
        val scale = Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
        if (scale > 0f) {
            progress.snapTo(0f)
            progress.animateTo(1f, tween(1_450, easing = FastOutSlowInEasing))
        } else {
            progress.snapTo(1f)
        }
    }

    val p = progress.value
    if (p >= 1f) return

    val alpha = when {
        p < 0.20f -> p / 0.20f
        p > 0.72f -> ((1f - p) / 0.28f).coerceIn(0f, 1f)
        else -> 1f
    }
    val scale = when {
        p < 0.22f -> 0.84f + 0.20f * sin((p / 0.22f) * (Math.PI / 2.0)).toFloat()
        p < 0.38f -> 1.04f - 0.04f * ((p - 0.22f) / 0.16f)
        else -> 1f
    }

    val switchHandsDesc = stringResource(R.string.a11y_switch_hands)
    Box(
        Modifier
            .fillMaxSize()
            .semantics {
                stateDescription = switchHandsDesc
                liveRegion = LiveRegionMode.Polite
            }
            .drawBehind {
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(rose.copy(alpha = 0.28f * alpha), Color.Transparent),
                        center = center,
                        radius = size.minDimension * 0.52f,
                    ),
                )
            },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            Modifier
                .graphicsLayer {
                    scaleX = scale
                    scaleY = scale
                    this.alpha = alpha
                }
                .background(darkCanvas.copy(alpha = 0.92f), CircleShape)
                .border(1.75.dp, rose.copy(alpha = 0.9f), CircleShape)
                .padding(horizontal = 14.dp, vertical = 7.dp),
        ) {
            Text(
                stringResource(R.string.pill_switch_hands),
                color = ice,
                fontFamily = WatchPlusJakartaSans,
                fontWeight = FontWeight.Bold,
                fontSize = 13.sp,
                maxLines = 1,
            )
        }
    }
}

/**
 * Concept 1: Radiant Aura Pulse + Inset Circular Halo.
 * Blooms from behind the winning score (clearly visible inside raised watch bezels) and settles
 * into a steady warm rose victory glow rather than cutting off abruptly.
 */
@Composable
internal fun Modifier.victoryAura(confirmedWin: Boolean, animate: Boolean): Modifier {
    if (!confirmedWin) return this
    val context = LocalContext.current
    val progress = remember { Animatable(if (animate) 0f else 1f) }
    LaunchedEffect(animate) {
        if (!animate) {
            progress.snapTo(1f)
            return@LaunchedEffect
        }
        val scale = Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
        if (scale > 0f) {
            progress.snapTo(0f)
            progress.animateTo(1f, tween(1_600, easing = FastOutSlowInEasing))
        } else {
            progress.snapTo(1f)
        }
    }
    return drawBehind {
        val p = progress.value
        val auraAlpha = if (p < 0.28f) {
            (p / 0.28f) * 0.88f
        } else {
            0.88f - ((p - 0.28f) / 0.72f) * 0.44f
        }
        val auraScale = if (p < 0.28f) {
            0.48f + 0.58f * (p / 0.28f)
        } else {
            1.06f - 0.06f * ((p - 0.28f) / 0.72f)
        }
        val rimAlpha = if (p < 0.35f) {
            (p / 0.35f) * 0.95f
        } else {
            0.95f - ((p - 0.35f) / 0.65f) * 0.30f
        }
        val rimScale = if (p < 0.35f) 0.90f + 0.10f * (p / 0.35f) else 1f

        val auraCenter = Offset(center.x, size.height * 0.43f)
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(
                    rose.copy(alpha = 0.74f * auraAlpha),
                    cranberry.copy(alpha = 0.38f * auraAlpha),
                    Color.Transparent,
                ),
                center = auraCenter,
                radius = (size.minDimension * 0.56f * auraScale).coerceAtLeast(1f),
            ),
            center = auraCenter,
            radius = size.minDimension * 0.62f,
        )

        // Inset 8dp so the luminous halo stays cleanly inside physical Galaxy Watch bezels
        val haloRadius = (size.minDimension / 2f - 8.dp.toPx()) * rimScale
        if (haloRadius > 0f) {
            drawCircle(
                color = rose.copy(alpha = 0.30f * rimAlpha),
                radius = haloRadius,
                style = Stroke(width = 8.dp.toPx()),
            )
            drawCircle(
                color = rose.copy(alpha = rimAlpha),
                radius = haloRadius,
                style = Stroke(width = 3.dp.toPx()),
            )
        }
    }
}
