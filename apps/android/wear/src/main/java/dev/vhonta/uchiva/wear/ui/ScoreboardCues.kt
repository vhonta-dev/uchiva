package dev.vhonta.uchiva.wear.ui

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import dev.vhonta.uchiva.shared.theme.UchivaTokens

@Composable
internal fun Modifier.scoreboardCues(activity: VoiceActivity?, switchHands: Boolean): Modifier {
    if (activity == null && !switchHands) return this
    val pulse = if (switchHands || activity == VoiceActivity.Recording) cuePulse() else null
    val description = listOfNotNull("Switch hands".takeIf { switchHands }, activity?.description)
        .joinToString(". ")
    return semantics {
        stateDescription = description
        liveRegion = LiveRegionMode.Polite
    }.drawWithContent {
        drawContent()
        val radius = size.minDimension / 2
        val voiceRadius = if (switchHands) radius - 7.dp.toPx() else radius
        when (activity) {
            VoiceActivity.Listening -> glow(Color(UchivaTokens.open), voiceRadius, 7.dp.toPx(), 0.48f)
            VoiceActivity.Recording -> glow(Color(UchivaTokens.live), voiceRadius, 12.dp.toPx(), pulse?.value ?: 1f)
            VoiceActivity.Waiting -> glow(Color(UchivaTokens.finished), voiceRadius, 5.dp.toPx(), 0.3f)
            VoiceActivity.Failed -> glow(Color(UchivaTokens.rose), voiceRadius, 11.dp.toPx(), 0.95f)
            VoiceActivity.Unconfirmed -> glow(Color(UchivaTokens.live), voiceRadius, 8.dp.toPx(), 0.76f)
            null -> Unit
        }
        if (switchHands) {
            glow(Color(UchivaTokens.headerText), radius, 6.dp.toPx(), pulse?.value ?: 1f)
        }
    }
}

@Composable
private fun cuePulse(): State<Float> = rememberInfiniteTransition(label = "Scoreboard cue").animateFloat(
    initialValue = 0.58f,
    targetValue = 1f,
    animationSpec = infiniteRepeatable(tween(durationMillis = 550), RepeatMode.Reverse),
    label = "Glow brightness",
)

private fun DrawScope.glow(color: Color, radius: Float, width: Float, alpha: Float) {
    if (radius <= width) return
    val edge = color.copy(alpha = alpha)
    drawCircle(
        brush = Brush.radialGradient(
            (1f - width / radius) to color.copy(alpha = 0f),
            (1f - width * 0.24f / radius) to edge,
            1f to edge,
            center = center,
            radius = radius,
        ),
        radius = radius,
    )
}
