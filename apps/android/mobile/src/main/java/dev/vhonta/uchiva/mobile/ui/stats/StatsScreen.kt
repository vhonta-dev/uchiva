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
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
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
import dev.vhonta.uchiva.mobile.ui.i18n.LocalAppLanguage
import dev.vhonta.uchiva.mobile.ui.i18n.asString
import dev.vhonta.uchiva.mobile.ui.theme.BarlowCondensedFamily
import dev.vhonta.uchiva.mobile.ui.theme.LocalUchivaPalette
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardBorder
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardColors
import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun StatsScreen(
    state: StatsScreenState, viewer: String, onOpenScoreboard: (StatsGame) -> Unit,
) {
    val palette = LocalUchivaPalette.current
    val locale = LocalAppLanguage.current.locale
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
            val pickerOpponents = buildList {
                if (opponent != null && state.opponents.orEmpty().none { it.id == opponent.id }) {
                    add(opponent)
                }
                addAll(state.opponents.orEmpty())
            }
            if (pickerOpponents.isNotEmpty()) {
                item {
                    var expanded by rememberSaveable { mutableStateOf(false) }
                    Box {
                        OutlinedButton(onClick = { expanded = true }) {
                            Text(stringResource(R.string.stats_opponent_label, opponent?.name.orEmpty()))
                        }
                        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                            pickerOpponents.forEach { option ->
                                DropdownMenuItem(text = { Text(option.name) }, onClick = {
                                    expanded = false
                                    state.select(option)
                                })
                            }
                        }
                    }
                }
            }
            if (state.opponents?.isEmpty() == true && opponent == null && state.error == null) {
                item {
                    Card(Modifier.fillMaxWidth(), colors = uchivaCardColors(), border = uchivaCardBorder()) {
                        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(stringResource(R.string.stats_empty_title), style = MaterialTheme.typography.titleMedium)
                            Text(
                                stringResource(R.string.stats_empty_body),
                                color = palette.mutedText,
                            )
                        }
                    }
                }
            }
            if (record != null && opponent != null) {
                if (record.games == 0) {
                    item { Text(stringResource(R.string.stats_no_games_with, opponent.name), color = palette.mutedText) }
                } else {
                    item { RecordPanel(record, viewer, opponent.name) }
                    if (record.weeks.isNotEmpty() || record.months.isNotEmpty()) {
                        item { WinTrends(record.weeks, record.months, viewer, opponent.name) }
                    }
                    item { Text(stringResource(R.string.stats_finished_games), style = MaterialTheme.typography.titleLarge) }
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
                                            stringResource(
                                                R.string.stats_game_winner_date,
                                                if (statsGame.viewerWon) viewer else opponent.name,
                                                formatDate(statsGame.createdAt, record.timeZone, locale),
                                            ),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = palette.mutedText,
                                        )
                                    }
                                    Icon(painterResource(R.drawable.ic_chevron_right), null, tint = palette.mutedText)
                                }
                            }
                        }
                        if (page.games.isEmpty()) {
                            item { Text(stringResource(R.string.stats_empty_page), color = palette.mutedText) }
                        }
                        if (state.hasPrevious || page.nextCursor != null) {
                            item {
                                Row(
                                    Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    TextButton(onClick = state::previousPage, enabled = state.hasPrevious && !state.loading) {
                                        Text(stringResource(R.string.action_previous))
                                    }
                                    Text(
                                        stringResource(R.string.stats_page_number, state.pageNumber),
                                        style = MaterialTheme.typography.labelLarge,
                                        color = palette.mutedText,
                                    )
                                    TextButton(onClick = { state.nextPage() }, enabled = page.nextCursor != null && !state.loading) {
                                        Text(stringResource(R.string.action_next))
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
                        Text(err.asString(), color = MaterialTheme.colorScheme.error)
                        TextButton(onClick = state::retry) { Text(stringResource(R.string.action_retry)) }
                    }
                }
            }
        }
    }
}

