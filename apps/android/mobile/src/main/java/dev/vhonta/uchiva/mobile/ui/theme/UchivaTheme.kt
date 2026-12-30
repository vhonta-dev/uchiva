package dev.vhonta.uchiva.mobile.ui.theme

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CardColors
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Text
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.annotation.StringRes
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGameStatus
import dev.vhonta.uchiva.shared.theme.UchivaTokens

internal val BarlowCondensedFamily = FontFamily(
    Font(R.font.barlow_condensed_semibold, FontWeight.SemiBold),
    Font(R.font.barlow_condensed_bold, FontWeight.Bold),
)

internal val PlusJakartaSansFamily = FontFamily(
    Font(R.font.plus_jakarta_sans_semibold, FontWeight.SemiBold),
    Font(R.font.plus_jakarta_sans_bold, FontWeight.Bold),
)

@Immutable
internal data class UchivaPalette(
    val isDark: Boolean,
    val canvas: Color,
    val surface: Color,
    val card: Color,
    val elevated: Color,
    val text: Color,
    val mutedText: Color,
    val border: Color,
    val action: Color,
    val rose: Color,
    val danger: Color,
    val playerTints: List<Color>,
    val openBg: Color,
    val openFg: Color,
    val liveBg: Color,
    val liveFg: Color,
    val finishedBg: Color,
    val finishedFg: Color,
    val endedBg: Color,
    val endedFg: Color,
    val abandonedBg: Color,
    val abandonedFg: Color,
    val chartFirst: Color,
    val chartSecond: Color,
    val chartAxis: Color,
    val chartGrid: Color,
    val chartTie: Color,
    val chartSelection: Color,
)

private val LightPalette = UchivaPalette(
    isDark = false,
    canvas = Color(UchivaTokens.panel),
    surface = Color(UchivaTokens.card),
    card = Color(UchivaTokens.card),
    elevated = Color(UchivaTokens.secondary),
    text = Color(UchivaTokens.text),
    mutedText = Color(UchivaTokens.mutedText),
    border = Color(UchivaTokens.border),
    action = Color(UchivaTokens.action),
    rose = Color(UchivaTokens.rose),
    danger = Color(UchivaTokens.danger),
    playerTints = UchivaTokens.playerTints.map(::Color),
    openBg = Color(UchivaTokens.open),
    openFg = Color(UchivaTokens.openText),
    liveBg = Color(UchivaTokens.live),
    liveFg = Color(UchivaTokens.liveText),
    finishedBg = Color(UchivaTokens.finished),
    finishedFg = Color(UchivaTokens.finishedText),
    endedBg = Color(UchivaTokens.ended),
    endedFg = Color(UchivaTokens.endedText),
    abandonedBg = Color(UchivaTokens.abandoned),
    abandonedFg = Color(UchivaTokens.abandonedText),
    chartFirst = Color(UchivaTokens.chartFirst),
    chartSecond = Color(UchivaTokens.chartSecond),
    chartAxis = Color(UchivaTokens.chartAxis),
    chartGrid = Color(UchivaTokens.chartGrid),
    chartTie = Color(UchivaTokens.chartTie),
    chartSelection = Color(UchivaTokens.chartSelection),
)

private val DarkPalette = UchivaPalette(
    isDark = true,
    canvas = Color(UchivaTokens.Dark.panel),
    surface = Color(UchivaTokens.Dark.surface),
    card = Color(UchivaTokens.Dark.card),
    elevated = Color(UchivaTokens.Dark.secondary),
    text = Color(UchivaTokens.Dark.text),
    mutedText = Color(UchivaTokens.Dark.mutedText),
    border = Color(UchivaTokens.Dark.border),
    action = Color(UchivaTokens.Dark.action),
    rose = Color(UchivaTokens.Dark.rose),
    danger = Color(UchivaTokens.Dark.danger),
    playerTints = UchivaTokens.Dark.playerTints.map(::Color),
    openBg = Color(UchivaTokens.Dark.open),
    openFg = Color(UchivaTokens.Dark.openText),
    liveBg = Color(UchivaTokens.Dark.live),
    liveFg = Color(UchivaTokens.Dark.liveText),
    finishedBg = Color(UchivaTokens.Dark.finished),
    finishedFg = Color(UchivaTokens.Dark.finishedText),
    endedBg = Color(UchivaTokens.Dark.ended),
    endedFg = Color(UchivaTokens.Dark.endedText),
    abandonedBg = Color(UchivaTokens.Dark.abandoned),
    abandonedFg = Color(UchivaTokens.Dark.abandonedText),
    chartFirst = Color(UchivaTokens.Dark.chartFirst),
    chartSecond = Color(UchivaTokens.Dark.chartSecond),
    chartAxis = Color(UchivaTokens.Dark.chartAxis),
    chartGrid = Color(UchivaTokens.Dark.chartGrid),
    chartTie = Color(UchivaTokens.Dark.chartTie),
    chartSelection = Color(UchivaTokens.Dark.chartSelection),
)

internal val LocalUchivaPalette = staticCompositionLocalOf { LightPalette }

