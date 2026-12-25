package dev.vhonta.uchiva.mobile.ui.competitions

import android.graphics.Bitmap
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.competitions.Competition
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGame
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGameSetup
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGameStatus
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionSummary
import dev.vhonta.uchiva.mobile.data.competitions.FirstServeStrategy
import dev.vhonta.uchiva.mobile.data.players.FriendshipStatus
import dev.vhonta.uchiva.mobile.data.players.Player
import dev.vhonta.uchiva.mobile.ui.players.PlayerAvatar
import dev.vhonta.uchiva.mobile.ui.players.PlayerDirectoryState
import dev.vhonta.uchiva.mobile.ui.theme.BarlowCondensedFamily
import dev.vhonta.uchiva.mobile.ui.theme.LocalUchivaPalette
import dev.vhonta.uchiva.mobile.ui.theme.StatusBadge
import dev.vhonta.uchiva.mobile.ui.theme.UchivaStatus
import dev.vhonta.uchiva.mobile.ui.theme.badge
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardBorder
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardColors
import dev.vhonta.uchiva.shared.scoreboard.ScoringMode
import kotlinx.coroutines.delay
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun Competitions(
    state: CompetitionScreenState,
    directory: PlayerDirectoryState,
    profile: Player,
    refresh: () -> Unit,
    showCreateSheet: Boolean,
    onShowCreateSheet: (Boolean) -> Unit,
) {
    val palette = LocalUchivaPalette.current
    val players = directory.players
    val canCreate = players != null && players.size >= 2
    Box(Modifier.fillMaxSize()) {
        PullToRefreshBox(
            isRefreshing = state.busy,
            onRefresh = refresh,
            modifier = Modifier.fillMaxSize(),
        ) {
            val sorted = remember(state.competitions) {
                state.competitions?.sortedByDescending { it.isOpen }
            }
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 6.dp, bottom = 92.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (sorted != null && sorted.isEmpty()) {
                    item {
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            colors = uchivaCardColors(),
                            border = uchivaCardBorder(),
                        ) {
                            Column(
                                Modifier.padding(20.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text("No competitions yet", style = MaterialTheme.typography.titleMedium)
                                Text(
                                    "Create a competition to invite players and start scoring games.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = palette.mutedText,
                                )
                            }
                        }
                    }
                }
                if (sorted != null) {
                    items(sorted, key = { it.id }) { competition ->
                        CompetitionSummaryCard(
                            competition = competition,
                            loadAvatar = directory::avatar,
                            enabled = !state.busy,
                            onClick = { state.openCompetition(competition.id) },
                        )
                    }
                }
            }
        }
        if (canCreate) {
            ExtendedFloatingActionButton(
                onClick = { onShowCreateSheet(true) },
                icon = { Icon(painterResource(R.drawable.ic_add), null) },
                text = { Text("New competition", fontWeight = FontWeight.SemiBold) },
                containerColor = MaterialTheme.colorScheme.primary,
                contentColor = MaterialTheme.colorScheme.onPrimary,
                modifier = Modifier.align(Alignment.BottomEnd).padding(16.dp),
            )
        }
    }

    if (showCreateSheet && players != null) {
        ModalBottomSheet(
            onDismissRequest = { if (!state.busy) onShowCreateSheet(false) },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = palette.card,
        ) {
            CreateCompetitionForm(
                players = players,
                organizerId = profile.id,
                friendIds = directory.friendships.orEmpty()
                    .filterValues { status -> status == FriendshipStatus.Friends }.keys,
                busy = state.busy,
                create = { name, roster, strategy ->
                    onShowCreateSheet(false)
                    state.createCompetition(name, roster, strategy)
                },
            )
        }
    }
}

@Composable
private fun CompetitionSummaryCard(
    competition: CompetitionSummary,
    loadAvatar: suspend (String) -> Bitmap?,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val palette = LocalUchivaPalette.current
    Card(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.fillMaxWidth(),
        colors = uchivaCardColors(),
        border = uchivaCardBorder(),
    ) {
        Column(
            Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    competition.name,
                    modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.titleMedium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                StatusBadge(competition.badge)
            }
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                AvatarStack(competition.roster.take(3), loadAvatar)
                Text(
                    competition.roster.joinToString(", ") { it.displayName },
                    modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.bodySmall,
                    color = palette.mutedText,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    formatTime(competition.createdAt),
                    style = MaterialTheme.typography.labelSmall,
                    color = palette.mutedText,
                )
            }
        }
    }
}

