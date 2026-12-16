package dev.vhonta.uchiva.mobile.data.session

import dev.vhonta.uchiva.mobile.data.network.apiOrigin
import dev.vhonta.uchiva.mobile.data.network.apiRequest
import dev.vhonta.uchiva.mobile.data.network.requestBytes
import dev.vhonta.uchiva.mobile.data.players.Account
import org.json.JSONObject

internal class ApplicationSessionClient {
    fun bootstrap(accessToken: String): Credential {
        val result = apiRequest(accessToken, "session/access", JSONObject())
        return if (result.getString("kind") == "registration") {
            Credential(result.getString("registrationToken"), result.getLong("expiresAt") * 1000, registration = true)
        } else result.toCredential()
    }

    fun registration(token: String): Account =
        Account(apiRequest(token, "session/registration").getString("email"), null)

    fun register(token: String, name: String): Credential =
        apiRequest(token, "session/registration", JSONObject().put("displayName", name)).toCredential()

    fun renew(refresh: String, operationId: String): Credential =
        apiRequest(refresh, "session/refresh", JSONObject().put("operationId", operationId)).toCredential()

    fun signOut(refresh: String) {
        requestBytes("$apiOrigin/api/session/logout", "application/json", "{}".toByteArray(), refresh)
    }
}

private fun JSONObject.toCredential(): Credential {
    val access = getJSONObject("access")
    return Credential(access.getString("token"), access.getLong("expiresAt") * 1000, getString("refresh"))
}
