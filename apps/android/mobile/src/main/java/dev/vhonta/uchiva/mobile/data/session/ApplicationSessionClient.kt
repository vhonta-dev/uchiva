package dev.vhonta.uchiva.mobile.data.session

import dev.vhonta.uchiva.mobile.data.network.apiOrigin
import dev.vhonta.uchiva.mobile.data.network.apiRequest
import dev.vhonta.uchiva.mobile.data.network.requestBytes
import dev.vhonta.uchiva.mobile.data.players.Account
import dev.vhonta.uchiva.mobile.data.players.ApprovalStatus
import org.json.JSONObject

internal class ApplicationSessionClient {
    fun bootstrap(idToken: String): Credential =
        apiRequest(idToken, "session/bootstrap", JSONObject()).toBootstrapCredential()

    fun registration(token: String): Account = apiRequest(token, "session/registration").toRegistrationAccount()

    fun register(token: String, name: String?): Credential =
        apiRequest(token, "session/registration", JSONObject().apply { if (name != null) put("displayName", name) }).toBootstrapCredential()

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

internal fun JSONObject.toBootstrapCredential(): Credential = when (getString("kind")) {
    "registration", "approval" -> Credential(getString("registrationToken"), getLong("expiresAt") * 1000, registration = true)
    "session" -> toCredential()
    else -> error("Unknown sign-in response")
}

internal fun JSONObject.toRegistrationAccount(): Account = if (getString("kind") == "approval") {
    Account(getJSONObject("player").getString("email"), null,
        ApprovalStatus.entries.first { it.value == getString("approvalStatus") })
} else {
    require(getString("kind") == "registration")
    Account(getString("email"), null)
}
