package dev.vhonta.uchiva.mobile.ui.players

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.vhonta.uchiva.mobile.data.players.FriendshipStatus
import dev.vhonta.uchiva.mobile.data.players.Player
import dev.vhonta.uchiva.mobile.data.players.ProfileUpdate

@Composable
internal fun Directory(
    directory: PlayerDirectoryState,
    profile: Player,
    aliases: List<String>,
    busy: Boolean,
    message: String?,
    refresh: () -> Unit,
    saveProfile: (ProfileUpdate, () -> Unit) -> Unit,
    saveAvatar: (ByteArray?) -> Unit,
    updateFriendship: (String, Boolean) -> Unit,
) {
    var editingProfile by rememberSaveable(profile.id) { mutableStateOf(false) }
    var selectedUri by remember { mutableStateOf<android.net.Uri?>(null) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> selectedUri = uri }
    Text("Players", style = MaterialTheme.typography.titleLarge)
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PlayerAvatar(directory::avatar, profile, 44.dp)
                Text(profile.displayName, style = MaterialTheme.typography.titleMedium)
            }
            if (aliases.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Spoken aliases", style = MaterialTheme.typography.labelLarge)
                    aliases.forEach { alias -> Text(alias, style = MaterialTheme.typography.bodyMedium) }
                }
            }
            OutlinedButton(onClick = { editingProfile = true }, enabled = !busy) { Text("Edit profile") }
            Button(
                enabled = !busy,
                onClick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
            ) { Text("Choose profile photo") }
            if (profile.avatarUrl != null) {
                OutlinedButton(onClick = { saveAvatar(null) }, enabled = !busy) { Text("Remove photo") }
            }
        }
    }
    if (editingProfile) {
        ProfileEditor(
            profile.displayName, aliases, busy, message,
            onDismiss = { editingProfile = false },
            save = { update -> saveProfile(update) { editingProfile = false } },
        )
    }
    OutlinedButton(
        onClick = refresh,
        enabled = !busy,
    ) { Text("Refresh players") }
    directory.players?.forEach { player ->
        Card(Modifier.fillMaxWidth()) {
            Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PlayerAvatar(directory::avatar, player)
                Text(player.displayName, Modifier.weight(1f))
                val friendships = directory.friendships
                if (friendships != null && player.id != profile.id) {
                    when (friendships[player.id]) {
                        FriendshipStatus.Friends -> Text("Friends", style = MaterialTheme.typography.bodySmall)
                        FriendshipStatus.Outgoing -> Text("Request sent", style = MaterialTheme.typography.bodySmall)
                        FriendshipStatus.Incoming -> TextButton(
                            onClick = { updateFriendship(player.id, true) },
                            enabled = !busy,
                        ) { Text("Accept request") }
                        null -> TextButton(
                            onClick = { updateFriendship(player.id, false) },
                            enabled = !busy,
                        ) { Text("Add friend") }
                    }
                }
            }
        }
    }
    selectedUri?.let { uri ->
        AvatarCropDialog(directory, uri, onCancel = { selectedUri = null }) { bytes ->
            saveAvatar(bytes)
            selectedUri = null
        }
    }
}
