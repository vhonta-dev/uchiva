package dev.vhonta.uchiva.mobile.data.players

import dev.vhonta.uchiva.mobile.data.network.apiRequest
import org.json.JSONArray
import org.json.JSONObject

internal class ProfileApiClient(private val token: String) {
    fun update(update: ProfileUpdate): Account {
        val body = JSONObject()
        update.displayName?.let { body.put("displayName", it) }
        update.aliases?.let { body.put("aliases", JSONArray(it)) }
        return apiRequest(token, "me/profile", body).getJSONObject("player").toAccount()
    }
}
