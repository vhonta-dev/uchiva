package dev.vhonta.uchiva.mobile.ui.players

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.players.FriendshipStatus
import dev.vhonta.uchiva.mobile.data.players.Player
import dev.vhonta.uchiva.mobile.data.players.ProfileUpdate
import dev.vhonta.uchiva.mobile.ui.i18n.asString
import dev.vhonta.uchiva.mobile.ui.theme.LocalUchivaPalette
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardBorder
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardColors

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun Directory(
    directory: PlayerDirectoryState,
    profile: Player,
    busy: Boolean,
    message: String?,
    refresh: () -> Unit,
    saveProfile: (ProfileUpdate, () -> Unit) -> Unit,
    saveAvatar: (ByteArray?) -> Unit,
    updateFriendship: (String, Boolean) -> Unit,
) {
    val palette = LocalUchivaPalette.current
    var editingProfile by rememberSaveable(profile.id) { mutableStateOf(false) }
    var selectedUri by remember { mutableStateOf<android.net.Uri?>(null) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> selectedUri = uri }

    val search = rememberPlayerSearch(profile.id, directory)

    PullToRefreshBox(
        isRefreshing = busy,
        onRefresh = refresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        val relationships = directory.relationships.orEmpty()
        val knownIds = relationships.mapTo(mutableSetOf()) { it.playerId }
        val matches = search.players.filterNot { it.id in knownIds }
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 6.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item {
                Card(
                    Modifier.fillMaxWidth(),
                    colors = uchivaCardColors(),
                    border = uchivaCardBorder(),
                ) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            PlayerAvatar(
                                directory::avatar,
                                profile,
                                size = 52.dp,
                                containerColor = palette.playerTints[0],
                                contentColor = palette.action,
                            )
                            Column(Modifier.weight(1f)) {
                                Text(stringResource(R.string.players_your_profile), style = MaterialTheme.typography.labelMedium, color = palette.mutedText)
                                Text(profile.displayName, style = MaterialTheme.typography.titleLarge)
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { editingProfile = true }, enabled = !busy) { Text(stringResource(R.string.players_edit_name)) }
                            OutlinedButton(
                                enabled = !busy,
                                onClick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                            ) { Text(stringResource(R.string.players_photo)) }
                            if (directory.selfHasPhoto) {
                                TextButton(onClick = { saveAvatar(null) }, enabled = !busy) {
                                    Text(stringResource(R.string.action_remove), color = MaterialTheme.colorScheme.error)
                                }
                            }
                        }
                    }
                }
            }
            item {
                Text(stringResource(R.string.players_friends_and_requests), style = MaterialTheme.typography.titleMedium)
                val error = directory.relationshipError
                if (error != null) {
                    Text(error.asString(), color = MaterialTheme.colorScheme.error)
                    TextButton(onClick = refresh, enabled = !busy) { Text(stringResource(R.string.players_retry_relationships)) }
                } else if (directory.relationships == null) {
                    Text(stringResource(R.string.players_loading_relationships))
                } else if (relationships.isEmpty()) {
                    Text(stringResource(R.string.players_no_relationships), color = palette.mutedText)
                }
            }
            items(relationships, key = { it.playerId }) { relationship ->
                DirectoryPlayerRow(directory, relationship.player, relationship.status, busy, updateFriendship)
            }
            item {
                PlayerSearch(search, enabled = !busy)
                if (search.players.isNotEmpty() && matches.isEmpty()) {
                    Text(stringResource(R.string.players_matches_above), color = palette.mutedText)
                }
            }
            items(matches, key = { it.id }) { player ->
                DirectoryPlayerRow(directory, player, null, busy, updateFriendship)
            }
        }
    }

    if (editingProfile) {
        ProfileEditor(
            profile.displayName, busy, message,
            onDismiss = { editingProfile = false },
            save = { update -> saveProfile(update) { editingProfile = false } },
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
private fun DirectoryPlayerRow(
    directory: PlayerDirectoryState,
    player: Player,
    status: FriendshipStatus?,
    busy: Boolean,
    updateFriendship: (String, Boolean) -> Unit,
) {
    val palette = LocalUchivaPalette.current
    Card(Modifier.fillMaxWidth(), colors = uchivaCardColors(), border = uchivaCardBorder()) {
        Row(
            Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            PlayerAvatar(directory::avatar, player, size = 38.dp)
            Text(player.displayName, Modifier.weight(1f), fontWeight = FontWeight.Medium)
            when (status) {
                FriendshipStatus.Friends -> Text(stringResource(R.string.players_status_friends), style = MaterialTheme.typography.labelMedium, color = palette.openFg)
                FriendshipStatus.Outgoing -> Text(stringResource(R.string.players_status_requested), style = MaterialTheme.typography.labelMedium, color = palette.mutedText)
                FriendshipStatus.Incoming -> TextButton(
                    onClick = { updateFriendship(player.id, true) },
                    enabled = !busy,
                ) { Text(stringResource(R.string.players_accept)) }
                null -> TextButton(
                    onClick = { updateFriendship(player.id, false) },
                    enabled = !busy,
                ) { Text(stringResource(R.string.players_add_friend)) }
            }
        }
    }
}
