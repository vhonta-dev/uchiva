package dev.vhonta.uchiva.mobile.ui.players

import android.graphics.Bitmap
import android.net.Uri
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.ui.i18n.UiText
import dev.vhonta.uchiva.mobile.ui.i18n.asString
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable
internal fun AvatarCropDialog(
    directory: PlayerDirectoryState,
    uri: Uri,
    onCancel: () -> Unit,
    onConfirm: (ByteArray) -> Unit,
) {
    var bitmap by remember(uri) { mutableStateOf<Bitmap?>(null) }
    var error by remember(uri) { mutableStateOf<UiText?>(null) }
    var zoom by remember(uri) { mutableFloatStateOf(1f) }
    var horizontal by remember(uri) { mutableFloatStateOf(0.5f) }
    var vertical by remember(uri) { mutableFloatStateOf(0.5f) }
    var saving by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(uri) {
        try {
            bitmap = directory.decodeAvatar(uri)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            error = UiText.Resource(R.string.avatar_crop_open_error)
        }
    }
    val image = bitmap
    val crop = image?.let { avatarCropRect(it, horizontal, vertical, zoom) }
    val previewCd = stringResource(R.string.avatar_crop_preview_cd)
    val zoomLabel = stringResource(R.string.avatar_crop_zoom)
    val horizontalLabel = stringResource(R.string.avatar_crop_horizontal)
    val verticalLabel = stringResource(R.string.avatar_crop_vertical)
    AlertDialog(
        onDismissRequest = { if (!saving) onCancel() },
        title = { Text(stringResource(R.string.avatar_crop_title)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                when {
                    error != null -> Text(error!!.asString(), color = MaterialTheme.colorScheme.error)
                    image == null || crop == null -> Text(stringResource(R.string.avatar_crop_preparing))
                    else -> {
                        Canvas(
                            Modifier.widthIn(max = 260.dp).fillMaxWidth().aspectRatio(1f)
                                .clip(CircleShape)
                                .border(2.dp, MaterialTheme.colorScheme.primary, CircleShape)
                                .semantics { contentDescription = previewCd },
                        ) {
                            drawImage(
                                image.asImageBitmap(),
                                srcOffset = IntOffset(crop.left, crop.top),
                                srcSize = IntSize(crop.width(), crop.height()),
                                dstSize = IntSize(size.width.toInt(), size.height.toInt()),
                            )
                        }
                        Text(zoomLabel)
                        Slider(
                            value = zoom, onValueChange = { zoom = it }, valueRange = 1f..3f,
                            enabled = !saving,
                            modifier = Modifier.semantics { contentDescription = zoomLabel },
                        )
                        Text(horizontalLabel)
                        Slider(
                            value = horizontal, onValueChange = { horizontal = it },
                            enabled = !saving && image.width > crop.width(),
                            modifier = Modifier.semantics { contentDescription = horizontalLabel },
                        )
                        Text(verticalLabel)
                        Slider(
                            value = vertical, onValueChange = { vertical = it },
                            enabled = !saving && image.height > crop.height(),
                            modifier = Modifier.semantics { contentDescription = verticalLabel },
                        )
                        TextButton(enabled = !saving, onClick = {
                            zoom = 1f
                            horizontal = 0.5f
                            vertical = 0.5f
                        }) { Text(stringResource(R.string.avatar_crop_reset)) }
                    }
                }
            }
        },
        confirmButton = {
            Button(enabled = crop != null && error == null && !saving, onClick = {
                val source = image ?: return@Button
                val region = crop ?: return@Button
                saving = true
                scope.launch {
                    try {
                        onConfirm(directory.cropAvatar(source, region))
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (_: Exception) {
                        error = UiText.Resource(R.string.avatar_crop_process_error)
                    } finally {
                        saving = false
                    }
                }
            }) { Text(stringResource(if (saving) R.string.avatar_crop_saving else R.string.avatar_crop_save)) }
        },
        dismissButton = {
            TextButton(onClick = onCancel, enabled = !saving) {
                Text(stringResource(R.string.action_cancel))
            }
        },
    )
}
