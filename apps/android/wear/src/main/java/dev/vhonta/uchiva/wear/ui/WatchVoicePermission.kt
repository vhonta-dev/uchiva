package dev.vhonta.uchiva.wear.ui

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import dev.vhonta.uchiva.shared.scoreboard.WatchGame

@Composable
internal fun rememberVoicePermission(voice: WatchVoiceState, game: WatchGame, onEnabled: () -> Unit): (Boolean) -> Unit {
    val context = LocalContext.current
    var pendingPreview by remember(game) { mutableStateOf<Boolean?>(null) }

    fun start(preview: Boolean) {
        if (preview) voice.preview(game) else {
            voice.enable(game)
            onEnabled()
        }
    }

    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed ->
        val preview = pendingPreview
        pendingPreview = null
        if (preview != null) {
            if (allowed) start(preview) else voice.permissionDenied()
        }
    }

    return { preview ->
        if (pendingPreview == null) {
            if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                start(preview)
            } else {
                pendingPreview = preview
                permission.launch(Manifest.permission.RECORD_AUDIO)
            }
        }
    }
}
