package dev.vhonta.uchiva.mobile.ui.stats

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.platform.LocalDensity
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.shared.theme.UchivaTokens
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.dp
import dev.vhonta.uchiva.mobile.data.stats.PairStats
import dev.vhonta.uchiva.mobile.data.stats.PlayerRecord
import dev.vhonta.uchiva.mobile.data.stats.StatsGame
import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

@Composable
internal fun StatsScreen(
    state: StatsScreenState, viewer: String, onOpenScoreboard: (StatsGame) -> Unit,
) {
    val record = state.record
    val opponent = state.opponent
    val game = state.game
    if (game != null && record != null && opponent != null) {
        StatsGameDetail(game, viewer, opponent.name, record.timeZone, state::closeGame, onOpenScoreboard)
    } else {
        Text("Head-to-head stats", style = MaterialTheme.typography.headlineSmall)
        state.opponents?.takeIf { it.isNotEmpty() }?.let { opponents ->
            var expanded by rememberSaveable { mutableStateOf(false) }
            Box {
                OutlinedButton(onClick = { expanded = true }) { Text("Opponent: ${opponent?.name.orEmpty()}") }
                DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                    opponents.forEach { option ->
                        DropdownMenuItem(text = { Text(option.name) }, onClick = {
                            expanded = false
                            state.select(option)
                        })
                    }
                }
            }
        }
        if (state.opponents?.isEmpty() == true && state.error == null) {
            Text("No finished games yet. Finish a game to see head-to-head stats.")
        }
        if (record != null && opponent != null) {
            if (record.games == 0) Text("No finished games with ${opponent.name} yet.")
            else {
                RecordPanel(record, viewer, opponent.name)
                GamesPanel(state, record.timeZone, viewer, opponent.name)
            }
        }
    }
    if (state.loading) LinearProgressIndicator(Modifier.fillMaxWidth())
    state.error?.let {
        Text(it)
        TextButton(onClick = state::retry) { Text("Retry") }
    }
}

@Composable
private fun RecordPanel(record: PairStats, viewer: String, opponent: String) {
    Text("${record.games} finished · ${record.excludedGames} excluded", style = MaterialTheme.typography.bodyMedium)
    Text("Head-to-head record", style = MaterialTheme.typography.titleLarge)
    val viewerTint = Color(UchivaTokens.playerTints[0])
    val opponentTint = Color(UchivaTokens.playerTints[1])
    val viewerInk = Color(UchivaTokens.action)
    val opponentInk = Color(UchivaTokens.finishedText)
    if (LocalDensity.current.fontScale >= 1.4f) {
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            PlayerRecordCard("$viewer (you)", record.viewer, Modifier.fillMaxWidth(), viewerTint, viewerInk)
            PlayerRecordCard(opponent, record.opponent, Modifier.fillMaxWidth(), opponentTint, opponentInk)
        }
    } else {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            PlayerRecordCard("$viewer (you)", record.viewer, Modifier.weight(1f), viewerTint, viewerInk)
            PlayerRecordCard(opponent, record.opponent, Modifier.weight(1f), opponentTint, opponentInk)
        }
    }
    record.currentStreak?.let {
        Text("Current streak: ${if (it.viewerWon) viewer else opponent} won ${it.length} in a row.")
    }
    if (record.form.isNotEmpty()) {
        Text("Recent form", style = MaterialTheme.typography.titleMedium)
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            record.form.forEach { won ->
                Box(Modifier.size(30.dp).background(Color(if (won) UchivaTokens.open else UchivaTokens.abandoned), RoundedCornerShape(8.dp)), contentAlignment = Alignment.Center) {
                    Text(
                        if (won) "W" else "L",
                        Modifier.clearAndSetSemantics { contentDescription = if (won) "Win" else "Loss" },
                        color = Color(if (won) UchivaTokens.openText else UchivaTokens.abandonedText),
                        style = MaterialTheme.typography.titleMedium,
                    )
                }
            }
        }
    }
}

