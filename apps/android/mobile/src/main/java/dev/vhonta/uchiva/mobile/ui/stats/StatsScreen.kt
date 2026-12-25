package dev.vhonta.uchiva.mobile.ui.stats

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.stats.PairStats
import dev.vhonta.uchiva.mobile.data.stats.PlayerRecord
import dev.vhonta.uchiva.mobile.data.stats.StatsGame
import dev.vhonta.uchiva.mobile.ui.theme.BarlowCondensedFamily
import dev.vhonta.uchiva.mobile.ui.theme.LocalUchivaPalette
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardBorder
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardColors
import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun StatsScreen(
    state: StatsScreenState, viewer: String, onOpenScoreboard: (StatsGame) -> Unit,
) {
    val palette = LocalUchivaPalette.current
    val record = state.record
    val opponent = state.opponent
    val game = state.game
    if (game != null && record != null && opponent != null) {
        StatsGameDetail(game, viewer, opponent.name, record.timeZone, state::closeGame, onOpenScoreboard)
        return
    }
    PullToRefreshBox(
        isRefreshing = state.loading,
        onRefresh = state::refresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 6.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            state.opponents?.takeIf { it.isNotEmpty() }?.let { opponents ->
                item {
                    var expanded by rememberSaveable { mutableStateOf(false) }
                    Box {
                        OutlinedButton(onClick = { expanded = true }) {
                            Text("Opponent: ${opponent?.name.orEmpty()}")
                        }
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
            }
            if (state.opponents?.isEmpty() == true && state.error == null) {
                item {
                    Card(Modifier.fillMaxWidth(), colors = uchivaCardColors(), border = uchivaCardBorder()) {
                        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("No head-to-head stats yet", style = MaterialTheme.typography.titleMedium)
                            Text(
                                "Finish a game to see head-to-head records, win trends, and rally charts.",
                                color = palette.mutedText,
                            )
                        }
                    }
                }
            }
            if (record != null && opponent != null) {
                if (record.games == 0) {
                    item { Text("No finished games with ${opponent.name} yet.", color = palette.mutedText) }
                } else {
                    item { RecordPanel(record, viewer, opponent.name) }
                    if (record.weeks.isNotEmpty() || record.months.isNotEmpty()) {
                        item { WinTrends(record.weeks, record.months, viewer, opponent.name) }
                    }
                    item { Text("Finished games", style = MaterialTheme.typography.titleLarge) }
                    val page = state.gamePage
                    if (page != null) {
                        items(page.games, key = { it.id }) { statsGame ->
                            Card(
                                onClick = { state.showGame(statsGame) },
                                modifier = Modifier.fillMaxWidth(),
                                colors = uchivaCardColors(),
                                border = uchivaCardBorder(),
                            ) {
                                Row(
                                    Modifier.fillMaxWidth().padding(14.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(
                                            score(statsGame.viewerScore, statsGame.opponentScore),
                                            fontFamily = BarlowCondensedFamily,
                                            fontSize = 26.sp,
                                            fontWeight = FontWeight.Bold,
                                            style = MaterialTheme.typography.titleLarge.copy(fontFeatureSettings = "tnum"),
                                        )
                                        Text(
                                            "${if (statsGame.viewerWon) viewer else opponent.name} won · ${formatDate(statsGame.createdAt, record.timeZone)}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = palette.mutedText,
                                        )
                                    }
                                    Icon(painterResource(R.drawable.ic_chevron_right), null, tint = palette.mutedText)
                                }
                            }
                        }
                        if (page.games.isEmpty()) {
                            item { Text("No finished games on this page.", color = palette.mutedText) }
                        }
                        if (state.hasPrevious || page.nextCursor != null) {
                            item {
                                Row(
                                    Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    TextButton(onClick = state::previousPage, enabled = state.hasPrevious && !state.loading) {
                                        Text("Previous")
                                    }
                                    Text("Page ${state.pageNumber}", style = MaterialTheme.typography.labelLarge, color = palette.mutedText)
                                    TextButton(onClick = { state.nextPage() }, enabled = page.nextCursor != null && !state.loading) {
                                        Text("Next")
                                    }
                                }
                            }
                        }
                    }
                }
            }
            if (state.loading) {
                item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
            }
            state.error?.let { err ->
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(err, color = MaterialTheme.colorScheme.error)
                        TextButton(onClick = state::retry) { Text("Retry") }
                    }
                }
            }
        }
    }
}

