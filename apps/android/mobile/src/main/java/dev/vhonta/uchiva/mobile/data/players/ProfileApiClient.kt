package dev.vhonta.uchiva.mobile.data.players

import dev.vhonta.uchiva.mobile.data.network.apiRequest
import org.json.JSONObject

internal class ProfileApiClient(private val token: String) {
    fun update(update: ProfileUpdate): Account {
        val body = JSONObject().put("displayName", update.displayName)
        return apiRequest(token, "me/profile", body).getJSONObject("player").toAccount()
    }
}
