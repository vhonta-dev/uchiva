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
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.vhonta.uchiva.mobile.data.stats.StatsTrend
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

private fun periodLabel(period: String): String = runCatching {
    if (period.contains("-W")) {
        val (year, week) = period.split("-W")
        LocalDate.of(year.toInt(), 1, 4).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
            .plusWeeks(week.toLong() - 1).format(DateTimeFormatter.ofPattern("MMM d", Locale.ENGLISH))
    } else {
        YearMonth.parse(period).format(DateTimeFormatter.ofPattern("MMM yy", Locale.ENGLISH))
    }
}.getOrDefault(period)

private fun wins(count: Int) = "$count ${if (count == 1) "win" else "wins"}"

@Composable
internal fun WinTrends(weeks: List<StatsTrend>, months: List<StatsTrend>, viewer: String, opponent: String) {
    if (weeks.isEmpty() && months.isEmpty()) return
    val palette = LocalUchivaPalette.current
    var weekly by rememberSaveable { mutableStateOf(weeks.isNotEmpty()) }
    var showValues by rememberSaveable { mutableStateOf(false) }
    val periods = if (weekly) weeks else months
    val plotted = periods.takeLast(12)
    Card(Modifier.fillMaxWidth(), colors = uchivaCardColors(), border = uchivaCardBorder()) {
        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Trends", style = MaterialTheme.typography.titleLarge)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = weekly, onClick = { weekly = true }, label = { Text("By week") })
                FilterChip(selected = !weekly, onClick = { weekly = false }, label = { Text("By month") })
            }
            if (plotted.isEmpty()) Text("No results for this period.", color = palette.mutedText)
            else {
                Text(
                    "${plotted.sumOf { it.games }} games · ${plotted.size} ${if (plotted.size == 1) "period" else "periods"} shown",
                    style = MaterialTheme.typography.bodySmall,
                    color = palette.chartAxis,
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("$viewer ${wins(plotted.sumOf { it.viewerWins })}", color = palette.chartFirst, style = MaterialTheme.typography.labelLarge)
                    Text("$opponent ${wins(plotted.sumOf { it.opponentWins })}", color = palette.chartSecond, style = MaterialTheme.typography.labelLarge)
                }
                GroupedWinsChart(plotted, viewer, opponent)
                val latest = plotted.last()
                Text(
                    "${periodLabel(latest.period)} · $viewer ${wins(latest.viewerWins)} · $opponent ${wins(latest.opponentWins)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = palette.chartAxis,
                )
                TextButton(onClick = { showValues = !showValues }) {
                    Text(if (showValues) "Hide trend values" else "Show trend values")
                }
                if (showValues) periods.asReversed().forEach { period ->
                    Text("${period.period} · ${period.games} games", style = MaterialTheme.typography.labelLarge)
                    Text(
                        "$viewer ${wins(period.viewerWins)}, ${period.viewerPoints} points · $opponent ${wins(period.opponentWins)}, ${period.opponentPoints} points",
                        style = MaterialTheme.typography.bodySmall,
                        color = palette.mutedText,
                    )
                }
            }
        }
    }
}

@Composable
private fun GroupedWinsChart(periods: List<StatsTrend>, viewer: String, opponent: String) {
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
    Canvas(Modifier.fillMaxWidth().height(170.dp).clearAndSetSemantics {
        contentDescription = "Wins by period, $viewer first bar and $opponent second bar. Show trend values for the exact results."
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
                label(periodLabel(period.period), center, bottom + 14.dp.toPx())
            }
            if (last && bar >= 13.dp.toPx()) {
                label(period.viewerWins.toString(), x1 + bar / 2, y(period.viewerWins) - 7.dp.toPx(), labelStyle.copy(color = first))
                label(period.opponentWins.toString(), x2 + bar / 2, y(period.opponentWins) - 7.dp.toPx(), labelStyle.copy(color = second))
            }
        }
    }
}
