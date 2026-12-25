package dev.vhonta.uchiva.wear.ui.theme

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material3.ColorScheme
import androidx.wear.compose.material3.LocalContentColor
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Shapes
import androidx.wear.compose.material3.Typography
import dev.vhonta.uchiva.shared.theme.UchivaTokens
import dev.vhonta.uchiva.wear.R

internal val WatchBarlowCondensed = FontFamily(
    Font(R.font.barlow_condensed_semibold, FontWeight.SemiBold),
    Font(R.font.barlow_condensed_bold, FontWeight.Bold),
)

internal val WatchPlusJakartaSans = FontFamily(
    Font(R.font.plus_jakarta_sans_semibold, FontWeight.SemiBold),
    Font(R.font.plus_jakarta_sans_bold, FontWeight.Bold),
)

private val colors = ColorScheme(
    primary = Color(UchivaTokens.Dark.action),
    onPrimary = Color(UchivaTokens.Dark.actionText),
    background = Color(0xFF0A1120),
    onBackground = Color(UchivaTokens.Dark.text),
    surfaceContainerLow = Color(UchivaTokens.Dark.watchIdle),
    surfaceContainer = Color(UchivaTokens.Dark.watchContainer),
    surfaceContainerHigh = Color(UchivaTokens.Dark.watchContainerHigh),
    onSurface = Color(UchivaTokens.Dark.text),
    onSurfaceVariant = Color(UchivaTokens.Dark.mutedText),
    outline = Color(UchivaTokens.Dark.controlBorder),
    outlineVariant = Color(UchivaTokens.Dark.border),
)
private val ambientColors = colors.copy(background = Color.Black)

private val baseTypography = Typography()
private val typography = baseTypography.copy(
    bodyMedium = baseTypography.bodyMedium.copy(fontSize = UchivaTokens.typeBody.sp),
    titleLarge = baseTypography.titleLarge.copy(
        fontFamily = WatchPlusJakartaSans,
        fontWeight = FontWeight.Bold,
    ),
    titleMedium = baseTypography.titleMedium.copy(
        fontFamily = WatchPlusJakartaSans,
        fontWeight = FontWeight.SemiBold,
    ),
    displayLarge = baseTypography.displayLarge.copy(
        fontFamily = WatchBarlowCondensed,
        fontWeight = FontWeight.Bold,
        fontFeatureSettings = "tnum",
    ),
    displaySmall = baseTypography.displaySmall.copy(
        fontFamily = WatchBarlowCondensed,
        fontWeight = FontWeight.Bold,
        fontFeatureSettings = "tnum",
    ),
)

@Composable
internal fun UchivaTheme(ambient: Boolean, content: @Composable () -> Unit) {
    val colorScheme = if (ambient) ambientColors else colors
    MaterialTheme(
        colorScheme = colorScheme,
        typography = typography,
        shapes = Shapes(
            small = RoundedCornerShape(UchivaTokens.radiusControl.dp),
            medium = RoundedCornerShape(UchivaTokens.radiusCard.dp),
        ),
    ) {
        Box(Modifier.fillMaxSize().background(colorScheme.background)) {
            CompositionLocalProvider(LocalContentColor provides colorScheme.onBackground, content = content)
        }
    }
}
