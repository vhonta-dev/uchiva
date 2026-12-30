package dev.vhonta.uchiva.mobile.ui.stats

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Card
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.stats.StatsTrend
import dev.vhonta.uchiva.mobile.ui.i18n.LocalAppLanguage
import dev.vhonta.uchiva.mobile.ui.theme.LocalUchivaPalette
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardBorder
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardColors
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.time.temporal.TemporalAdjusters
import java.util.Locale
import kotlin.math.ceil

internal fun periodLabel(period: String, locale: Locale): String = runCatching {
    if (period.contains("-W")) {
        val (year, week) = period.split("-W")
        LocalDate.of(year.toInt(), 1, 4).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
            .plusWeeks(week.toLong() - 1).format(DateTimeFormatter.ofPattern("MMM d", locale))
    } else {
        YearMonth.parse(period).format(DateTimeFormatter.ofPattern("MMM yy", locale))
    }
}.getOrDefault(period)

@Composable
internal fun WinTrends(weeks: List<StatsTrend>, months: List<StatsTrend>, viewer: String, opponent: String) {
    if (weeks.isEmpty() && months.isEmpty()) return
    val palette = LocalUchivaPalette.current
    val locale = LocalAppLanguage.current.locale
    var weekly by rememberSaveable { mutableStateOf(weeks.isNotEmpty()) }
    var showValues by rememberSaveable { mutableStateOf(false) }
    val periods = if (weekly) weeks else months
    val plotted = periods.takeLast(12)
    Card(Modifier.fillMaxWidth(), colors = uchivaCardColors(), border = uchivaCardBorder()) {
        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(stringResource(R.string.trends_title), style = MaterialTheme.typography.titleLarge)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = weekly, onClick = { weekly = true }, label = { Text(stringResource(R.string.trends_by_week)) })
                FilterChip(selected = !weekly, onClick = { weekly = false }, label = { Text(stringResource(R.string.trends_by_month)) })
            }
            if (plotted.isEmpty()) Text(stringResource(R.string.trends_no_results), color = palette.mutedText)
            else {
                val totalGames = plotted.sumOf { it.games }
                Text(
                    stringResource(
                        R.string.trends_summary,
                        pluralStringResource(R.plurals.plural_games, totalGames, totalGames),
                        pluralStringResource(R.plurals.plural_periods, plotted.size, plotted.size),
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = palette.chartAxis,
                )
                val viewerWinsTotal = plotted.sumOf { it.viewerWins }
                val opponentWinsTotal = plotted.sumOf { it.opponentWins }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        stringResource(
                            R.string.trends_player_wins,
                            viewer,
                            pluralStringResource(R.plurals.plural_wins, viewerWinsTotal, viewerWinsTotal),
                        ),
                        color = palette.chartFirst,
                        style = MaterialTheme.typography.labelLarge,
                    )
                    Text(
                        stringResource(
                            R.string.trends_player_wins,
                            opponent,
                            pluralStringResource(R.plurals.plural_wins, opponentWinsTotal, opponentWinsTotal),
                        ),
                        color = palette.chartSecond,
                        style = MaterialTheme.typography.labelLarge,
                    )
                }
                GroupedWinsChart(plotted, viewer, opponent, locale)
                val latest = plotted.last()
                Text(
                    stringResource(
                        R.string.trends_latest_line,
                        periodLabel(latest.period, locale),
                        viewer,
                        pluralStringResource(R.plurals.plural_wins, latest.viewerWins, latest.viewerWins),
                        opponent,
                        pluralStringResource(R.plurals.plural_wins, latest.opponentWins, latest.opponentWins),
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = palette.chartAxis,
                )
                TextButton(onClick = { showValues = !showValues }) {
                    Text(stringResource(if (showValues) R.string.trends_hide_values else R.string.trends_show_values))
                }
                if (showValues) periods.asReversed().forEach { period ->
                    Text(
                        stringResource(
                            R.string.trends_period_header,
                            periodLabel(period.period, locale),
                            pluralStringResource(R.plurals.plural_games, period.games, period.games),
                        ),
                        style = MaterialTheme.typography.labelLarge,
                    )
                    Text(
                        stringResource(
                            R.string.trends_period_detail,
                            viewer,
                            pluralStringResource(R.plurals.plural_wins, period.viewerWins, period.viewerWins),
                            pluralStringResource(R.plurals.plural_points, period.viewerPoints, period.viewerPoints),
                            opponent,
                            pluralStringResource(R.plurals.plural_wins, period.opponentWins, period.opponentWins),
                            pluralStringResource(R.plurals.plural_points, period.opponentPoints, period.opponentPoints),
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = palette.mutedText,
                    )
                }
            }
        }
    }
}

