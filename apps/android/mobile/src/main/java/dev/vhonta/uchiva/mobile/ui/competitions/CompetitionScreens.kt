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
import dev.vhonta.uchiva.mobile.data.players.RosterRole
import dev.vhonta.uchiva.mobile.ui.players.PlayerAvatar
import dev.vhonta.uchiva.mobile.ui.players.PlayerDirectoryState
import dev.vhonta.uchiva.mobile.ui.players.PlayerSearch
import dev.vhonta.uchiva.mobile.ui.players.rememberPlayerSearch
import dev.vhonta.uchiva.mobile.ui.theme.BarlowCondensedFamily
import dev.vhonta.uchiva.mobile.ui.theme.LocalUchivaPalette
import dev.vhonta.uchiva.mobile.ui.theme.StatusBadge
import dev.vhonta.uchiva.mobile.ui.theme.UchivaStatus
import dev.vhonta.uchiva.mobile.ui.theme.badge
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardBorder
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardColors
import dev.vhonta.uchiva.shared.scoreboard.ScoringMode
import kotlinx.coroutines.CancellationException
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
        ExtendedFloatingActionButton(
            onClick = { onShowCreateSheet(true) },
            icon = { Icon(painterResource(R.drawable.ic_add), null) },
            text = { Text("New competition", fontWeight = FontWeight.SemiBold) },
            containerColor = MaterialTheme.colorScheme.primary,
            contentColor = MaterialTheme.colorScheme.onPrimary,
            modifier = Modifier.align(Alignment.BottomEnd).padding(16.dp),
        )
    }

    if (showCreateSheet) {
        ModalBottomSheet(
            onDismissRequest = { if (!state.busy) onShowCreateSheet(false) },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = palette.card,
        ) {
            CreateCompetitionForm(
                directory = directory,
                organizer = profile,
                busy = state.busy,
                create = { name, playerIds, operatorIds, guests, strategy ->
                    onShowCreateSheet(false)
                    state.createCompetition(name, playerIds, operatorIds, guests, strategy)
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
                    competition.roster.joinToString(", ") { member ->
                        when (member.role) {
                            RosterRole.Guest -> "${member.displayName} (Guest)"
                            RosterRole.Operator -> "${member.displayName} (Op)"
                            RosterRole.Player -> member.displayName
                        }
                    },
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
    directory: PlayerDirectoryState,
    organizer: Player,
    busy: Boolean,
    create: (String, List<String>, List<String>, List<String>, FirstServeStrategy) -> Unit,
) {
    val palette = LocalUchivaPalette.current
    val organizerId = organizer.id
    val search = rememberPlayerSearch(organizerId, directory)
    var frequent by remember(organizerId) { mutableStateOf(emptyList<Player>()) }
    var suggestionError by remember(organizerId) { mutableStateOf<String?>(null) }
    LaunchedEffect(organizerId) {
        try {
            frequent = directory.rosterSuggestions()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            suggestionError = error.message ?: "Frequent opponents are unavailable."
        }
    }
    var name by rememberSaveable(organizerId) { mutableStateOf("") }
    var firstServe by rememberSaveable(organizerId) { mutableStateOf(FirstServeStrategy.Alternate) }
    var showStrategies by remember { mutableStateOf(false) }
    var organizerIsOperator by rememberSaveable(organizerId) { mutableStateOf(false) }
    var choices by rememberSaveable(organizerId) { mutableStateOf(hashMapOf<String, String>()) }
    var chosenNames by rememberSaveable(organizerId) { mutableStateOf(hashMapOf<String, String>()) }
    var guestDraft by rememberSaveable(organizerId) { mutableStateOf("") }
    var guests by rememberSaveable(organizerId) { mutableStateOf(listOf<String>()) }
    var guestError by remember { mutableStateOf<String?>(null) }

    val friends = directory.relationships.orEmpty()
        .filter { it.status == FriendshipStatus.Friends }
        .map { it.player }
        .sortedWith(compareBy({ it.displayName.lowercase() }, { it.id }))
    val friendIds = friends.mapTo(mutableSetOf()) { it.id }
    val opponents = frequent.filterNot { it.id in friendIds }
    val suggestedIds = (friends + opponents).mapTo(mutableSetOf()) { it.id }
    val results = search.players.filterNot { it.id in suggestedIds }
    val visibleIds = (friends + opponents + results).mapTo(mutableSetOf()) { it.id }
    val previousChoices = chosenNames.map { (id, name) -> Player(id, name) }
        .sortedWith(compareBy({ it.displayName.lowercase() }, { it.id }))
    val players = (listOf(organizer) + friends + opponents + results + previousChoices).distinctBy { it.id }

    fun select(player: Player, role: RosterRole?) {
        choices = HashMap(choices).apply { put(player.id, role?.wireValue.orEmpty()) }
        chosenNames = HashMap(chosenNames).apply {
            if (role == null) remove(player.id) else put(player.id, player.displayName)
        }
    }

    fun selectedRole(id: String): RosterRole? {
        if (id == organizerId) return if (organizerIsOperator) RosterRole.Operator else RosterRole.Player
        val saved = choices[id]
        if (saved != null) return if (saved.isEmpty()) null else RosterRole.read(saved)
        return if (id in friendIds) RosterRole.Player else null
    }

    val selectedPlayerIds = players.filter { selectedRole(it.id) == RosterRole.Player }.map { it.id }
    val selectedOperatorIds = players.filter { selectedRole(it.id) == RosterRole.Operator }.map { it.id }
    val competitorNames = players.filter { selectedRole(it.id) != null }.map { it.displayName } + guests
    val selected = previousChoices.filterNot { it.id in visibleIds }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("New competition", style = MaterialTheme.typography.headlineSmall)
        OutlinedTextField(
            value = name,
            onValueChange = { name = it },
            label = { Text("Competition name") },
            singleLine = true,
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
        )
        if (competitorNames.size >= 2) {
            val date = LocalDate.now().format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM))
            val first = competitorNames[0]
            val second = competitorNames[1]
            val matchup = if (competitorNames.size == 2) "$first vs $second"
            else "$first, $second +${competitorNames.size - 2}"
            val suggestion = "$matchup · $date"
            OutlinedButton(onClick = { name = suggestion }, enabled = !busy) { Text(suggestion) }
        }
        Text("Your role", style = MaterialTheme.typography.labelLarge)
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
            listOf(false to "Player", true to "Operator").forEachIndexed { index, (isOp, label) ->
                SegmentedButton(
                    selected = organizerIsOperator == isOp,
                    onClick = { organizerIsOperator = isOp },
                    enabled = !busy,
                    shape = SegmentedButtonDefaults.itemShape(index, 2),
                ) { Text(label) }
            }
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
        Text("Registered members", style = MaterialTheme.typography.labelLarge)
        if (directory.relationshipError != null) Text("Friend suggestions are unavailable.", color = palette.mutedText)
        if (suggestionError != null) Text("Frequent opponents are unavailable.", color = palette.mutedText)
        PlayerSearch(search, enabled = !busy)
        if (search.players.isNotEmpty() && results.isEmpty()) Text("Matching players are in your suggestions.", color = palette.mutedText)
        for ((label, group) in listOf(
            "Suggested friends" to friends,
            "Frequent opponents" to opponents,
            "Selected players" to selected,
            "Search results" to results,
        )) {
            if (group.isEmpty()) continue
            Text(label, style = MaterialTheme.typography.labelMedium, color = palette.mutedText)
            group.forEach { player ->
                val role = selectedRole(player.id)
                val checked = role != null
                Row(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier.weight(1f).toggleable(
                            value = checked,
                            enabled = !busy,
                            role = Role.Checkbox,
                            onValueChange = { checked ->
                                select(player, if (checked) RosterRole.Player else null)
                            },
                        ).padding(vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Checkbox(checked = checked, onCheckedChange = null, enabled = !busy)
                        Text(player.displayName)
                    }
                    if (role != null) {
                        TextButton(
                            onClick = {
                                val next = if (role == RosterRole.Operator) RosterRole.Player else RosterRole.Operator
                                select(player, next)
                            },
                            enabled = !busy,
                        ) {
                            Text(if (role == RosterRole.Operator) "Operator" else "Player")
                        }
                    }
                }
            }
        }
        Text("Guests", style = MaterialTheme.typography.labelLarge)
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            OutlinedTextField(
                value = guestDraft,
                onValueChange = {
                    guestDraft = it
                    guestError = null
                },
                label = { Text("Guest name") },
                singleLine = true,
                enabled = !busy,
                modifier = Modifier.weight(1f),
            )
            OutlinedButton(
                onClick = {
                    val trimmed = guestDraft.trim()
                    when {
                        trimmed.isEmpty() -> guestError = "Enter a guest display name."
                        trimmed.length > 160 -> guestError = "Up to 160 characters."
                        guests.any { it.equals(trimmed, ignoreCase = true) } ->
                            guestError = "Guest already added."
                        else -> {
                            guests = guests + trimmed
                            guestDraft = ""
                            guestError = null
                        }
                    }
                },
                enabled = !busy && guestDraft.isNotBlank(),
            ) { Text("Add") }
        }
        guestError?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) }
        guests.forEach { guestName ->
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("$guestName · Guest", style = MaterialTheme.typography.bodyMedium)
                TextButton(
                    onClick = { guests = guests.filterNot { it == guestName } },
                    enabled = !busy,
                ) { Text("Remove") }
            }
        }
        Text(
            "${competitorNames.size} competitors (${selectedPlayerIds.size} players, ${selectedOperatorIds.size} operators, ${guests.size} guests)",
            style = MaterialTheme.typography.bodySmall,
            color = palette.mutedText,
        )
        Button(
            onClick = { create(name.trim(), selectedPlayerIds, selectedOperatorIds, guests, firstServe) },
            enabled = !busy && name.isNotBlank() && competitorNames.size >= 2,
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
    val competition = state.competition ?: run {
        TextButton(onClick = back) { Text("Back to competitions") }
        return
    }
    val summary = competition.summary
    val onRoster = summary.roster.any { it.id == profile.id }
    val viewerMember = summary.roster.find { it.id == profile.id }
    val competitors = remember(summary.roster) { summary.roster.filter { it.isCompetitor } }
    val canStart = summary.isOpen && onRoster && competitors.size >= 2
    val isOrganizer = summary.organizer?.id == profile.id
    val hasActiveOperatedForOthers = remember(competition.games, profile.id) {
        competition.games.any {
            it.status == CompetitionGameStatus.InProgress &&
                it.creatorId == profile.id &&
                it.scores.none { score -> score.playerId == profile.id }
        }
    }
    val viewerPlayingLive = remember(competition.games, profile.id) {
        competition.games.any {
            it.status == CompetitionGameStatus.InProgress &&
                it.scores.any { score -> score.playerId == profile.id }
        }
    }
    var guestNameInput by rememberSaveable(summary.id) { mutableStateOf("") }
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
                    if (summary.isOpen && !onRoster) {
                        item {
                            Card(
                                Modifier.fillMaxWidth(),
                                colors = uchivaCardColors(),
                                border = uchivaCardBorder(),
                            ) {
                                Row(
                                    Modifier.fillMaxWidth().padding(14.dp),
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text("Watching courtside?", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                        Text("Join as an operator to keep score for players.", style = MaterialTheme.typography.bodySmall, color = palette.mutedText)
                                    }
                                    Button(onClick = state::joinAsOperator, enabled = !state.busy) {
                                        Text("Join")
                                    }
                                }
                            }
                        }
                    }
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
                                competitors.forEachIndexed { idx, player ->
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
                                            val suffix = buildString {
                                                if (player.isOperator) append(" · Operator")
                                                if (player.isGuest) append(" · Guest")
                                                if (player.id == summary.organizer?.id) append(" · Organizer")
                                            }
                                            Text(
                                                "${player.displayName}$suffix",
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
                                        if (summary.isOpen && player.isOperator && player.id == profile.id) {
                                            TextButton(
                                                onClick = state::leaveOperator,
                                                enabled = !state.busy && !hasActiveOperatedForOthers,
                                            ) { Text("Leave op") }
                                        }
                                    }
                                }
                                if (summary.isOpen && viewerMember?.role == RosterRole.Player) {
                                    HorizontalDivider(color = palette.border)
                                    Row(
                                        Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Text(
                                            "Score games for other players too?",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = palette.mutedText,
                                            modifier = Modifier.weight(1f),
                                        )
                                        OutlinedButton(
                                            onClick = state::joinAsOperator,
                                            enabled = !state.busy,
                                        ) { Text("Enable operator") }
                                    }
                                }
                                if (summary.isOpen && isOrganizer) {
                                    HorizontalDivider(color = palette.border)
                                    Row(
                                        Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        OutlinedTextField(
                                            value = guestNameInput,
                                            onValueChange = { guestNameInput = it },
                                            label = { Text("Add guest") },
                                            singleLine = true,
                                            enabled = !state.busy,
                                            modifier = Modifier.weight(1f),
                                        )
                                        OutlinedButton(
                                            onClick = {
                                                val trimmed = guestNameInput.trim()
                                                if (trimmed.isNotEmpty()) {
                                                    guestNameInput = ""
                                                    state.addGuest(trimmed)
                                                }
                                            },
                                            enabled = !state.busy && guestNameInput.isNotBlank(),
                                        ) { Text("Add") }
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
                viewerPlayingLive = viewerPlayingLive,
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
                    if (game.scoringMode == ScoringMode.Courtside) {
                        Text("· Courtside", style = MaterialTheme.typography.labelSmall, color = palette.action)
                    }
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
    viewerPlayingLive: Boolean,
    busy: Boolean,
    foreground: Boolean,
    watchReadiness: suspend (String, String) -> Boolean,
    addGame: (CompetitionGameSetup) -> Unit,
) {
    val palette = LocalUchivaPalette.current
    val viewerIsOperator = summary.roster.find { it.id == playerId }?.isOperator == true
    val competitors = remember(summary.roster) { summary.roster.filter { it.isCompetitor } }
    var firstId by rememberSaveable(summary.id) { mutableStateOf("") }
    var secondId by rememberSaveable(summary.id) { mutableStateOf("") }
    var target by rememberSaveable(summary.id) { mutableStateOf(11) }
    val fixedPair = competitors.size == 2
    val first = when {
        fixedPair && viewerIsOperator -> competitors[0]
        fixedPair -> competitors.find { it.id == playerId } ?: competitors[0]
        viewerIsOperator -> competitors.find { it.id == firstId }
        else -> competitors.find { it.id == playerId }
    }
    val second = if (fixedPair) {
        competitors.firstOrNull { it.id != first?.id }
    } else {
        competitors.find { it.id == secondId }
    }
    val viewerInPair = first?.id == playerId || second?.id == playerId
    val involvesGuest = first?.isGuest == true || second?.isGuest == true
    val twoWatchAllowed = viewerInPair && !involvesGuest
    val preferCourtside = viewerIsOperator && !viewerInPair && viewerPlayingLive
    var modeOverride by rememberSaveable(summary.id) { mutableStateOf<ScoringMode?>(null) }
    var ready by remember(summary.id, first?.id, second?.id, twoWatchAllowed) { mutableStateOf(false) }
    LaunchedEffect(summary.id, first?.id, second?.id, foreground, twoWatchAllowed) {
        if (!foreground || !twoWatchAllowed || first == null || second == null) return@LaunchedEffect
        while (true) {
            ready = watchReadiness(first.id, second.id)
            delay(30_000)
        }
    }
    val effectiveOverride = modeOverride?.takeUnless { it == ScoringMode.TwoWatch && !twoWatchAllowed }
    val mode = effectiveOverride ?: when {
        twoWatchAllowed && ready -> ScoringMode.TwoWatch
        preferCourtside -> ScoringMode.Courtside
        else -> ScoringMode.Single
    }
    val availableModes = remember(twoWatchAllowed) {
        buildList {
            add(ScoringMode.Single)
            if (twoWatchAllowed) add(ScoringMode.TwoWatch)
            add(ScoringMode.Courtside)
        }
    }
    fun Player.pickerLabel() = when {
        isGuest -> "$displayName (Guest)"
        isOperator -> "$displayName (Operator)"
        else -> displayName
    }

    Column(
        Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("Start a game", style = MaterialTheme.typography.headlineSmall)
        if (viewerIsOperator) {
            Text(
                "Operating match · You will keep score",
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.primary,
            )
        }
        if (fixedPair && first != null && second != null) {
            Text(
                "${first.pickerLabel()} vs ${second.pickerLabel()}",
                style = MaterialTheme.typography.titleMedium,
                color = palette.mutedText,
            )
        } else if (viewerIsOperator) {
            CompetitionPicker(
                label = "Player A",
                selection = first?.pickerLabel().orEmpty(),
                options = competitors.filterNot { it.id == second?.id },
                enabled = !busy,
                select = { firstId = it.id },
            )
            CompetitionPicker(
                label = "Player B",
                selection = second?.pickerLabel().orEmpty(),
                options = competitors.filterNot { it.id == first?.id },
                enabled = !busy,
                select = { secondId = it.id },
            )
        } else {
            Text(first?.displayName.orEmpty(), style = MaterialTheme.typography.titleMedium)
            CompetitionPicker(
                label = "Opponent",
                selection = second?.pickerLabel().orEmpty(),
                options = competitors.filterNot { it.id == playerId },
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
        availableModes.forEach { option ->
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
        if (mode == ScoringMode.Courtside) {
            Text(
                "Full-screen split scoreboard on this device; stays off your watch.",
                style = MaterialTheme.typography.bodySmall,
                color = palette.mutedText,
            )
        } else if (!twoWatchAllowed) {
            Text(
                if (involvesGuest) "Two-watch scoring is unavailable for guest players."
                else "Two-watch scoring is unavailable when operating for other players.",
                style = MaterialTheme.typography.bodySmall,
                color = palette.mutedText,
            )
        }
        Button(
            onClick = {
                if (first != null && second != null && first.id != second.id) {
                    addGame(CompetitionGameSetup(first.id, second.id, target, mode))
                }
            },
            modifier = Modifier.fillMaxWidth().height(48.dp),
            enabled = !busy && first != null && second != null && first.id != second.id,
        ) {
            Text(
                if (mode == ScoringMode.Courtside) "Start courtside game" else "Start game",
                fontWeight = FontWeight.SemiBold,
            )
        }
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
                    text = {
                        Text(
                            when {
                                player.isGuest -> "${player.displayName} (Guest)"
                                player.isOperator -> "${player.displayName} (Operator)"
                                else -> player.displayName
                            },
                        )
                    },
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
