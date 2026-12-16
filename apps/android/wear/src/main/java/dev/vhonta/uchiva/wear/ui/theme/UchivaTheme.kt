package dev.vhonta.uchiva.wear.ui.theme

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.ColorScheme
import androidx.wear.compose.material3.LocalContentColor
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Shapes
import androidx.wear.compose.material3.Typography
import dev.vhonta.uchiva.shared.theme.UchivaTokens

private val colors = ColorScheme(
    primary = Color(UchivaTokens.action),
    onPrimary = Color(UchivaTokens.actionText),
    background = Color(UchivaTokens.header),
    onBackground = Color(UchivaTokens.headerText),
    surfaceContainerLow = Color(UchivaTokens.panel),
    surfaceContainer = Color(UchivaTokens.secondary),
    surfaceContainerHigh = Color(UchivaTokens.card),
    onSurface = Color(UchivaTokens.text),
    onSurfaceVariant = Color(UchivaTokens.mutedText),
    outline = Color(UchivaTokens.mutedText),
    outlineVariant = Color(UchivaTokens.border),
)

private val baseTypography = Typography()
private val typography = baseTypography.copy(
    bodyMedium = baseTypography.bodyMedium.copy(fontSize = UchivaTokens.typeBody.sp),
    displayLarge = baseTypography.displayLarge.copy(fontWeight = FontWeight.Bold),
    displaySmall = baseTypography.displaySmall.copy(fontWeight = FontWeight.Bold),
)

@Composable
internal fun UchivaTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = colors,
        typography = typography,
        shapes = Shapes(
            small = RoundedCornerShape(UchivaTokens.radiusControl.dp),
            medium = RoundedCornerShape(UchivaTokens.radiusCard.dp),
        ),
    ) {
        Box(Modifier.fillMaxSize().background(colors.background)) {
            CompositionLocalProvider(LocalContentColor provides colors.onBackground, content = content)
        }
    }
}
