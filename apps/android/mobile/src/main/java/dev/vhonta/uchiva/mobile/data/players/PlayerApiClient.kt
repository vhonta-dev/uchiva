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

    fun register(email: String, name: String): Account {
        val body = JSONObject().put("email", email).put("displayName", name)
        val profile = request("players", body).getJSONObject("player")
        return profile.toAccount()
    }

    fun players(): List<Player> = request("players").getJSONArray("players").objects { it.toPlayer() }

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

    fun avatar(path: String): ByteArray {
        require(path.matches(avatarPath))
        return requestBytes(
            "$apiOrigin$path",
            bearer = token,
            accept = "image/webp",
            responseLimit = 256 * 1024,
            allowCache = true,
        )
    }

    private fun request(path: String, body: JSONObject? = null) = apiRequest(token, path, body)
}

private val avatarPath = Regex("/api/players/[a-f0-9-]{36}/avatar/[a-f0-9-]{36}\\.webp")

private fun JSONObject.toRelationship() = Relationship(
    getString("playerId"),
    FriendshipStatus.entries.first { it.value == getString("status") },
)

internal fun JSONObject.toPlayer() = Player(
    getString("id"),
    getString("displayName"),
    optString("avatarUrl").takeIf { it.matches(avatarPath) },
    RosterRole.read(optString("role", "player")),
)

internal fun JSONObject.toAccount(): Account {
    return Account(getString("email"), toPlayer())
}
