package dev.vhonta.uchiva.mobile.data.players

import android.graphics.BitmapFactory
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal class PlayerRepository {
    suspend fun me(token: String) = withContext(Dispatchers.IO) { PlayerApiClient(token).me() }

    suspend fun updateProfile(token: String, update: ProfileUpdate) =
        withContext(Dispatchers.IO) { ProfileApiClient(token).update(update) }

    suspend fun search(token: String, query: String) =
        withContext(Dispatchers.IO) { PlayerApiClient(token).search(query) }

    suspend fun rosterSuggestions(token: String) =
        withContext(Dispatchers.IO) { PlayerApiClient(token).rosterSuggestions() }

    suspend fun friendships(token: String) = withContext(Dispatchers.IO) { PlayerApiClient(token).friendships() }

    suspend fun updateFriendship(token: String, playerId: String, accept: Boolean) =
        withContext(Dispatchers.IO) { PlayerApiClient(token).updateFriendship(playerId, accept) }

    suspend fun saveAvatar(token: String, photo: ByteArray?) =
        withContext(Dispatchers.IO) { PlayerApiClient(token).saveAvatar(photo) }

    suspend fun avatar(token: String, playerId: String) = withContext(Dispatchers.IO) {
        val image = PlayerApiClient(token).avatar(playerId)
        BitmapFactory.decodeByteArray(image, 0, image.size)
    }
}