@Composable
private fun RecordPanel(record: PairStats, viewer: String, opponent: String) {
    val palette = LocalUchivaPalette.current
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(
            "${record.games} finished · ${record.excludedGames} excluded",
            style = MaterialTheme.typography.bodySmall,
            color = palette.mutedText,
        )
        val viewerTint = palette.playerTints[0]
        val opponentTint = palette.playerTints[1]
        if (LocalDensity.current.fontScale >= 1.4f) {
            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                PlayerRecordCard("$viewer (you)", record.viewer, Modifier.fillMaxWidth(), viewerTint, palette.chartFirst)
                PlayerRecordCard(opponent, record.opponent, Modifier.fillMaxWidth(), opponentTint, palette.chartSecond)
            }
        } else {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                PlayerRecordCard("$viewer (you)", record.viewer, Modifier.weight(1f), viewerTint, palette.chartFirst)
                PlayerRecordCard(opponent, record.opponent, Modifier.weight(1f), opponentTint, palette.chartSecond)
            }
        }
        record.currentStreak?.let {
            Text(
                "Current streak: ${if (it.viewerWon) viewer else opponent} won ${it.length} in a row.",
                style = MaterialTheme.typography.bodyMedium,
                color = palette.mutedText,
            )
        }
        if (record.form.isNotEmpty()) {
            Text("Recent form", style = MaterialTheme.typography.titleMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                record.form.forEach { won ->
                    Box(
                        Modifier
                            .size(30.dp)
                            .background(if (won) palette.openBg else palette.abandonedBg, RoundedCornerShape(8.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            if (won) "W" else "L",
                            Modifier.clearAndSetSemantics { contentDescription = if (won) "Win" else "Loss" },
                            color = if (won) palette.openFg else palette.abandonedFg,
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun PlayerRecordCard(name: String, record: PlayerRecord, modifier: Modifier, tint: Color, ink: Color) {
    val palette = LocalUchivaPalette.current
    Card(
        modifier,
        colors = CardDefaults.cardColors(containerColor = tint),
        border = uchivaCardBorder(),
    ) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(name, style = MaterialTheme.typography.titleMedium)
            Text(
                "${record.wins} ${if (record.wins == 1) "win" else "wins"}",
                fontFamily = BarlowCondensedFamily,
                fontSize = 32.sp,
                fontWeight = FontWeight.Bold,
                color = ink,
                style = MaterialTheme.typography.headlineSmall.copy(fontFeatureSettings = "tnum"),
            )
            Text("${record.points} points", style = MaterialTheme.typography.bodyMedium)
            Text(
                record.pointShare?.let {
                    "${NumberFormat.getPercentInstance().apply { maximumFractionDigits = 1 }.format(it)} point share"
                } ?: "Not enough games yet",
                style = MaterialTheme.typography.bodySmall,
                color = palette.mutedText,
            )
            Text("Longest streak: ${record.longestStreak}", style = MaterialTheme.typography.bodySmall, color = palette.mutedText)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun StatsGameDetail(
    game: StatsGame, viewer: String, opponent: String, zone: String,
    onBack: () -> Unit, onOpenScoreboard: (StatsGame) -> Unit,
) {
    val palette = LocalUchivaPalette.current
    val winner = if (game.viewerWon) viewer else opponent
    Column(Modifier.fillMaxSize()) {
        TopAppBar(
            title = { Text("Game progression", style = MaterialTheme.typography.titleLarge) },
            navigationIcon = {
                IconButton(
                    onClick = onBack,
                    modifier = Modifier.semantics { contentDescription = "Back to stats" },
                ) { Icon(painterResource(R.drawable.ic_back), null) }
            },
            actions = {
                TextButton(onClick = { onOpenScoreboard(game) }) { Text("Scoreboard") }
            },
            colors = TopAppBarDefaults.topAppBarColors(
                containerColor = palette.canvas,
                titleContentColor = palette.text,
                navigationIconContentColor = palette.text,
            ),
            windowInsets = WindowInsets(0),
        )
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    "$viewer  ${score(game.viewerScore, game.opponentScore)}  $opponent",
                    style = MaterialTheme.typography.headlineSmall,
                )
                Text("$winner won · ${formatDate(game.createdAt, zone)}", color = palette.mutedText)
            }
            if (game.rallies.isNotEmpty()) {
                RallyProgression(
                    game.rallies.map { RallyScore(it.viewerScore, it.opponentScore) },
                    viewer,
                    opponent,
                    game.turningPoint,
                )
            }
            Card(Modifier.fillMaxWidth(), colors = uchivaCardColors(), border = uchivaCardBorder()) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Lead changes: ${game.leadChanges}", style = MaterialTheme.typography.bodyMedium)
                    Text(
                        "Largest leads: $viewer ${game.viewerBiggestLead}, $opponent ${game.opponentBiggestLead}",
                        style = MaterialTheme.typography.bodyMedium,
                        color = palette.mutedText,
                    )
                    Button(onClick = { onOpenScoreboard(game) }, modifier = Modifier.padding(top = 4.dp)) {
                        Text("Open scoreboard")
                    }
                }
            }
            Text("Rally history", style = MaterialTheme.typography.titleLarge)
            if (game.rallies.isEmpty()) Text("No rallies were recorded.", color = palette.mutedText)
            game.rallies.forEach { rally ->
                val time = DateTimeFormatter.ofLocalizedTime(FormatStyle.MEDIUM).withZone(ZoneId.of(zone))
                    .format(Instant.parse(rally.at))
                Text(
                    "Rally ${rally.index} · $viewer ${rally.viewerScore}, $opponent ${rally.opponentScore} · $time",
                    style = MaterialTheme.typography.bodyMedium,
                    color = palette.mutedText,
                )
            }
        }
    }
}

private fun score(viewer: Int, opponent: Int) = "$viewer–$opponent"

private fun formatDate(value: String, zone: String) =
    DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withZone(ZoneId.of(zone)).format(Instant.parse(value))
