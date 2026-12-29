package dev.vhonta.uchiva.mobile.ui.session

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier

@Composable
internal fun Registration(email: String, busy: Boolean, register: (String) -> Unit) {
    var name by rememberSaveable(email) { mutableStateOf("") }
    Text("Register as a player", style = MaterialTheme.typography.titleLarge)
    OutlinedTextField(
        value = email, onValueChange = {}, readOnly = true, label = { Text("Verified email") },
        singleLine = true, modifier = Modifier.fillMaxWidth(),
    )
    OutlinedTextField(
        value = name, onValueChange = { name = it }, label = { Text("Display name") },
        singleLine = true, modifier = Modifier.fillMaxWidth(), enabled = !busy,
    )
    Button(onClick = { register(name) }, enabled = !busy && name.isNotBlank()) { Text("Register") }
}