@Composable
private fun AvatarStack(players: List<Player>, loadAvatar: suspend (String) -> Bitmap?) {
    val palette = LocalUchivaPalette.current
    Box(Modifier.width((28 + (players.size - 1).coerceAtLeast(0) * 18).dp).height(28.dp)) {
        players.forEachIndexed { index, player ->
            val tint = palette.playerTints[index % palette.playerTints.size]
            val fg = if (index == 0) palette.chartFirst else if (index == 1) palette.chartSecond else palette.text
            Box(Modifier.offset(x = (index * 18).dp)) {
                PlayerAvatar(loadAvatar, player, size = 28.dp, containerColor = tint, contentColor = fg)
            }
        }
    }
}

@Composable
private fun CreateCompetitionForm(
    players: List<Player>,
    organizerId: String,
    friendIds: Set<String>,
    busy: Boolean,
    create: (String, List<String>, FirstServeStrategy) -> Unit,
) {
    val palette = LocalUchivaPalette.current
    var name by rememberSaveable(organizerId) { mutableStateOf("") }
    var firstServe by rememberSaveable(organizerId) { mutableStateOf(FirstServeStrategy.Alternate) }
    var showStrategies by remember { mutableStateOf(false) }
    var choices by rememberSaveable(organizerId) { mutableStateOf(hashMapOf<String, Boolean>()) }
    fun isSelected(id: String) = choices[id] ?: (id in friendIds)
    val participants = players.filter { it.id != organizerId }
    val selectedPlayers = players.filter { player ->
        player.id == organizerId || isSelected(player.id)
    }
    val (suggested, others) = participants.partition { it.id in friendIds }
    val roster = selectedPlayers.map { it.id }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("New competition", style = MaterialTheme.typography.headlineSmall)
        if (players.size < 2) {
            Text("At least two players must register to create a competition.", color = palette.mutedText)
            Spacer(Modifier.height(16.dp))
            return
        }
        OutlinedTextField(
            value = name,
            onValueChange = { name = it },
            label = { Text("Competition name") },
            singleLine = true,
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
        )
        if (selectedPlayers.size >= 2) {
            val date = LocalDate.now().format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM))
            val first = selectedPlayers[0].displayName
            val second = selectedPlayers[1].displayName
            val matchup = if (selectedPlayers.size == 2) "$first vs $second"
            else "$first, $second +${selectedPlayers.size - 2}"
            val suggestion = "$matchup · $date"
            OutlinedButton(onClick = { name = suggestion }, enabled = !busy) { Text(suggestion) }
        }
        Text("First serve", style = MaterialTheme.typography.labelLarge)
        Box {
            OutlinedButton(onClick = { showStrategies = true }, enabled = !busy) { Text(firstServe.label) }
            DropdownMenu(expanded = showStrategies, onDismissRequest = { showStrategies = false }) {
                FirstServeStrategy.entries.forEach { strategy ->
                    DropdownMenuItem(text = { Text(strategy.label) }, onClick = {
                        firstServe = strategy
                        showStrategies = false
                    })
                }
            }
        }
        Text(firstServe.description, style = MaterialTheme.typography.bodySmall, color = palette.mutedText)
        Text("Roster", style = MaterialTheme.typography.labelLarge)
        for ((label, group) in listOf("Suggested friends" to suggested, "Other players" to others)) {
            if (group.isEmpty()) continue
            if (suggested.isNotEmpty()) {
                Text(label, style = MaterialTheme.typography.labelMedium, color = palette.mutedText)
            }
            group.forEach { player ->
                val checked = isSelected(player.id)
                Row(
                    modifier = Modifier.fillMaxWidth().toggleable(
                        value = checked,
                        enabled = !busy,
                        role = Role.Checkbox,
                        onValueChange = { select ->
                            choices = HashMap(choices).apply { put(player.id, select) }
                        },
                    ).padding(vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Checkbox(checked = checked, onCheckedChange = null, enabled = !busy)
                    Text(player.displayName)
                }
            }
        }
        Button(
            onClick = { create(name.trim(), roster, firstServe) },
            enabled = !busy && name.isNotBlank() && roster.size >= 2,
            modifier = Modifier.fillMaxWidth().height(48.dp),
        ) { Text("Create competition", fontWeight = FontWeight.SemiBold) }
        Spacer(Modifier.height(16.dp))
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun CompetitionDetailScreen(
    state: CompetitionScreenState,
    profile: Player,
    loadAvatar: suspend (String) -> Bitmap?,
    back: () -> Unit,
    showStartSheet: Boolean,
    onShowStartSheet: (Boolean) -> Unit,
) {
    val palette = LocalUchivaPalette.current
    val competition = state.competition ?: return
    val summary = competition.summary
    val canStart = summary.isOpen && summary.roster.any { it.id == profile.id }
    val games = remember(competition.games) {
        competition.games.sortedWith(
            compareByDescending<CompetitionGame> { it.createdAt }.thenByDescending { it.id },
        )
    }
    val (active, history) = remember(games) { games.partition { it.status == CompetitionGameStatus.InProgress } }
    val wins = remember(competition.games) {
        competition.games.mapNotNull { game ->
            game.winnerId.takeIf { game.status == CompetitionGameStatus.Finished }
        }.groupingBy { it }.eachCount()
    }

    Column(Modifier.fillMaxSize()) {
        TopAppBar(
            title = {
                Text(
                    summary.name,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    style = MaterialTheme.typography.titleLarge,
                )
            },
            navigationIcon = {
                IconButton(
                    onClick = back,
                    enabled = !state.busy,
                    modifier = Modifier.semantics { contentDescription = "Back to competitions" },
                ) { Icon(painterResource(R.drawable.ic_back), null) }
            },
            actions = {
                StatusBadge(summary.badge, modifier = Modifier.padding(end = 12.dp))
            },
            colors = TopAppBarDefaults.topAppBarColors(
                containerColor = palette.canvas,
                titleContentColor = palette.text,
                navigationIconContentColor = palette.text,
            ),
            windowInsets = WindowInsets(0),
        )
        Box(Modifier.weight(1f).fillMaxWidth()) {
            PullToRefreshBox(
                isRefreshing = state.refreshingCompetition,
                onRefresh = state::refreshCompetition,
                modifier = Modifier.fillMaxSize(),
            ) {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 96.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (active.isNotEmpty()) {
                        item {
                            Text("Live games", style = MaterialTheme.typography.titleMedium)
                        }
                        items(active, key = { it.id }) { game ->
                            CompetitionGameCard(game, summary, loadAvatar, !state.busy) {
                                state.openCompetitionGame(game.id)
                            }
                        }
                    }
                    item {
                        Text("Roster", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(top = 4.dp))
                    }
                    item {
                        Card(
                            Modifier.fillMaxWidth(),
                            colors = uchivaCardColors(),
                            border = uchivaCardBorder(),
                        ) {
                            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                summary.roster.forEachIndexed { idx, player ->
                                    if (idx > 0) HorizontalDivider(color = palette.border.copy(alpha = 0.6f))
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        PlayerAvatar(
                                            loadAvatar,
                                            player,
                                            size = 36.dp,
                                            containerColor = palette.playerTints[idx % palette.playerTints.size],
                                        )
                                        Column(Modifier.weight(1f)) {
                                            Text(
                                                if (player.id == summary.organizer?.id) "${player.displayName} · Organizer"
                                                else player.displayName,
                                                style = MaterialTheme.typography.bodyLarge,
                                                fontWeight = FontWeight.Medium,
                                            )
                                        }
                                        val count = wins[player.id] ?: 0
                                        Text(
                                            if (count == 1) "1 win" else "$count wins",
                                            style = MaterialTheme.typography.labelLarge,
                                            color = palette.mutedText,
                                        )
                                    }
                                }
                            }
                        }
                    }
                    item {
                        Text("Game history", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(top = 4.dp))
                    }
                    if (history.isEmpty()) {
                        item {
                            Text(
                                if (games.isEmpty()) "No games yet." else "No finished or abandoned games yet.",
                                color = palette.mutedText,
                            )
                        }
                    } else {
                        items(history, key = { it.id }) { game ->
                            CompetitionGameCard(game, summary, loadAvatar, !state.busy) {
                                state.openCompetitionGame(game.id)
                            }
                        }
                    }
                    if (summary.isOpen && summary.organizer?.id == profile.id) {
                        item {
                            EndCompetition(competition, state.busy, state::endCompetition)
                        }
                    }
                }
            }
            if (canStart) {
                ExtendedFloatingActionButton(
                    onClick = { onShowStartSheet(true) },
                    icon = { Icon(painterResource(R.drawable.ic_add), null) },
                    text = { Text("Start game", fontWeight = FontWeight.SemiBold) },
                    containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary,
                    modifier = Modifier.align(Alignment.BottomEnd).padding(16.dp),
                )
            }
        }
    }

    if (showStartSheet && canStart) {
        ModalBottomSheet(
            onDismissRequest = { if (!state.busy) onShowStartSheet(false) },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = palette.card,
        ) {
            CompetitionGameForm(
                summary = summary,
                playerId = profile.id,
                busy = state.busy,
                foreground = state.foreground,
                watchReadiness = state::watchReadiness,
                addGame = { setup ->
                    onShowStartSheet(false)
                    state.addCompetitionGame(setup)
                },
            )
        }
    }
}

