package dev.vhonta.uchiva.mobile.data.invitations

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal class GameInvitationRepository {
    suspend fun list(token: String) = withContext(Dispatchers.IO) {
        GameInvitationApiClient(token).list()
    }

    suspend fun acknowledge(token: String, id: String) = withContext(Dispatchers.IO) {
        GameInvitationApiClient(token).acknowledge(id)
    }
}
