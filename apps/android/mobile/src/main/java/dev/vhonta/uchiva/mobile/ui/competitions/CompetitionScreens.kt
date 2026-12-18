package dev.vhonta.uchiva.mobile.ui.competitions

import android.graphics.Bitmap
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.toggleable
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
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.foundation.BorderStroke
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import dev.vhonta.uchiva.shared.scoreboard.ScoringMode
import kotlinx.coroutines.delay
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.unit.dp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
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
import dev.vhonta.uchiva.mobile.ui.theme.StatusBadge
import dev.vhonta.uchiva.mobile.ui.theme.UchivaStatus
import dev.vhonta.uchiva.shared.theme.UchivaTokens
import dev.vhonta.uchiva.mobile.ui.theme.badge
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

@Composable
internal fun Competitions(
    state: CompetitionScreenState,
    directory: PlayerDirectoryState,
    profile: Player,
    refresh: () -> Unit,
) {
    Text("Competitions", style = MaterialTheme.typography.titleLarge)
    OutlinedButton(
        onClick = refresh,
        enabled = !state.busy,
    ) { Text("Refresh competitions") }
    state.competitions?.let { competitions ->
        if (competitions.isEmpty()) Text("Create a competition to invite players and start scoring games.")
        competitions.sortedByDescending { it.isOpen }.forEach { competition ->
            Card(
                onClick = { state.openCompetition(competition.id) },
                enabled = !state.busy,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(competition.name, style = MaterialTheme.typography.titleMedium)
                    Text(competition.roster.joinToString(", ") { it.displayName })
                    StatusBadge(competition.badge)
                    Text(formatTime(competition.createdAt), style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
    directory.players?.let {
        CreateCompetitionForm(
            it,
            profile.id,
            directory.friendships.orEmpty().filterValues { status -> status == FriendshipStatus.Friends }.keys,
            state.busy,
            state::createCompetition,
        )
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
    Text("Create a competition", style = MaterialTheme.typography.titleMedium)
    if (players.size < 2) {
        Text("At least two players must register to create a competition.")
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
    Text(firstServe.description, style = MaterialTheme.typography.bodySmall)
    Text("Choose other players")
    for ((label, group) in listOf("Suggested friends" to suggested, "Other players" to others)) {
        if (group.isEmpty()) continue
        if (suggested.isNotEmpty()) Text(label, style = MaterialTheme.typography.labelLarge)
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
    ) {
        Text("Create competition")
    }
}

@Composable
internal fun CompetitionDetailScreen(
    state: CompetitionScreenState,
    profile: Player,
    loadAvatar: suspend (String) -> Bitmap?,
    back: () -> Unit,
) {
    val competition = state.competition ?: return
    val summary = competition.summary
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        IconButton(
            onClick = back,
            modifier = Modifier.semantics { contentDescription = "Back to competitions" },
            enabled = !state.busy,
        ) {
            Icon(painterResource(R.drawable.ic_back), null)
        }
        TextButton(onClick = state::refreshCompetition, enabled = !state.refreshingCompetition) { Text("Refresh") }
    }
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(summary.name, Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
        StatusBadge(summary.badge)
    }
    val games = remember(competition.games) {
        competition.games.sortedWith(
            compareByDescending<CompetitionGame> { it.createdAt }.thenByDescending { it.id },
        )
    }
    val (active, history) = games.partition { it.status == CompetitionGameStatus.InProgress }
    if (active.isNotEmpty()) {
        Text("Live games", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
        active.forEach { game ->
            CompetitionGameCard(game, summary, loadAvatar, !state.busy) { state.openCompetitionGame(game.id) }
        }
    }
    if (summary.isOpen) {
        if (summary.roster.any { it.id == profile.id }) {
            CompetitionGameForm(summary, profile.id, state.busy, state.foreground, state::watchReadiness, state::addCompetitionGame)
        }
    }
    Text("Roster", style = MaterialTheme.typography.titleMedium)
    val wins = remember(competition.games) {
        competition.games.mapNotNull { game ->
            game.winnerId.takeIf { game.status == CompetitionGameStatus.Finished }
        }.groupingBy { it }.eachCount()
    }
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            summary.roster.forEach { player ->
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PlayerAvatar(loadAvatar, player)
                    Column(Modifier.weight(1f)) {
                        Text(if (player.id == summary.organizer?.id) "${player.displayName} · Organizer" else player.displayName)
                        val count = wins[player.id] ?: 0
                        Text(if (count == 1) "1 win" else "$count wins", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
    }
    Text("Game history", style = MaterialTheme.typography.titleMedium)
    if (history.isEmpty()) Text(if (games.isEmpty()) "No games yet." else "No finished or abandoned games yet.")
    history.forEach { game ->
        CompetitionGameCard(game, summary, loadAvatar, !state.busy) { state.openCompetitionGame(game.id) }
    }
    if (summary.isOpen && summary.organizer?.id == profile.id) {
        EndCompetition(competition, state.busy, state::endCompetition)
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
    Card(onClick = onClick, enabled = enabled, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            game.scores.forEach { score ->
                val player = summary.scoringPlayer(score.playerId)
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PlayerAvatar(loadAvatar, player)
                    Text(player.displayName, Modifier.weight(1f))
                    Text(score.points.toString(), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                StatusBadge(game.status.badge)
                Text("First to ${game.target}", style = MaterialTheme.typography.bodySmall)
            }
            if (game.status == CompetitionGameStatus.Finished) Text(summary.result(game))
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
    Card(Modifier.fillMaxWidth()) {
        Column(
            Modifier.padding(UchivaTokens.spaceLarge.dp),
            verticalArrangement = Arrangement.spacedBy(UchivaTokens.spaceSmall.dp),
        ) {
            Text("Start a game", style = MaterialTheme.typography.titleMedium)
            if (fixedPair) {
                Text("${first?.displayName} vs ${other?.displayName}")
            } else {
                Text(first?.displayName.orEmpty())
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
                    onClick = { modeOverride = option }, modifier = Modifier.fillMaxWidth().semantics { selected = mode == option },
                    enabled = !busy,
                    border = BorderStroke(1.dp, if (mode == option) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = if (mode == option) Color(UchivaTokens.playerTints[0]) else Color.Transparent,
                        contentColor = if (mode == option) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                    ),
                ) { Text(if (mode == option) "${option.label} · Selected" else option.label) }
            }
            Button(
                onClick = {
                    if (first != null && second != null && first.id != second.id) {
                        addGame(CompetitionGameSetup(first.id, second.id, target, mode))
                    }
                },
                modifier = Modifier.fillMaxWidth(),
                enabled = !busy && first != null && second != null && first.id != second.id,
            ) { Text("Start game") }
        }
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
    CompetitionGameStatus.InProgress -> if (game.tied) "Tied" else "In progress"
}