@Composable
private fun CompetitionGameCard(
    game: CompetitionGame,
    summary: CompetitionSummary,
    loadAvatar: suspend (String) -> Bitmap?,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val palette = LocalUchivaPalette.current
    val players = game.scores.map { summary.scoringPlayer(it.playerId) }
    val scoreText = game.scores.joinToString(" – ") { it.points.toString() }
    Card(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.fillMaxWidth(),
        colors = uchivaCardColors(),
        border = BorderStroke(
            1.dp,
            if (game.status == CompetitionGameStatus.InProgress) palette.action.copy(alpha = 0.45f)
            else palette.border,
        ),
    ) {
        Row(
            Modifier.fillMaxWidth().padding(14.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            AvatarStack(players, loadAvatar)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    players.joinToString(" vs ") { it.displayName },
                    style = MaterialTheme.typography.titleMedium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    StatusBadge(
                        status = game.status.badge,
                        label = if (game.status == CompetitionGameStatus.Finished) summary.result(game) else game.status.badge.label,
                    )
                    Text("To ${game.target}", style = MaterialTheme.typography.labelSmall, color = palette.mutedText)
                }
            }
            Text(
                scoreText,
                fontFamily = BarlowCondensedFamily,
                fontSize = 28.sp,
                fontWeight = FontWeight.Bold,
                style = MaterialTheme.typography.titleLarge.copy(fontFeatureSettings = "tnum"),
                color = palette.text,
            )
        }
    }
}