@Composable
private fun PlayerRecordCard(name: String, record: PlayerRecord, modifier: Modifier, tint: Color, ink: Color) {
    Card(modifier, colors = androidx.compose.material3.CardDefaults.cardColors(containerColor = tint)) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(name, style = MaterialTheme.typography.titleMedium)
            Text("${record.wins} ${if (record.wins == 1) "win" else "wins"}", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = ink)
            Text("${record.points} points")
            Text(record.pointShare?.let { "${NumberFormat.getPercentInstance().apply {
                maximumFractionDigits = 1
            }.format(it)} point share" } ?: "Not enough games yet")
            Text("Longest win streak: ${record.longestStreak}", style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun GamesPanel(state: StatsScreenState, zone: String, viewer: String, opponent: String) {
    Text("Finished games", style = MaterialTheme.typography.titleLarge)
    val page = state.gamePage
    page?.games?.forEach { game ->
        Card(onClick = { state.showGame(game) }, modifier = Modifier.fillMaxWidth()) {
            Row(
                Modifier.fillMaxWidth().padding(12.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(score(game.viewerScore, game.opponentScore), style = MaterialTheme.typography.titleMedium)
                    Text("${if (game.viewerWon) viewer else opponent} won · ${formatDate(game.createdAt, zone)}")
                }
                Icon(painterResource(R.drawable.ic_chevron_right), null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
    if (page?.games?.isEmpty() == true) Text("No finished games on this page.")
    if (state.hasPrevious || page?.nextCursor != null) {
        Row(
            Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TextButton(onClick = state::previousPage, enabled = state.hasPrevious && !state.loading) { Text("Previous") }
            Text("Page ${state.pageNumber}")
            TextButton(onClick = { state.nextPage() }, enabled = page?.nextCursor != null && !state.loading) { Text("Next") }
        }
    }
}

@Composable
private fun StatsGameDetail(
    game: StatsGame, viewer: String, opponent: String, zone: String,
    onBack: () -> Unit, onOpenScoreboard: (StatsGame) -> Unit,
) {
    val winner = if (game.viewerWon) viewer else opponent
    TextButton(onClick = onBack) { Text("Back to stats") }
    Text("Game progression", style = MaterialTheme.typography.headlineSmall)
    Text("$viewer  ${score(game.viewerScore, game.opponentScore)}  $opponent", style = MaterialTheme.typography.titleLarge)
    Text("$winner won · ${formatDate(game.createdAt, zone)}")
    if (game.rallies.isNotEmpty()) {
        RallyChart(game, viewer, opponent)
        game.turningPoint?.let { Text("$winner stayed ahead from rally $it.") }
    }
    Text("Lead changes: ${game.leadChanges}")
    Text("Largest leads: $viewer ${game.viewerBiggestLead}, $opponent ${game.opponentBiggestLead}")
    Button(onClick = { onOpenScoreboard(game) }) { Text("Open scoreboard") }
    Text("Rally history", style = MaterialTheme.typography.titleLarge)
    if (game.rallies.isEmpty()) Text("No rallies were recorded.")
    game.rallies.forEach { rally ->
        val time = DateTimeFormatter.ofLocalizedTime(FormatStyle.MEDIUM).withZone(ZoneId.of(zone))
            .format(Instant.parse(rally.at))
        Text("Rally ${rally.index} · $viewer ${rally.viewerScore}, $opponent ${rally.opponentScore} · $time")
    }
}

@Composable
private fun RallyChart(game: StatsGame, viewer: String, opponent: String) {
    val viewerColor = MaterialTheme.colorScheme.primary
    val opponentColor = Color(UchivaTokens.finishedText)
    val gridColor = MaterialTheme.colorScheme.outlineVariant
    Canvas(Modifier.fillMaxWidth().height(150.dp).clearAndSetSemantics {
        contentDescription = "Cumulative scores by rally. The full scores and times are listed in rally history."
    }) {
        val maximum = maxOf(game.viewerScore, game.opponentScore, 1)
        val padding = 6.dp.toPx()
        val width = size.width - padding * 2f
        val height = size.height - padding * 2f
        val bottom = size.height - padding
        repeat(5) {
            val y = padding + height * it / 4f
            drawLine(gridColor, Offset(padding, y), Offset(padding + width, y))
        }
        fun drawSeries(color: Color, score: (Int) -> Int) {
            val path = Path().apply { moveTo(padding, bottom) }
            var previousY = bottom
            game.rallies.indices.forEach { index ->
                val x = padding + width * (index + 1) / game.rallies.size
                val y = bottom - height * score(index) / maximum
                path.lineTo(x, previousY)
                path.lineTo(x, y)
                previousY = y
            }
            drawPath(path, color, style = Stroke(width = 2.dp.toPx()))
        }
        drawSeries(viewerColor) { game.rallies[it].viewerScore }
        drawSeries(opponentColor) { game.rallies[it].opponentScore }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(viewer, color = viewerColor)
        Text(opponent, color = opponentColor)
    }
}

private fun score(viewer: Int, opponent: Int) = "$viewer–$opponent"

private fun formatDate(value: String, zone: String) =
    DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withZone(ZoneId.of(zone)).format(Instant.parse(value))
