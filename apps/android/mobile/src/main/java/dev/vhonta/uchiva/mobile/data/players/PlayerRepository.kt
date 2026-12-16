package dev.vhonta.uchiva.mobile.data.players

import android.graphics.BitmapFactory
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal class PlayerRepository {
    suspend fun me(token: String) = withContext(Dispatchers.IO) { PlayerApiClient(token).me() }

    suspend fun register(token: String, email: String, name: String) =
        withContext(Dispatchers.IO) { PlayerApiClient(token).register(email, name) }

    suspend fun updateProfile(token: String, update: ProfileUpdate) =
        withContext(Dispatchers.IO) { ProfileApiClient(token).update(update) }

    suspend fun players(token: String) = withContext(Dispatchers.IO) { PlayerApiClient(token).players() }

    suspend fun friendships(token: String) = withContext(Dispatchers.IO) { PlayerApiClient(token).friendships() }

    suspend fun updateFriendship(token: String, playerId: String, accept: Boolean) =
        withContext(Dispatchers.IO) { PlayerApiClient(token).updateFriendship(playerId, accept) }

    suspend fun saveAvatar(token: String, photo: ByteArray?) =
        withContext(Dispatchers.IO) { PlayerApiClient(token).saveAvatar(photo) }

    suspend fun avatar(token: String, path: String) = withContext(Dispatchers.IO) {
        val image = PlayerApiClient(token).avatar(path)
        BitmapFactory.decodeByteArray(image, 0, image.size)
    }
}
