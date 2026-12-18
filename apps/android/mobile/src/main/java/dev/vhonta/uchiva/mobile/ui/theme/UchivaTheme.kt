package dev.vhonta.uchiva.mobile.ui.theme

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Text
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGameStatus
import dev.vhonta.uchiva.shared.theme.UchivaTokens

private val colors = lightColorScheme(
    primary = Color(UchivaTokens.action),
    onPrimary = Color(UchivaTokens.actionText),
    background = Color(UchivaTokens.panel),
    onBackground = Color(UchivaTokens.text),
    surface = Color(UchivaTokens.card),
    onSurface = Color(UchivaTokens.text),
    onSurfaceVariant = Color(UchivaTokens.mutedText),
    surfaceVariant = Color(UchivaTokens.secondary),
    surfaceContainerLow = Color(UchivaTokens.card),
    surfaceContainerHighest = Color(UchivaTokens.card),
    secondary = Color(UchivaTokens.mutedText),
    onSecondary = Color(UchivaTokens.card),
    secondaryContainer = Color(UchivaTokens.secondary),
    onSecondaryContainer = Color(UchivaTokens.text),
    error = Color(UchivaTokens.danger),
    onError = Color(UchivaTokens.card),
    errorContainer = Color(UchivaTokens.abandoned),
    onErrorContainer = Color(UchivaTokens.abandonedText),
    outline = Color(UchivaTokens.controlBorder),
    outlineVariant = Color(UchivaTokens.border),
)

private val baseTypography = Typography()

@Composable
internal fun UchivaTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = colors,
        typography = baseTypography.copy(
            bodyLarge = baseTypography.bodyLarge.copy(fontSize = UchivaTokens.typeBody.sp),
        ),
        shapes = Shapes(
            small = RoundedCornerShape(UchivaTokens.radiusControl.dp),
            medium = RoundedCornerShape(UchivaTokens.radiusCard.dp),
        ),
        content = content,
    )
}

internal enum class UchivaStatus(val label: String, val background: Long, val foreground: Long) {
    Open("Open", UchivaTokens.open, UchivaTokens.openText),
    Ended("Ended", UchivaTokens.ended, UchivaTokens.endedText),
    Live("Live", UchivaTokens.live, UchivaTokens.liveText),
    Finished("Finished", UchivaTokens.finished, UchivaTokens.finishedText),
    Abandoned("Abandoned", UchivaTokens.abandoned, UchivaTokens.abandonedText),
}

internal val CompetitionGameStatus.badge: UchivaStatus
    get() = when (this) {
        CompetitionGameStatus.InProgress -> UchivaStatus.Live
        CompetitionGameStatus.Finished -> UchivaStatus.Finished
        CompetitionGameStatus.Abandoned -> UchivaStatus.Abandoned
    }

@Composable
internal fun StatusBadge(status: UchivaStatus, modifier: Modifier = Modifier, label: String = status.label) {
    Text(
        label,
        modifier = modifier.background(Color(status.background), CircleShape)
            .padding(horizontal = 10.dp, vertical = 4.dp),
        color = Color(status.foreground),
        style = MaterialTheme.typography.labelLarge,
        fontWeight = FontWeight.Bold,
    )
}

internal fun playerTint(name: String): Color {
    val palette = UchivaTokens.playerTints
    val hash = name.fold(0u) { value, char -> value * 31u + char.code.toUInt() }
    return Color(palette[(hash % palette.size.toUInt()).toInt()])
}
