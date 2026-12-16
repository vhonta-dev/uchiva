package dev.vhonta.uchiva.mobile.ui.players

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.vhonta.uchiva.mobile.data.players.ProfileUpdate

@Composable
internal fun ProfileEditor(
    displayName: String,
    aliases: List<String>,
    busy: Boolean,
    message: String?,
    onDismiss: () -> Unit,
    save: (ProfileUpdate) -> Unit,
) {
    val originalName by rememberSaveable { mutableStateOf(displayName) }
    val originalAliases by rememberSaveable { mutableStateOf(ArrayList(aliases)) }
    var name by rememberSaveable { mutableStateOf(originalName) }
    var rows by rememberSaveable { mutableStateOf(ArrayList(originalAliases)) }
    var submitted by rememberSaveable { mutableStateOf(false) }
    val changedName = name.trim().takeIf { it != originalName.trim() }
    val changedAliases = rows.map(String::trim).takeIf { it != originalAliases }

    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text("Edit profile") },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Display name") },
                    singleLine = true,
                    enabled = !busy,
                )
                Text("Add up to five names people use for you during voice scoring.")
                rows.forEachIndexed { index, alias ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            value = alias,
                            onValueChange = { value -> rows = ArrayList(rows).apply { set(index, value) } },
                            modifier = Modifier.weight(1f),
                            label = { Text("Alias ${index + 1}") },
                            singleLine = true,
                            enabled = !busy,
                        )
                        TextButton(
                            onClick = { rows = ArrayList(rows).apply { removeAt(index) } },
                            modifier = Modifier.semantics { contentDescription = "Remove alias ${index + 1}" },
                            enabled = !busy,
                        ) { Text("Remove") }
                    }
                }
                if (rows.size < 5) {
                    TextButton(onClick = { rows = ArrayList(rows).apply { add("") } }, enabled = !busy) {
                        Text("Add alias")
                    }
                }
                if (submitted && !busy && message != null) {
                    Text(message, color = MaterialTheme.colorScheme.error)
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    submitted = true
                    save(ProfileUpdate(changedName, changedAliases))
                },
                enabled = !busy && (changedName != null || changedAliases != null),
            ) { Text(if (busy) "Saving…" else "Save profile") }
        },
        dismissButton = { TextButton(onClick = onDismiss, enabled = !busy) { Text("Cancel") } },
    )
}