@Composable
private fun CompetitionGameForm(
    summary: CompetitionSummary,
    playerId: String,
    busy: Boolean,
    foreground: Boolean,
    watchReadiness: suspend (String, String) -> Boolean,
    addGame: (CompetitionGameSetup) -> Unit,
) {
    val palette = LocalUchivaPalette.current
    var secondId by rememberSaveable(summary.id) { mutableStateOf("") }
    var target by rememberSaveable(summary.id) { mutableStateOf(11) }
    val first = summary.roster.find { it.id == playerId }
    val other = summary.roster.filterNot { it.id == playerId }.firstOrNull()
    val fixedPair = summary.roster.size == 2 && first != null && other != null
    val second = if (fixedPair) other else summary.roster.find { it.id == secondId }
    var modeOverride by rememberSaveable(summary.id) { mutableStateOf<ScoringMode?>(null) }
    var ready by remember(summary.id, first?.id, second?.id) { mutableStateOf(false) }
    LaunchedEffect(summary.id, first?.id, second?.id, foreground) {
        if (!foreground || first == null || second == null) return@LaunchedEffect
        while (true) {
            ready = watchReadiness(first.id, second.id)
            delay(30_000)
        }
    }
    val mode = modeOverride ?: if (ready) ScoringMode.TwoWatch else ScoringMode.Single
    Column(
        Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("Start a game", style = MaterialTheme.typography.headlineSmall)
        if (fixedPair) {
            Text(
                "${first?.displayName} vs ${other?.displayName}",
                style = MaterialTheme.typography.titleMedium,
                color = palette.mutedText,
            )
        } else {
            Text(first?.displayName.orEmpty(), style = MaterialTheme.typography.titleMedium)
            CompetitionPicker(
                label = "Opponent",
                selection = second?.displayName.orEmpty(),
                options = summary.roster.filterNot { it.id == playerId },
                enabled = !busy,
                select = { secondId = it.id },
            )
        }
        Text("Play to", style = MaterialTheme.typography.labelLarge)
        val targets = listOf(11, 21)
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
            targets.forEachIndexed { index, points ->
                SegmentedButton(
                    selected = target == points,
                    onClick = { target = points },
                    enabled = !busy,
                    shape = SegmentedButtonDefaults.itemShape(index, targets.size),
                ) { Text("$points points") }
            }
        }
        Text("Scoring", style = MaterialTheme.typography.labelLarge)
        ScoringMode.entries.forEach { option ->
            OutlinedButton(
                onClick = { modeOverride = option },
                modifier = Modifier.fillMaxWidth().semantics { selected = mode == option },
                enabled = !busy,
                border = BorderStroke(
                    1.dp,
                    if (mode == option) MaterialTheme.colorScheme.primary else palette.border,
                ),
                colors = ButtonDefaults.outlinedButtonColors(
                    containerColor = if (mode == option) palette.playerTints[0] else Color.Transparent,
                    contentColor = if (mode == option) MaterialTheme.colorScheme.primary else palette.text,
                ),
            ) { Text(if (mode == option) "${option.label} · Selected" else option.label) }
        }
        Button(
            onClick = {
                if (first != null && second != null && first.id != second.id) {
                    addGame(CompetitionGameSetup(first.id, second.id, target, mode))
                }
            },
            modifier = Modifier.fillMaxWidth().height(48.dp),
            enabled = !busy && first != null && second != null && first.id != second.id,
        ) { Text("Start game", fontWeight = FontWeight.SemiBold) }
        Spacer(Modifier.height(16.dp))
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CompetitionPicker(
    label: String,
    selection: String,
    options: List<Player>,
    enabled: Boolean,
    select: (Player) -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(
        expanded = enabled && expanded,
        onExpandedChange = { expanded = it && enabled },
        modifier = Modifier.fillMaxWidth(),
    ) {
        OutlinedTextField(
            value = selection,
            onValueChange = {},
            label = { Text(label) },
            readOnly = true,
            singleLine = true,
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = enabled && expanded) },
            enabled = enabled,
            modifier = Modifier.fillMaxWidth()
                .menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable, enabled),
        )
        ExposedDropdownMenu(expanded = enabled && expanded, onDismissRequest = { expanded = false }) {
            options.forEach { player ->
                DropdownMenuItem(
                    text = { Text(player.displayName) },
                    onClick = {
                        expanded = false
                        select(player)
                    },
                )
            }
        }
    }
}

