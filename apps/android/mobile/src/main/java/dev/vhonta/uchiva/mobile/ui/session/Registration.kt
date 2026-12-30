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
import androidx.compose.ui.res.stringResource
import dev.vhonta.uchiva.mobile.R

@Composable
internal fun Registration(email: String, busy: Boolean, register: (String) -> Unit) {
    var name by rememberSaveable(email) { mutableStateOf("") }
    Text(stringResource(R.string.registration_title), style = MaterialTheme.typography.titleLarge)
    OutlinedTextField(
        value = email,
        onValueChange = {},
        readOnly = true,
        label = { Text(stringResource(R.string.registration_verified_email)) },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
    )
    OutlinedTextField(
        value = name,
        onValueChange = { name = it },
        label = { Text(stringResource(R.string.registration_display_name)) },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
        enabled = !busy,
    )
    Button(onClick = { register(name) }, enabled = !busy && name.isNotBlank()) {
        Text(stringResource(R.string.registration_submit))
    }
}
