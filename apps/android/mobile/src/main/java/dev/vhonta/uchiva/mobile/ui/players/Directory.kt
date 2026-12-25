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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.vhonta.uchiva.mobile.data.players.FriendshipStatus
import dev.vhonta.uchiva.mobile.data.players.Player
import dev.vhonta.uchiva.mobile.data.players.ProfileUpdate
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

    PullToRefreshBox(
        isRefreshing = busy,
        onRefresh = refresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        val others = remember(directory.players, profile.id) {
            directory.players?.filter { it.id != profile.id }
        }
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
                                Text("Your profile", style = MaterialTheme.typography.labelMedium, color = palette.mutedText)
                                Text(profile.displayName, style = MaterialTheme.typography.titleLarge)
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { editingProfile = true }, enabled = !busy) { Text("Edit name") }
                            OutlinedButton(
                                enabled = !busy,
                                onClick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                            ) { Text("Photo") }
                            if (profile.avatarUrl != null) {
                                TextButton(onClick = { saveAvatar(null) }, enabled = !busy) {
                                    Text("Remove", color = MaterialTheme.colorScheme.error)
                                }
                            }
                        }
                    }
                }
            }
            if (!others.isNullOrEmpty()) {
                item {
                    Text(
                        "Community",
                        style = MaterialTheme.typography.titleMedium,
                        modifier = Modifier.padding(top = 4.dp),
                    )
                }
                items(others, key = { it.id }) { player ->
                    Card(
                        Modifier.fillMaxWidth(),
                        colors = uchivaCardColors(),
                        border = uchivaCardBorder(),
                    ) {
                        Row(
                            Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            PlayerAvatar(directory::avatar, player, size = 38.dp)
                            Text(player.displayName, Modifier.weight(1f), fontWeight = FontWeight.Medium)
                            val friendships = directory.friendships
                            if (friendships != null) {
                                when (friendships[player.id]) {
                                    FriendshipStatus.Friends -> Text("Friends", style = MaterialTheme.typography.labelMedium, color = palette.openFg)
                                    FriendshipStatus.Outgoing -> Text("Requested", style = MaterialTheme.typography.labelMedium, color = palette.mutedText)
                                    FriendshipStatus.Incoming -> TextButton(
                                        onClick = { updateFriendship(player.id, true) },
                                        enabled = !busy,
                                    ) { Text("Accept") }
                                    null -> TextButton(
                                        onClick = { updateFriendship(player.id, false) },
                                        enabled = !busy,
                                    ) { Text("Add friend") }
                                }
                            }
                        }
                    }
                }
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