@Composable
private fun GroupedWinsChart(periods: List<StatsTrend>, viewer: String, opponent: String, locale: Locale) {
    val palette = LocalUchivaPalette.current
    val measurer = rememberTextMeasurer()
    val axis = palette.chartAxis
    val first = palette.chartFirst
    val second = palette.chartSecond
    val grid = palette.chartGrid
    val labelStyle = TextStyle(color = axis, fontSize = 12.sp)
    val maximum = periods.maxOf { maxOf(it.viewerWins, it.opponentWins) }
    val increment = chartStep(maximum)
    val limit = chartLimit(maximum, increment)
    val chartCd = stringResource(R.string.trends_chart_cd, viewer, opponent)
    Canvas(Modifier.fillMaxWidth().height(170.dp).clearAndSetSemantics {
        contentDescription = chartCd
    }) {
        val left = measurer.measure(limit.toString(), style = labelStyle).size.width + 9.dp.toPx()
        val right = size.width - 6.dp.toPx()
        val top = 14.dp.toPx()
        val bottom = size.height - 25.dp.toPx()
        val step = (right - left) / periods.size
        if (step <= 0f) return@Canvas
        val bar = minOf(20.dp.toPx(), step * 0.31f)
        val gap = minOf(5.dp.toPx(), step * 0.1f)
        fun y(value: Int) = bottom - value.toFloat() / limit * (bottom - top)
        fun label(value: String, x: Float, y: Float, style: TextStyle = labelStyle, alignEnd: Boolean = false) {
            val layout = measurer.measure(value, style = style)
            val labelX = (x - layout.size.width * if (alignEnd) 1f else 0.5f).coerceIn(0f, maxOf(0f, size.width - layout.size.width))
            drawText(layout, topLeft = Offset(labelX, y - layout.size.height / 2f))
        }
        for (tick in 0..limit step increment) {
            drawLine(
                grid,
                Offset(left, y(tick)),
                Offset(right, y(tick)),
                strokeWidth = 1.dp.toPx(),
                pathEffect = if (tick == 0) null else PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 4.dp.toPx())),
            )
            label(tick.toString(), left - 6.dp.toPx(), y(tick), alignEnd = true)
        }
        val labelEvery = maxOf(1, ceil(54.dp.toPx() / step).toInt())
        periods.forEachIndexed { index, period ->
            val center = left + (index + 0.5f) * step
            val x1 = center - gap / 2 - bar
            val x2 = center + gap / 2
            val radius = CornerRadius(minOf(3.dp.toPx(), bar / 2))
            if (period.viewerWins > 0) drawRoundRect(first, Offset(x1, y(period.viewerWins)), Size(bar, bottom - y(period.viewerWins)), radius)
            if (period.opponentWins > 0) drawRoundRect(second, Offset(x2, y(period.opponentWins)), Size(bar, bottom - y(period.opponentWins)), radius)
            val last = index == periods.lastIndex
            if (last || (index % labelEvery == 0 && (periods.lastIndex - index) * step >= 54.dp.toPx())) {
                label(periodLabel(period.period, locale), center, bottom + 14.dp.toPx())
            }
            if (last && bar >= 13.dp.toPx()) {
                label(period.viewerWins.toString(), x1 + bar / 2, y(period.viewerWins) - 7.dp.toPx(), labelStyle.copy(color = first))
                label(period.opponentWins.toString(), x2 + bar / 2, y(period.opponentWins) - 7.dp.toPx(), labelStyle.copy(color = second))
            }
        }
    }
}
