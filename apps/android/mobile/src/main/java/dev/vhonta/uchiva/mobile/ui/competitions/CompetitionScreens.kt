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
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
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
import dev.vhonta.uchiva.mobile.data.competitions.CorrectionDirection
import dev.vhonta.uchiva.mobile.data.competitions.CorrectionKind
import dev.vhonta.uchiva.mobile.data.competitions.CorrectionTarget
import dev.vhonta.uchiva.mobile.data.competitions.FirstServeStrategy
import dev.vhonta.uchiva.mobile.data.players.FriendshipStatus
import dev.vhonta.uchiva.mobile.data.players.Player
import dev.vhonta.uchiva.mobile.data.players.RosterRole
import dev.vhonta.uchiva.mobile.ui.i18n.LocalAppLanguage
import dev.vhonta.uchiva.mobile.ui.i18n.UiText
import dev.vhonta.uchiva.mobile.ui.i18n.asString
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
                                Text(stringResource(R.string.competitions_empty_title), style = MaterialTheme.typography.titleMedium)
                                Text(
                                    stringResource(R.string.competitions_empty_body),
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
            text = { Text(stringResource(R.string.competitions_new), fontWeight = FontWeight.SemiBold) },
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
    val locale = LocalAppLanguage.current.locale
    val rosterText = competition.roster.map { member ->
        when (member.role) {
            RosterRole.Guest -> stringResource(R.string.roster_member_guest, member.displayName)
            RosterRole.Operator -> stringResource(R.string.roster_member_operator_short, member.displayName)
            RosterRole.Player -> member.displayName
        }
    }.joinToString(", ")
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
                    rosterText,
                    modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.bodySmall,
                    color = palette.mutedText,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    formatTime(competition.createdAt, locale),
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
    val locale = LocalAppLanguage.current.locale
    val organizerId = organizer.id
    val search = rememberPlayerSearch(organizerId, directory)
    var frequent by remember(organizerId) { mutableStateOf(emptyList<Player>()) }
    var suggestionUnavailable by remember(organizerId) { mutableStateOf(false) }
    LaunchedEffect(organizerId) {
        try {
            frequent = directory.rosterSuggestions()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            suggestionUnavailable = true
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
    var guestError by remember { mutableStateOf<UiText?>(null) }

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
        Text(stringResource(R.string.competitions_new), style = MaterialTheme.typography.headlineSmall)
        OutlinedTextField(
            value = name,
            onValueChange = { name = it },
            label = { Text(stringResource(R.string.competition_name_label)) },
            singleLine = true,
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
        )
        if (competitorNames.size >= 2) {
            val date = LocalDate.now().format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale))
            val first = competitorNames[0]
            val second = competitorNames[1]
            val matchup = if (competitorNames.size == 2) {
                stringResource(R.string.competition_matchup_two, first, second)
            } else {
                stringResource(R.string.competition_matchup_more, first, second, competitorNames.size - 2)
            }
            val suggestion = stringResource(R.string.competition_suggestion_format, matchup, date)
            OutlinedButton(onClick = { name = suggestion }, enabled = !busy) { Text(suggestion) }
        }
        Text(stringResource(R.string.competition_your_role), style = MaterialTheme.typography.labelLarge)
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
            listOf(false to R.string.role_player, true to R.string.role_operator).forEachIndexed { index, (isOp, labelRes) ->
                SegmentedButton(
                    selected = organizerIsOperator == isOp,
                    onClick = { organizerIsOperator = isOp },
                    enabled = !busy,
                    shape = SegmentedButtonDefaults.itemShape(index, 2),
                ) { Text(stringResource(labelRes)) }
            }
        }
        Text(stringResource(R.string.first_serve_label), style = MaterialTheme.typography.labelLarge)
        Box {
            OutlinedButton(onClick = { showStrategies = true }, enabled = !busy) { Text(firstServe.localizedLabel()) }
            DropdownMenu(expanded = showStrategies, onDismissRequest = { showStrategies = false }) {
                FirstServeStrategy.entries.forEach { strategy ->
                    DropdownMenuItem(text = { Text(strategy.localizedLabel()) }, onClick = {
                        firstServe = strategy
                        showStrategies = false
                    })
                }
            }
        }
        Text(firstServe.localizedDescription(), style = MaterialTheme.typography.bodySmall, color = palette.mutedText)
        Text(stringResource(R.string.competition_registered_members), style = MaterialTheme.typography.labelLarge)
        if (directory.relationshipError != null) Text(stringResource(R.string.competition_friends_unavailable), color = palette.mutedText)
        if (suggestionUnavailable) Text(stringResource(R.string.competition_opponents_unavailable), color = palette.mutedText)
        PlayerSearch(search, enabled = !busy)
        if (search.players.isNotEmpty() && results.isEmpty()) Text(stringResource(R.string.competition_matches_in_suggestions), color = palette.mutedText)
        for ((labelRes, group) in listOf(
            R.string.competition_group_friends to friends,
            R.string.competition_group_opponents to opponents,
            R.string.competition_group_selected to selected,
            R.string.competition_group_search to results,
        )) {
            if (group.isEmpty()) continue
            Text(stringResource(labelRes), style = MaterialTheme.typography.labelMedium, color = palette.mutedText)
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
                            Text(stringResource(if (role == RosterRole.Operator) R.string.role_operator else R.string.role_player))
                        }
                    }
                }
            }
        }
        Text(stringResource(R.string.competition_guests), style = MaterialTheme.typography.labelLarge)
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
                label = { Text(stringResource(R.string.competition_guest_name)) },
                singleLine = true,
                enabled = !busy,
                modifier = Modifier.weight(1f),
            )
            OutlinedButton(
                onClick = {
                    val trimmed = guestDraft.trim()
                    when {
                        trimmed.isEmpty() -> guestError = UiText.Resource(R.string.competition_guest_name_required)
                        trimmed.length > 160 -> guestError = UiText.Resource(R.string.competition_guest_name_max)
                        guests.any { it.equals(trimmed, ignoreCase = true) } ->
                            guestError = UiText.Resource(R.string.competition_guest_duplicate)
                        else -> {
                            guests = guests + trimmed
                            guestDraft = ""
                            guestError = null
                        }
                    }
                },
                enabled = !busy && guestDraft.isNotBlank(),
            ) { Text(stringResource(R.string.action_add)) }
        }
        guestError?.let { Text(it.asString(), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) }
        guests.forEach { guestName ->
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(stringResource(R.string.competition_guest_item, guestName), style = MaterialTheme.typography.bodyMedium)
                TextButton(
                    onClick = { guests = guests.filterNot { it == guestName } },
                    enabled = !busy,
                ) { Text(stringResource(R.string.action_remove)) }
            }
        }
        Text(
            stringResource(
                R.string.competition_roster_summary,
                pluralStringResource(R.plurals.plural_competitors, competitorNames.size, competitorNames.size),
                pluralStringResource(R.plurals.plural_players, selectedPlayerIds.size, selectedPlayerIds.size),
                pluralStringResource(R.plurals.plural_operators, selectedOperatorIds.size, selectedOperatorIds.size),
                pluralStringResource(R.plurals.plural_guests, guests.size, guests.size),
            ),
            style = MaterialTheme.typography.bodySmall,
            color = palette.mutedText,
        )
        Button(
            onClick = { create(name.trim(), selectedPlayerIds, selectedOperatorIds, guests, firstServe) },
            enabled = !busy && name.isNotBlank() && competitorNames.size >= 2,
            modifier = Modifier.fillMaxWidth().height(48.dp),
        ) { Text(stringResource(R.string.competition_create_submit), fontWeight = FontWeight.SemiBold) }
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
    val backCd = stringResource(R.string.competition_back_cd)
    val competition = state.competition ?: run {
        TextButton(onClick = back) { Text(backCd) }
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
                    modifier = Modifier.semantics { contentDescription = backCd },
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
                                        Text(stringResource(R.string.competition_join_operator_title), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                        Text(stringResource(R.string.competition_join_operator_body), style = MaterialTheme.typography.bodySmall, color = palette.mutedText)
                                    }
                                    Button(onClick = state::joinAsOperator, enabled = !state.busy) {
                                        Text(stringResource(R.string.competition_join_operator_action))
                                    }
                                }
                            }
                        }
                    }
                    if (active.isNotEmpty()) {
                        item {
                            Text(stringResource(R.string.competition_live_games), style = MaterialTheme.typography.titleMedium)
                        }
                        items(active, key = { it.id }) { game ->
                            CompetitionGameCard(game, summary, loadAvatar, !state.busy) {
                                state.openCompetitionGame(game.id)
                            }
                        }
                    }
                    item {
                        Text(stringResource(R.string.competition_roster), style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(top = 4.dp))
                    }
                    item {
                        Card(
                            Modifier.fillMaxWidth(),
                            colors = uchivaCardColors(),
                            border = uchivaCardBorder(),
                        ) {
                            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                val operatorRoleLabel = stringResource(R.string.role_operator)
                                val guestRoleLabel = stringResource(R.string.role_guest)
                                val organizerRoleLabel = stringResource(R.string.role_organizer)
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
                                                if (player.isOperator) append(" · ").append(operatorRoleLabel)
                                                if (player.isGuest) append(" · ").append(guestRoleLabel)
                                                if (player.id == summary.organizer?.id) append(" · ").append(organizerRoleLabel)
                                            }
                                            Text(
                                                "${player.displayName}$suffix",
                                                style = MaterialTheme.typography.bodyLarge,
                                                fontWeight = FontWeight.Medium,
                                            )
                                        }
                                        val count = wins[player.id] ?: 0
                                        Text(
                                            pluralStringResource(R.plurals.plural_wins, count, count),
                                            style = MaterialTheme.typography.labelLarge,
                                            color = palette.mutedText,
                                        )
                                        if (summary.isOpen && player.isOperator && player.id == profile.id) {
                                            TextButton(
                                                onClick = state::leaveOperator,
                                                enabled = !state.busy && !hasActiveOperatedForOthers,
                                            ) { Text(stringResource(R.string.competition_leave_operator)) }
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
                                            stringResource(R.string.competition_enable_operator_prompt),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = palette.mutedText,
                                            modifier = Modifier.weight(1f),
                                        )
                                        OutlinedButton(
                                            onClick = state::joinAsOperator,
                                            enabled = !state.busy,
                                        ) { Text(stringResource(R.string.competition_enable_operator_action)) }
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
                                            label = { Text(stringResource(R.string.competition_add_guest)) },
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
                                        ) { Text(stringResource(R.string.action_add)) }
                                    }
                                }
                            }
                        }
                    }
                    item {
                        Text(stringResource(R.string.competition_game_history), style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(top = 4.dp))
                    }
                    if (history.isEmpty()) {
                        item {
                            Text(
                                stringResource(if (games.isEmpty()) R.string.competition_no_games else R.string.competition_no_history_games),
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
                    text = { Text(stringResource(R.string.competition_start_game), fontWeight = FontWeight.SemiBold) },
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
    val fallbackPlayer = stringResource(R.string.role_player)
    val players = game.scores.map { summary.scoringPlayer(it.playerId, fallbackPlayer) }
    val matchupText = if (players.size == 2) {
        stringResource(R.string.competition_matchup_two, players[0].displayName, players[1].displayName)
    } else {
        players.joinToString(" vs ") { it.displayName }
    }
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
                    matchupText,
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
                        label = if (game.status == CompetitionGameStatus.Finished) summary.localizedResult(game) else stringResource(game.status.badge.labelRes),
                    )
                    Text(stringResource(R.string.competition_game_target, game.target), style = MaterialTheme.typography.labelSmall, color = palette.mutedText)
                    if (game.scoringMode == ScoringMode.Courtside) {
                        Text(stringResource(R.string.competition_game_courtside), style = MaterialTheme.typography.labelSmall, color = palette.action)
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

    Column(
        Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(stringResource(R.string.game_form_title), style = MaterialTheme.typography.headlineSmall)
        if (viewerIsOperator) {
            Text(
                stringResource(R.string.game_form_operating_notice),
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.primary,
            )
        }
        if (fixedPair && first != null && second != null) {
            Text(
                stringResource(R.string.competition_matchup_two, first.localizedPickerLabel(), second.localizedPickerLabel()),
                style = MaterialTheme.typography.titleMedium,
                color = palette.mutedText,
            )
        } else if (viewerIsOperator) {
            CompetitionPicker(
                label = stringResource(R.string.game_form_player_a),
                selection = first?.localizedPickerLabel().orEmpty(),
                options = competitors.filterNot { it.id == second?.id },
                enabled = !busy,
                select = { firstId = it.id },
            )
            CompetitionPicker(
                label = stringResource(R.string.game_form_player_b),
                selection = second?.localizedPickerLabel().orEmpty(),
                options = competitors.filterNot { it.id == first?.id },
                enabled = !busy,
                select = { secondId = it.id },
            )
        } else {
            Text(first?.displayName.orEmpty(), style = MaterialTheme.typography.titleMedium)
            CompetitionPicker(
                label = stringResource(R.string.game_form_opponent),
                selection = second?.localizedPickerLabel().orEmpty(),
                options = competitors.filterNot { it.id == playerId },
                enabled = !busy,
                select = { secondId = it.id },
            )
        }
        Text(stringResource(R.string.game_form_play_to), style = MaterialTheme.typography.labelLarge)
        val targets = listOf(11, 21)
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
            targets.forEachIndexed { index, points ->
                SegmentedButton(
                    selected = target == points,
                    onClick = { target = points },
                    enabled = !busy,
                    shape = SegmentedButtonDefaults.itemShape(index, targets.size),
                ) { Text(pluralStringResource(R.plurals.plural_points, points, points)) }
            }
        }
        Text(stringResource(R.string.game_form_scoring), style = MaterialTheme.typography.labelLarge)
        availableModes.forEach { option ->
            val optionLabel = option.localizedLabel()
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
            ) {
                Text(
                    if (mode == option) stringResource(R.string.scoring_mode_selected, optionLabel) else optionLabel,
                )
            }
        }
        if (mode == ScoringMode.Courtside) {
            Text(
                stringResource(R.string.game_form_courtside_desc),
                style = MaterialTheme.typography.bodySmall,
                color = palette.mutedText,
            )
        } else if (!twoWatchAllowed) {
            Text(
                stringResource(
                    if (involvesGuest) R.string.game_form_two_watch_no_guest else R.string.game_form_two_watch_no_operator,
                ),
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
                stringResource(if (mode == ScoringMode.Courtside) R.string.game_form_start_courtside else R.string.competition_start_game),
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
                    text = { Text(player.localizedPickerLabel()) },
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
    ) { Text(stringResource(R.string.competition_end_action)) }
    if (confirm) {
        val unfinished = competition.games.count { it.status == CompetitionGameStatus.InProgress }
        AlertDialog(
            onDismissRequest = { confirm = false },
            title = { Text(stringResource(R.string.competition_end_confirm_title)) },
            text = {
                Text(
                    if (unfinished == 0) {
                        stringResource(R.string.competition_end_confirm_none)
                    } else {
                        pluralStringResource(R.plurals.plural_end_competition_unfinished, unfinished, unfinished)
                    },
                )
            },
            dismissButton = {
                TextButton(onClick = { confirm = false }) {
                    Text(stringResource(R.string.competition_end_keep_open))
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        confirm = false
                        end()
                    },
                    enabled = !busy,
                ) { Text(stringResource(R.string.competition_end_action)) }
            },
        )
    }
}

private val CompetitionSummary.badge: UchivaStatus get() = if (isOpen) UchivaStatus.Open else UchivaStatus.Ended

internal fun CompetitionSummary.scoringPlayer(id: String, fallbackName: String = "Player"): Player =
    roster.find { it.id == id } ?: Player(id, fallbackName)

@Composable
internal fun Player.localizedPickerLabel(): String = when {
    isGuest -> stringResource(R.string.roster_member_guest, displayName)
    isOperator -> stringResource(R.string.roster_member_operator, displayName)
    else -> displayName
}

@Composable
internal fun FirstServeStrategy.localizedLabel(): String = stringResource(
    when (this) {
        FirstServeStrategy.Alternate -> R.string.first_serve_alternate
        FirstServeStrategy.PreviousWinner -> R.string.first_serve_previous_winner
        FirstServeStrategy.RandomEachGame -> R.string.first_serve_random_each_game
    },
)

@Composable
internal fun FirstServeStrategy.localizedDescription(): String = stringResource(
    when (this) {
        FirstServeStrategy.Alternate -> R.string.first_serve_alternate_desc
        FirstServeStrategy.PreviousWinner -> R.string.first_serve_previous_winner_desc
        FirstServeStrategy.RandomEachGame -> R.string.first_serve_random_each_game_desc
    },
)

@Composable
internal fun ScoringMode.localizedLabel(): String = stringResource(
    when (this) {
        ScoringMode.Single -> R.string.scoring_mode_single
        ScoringMode.TwoWatch -> R.string.scoring_mode_two_watch
        ScoringMode.Courtside -> R.string.scoring_mode_courtside
    },
)

@Composable
internal fun CorrectionDirection.localizedLabel(): String = stringResource(
    when (this) {
        CorrectionDirection.Undo -> R.string.action_undo
        CorrectionDirection.Redo -> R.string.action_redo
    },
)

@Composable
internal fun CorrectionTarget.localizedLabel(): String = when (kind) {
    CorrectionKind.Abandon -> stringResource(R.string.action_abandon_game)
    CorrectionKind.AwardPoint -> {
        val name = playerName?.takeIf { it.isNotBlank() } ?: stringResource(R.string.role_player)
        stringResource(R.string.correction_point_for, name)
    }
    null -> label
}

@Composable
internal fun CompetitionSummary.localizedResult(game: CompetitionGame): String {
    val fallbackPlayer = stringResource(R.string.role_player)
    return when (game.status) {
        CompetitionGameStatus.Abandoned -> stringResource(R.string.status_abandoned)
        CompetitionGameStatus.Finished -> stringResource(
            R.string.scoreboard_player_won,
            scoringPlayer(requireNotNull(game.winnerId), fallbackPlayer).displayName,
        )
        CompetitionGameStatus.InProgress -> stringResource(if (game.tied) R.string.status_tied else R.string.status_live)
    }
}