@Composable
private fun RecordPanel(record: PairStats, viewer: String, opponent: String) {
    val palette = LocalUchivaPalette.current
    val viewerLabel = stringResource(R.string.stats_player_you, viewer)
    val winShort = stringResource(R.string.stats_form_win_short)
    val lossShort = stringResource(R.string.stats_form_loss_short)
    val winCd = stringResource(R.string.stats_form_win_cd)
    val lossCd = stringResource(R.string.stats_form_loss_cd)
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(
            stringResource(R.string.stats_record_summary, record.games, record.excludedGames),
            style = MaterialTheme.typography.bodySmall,
            color = palette.mutedText,
        )
        val viewerTint = palette.playerTints[0]
        val opponentTint = palette.playerTints[1]
        if (LocalDensity.current.fontScale >= 1.4f) {
            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                PlayerRecordCard(viewerLabel, record.viewer, Modifier.fillMaxWidth(), viewerTint, palette.chartFirst)
                PlayerRecordCard(opponent, record.opponent, Modifier.fillMaxWidth(), opponentTint, palette.chartSecond)
            }
        } else {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                PlayerRecordCard(viewerLabel, record.viewer, Modifier.weight(1f), viewerTint, palette.chartFirst)
                PlayerRecordCard(opponent, record.opponent, Modifier.weight(1f), opponentTint, palette.chartSecond)
            }
        }
        record.currentStreak?.let {
            Text(
                stringResource(
                    R.string.stats_current_streak,
                    if (it.viewerWon) viewer else opponent,
                    it.length,
                ),
                style = MaterialTheme.typography.bodyMedium,
                color = palette.mutedText,
            )
        }
        if (record.form.isNotEmpty()) {
            Text(stringResource(R.string.stats_recent_form), style = MaterialTheme.typography.titleMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                record.form.forEach { won ->
                    Box(
                        Modifier
                            .size(30.dp)
                            .background(if (won) palette.openBg else palette.abandonedBg, RoundedCornerShape(8.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            if (won) winShort else lossShort,
                            Modifier.clearAndSetSemantics { contentDescription = if (won) winCd else lossCd },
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
    val locale = LocalAppLanguage.current.locale
    Card(
        modifier,
        colors = CardDefaults.cardColors(containerColor = tint),
        border = uchivaCardBorder(),
    ) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(name, style = MaterialTheme.typography.titleMedium)
            Text(
                pluralStringResource(R.plurals.plural_wins, record.wins, record.wins),
                fontFamily = BarlowCondensedFamily,
                fontSize = 32.sp,
                fontWeight = FontWeight.Bold,
                color = ink,
                style = MaterialTheme.typography.headlineSmall.copy(fontFeatureSettings = "tnum"),
            )
            Text(
                pluralStringResource(R.plurals.plural_points, record.points, record.points),
                style = MaterialTheme.typography.bodyMedium,
            )
            Text(
                record.pointShare?.let {
                    val percent = NumberFormat.getPercentInstance(locale).apply { maximumFractionDigits = 1 }.format(it)
                    stringResource(R.string.stats_point_share, percent)
                } ?: stringResource(R.string.stats_not_enough_games),
                style = MaterialTheme.typography.bodySmall,
                color = palette.mutedText,
            )
            Text(
                stringResource(R.string.stats_longest_streak, record.longestStreak),
                style = MaterialTheme.typography.bodySmall,
                color = palette.mutedText,
            )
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
    val locale = LocalAppLanguage.current.locale
    val winner = if (game.viewerWon) viewer else opponent
    val backCd = stringResource(R.string.scoreboard_back_stats_cd)
    Column(Modifier.fillMaxSize()) {
        TopAppBar(
            title = { Text(stringResource(R.string.stats_game_progression), style = MaterialTheme.typography.titleLarge) },
            navigationIcon = {
                IconButton(
                    onClick = onBack,
                    modifier = Modifier.semantics { contentDescription = backCd },
                ) { Icon(painterResource(R.drawable.ic_back), null) }
            },
            actions = {
                TextButton(onClick = { onOpenScoreboard(game) }) { Text(stringResource(R.string.scoreboard_title)) }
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
                Text(
                    stringResource(R.string.stats_game_winner_date, winner, formatDate(game.createdAt, zone, locale)),
                    color = palette.mutedText,
                )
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
                    Text(stringResource(R.string.stats_lead_changes, game.leadChanges), style = MaterialTheme.typography.bodyMedium)
                    Text(
                        stringResource(
                            R.string.stats_largest_leads,
                            viewer,
                            game.viewerBiggestLead,
                            opponent,
                            game.opponentBiggestLead,
                        ),
                        style = MaterialTheme.typography.bodyMedium,
                        color = palette.mutedText,
                    )
                    Button(onClick = { onOpenScoreboard(game) }, modifier = Modifier.padding(top = 4.dp)) {
                        Text(stringResource(R.string.stats_open_scoreboard))
                    }
                }
            }
            Text(stringResource(R.string.scoreboard_rally_history), style = MaterialTheme.typography.titleLarge)
            if (game.rallies.isEmpty()) Text(stringResource(R.string.stats_no_rallies), color = palette.mutedText)
            game.rallies.forEach { rally ->
                val time = DateTimeFormatter.ofLocalizedTime(FormatStyle.MEDIUM)
                    .withLocale(locale)
                    .withZone(ZoneId.of(zone))
                    .format(Instant.parse(rally.at))
                Text(
                    stringResource(
                        R.string.stats_rally_row,
                        rally.index,
                        viewer,
                        rally.viewerScore,
                        opponent,
                        rally.opponentScore,
                        time,
                    ),
                    style = MaterialTheme.typography.bodyMedium,
                    color = palette.mutedText,
                )
            }
        }
    }
}

private fun score(viewer: Int, opponent: Int) = "$viewer–$opponent"

private fun formatDate(value: String, zone: String, locale: Locale) =
    DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)
        .withLocale(locale)
        .withZone(ZoneId.of(zone))
        .format(Instant.parse(value))
