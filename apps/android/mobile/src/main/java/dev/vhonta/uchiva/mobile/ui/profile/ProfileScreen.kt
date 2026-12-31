package dev.vhonta.uchiva.mobile.ui.profile

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.VerticalDivider
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.players.FriendshipStatus
import dev.vhonta.uchiva.mobile.data.players.Player
import dev.vhonta.uchiva.mobile.data.players.ProfileUpdate
import dev.vhonta.uchiva.mobile.data.stats.ProfileStatsSummary
import dev.vhonta.uchiva.mobile.data.stats.StatsOpponent
import dev.vhonta.uchiva.mobile.ui.i18n.AppLanguageStore
import dev.vhonta.uchiva.mobile.ui.i18n.LocalAppLanguage
import dev.vhonta.uchiva.mobile.ui.i18n.asString
import dev.vhonta.uchiva.mobile.ui.players.AvatarCropDialog
import dev.vhonta.uchiva.mobile.ui.players.PlayerAvatar
import dev.vhonta.uchiva.mobile.ui.players.PlayerDirectoryState
import dev.vhonta.uchiva.mobile.ui.theme.LocalUchivaPalette
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardBorder
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardColors
import java.text.NumberFormat
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ProfileScreen(
    profile: Player,
    directory: PlayerDirectoryState,
    stats: ProfileStatsState,
    languageStore: AppLanguageStore,
    busy: Boolean,
    message: String?,
    editingProfile: Boolean,
    onEditingChange: (Boolean) -> Unit,
    refresh: () -> Unit,
    saveProfile: (ProfileUpdate, () -> Unit) -> Unit,
    saveAvatar: (ByteArray?) -> Unit,
    onOpenHeadToHead: (StatsOpponent?) -> Unit,
    onOpenPlayers: () -> Unit,
    openLanguagePicker: () -> Unit,
    openPrivacyPolicy: () -> Unit,
    openDeletionPage: () -> Unit,
    signOut: () -> Unit,
) {
    val palette = LocalUchivaPalette.current
    val locale = LocalAppLanguage.current.locale
    val effectiveLanguage = languageStore.effectiveLanguage
    var selectedUri by remember { mutableStateOf<Uri?>(null) }
    var confirmSignOut by rememberSaveable { mutableStateOf(false) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        selectedUri = uri
    }

    val acceptedFriends = remember(directory.relationships) {
        directory.relationships.orEmpty()
            .filter { it.status == FriendshipStatus.Friends }
            .sortedBy { it.player.displayName.lowercase(Locale.ROOT) }
    }
    val previewFriends = acceptedFriends.take(2)
    val remainingFriends = acceptedFriends.drop(2)

    PullToRefreshBox(
        isRefreshing = busy || stats.loading,
        onRefresh = refresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 6.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            item {
                Card(
                    onClick = { onEditingChange(true) },
                    modifier = Modifier.fillMaxWidth(),
                    colors = uchivaCardColors(),
                    border = uchivaCardBorder(),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        PlayerAvatar(
                            directory::avatar,
                            profile,
                            size = 54.dp,
                            containerColor = palette.playerTints[0],
                            contentColor = palette.action,
                        )
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                profile.displayName,
                                style = MaterialTheme.typography.titleLarge,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                stringResource(R.string.profile_sport_label),
                                style = MaterialTheme.typography.bodyMedium,
                                color = palette.mutedText,
                            )
                        }
                        Icon(
                            painter = painterResource(R.drawable.ic_chevron_right),
                            contentDescription = stringResource(R.string.profile_edit),
                            tint = palette.mutedText,
                        )
                    }
                }
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            stringResource(R.string.profile_stats_heading),
                            style = MaterialTheme.typography.titleMedium,
                            color = palette.mutedText,
                        )
                        TextButton(onClick = { onOpenHeadToHead(null) }) {
                            Text(stringResource(R.string.profile_head_to_head), color = palette.action)
                        }
                    }
                    ProfileStatsCard(stats = stats, locale = locale)
                }
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            stringResource(R.string.profile_friends_heading),
                            style = MaterialTheme.typography.titleMedium,
                            color = palette.mutedText,
                        )
                        if (acceptedFriends.isNotEmpty()) {
                            TextButton(onClick = onOpenPlayers) {
                                Text(
                                    stringResource(R.string.profile_see_all, acceptedFriends.size),
                                    color = palette.action,
                                )
                            }
                        }
                    }
                    ProfileFriendsCard(
                        directory = directory,
                        acceptedFriends = acceptedFriends,
                        previewFriends = previewFriends,
                        remainingFriends = remainingFriends,
                        busy = busy,
                        refresh = refresh,
                        onOpenPlayers = onOpenPlayers,
                        onOpenFriendStats = { player ->
                            onOpenHeadToHead(StatsOpponent(player.id, player.displayName))
                        },
                    )
                }
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        stringResource(R.string.profile_settings_heading),
                        style = MaterialTheme.typography.titleMedium,
                        color = palette.mutedText,
                    )
                    Card(
                        Modifier.fillMaxWidth(),
                        colors = uchivaCardColors(),
                        border = uchivaCardBorder(),
                    ) {
                        Surface(
                            onClick = openLanguagePicker,
                            enabled = !busy,
                            color = palette.card,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp, vertical = 14.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Text(
                                    stringResource(R.string.language_picker_title),
                                    modifier = Modifier.weight(1f),
                                    fontWeight = FontWeight.Medium,
                                )
                                Text(
                                    "${effectiveLanguage.flag} ${effectiveLanguage.nativeName}",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = palette.mutedText,
                                )
                                Icon(
                                    painter = painterResource(R.drawable.ic_chevron_right),
                                    contentDescription = null,
                                    tint = palette.mutedText,
                                )
                            }
                        }
                    }
                }
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        stringResource(R.string.profile_account_heading),
                        style = MaterialTheme.typography.titleMedium,
                        color = palette.mutedText,
                    )
                    Card(
                        Modifier.fillMaxWidth(),
                        colors = uchivaCardColors(),
                        border = uchivaCardBorder(),
                    ) {
                        Column(Modifier.fillMaxWidth()) {
                            Surface(
                                onClick = openPrivacyPolicy,
                                enabled = !busy,
                                color = palette.card,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 16.dp, vertical = 14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        stringResource(R.string.auth_privacy_policy),
                                        modifier = Modifier.weight(1f),
                                        fontWeight = FontWeight.Medium,
                                    )
                                    Icon(
                                        painter = painterResource(R.drawable.ic_chevron_right),
                                        contentDescription = null,
                                        tint = palette.mutedText,
                                    )
                                }
                            }
                            HorizontalDivider(color = palette.border)
                            Surface(
                                onClick = openDeletionPage,
                                enabled = !busy,
                                color = palette.card,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 16.dp, vertical = 14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        stringResource(R.string.auth_delete_account),
                                        modifier = Modifier.weight(1f),
                                        fontWeight = FontWeight.Medium,
                                        color = MaterialTheme.colorScheme.error,
                                    )
                                    Icon(
                                        painter = painterResource(R.drawable.ic_chevron_right),
                                        contentDescription = null,
                                        tint = palette.mutedText,
                                    )
                                }
                            }
                        }
                    }
                }
            }

            item {
                Card(
                    onClick = { confirmSignOut = true },
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth(),
                    colors = uchivaCardColors(),
                    border = uchivaCardBorder(),
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 14.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            stringResource(R.string.auth_sign_out),
                            color = MaterialTheme.colorScheme.error,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }
    }

    if (confirmSignOut) {
        AlertDialog(
            onDismissRequest = { if (!busy) confirmSignOut = false },
            title = { Text(stringResource(R.string.profile_sign_out_confirm_title)) },
            text = { Text(stringResource(R.string.profile_sign_out_confirm_body)) },
            confirmButton = {
                TextButton(
                    onClick = {
                        confirmSignOut = false
                        signOut()
                    },
                    enabled = !busy,
                ) { Text(stringResource(R.string.auth_sign_out), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = {
                TextButton(onClick = { confirmSignOut = false }, enabled = !busy) {
                    Text(stringResource(R.string.action_cancel))
                }
            },
        )
    }

    if (editingProfile) {
        EditProfileDialog(
            profile = profile,
            directory = directory,
            busy = busy,
            message = message,
            onDismiss = { onEditingChange(false) },
            onChoosePhoto = {
                picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            },
            onRemovePhoto = { saveAvatar(null) },
            save = { update -> saveProfile(update) { onEditingChange(false) } },
        )
    }

    selectedUri?.let { uri ->
        AvatarCropDialog(directory, uri, onCancel = { selectedUri = null }) { bytes ->
            saveAvatar(bytes)
            selectedUri = null
        }
    }
}

@Composable
private fun ProfileStatsCard(stats: ProfileStatsState, locale: Locale) {
    val palette = LocalUchivaPalette.current
    val summary = stats.summary
    Card(
        Modifier.fillMaxWidth(),
        colors = uchivaCardColors(),
        border = uchivaCardBorder(),
    ) {
        when {
            stats.loading && summary == null -> {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    LinearProgressIndicator(Modifier.fillMaxWidth())
                    Text(stringResource(R.string.profile_loading_stats), color = palette.mutedText)
                }
            }
            stats.error != null && summary == null -> {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(stats.error!!.asString(), color = MaterialTheme.colorScheme.error)
                    TextButton(onClick = stats::refresh) { Text(stringResource(R.string.action_retry)) }
                }
            }
            summary != null -> {
                ProfileStatsContent(summary = summary, locale = locale)
            }
        }
    }
}