private val LightColors = lightColorScheme(
    primary = Color(UchivaTokens.action),
    onPrimary = Color(UchivaTokens.actionText),
    primaryContainer = Color(UchivaTokens.playerTints[0]),
    onPrimaryContainer = Color(UchivaTokens.action),
    background = Color(UchivaTokens.panel),
    onBackground = Color(UchivaTokens.text),
    surface = Color(UchivaTokens.panel),
    onSurface = Color(UchivaTokens.text),
    onSurfaceVariant = Color(UchivaTokens.mutedText),
    surfaceVariant = Color(UchivaTokens.secondary),
    surfaceContainerLowest = Color(UchivaTokens.card),
    surfaceContainerLow = Color(UchivaTokens.card),
    surfaceContainer = Color(UchivaTokens.panel),
    surfaceContainerHigh = Color(UchivaTokens.secondary),
    surfaceContainerHighest = Color(UchivaTokens.secondary),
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

private val DarkColors = darkColorScheme(
    primary = Color(UchivaTokens.Dark.action),
    onPrimary = Color(UchivaTokens.Dark.actionText),
    primaryContainer = Color(UchivaTokens.Dark.playerTints[0]),
    onPrimaryContainer = Color(UchivaTokens.Dark.rose),
    background = Color(UchivaTokens.Dark.panel),
    onBackground = Color(UchivaTokens.Dark.text),
    surface = Color(UchivaTokens.Dark.panel),
    onSurface = Color(UchivaTokens.Dark.text),
    onSurfaceVariant = Color(UchivaTokens.Dark.mutedText),
    surfaceVariant = Color(UchivaTokens.Dark.secondary),
    surfaceContainerLowest = Color(UchivaTokens.Dark.panel),
    surfaceContainerLow = Color(UchivaTokens.Dark.surface),
    surfaceContainer = Color(UchivaTokens.Dark.card),
    surfaceContainerHigh = Color(UchivaTokens.Dark.secondary),
    surfaceContainerHighest = Color(UchivaTokens.Dark.secondary),
    secondary = Color(UchivaTokens.Dark.chartSecond),
    onSecondary = Color(UchivaTokens.Dark.panel),
    secondaryContainer = Color(UchivaTokens.Dark.secondary),
    onSecondaryContainer = Color(UchivaTokens.Dark.text),
    error = Color(UchivaTokens.Dark.danger),
    onError = Color(UchivaTokens.Dark.panel),
    errorContainer = Color(UchivaTokens.Dark.abandoned),
    onErrorContainer = Color(UchivaTokens.Dark.abandonedText),
    outline = Color(UchivaTokens.Dark.controlBorder),
    outlineVariant = Color(UchivaTokens.Dark.border),
)

private val baseTypography = Typography()
private val UchivaTypography = baseTypography.copy(
    displayLarge = baseTypography.displayLarge.copy(
        fontFamily = BarlowCondensedFamily,
        fontWeight = FontWeight.Bold,
        fontFeatureSettings = "tnum",
    ),
    displayMedium = baseTypography.displayMedium.copy(
        fontFamily = BarlowCondensedFamily,
        fontWeight = FontWeight.Bold,
        fontFeatureSettings = "tnum",
    ),
    headlineMedium = baseTypography.headlineMedium.copy(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.Bold,
    ),
    headlineSmall = baseTypography.headlineSmall.copy(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.Bold,
    ),
    titleLarge = baseTypography.titleLarge.copy(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.Bold,
    ),
    titleMedium = baseTypography.titleMedium.copy(
        fontFamily = PlusJakartaSansFamily,
        fontWeight = FontWeight.SemiBold,
    ),
    bodyLarge = baseTypography.bodyLarge.copy(fontSize = UchivaTokens.typeBody.sp),
)

@Composable
internal fun UchivaTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val palette = if (darkTheme) DarkPalette else LightPalette
    CompositionLocalProvider(LocalUchivaPalette provides palette) {
        MaterialTheme(
            colorScheme = if (darkTheme) DarkColors else LightColors,
            typography = UchivaTypography,
            shapes = Shapes(
                small = RoundedCornerShape(10.dp),
                medium = RoundedCornerShape(16.dp),
                large = RoundedCornerShape(20.dp),
            ),
            content = content,
        )
    }
}

@Composable
internal fun uchivaCardColors(): CardColors =
    CardDefaults.cardColors(containerColor = LocalUchivaPalette.current.card)

@Composable
internal fun uchivaCardBorder(): BorderStroke =
    BorderStroke(1.dp, LocalUchivaPalette.current.border)

internal enum class UchivaStatus(@param:StringRes val labelRes: Int) {
    Open(R.string.status_open),
    Ended(R.string.status_ended),
    Live(R.string.status_live),
    Finished(R.string.status_finished),
    Abandoned(R.string.status_abandoned),
}

internal val CompetitionGameStatus.badge: UchivaStatus
    get() = when (this) {
        CompetitionGameStatus.InProgress -> UchivaStatus.Live
        CompetitionGameStatus.Finished -> UchivaStatus.Finished
        CompetitionGameStatus.Abandoned -> UchivaStatus.Abandoned
    }

@Composable
internal fun StatusBadge(
    status: UchivaStatus,
    modifier: Modifier = Modifier,
    label: String = stringResource(status.labelRes),
    showDot: Boolean = status == UchivaStatus.Live || status == UchivaStatus.Open,
) {
    val palette = LocalUchivaPalette.current
    val (bg, fg) = when (status) {
        UchivaStatus.Open -> palette.openBg to palette.openFg
        UchivaStatus.Ended -> palette.endedBg to palette.endedFg
        UchivaStatus.Live -> palette.liveBg to palette.liveFg
        UchivaStatus.Finished -> palette.finishedBg to palette.finishedFg
        UchivaStatus.Abandoned -> palette.abandonedBg to palette.abandonedFg
    }
    Row(
        modifier = modifier
            .background(bg, CircleShape)
            .padding(horizontal = 10.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (showDot) {
            Box(Modifier.size(6.dp).background(fg, CircleShape))
        }
        Text(
            label,
            color = fg,
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.Bold,
        )
    }
}
