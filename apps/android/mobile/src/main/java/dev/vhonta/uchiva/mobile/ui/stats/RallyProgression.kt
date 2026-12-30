package dev.vhonta.uchiva.mobile.ui.stats

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.ui.i18n.UiText
import dev.vhonta.uchiva.mobile.ui.i18n.asString
import dev.vhonta.uchiva.mobile.ui.theme.LocalUchivaPalette
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardBorder
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardColors
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.roundToInt

internal data class RallyScore(val first: Int, val second: Int) {
    val margin: Int get() = first - second
}

private data class RallyMoment(val rally: Int, val label: UiText)

private data class RallyAnalysis(val decisive: Int?, val moments: List<RallyMoment>)

private fun analyze(scores: List<RallyScore>, firstName: String, secondName: String, turningPoint: Int?): RallyAnalysis {
    val margins = scores.map(RallyScore::margin)
    val finalMargin = margins.last()
    val winner = if (finalMargin > 0) firstName else secondName
    val winnerSign = finalMargin.compareTo(0)
    val decisive = if (winnerSign == 0) null else turningPoint ?: (
        margins.indexOfLast { it.compareTo(0) != winnerSign } + 2
    )
    val firstLead = maxOf(0, margins.max())
    val secondLead = minOf(0, margins.min())
    val moments = mutableMapOf<Int, UiText>()
    if (firstLead > 0) moments[margins.indexOf(firstLead) + 1] = UiText.Resource(R.string.rally_biggest_lead, firstName)
    if (secondLead < 0) moments[margins.indexOf(secondLead) + 1] = UiText.Resource(R.string.rally_biggest_lead, secondName)
    val deficit = if (winnerSign > 0) secondLead else firstLead
    if (winnerSign != 0 && deficit != 0) {
        val deficitIndex = margins.indexOf(deficit)
        val recovery = margins.indices.firstOrNull { it > deficitIndex && margins[it] == 0 }
        if (recovery != null) moments[recovery + 1] = UiText.Resource(R.string.rally_level_again)
    }
    val lastTie = margins.lastIndexOf(0) + 1
    if (lastTie > 0) moments[lastTie] = UiText.Resource(R.string.rally_last_tie)
    if (decisive != null && decisive in 1..scores.size) moments[decisive] = UiText.Resource(R.string.rally_took_final_lead, winner)
    moments[scores.size] = if (winnerSign == 0) {
        UiText.Resource(R.string.rally_final_score)
    } else {
        UiText.Resource(R.string.scoreboard_player_won, winner)
    }
    return RallyAnalysis(decisive, moments.toSortedMap().map { RallyMoment(it.key, it.value) })
}

internal fun chartStep(maximum: Int) = maxOf(1, ceil(maximum / 4.0).toInt())

internal fun chartLimit(maximum: Int, step: Int) = maxOf(step, ceil(maximum.toDouble() / step).toInt() * step)

@Composable
internal fun RallyProgression(
    scores: List<RallyScore>,
    firstName: String,
    secondName: String,
    turningPoint: Int? = null,
) {
    if (scores.isEmpty()) return
    val palette = LocalUchivaPalette.current
    val analysis = remember(scores, firstName, secondName, turningPoint) { analyze(scores, firstName, secondName, turningPoint) }
    var selection by rememberSaveable(scores) { mutableIntStateOf(analysis.decisive ?: scores.size) }
    val rally = selection.coerceIn(1, scores.size)
    val score = scores[rally - 1]
    val previous = scores.getOrNull(rally - 2) ?: RallyScore(0, 0)
    val scorer = if (score.first > previous.first) firstName else secondName
    val event = when {
        rally == analysis.decisive -> stringResource(R.string.rally_final_lead_established)
        rally == scores.size -> stringResource(R.string.rally_game_ended)
        score.margin == 0 -> stringResource(R.string.status_tied)
        else -> stringResource(
            R.string.rally_ahead_by,
            if (score.margin > 0) firstName else secondName,
            abs(score.margin),
        )
    }
    val inspectLabel = stringResource(R.string.rally_inspect)
    val firstInk = palette.chartFirst
    val secondInk = palette.chartSecond
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Column(
            Modifier
                .fillMaxWidth()
                .background(palette.elevated, RoundedCornerShape(14.dp))
                .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                stringResource(R.string.rally_of_total, rally, scores.size),
                style = MaterialTheme.typography.labelLarge,
                color = palette.chartAxis,
            )
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("$firstName ${score.first}", style = MaterialTheme.typography.titleLarge, color = firstInk, fontWeight = FontWeight.Bold)
                Text("–", style = MaterialTheme.typography.titleLarge, color = palette.mutedText)
                Text("${score.second} $secondName", style = MaterialTheme.typography.titleLarge, color = secondInk, fontWeight = FontWeight.Bold)
            }
            Text(
                stringResource(R.string.rally_scored_event, scorer, event),
                style = MaterialTheme.typography.bodyMedium,
                color = palette.chartAxis,
            )
        }
        Card(Modifier.fillMaxWidth(), colors = uchivaCardColors(), border = uchivaCardBorder()) {
            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(stringResource(R.string.rally_player_ahead, firstName), color = firstInk, style = MaterialTheme.typography.labelLarge)
                LeadChart(scores, rally, firstName, secondName)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(stringResource(R.string.rally_player_ahead, secondName), color = secondInk, style = MaterialTheme.typography.labelLarge)
                    Text(stringResource(R.string.rally_dots_mark_ties), color = palette.chartAxis, style = MaterialTheme.typography.bodySmall)
                }
                if (scores.size > 1) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(inspectLabel, style = MaterialTheme.typography.labelLarge)
                        Text("$rally / ${scores.size}", style = MaterialTheme.typography.labelLarge, color = palette.chartAxis)
                    }
                    Slider(
                        value = rally.toFloat(),
                        onValueChange = { selection = it.roundToInt() },
                        valueRange = 1f..scores.size.toFloat(),
                        modifier = Modifier.fillMaxWidth().semantics { contentDescription = inspectLabel },
                    )
                }
            }
        }
        Text(stringResource(R.string.rally_key_moments), style = MaterialTheme.typography.titleMedium)
        analysis.moments.forEach { moment ->
            val result = scores[moment.rally - 1]
            val highlighted = moment.rally == rally
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
                    .background(if (highlighted) palette.chartSelection else palette.card, RoundedCornerShape(12.dp))
                    .border(
                        1.dp,
                        if (highlighted) palette.action.copy(alpha = 0.45f) else palette.border,
                        RoundedCornerShape(12.dp),
                    )
                    .clickable(role = Role.Button) { selection = moment.rally }
                    .semantics { selected = highlighted }
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(stringResource(R.string.rally_number, moment.rally), style = MaterialTheme.typography.labelSmall, color = palette.chartAxis)
                    Text(
                        moment.label.asString(),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = if (highlighted) FontWeight.SemiBold else FontWeight.Normal,
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        result.first.toString(),
                        Modifier
                            .background(palette.playerTints[0], RoundedCornerShape(6.dp))
                            .padding(horizontal = 8.dp, vertical = 4.dp)
                            .clearAndSetSemantics { contentDescription = "$firstName ${result.first}" },
                        color = firstInk,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        result.second.toString(),
                        Modifier
                            .background(palette.playerTints[1], RoundedCornerShape(6.dp))
                            .padding(horizontal = 8.dp, vertical = 4.dp)
                            .clearAndSetSemantics { contentDescription = "$secondName ${result.second}" },
                        color = secondInk,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }
    }
}

