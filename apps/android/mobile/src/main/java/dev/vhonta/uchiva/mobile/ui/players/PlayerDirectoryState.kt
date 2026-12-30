package dev.vhonta.uchiva.mobile.ui.players

import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.graphics.Rect
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.data.players.FriendshipStatus
import dev.vhonta.uchiva.mobile.data.players.Player
import dev.vhonta.uchiva.mobile.data.players.PlayerRepository
import dev.vhonta.uchiva.mobile.data.players.Relationship
import dev.vhonta.uchiva.mobile.ui.i18n.ApiErrorMapper
import dev.vhonta.uchiva.mobile.ui.i18n.UiText
import dev.vhonta.uchiva.mobile.ui.session.SessionState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.IOException
import kotlin.math.roundToInt

internal class PlayerDirectoryState(
    private val repository: PlayerRepository,
    private val session: SessionState,
    private val contentResolver: ContentResolver,
) {
    private var relationshipLoad = 0

    var relationships by mutableStateOf<List<Relationship>?>(null)
        private set
    var relationshipError by mutableStateOf<UiText?>(null)
        private set
    var avatarRevision by mutableStateOf(0)
        private set
    var selfHasPhoto by mutableStateOf(false)
        private set

    val viewerId get() = session.account?.player?.id

    fun canReadAvatar(playerId: String) = viewerId != null &&
        (viewerId == playerId || relationships.orEmpty().any {
            it.playerId == playerId && it.status == FriendshipStatus.Friends
        })

    suspend fun load() {
        val requested = ++relationshipLoad
        try {
            val saved = session.authenticated(repository::friendships)
            if (requested != relationshipLoad) return
            relationships = saved
            relationshipError = null
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            if (requested != relationshipLoad) return
            relationships = null
            relationshipError = if (error is ApiFailure) {
                ApiErrorMapper.map(error, UiText.Resource(R.string.error_relationships_load))
            } else {
                UiText.Resource(R.string.error_relationships_load)
            }
        }
        avatarRevision++
    }

    suspend fun search(query: String) = session.authenticated { repository.search(it, query) }

    suspend fun rosterSuggestions() = session.authenticated(repository::rosterSuggestions)

    suspend fun updateFriendship(playerId: String, accept: Boolean) {
        session.authenticated { repository.updateFriendship(it, playerId, accept) }
        load()
    }

    suspend fun decodeAvatar(uri: Uri): Bitmap = withContext(Dispatchers.IO) {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0 || bounds.outWidth.toLong() * bounds.outHeight > 24_000_000L) {
            throw ApiFailure(400, "INVALID_AVATAR", "Choose a supported photo under 24 megapixels.")
        }
        var sample = 1
        while (bounds.outWidth.toLong() / sample * (bounds.outHeight.toLong() / sample) > 4_000_000L) sample *= 2
        val options = BitmapFactory.Options().apply { inSampleSize = sample }
        val decoded = contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
            ?: throw ApiFailure(400, "INVALID_AVATAR", "Could not open this photo.")
        val orientation = try {
            contentResolver.openInputStream(uri)?.use {
                ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
            } ?: ExifInterface.ORIENTATION_NORMAL
        } catch (_: IOException) {
            ExifInterface.ORIENTATION_NORMAL
        }
        if (orientation == ExifInterface.ORIENTATION_NORMAL || orientation == ExifInterface.ORIENTATION_UNDEFINED) return@withContext decoded
        val transform = Matrix().apply {
            when (orientation) {
                ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> setScale(-1f, 1f)
                ExifInterface.ORIENTATION_ROTATE_180 -> setRotate(180f)
                ExifInterface.ORIENTATION_FLIP_VERTICAL -> { setRotate(180f); postScale(-1f, 1f) }
                ExifInterface.ORIENTATION_TRANSPOSE -> { setRotate(90f); postScale(-1f, 1f) }
                ExifInterface.ORIENTATION_ROTATE_90 -> setRotate(90f)
                ExifInterface.ORIENTATION_TRANSVERSE -> { setRotate(-90f); postScale(-1f, 1f) }
                ExifInterface.ORIENTATION_ROTATE_270 -> setRotate(-90f)
            }
        }
        Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, transform, true)
    }

    suspend fun saveAvatar(photo: ByteArray?) {
        val saved = session.authenticated { repository.saveAvatar(it, photo) }
        session.updateProfile(saved)
        avatarRevision++
    }

    suspend fun cropAvatar(bitmap: Bitmap, region: Rect): ByteArray = withContext(Dispatchers.IO) {
        val cropped = Bitmap.createBitmap(bitmap, region.left, region.top, region.width(), region.height())
        val scaled = Bitmap.createScaledBitmap(cropped, 256, 256, true)
        val format = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Bitmap.CompressFormat.WEBP_LOSSY
        } else {
            Bitmap.CompressFormat.JPEG
        }
        ByteArrayOutputStream().use { output ->
            if (!scaled.compress(format, 85, output)) {
                throw ApiFailure(400, "INVALID_AVATAR", "Could not process this photo.")
            }
            output.toByteArray()
        }
    }

    suspend fun avatar(playerId: String): Bitmap? {
        if (!canReadAvatar(playerId)) return null
        val viewer = viewerId
        val revision = avatarRevision
        val image = try {
            session.authenticated { repository.avatar(it, playerId) }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            null
        }
        if (viewerId != viewer || revision != avatarRevision || !canReadAvatar(playerId)) return null
        if (playerId == viewer) selfHasPhoto = image != null
        return image
    }

    fun clear() {
        relationshipLoad++
        relationships = null
        relationshipError = null
        selfHasPhoto = false
        avatarRevision++
    }
}

internal fun avatarCropRect(bitmap: Bitmap, horizontal: Float, vertical: Float, zoom: Float): Rect {
    val side = (minOf(bitmap.width, bitmap.height) / zoom).roundToInt().coerceAtLeast(1)
    val left = ((bitmap.width - side) * horizontal).roundToInt()
    val top = ((bitmap.height - side) * vertical).roundToInt()
    return Rect(left, top, left + side, top + side)
}
