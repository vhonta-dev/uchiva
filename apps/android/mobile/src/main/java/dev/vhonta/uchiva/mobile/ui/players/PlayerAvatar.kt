package dev.vhonta.uchiva.mobile.ui.players

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.key
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.vhonta.uchiva.mobile.data.players.Player
import dev.vhonta.uchiva.mobile.ui.theme.LocalUchivaPalette

internal val LocalPlayerDirectory = staticCompositionLocalOf<PlayerDirectoryState?> { null }

@Composable
internal fun PlayerAvatar(
    loadAvatar: suspend (String) -> Bitmap?,
    player: Player,
    size: Dp = 36.dp,
    containerColor: Color = LocalUchivaPalette.current.elevated,
    contentColor: Color = LocalUchivaPalette.current.text,
) {
    val palette = LocalUchivaPalette.current
    val directory = LocalPlayerDirectory.current
    val canRead = !player.isGuest && directory?.canReadAvatar(player.id) == true
    val photo = key(directory?.viewerId, directory?.avatarRevision, player.id, canRead) {
        val image by produceState<Bitmap?>(null) {
            if (canRead) value = loadAvatar(player.id)
        }
        image
    }
    val initials = player.displayName.trim().split(Regex("\\s+")).take(2)
        .joinToString("") { it.take(1) }.uppercase()
    Box(
        modifier = Modifier
            .size(size)
            .clip(CircleShape)
            .background(containerColor)
            .border(1.dp, palette.border.copy(alpha = 0.7f), CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        val bitmap = photo
        if (bitmap == null) {
            Text(
                initials,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Bold,
                color = contentColor,
            )
        } else {
            Image(bitmap.asImageBitmap(), null, Modifier.matchParentSize(), contentScale = ContentScale.Crop)
        }
    }
}
