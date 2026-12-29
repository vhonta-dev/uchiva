package dev.vhonta.uchiva.mobile.data.players

import android.net.Uri
import dev.vhonta.uchiva.mobile.data.network.apiOrigin
import dev.vhonta.uchiva.mobile.data.network.apiRequest
import dev.vhonta.uchiva.mobile.data.network.objects
import dev.vhonta.uchiva.mobile.data.network.requestBytes
import org.json.JSONObject

internal class PlayerApiClient(private val token: String) {
    fun me(): Account {
        val response = request("me")
        val profile = response.optJSONObject("player")
        return if (profile == null) Account(response.getString("email"), null)
        else profile.toAccount()
    }

    fun search(query: String): List<Player> =
        request("players/search", JSONObject().put("query", query)).getJSONArray("players").objects { it.toPlayer() }

    fun rosterSuggestions(): List<Player> =
        request("competitions/roster-suggestions").getJSONArray("players").objects { it.toPlayer() }

    fun friendships(): List<Relationship> =
        request("me/friendships").getJSONArray("relationships").objects { it.toRelationship() }

    fun updateFriendship(playerId: String, accept: Boolean): Relationship {
        val action = if (accept) "accept" else "request"
        return request("me/friendships/${Uri.encode(playerId)}/$action", JSONObject()).toRelationship()
    }

    fun saveAvatar(photo: ByteArray?): Player {
        val response = if (photo == null) request("me/avatar/remove", JSONObject())
        else JSONObject(
            requestBytes("$apiOrigin/api/me/avatar", "application/octet-stream", photo, token)
                .toString(Charsets.UTF_8),
        )
        return response.getJSONObject("player").toPlayer()
    }

    fun avatar(playerId: String): ByteArray {
        return requestBytes(
            "$apiOrigin/api/players/${Uri.encode(playerId)}/avatar",
            bearer = token,
            accept = "image/webp",
            responseLimit = 256 * 1024,
        )
    }

    private fun request(path: String, body: JSONObject? = null) = apiRequest(token, path, body)
}


private fun JSONObject.toRelationship() = Relationship(
    getString("playerId"),
    getString("displayName"),
    FriendshipStatus.entries.first { it.value == getString("status") },
)

internal fun JSONObject.toPlayer() = Player(
    getString("id"),
    getString("displayName"),
    RosterRole.read(optString("role", "player")),
)

internal fun JSONObject.toAccount(): Account {
    return Account(getString("email"), toPlayer())
}
