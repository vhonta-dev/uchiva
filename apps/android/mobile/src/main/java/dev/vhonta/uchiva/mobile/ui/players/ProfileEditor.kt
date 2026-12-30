package dev.vhonta.uchiva.mobile.ui.players

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.players.ProfileUpdate

@Composable
internal fun ProfileEditor(
    displayName: String,
    busy: Boolean,
    message: String?,
    onDismiss: () -> Unit,
    save: (ProfileUpdate) -> Unit,
) {
    val originalName by rememberSaveable { mutableStateOf(displayName) }
    var name by rememberSaveable { mutableStateOf(originalName) }
    var submitted by rememberSaveable { mutableStateOf(false) }
    val trimmedName = name.trim()
    val canSave = !busy && trimmedName.isNotEmpty() && trimmedName != originalName.trim()

    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text(stringResource(R.string.profile_edit_title)) },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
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