@Composable
private fun ProfileStatsContent(summary: ProfileStatsSummary, locale: Locale) {
    val palette = LocalUchivaPalette.current
    val percentText = summary.winRate?.let {
        NumberFormat.getPercentInstance(locale).apply { maximumFractionDigits = 0 }.format(it)
    } ?: "\u2014"
    val streakText = summary.currentStreak?.let { streak ->
        pluralStringResource(
            if (streak.won) R.plurals.profile_streak_wins else R.plurals.profile_streak_losses,
            streak.count,
            streak.count,
        )
    } ?: "\u2014"

    Column(Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(IntrinsicSize.Min)
                .padding(vertical = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            StatKpiColumn(summary.wins.toString(), stringResource(R.string.profile_wins), Modifier.weight(1f))
            VerticalDivider(Modifier.fillMaxHeight().padding(vertical = 4.dp), color = palette.border)
            StatKpiColumn(summary.losses.toString(), stringResource(R.string.profile_losses), Modifier.weight(1f))
            VerticalDivider(Modifier.fillMaxHeight().padding(vertical = 4.dp), color = palette.border)
            StatKpiColumn(percentText, stringResource(R.string.profile_win_rate), Modifier.weight(1f))
        }
        HorizontalDivider(color = palette.border)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 14.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(stringResource(R.string.profile_current_streak), color = palette.mutedText)
            Text(streakText, fontWeight = FontWeight.SemiBold)
        }
        HorizontalDivider(color = palette.border)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 14.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(stringResource(R.string.stats_recent_form), color = palette.mutedText)
            if (summary.recentForm.isEmpty()) {
                Text("\u2014", color = palette.mutedText)
            } else {
                val winWord = stringResource(R.string.stats_form_win_cd)
                val lossWord = stringResource(R.string.stats_form_loss_cd)
                val formDesc = stringResource(
                    R.string.profile_recent_form_a11y,
                    summary.recentForm.joinToString(", ") { if (it) winWord else lossWord },
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.semantics { contentDescription = formDesc },
                ) {
                    summary.recentForm.forEach { won ->
                        Box(
                            modifier = Modifier
                                .size(28.dp)
                                .background(
                                    if (won) palette.openBg else palette.abandonedBg,
                                    RoundedCornerShape(7.dp),
                                )
                                .clearAndSetSemantics {},
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                stringResource(if (won) R.string.stats_form_win_short else R.string.stats_form_loss_short),
                                color = if (won) palette.openFg else palette.abandonedFg,
                                fontWeight = FontWeight.Bold,
                                style = MaterialTheme.typography.labelMedium,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun StatKpiColumn(value: String, label: String, modifier: Modifier = Modifier) {
    val palette = LocalUchivaPalette.current
    Column(
        modifier = modifier.padding(horizontal = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(
            value,
            style = MaterialTheme.typography.headlineSmall.copy(fontFeatureSettings = "tnum"),
            fontWeight = FontWeight.Bold,
        )
        Text(label, style = MaterialTheme.typography.labelMedium, color = palette.mutedText)
    }
}

@Composable
private fun ProfileFriendsCard(
    directory: PlayerDirectoryState,
    acceptedFriends: List<dev.vhonta.uchiva.mobile.data.players.Relationship>,
    previewFriends: List<dev.vhonta.uchiva.mobile.data.players.Relationship>,
    remainingFriends: List<dev.vhonta.uchiva.mobile.data.players.Relationship>,
    busy: Boolean,
    refresh: () -> Unit,
    onOpenPlayers: () -> Unit,
    onOpenFriendStats: (Player) -> Unit,
) {
    val palette = LocalUchivaPalette.current
    Card(
        Modifier.fillMaxWidth(),
        colors = uchivaCardColors(),
        border = uchivaCardBorder(),
    ) {
        val error = directory.relationshipError
        when {
            error != null -> {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(error.asString(), color = MaterialTheme.colorScheme.error)
                    TextButton(onClick = refresh, enabled = !busy) {
                        Text(stringResource(R.string.players_retry_relationships))
                    }
                }
            }
            directory.relationships == null -> {
                Text(
                    stringResource(R.string.players_loading_relationships),
                    color = palette.mutedText,
                    modifier = Modifier.padding(16.dp),
                )
            }
            acceptedFriends.isEmpty() -> {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 14.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        stringResource(R.string.profile_no_friends_yet),
                        color = palette.mutedText,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = onOpenPlayers) {
                        Text(stringResource(R.string.profile_find_friends), color = palette.action)
                    }
                }
            }
            else -> {
                Column(Modifier.fillMaxWidth()) {
                    previewFriends.forEachIndexed { index, friend ->
                        if (index > 0) HorizontalDivider(color = palette.border)
                        Surface(
                            onClick = { onOpenFriendStats(friend.player) },
                            color = palette.card,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                PlayerAvatar(directory::avatar, friend.player, size = 40.dp)
                                Text(
                                    friend.player.displayName,
                                    modifier = Modifier.weight(1f),
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    stringResource(R.string.players_status_friends),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = palette.mutedText,
                                )
                            }
                        }
                    }
                    if (remainingFriends.isNotEmpty()) {
                        HorizontalDivider(color = palette.border)
                        Surface(
                            onClick = onOpenPlayers,
                            color = palette.card,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                val stacked = remainingFriends.take(3)
                                Box(Modifier.width((24 + (stacked.size - 1) * 14).dp).height(24.dp)) {
                                    stacked.forEachIndexed { index, friend ->
                                        Box(
                                            Modifier
                                                .offset(x = (index * 14).dp)
                                                .border(1.5.dp, palette.card, CircleShape),
                                        ) {
                                            PlayerAvatar(directory::avatar, friend.player, size = 24.dp)
                                        }
                                    }
                                }
                                Text(
                                    pluralStringResource(
                                        R.plurals.profile_other_friends,
                                        remainingFriends.size,
                                        remainingFriends.size,
                                    ),
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = palette.mutedText,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun EditProfileDialog(
    profile: Player,
    directory: PlayerDirectoryState,
    busy: Boolean,
    message: String?,
    onDismiss: () -> Unit,
    onChoosePhoto: () -> Unit,
    onRemovePhoto: () -> Unit,
    save: (ProfileUpdate) -> Unit,
) {
    val palette = LocalUchivaPalette.current
    val originalName by rememberSaveable(profile.id) { mutableStateOf(profile.displayName) }
    var name by rememberSaveable(profile.id) { mutableStateOf(originalName) }
    var submitted by rememberSaveable(profile.id) { mutableStateOf(false) }
    val trimmedName = name.trim()
    val canSave = !busy && trimmedName.isNotEmpty() && trimmedName != originalName.trim()

    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text(stringResource(R.string.profile_edit_title)) },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    PlayerAvatar(
                        directory::avatar,
                        profile,
                        size = 48.dp,
                        containerColor = palette.playerTints[0],
                        contentColor = palette.action,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = onChoosePhoto, enabled = !busy) {
                            Text(stringResource(R.string.players_photo))
                        }
                        if (directory.selfHasPhoto) {
                            TextButton(onClick = onRemovePhoto, enabled = !busy) {
                                Text(stringResource(R.string.action_remove), color = MaterialTheme.colorScheme.error)
                            }
                        }
                    }
                }
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text(stringResource(R.string.registration_display_name)) },
                    singleLine = true,
                    enabled = !busy,
                )
                if (submitted && !busy && message != null) {
                    Text(message, color = MaterialTheme.colorScheme.error)
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    submitted = true
                    save(ProfileUpdate(trimmedName))
                },
                enabled = canSave,
            ) { Text(stringResource(if (busy) R.string.profile_saving else R.string.profile_save)) }
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !busy) {
                Text(stringResource(R.string.action_cancel))
            }
        },
    )
}