@Composable
private fun LeadChart(scores: List<RallyScore>, rally: Int, firstName: String, secondName: String) {
    val palette = LocalUchivaPalette.current
    val measurer = rememberTextMeasurer()
    val axis = palette.chartAxis
    val grid = palette.chartGrid
    val tie = palette.chartTie
    val first = palette.chartFirst
    val second = palette.chartSecond
    val selection = palette.chartSelection
    val labelStyle = TextStyle(color = axis, fontSize = 12.sp)
    val maximum = scores.maxOf { abs(it.margin) }
    val increment = chartStep(maximum)
    val limit = chartLimit(maximum, increment)
    val chartCd = stringResource(R.string.rally_chart_cd, firstName, secondName)
    Canvas(Modifier.fillMaxWidth().height(192.dp).clearAndSetSemantics {
        contentDescription = chartCd
    }) {
        val labelWidth = measurer.measure("+$limit", style = labelStyle).size.width.toFloat()
        val left = labelWidth + 8.dp.toPx()
        val right = size.width - 8.dp.toPx()
        val top = 8.dp.toPx()
        val bottom = size.height - 24.dp.toPx()
        val middle = (top + bottom) / 2f
        val step = (right - left) / scores.size
        val bar = minOf(15.dp.toPx(), step * 0.68f)
        fun x(index: Int) = left + (index - 0.5f) * step
        fun y(margin: Int) = middle - margin.toFloat() / limit * (bottom - middle)
        fun axisLabel(value: String, x: Float, y: Float, alignEnd: Boolean = false) {
            val layout = measurer.measure(value, style = labelStyle)
            drawText(layout, topLeft = Offset(x - layout.size.width * if (alignEnd) 1f else 0.5f, y - layout.size.height / 2f))
        }
        if (step <= 0f) return@Canvas
        drawRoundRect(selection, Offset(x(rally) - step / 2f, top), Size(maxOf(2f, step), bottom - top), CornerRadius(3.dp.toPx()))
        for (tick in -limit..limit step increment) {
            val pos = y(tick)
            drawLine(
                if (tick == 0) tie else grid,
                Offset(left, pos),
                Offset(right, pos),
                strokeWidth = 1.dp.toPx(),
                pathEffect = if (tick == 0) null else PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 4.dp.toPx())),
            )
            axisLabel(if (tick > 0) "+$tick" else "$tick", left - 5.dp.toPx(), pos, true)
        }
        scores.forEachIndexed { index, score ->
            val center = x(index + 1)
            val difference = score.margin
            if (difference == 0) drawCircle(tie, minOf(2.5.dp.toPx(), bar / 3), Offset(center, middle))
            else drawRoundRect(
                if (difference > 0) first else second,
                Offset(center - bar / 2, minOf(middle, y(difference))),
                Size(bar, abs(y(difference) - middle)),
                CornerRadius(minOf(2.dp.toPx(), bar / 2)),
            )
        }
        val difference = scores[rally - 1].margin
        drawCircle(if (difference > 0) first else if (difference < 0) second else tie, 3.dp.toPx(), Offset(x(rally), y(difference)))
        val every = maxOf(5, (ceil(32.dp.toPx() / step / 5).toInt() * 5))
        val ticks = (listOf(1) + (every until scores.size step every).filter { (scores.size - it) * step >= 22.dp.toPx() } + scores.size).distinct()
        ticks.forEach { axisLabel(it.toString(), x(it), bottom + 13.dp.toPx()) }
    }
}