@Composable
private fun EndCompetition(competition: Competition, busy: Boolean, end: () -> Unit) {
    var confirm by rememberSaveable(competition.summary.id) { mutableStateOf(false) }
    TextButton(
        onClick = { confirm = true },
        enabled = !busy,
        colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
    ) { Text("End competition") }
    if (confirm) {
        val unfinished = competition.games.count { it.status == CompetitionGameStatus.InProgress }
        AlertDialog(
            onDismissRequest = { confirm = false },
            title = { Text("End this competition?") },
            text = {
                Text(
                    when (unfinished) {
                        0 -> "Players won’t be able to add more games."
                        1 -> "The unfinished game will be marked Abandoned. Its score will be saved."
                        else -> "All $unfinished unfinished games will be marked Abandoned. Their scores will be saved."
                    },
                )
            },
            dismissButton = { TextButton(onClick = { confirm = false }) { Text("Keep open") } },
            confirmButton = {
                Button(
                    onClick = {
                        confirm = false
                        end()
                    },
                    enabled = !busy,
                ) { Text("End competition") }
            },
        )
    }
}

private val CompetitionSummary.badge: UchivaStatus get() = if (isOpen) UchivaStatus.Open else UchivaStatus.Ended

internal fun CompetitionSummary.scoringPlayer(id: String): Player =
    roster.find { it.id == id } ?: Player(id, "Player")

internal fun CompetitionSummary.result(game: CompetitionGame): String = when (game.status) {
    CompetitionGameStatus.Abandoned -> "Abandoned"
    CompetitionGameStatus.Finished -> "${scoringPlayer(requireNotNull(game.winnerId)).displayName} won"
    CompetitionGameStatus.InProgress -> if (game.tied) "Tied" else "Live"
}
