package dev.vhonta.uchiva.mobile.data.session

import dev.vhonta.uchiva.mobile.data.players.ApprovalStatus
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class FirebaseBootstrapTest {
    @Test fun approvalGrantDoesNotAuthorizeProductAccess() {
        val response = JSONObject("""{"kind":"approval","approvalStatus":"pending","player":{"id":"p","displayName":"Maya","email":"player@example.test"},"registrationToken":"grant","expiresAt":4102444800}""")
        val credential = response.toBootstrapCredential()
        assertTrue(credential.registration)
        assertNull(credential.refresh)
        assertEquals("grant", credential.token)
        val account = response.toRegistrationAccount()
        assertEquals("player@example.test", account.email)
        assertEquals(ApprovalStatus.Pending, account.approval)
        assertNull(account.player)
    }

    @Test fun registrationGrantCarriesVerifiedEmail() {
        val response = JSONObject("""{"kind":"registration","email":"player@example.test","registrationToken":"grant","expiresAt":4102444800}""")
        assertTrue(response.toBootstrapCredential().registration)
        val account = response.toRegistrationAccount()
        assertEquals("player@example.test", account.email)
        assertNull(account.player)
        assertNull(account.approval)
    }

    @Test fun approvedSessionUsesApplicationCredentials() {
        val response = JSONObject("""{"kind":"session","access":{"token":"access","expiresAt":4102444800},"refresh":"refresh"}""")
        val credential = response.toBootstrapCredential()
        assertFalse(credential.registration)
        assertEquals("access", credential.token)
        assertEquals("refresh", credential.refresh)
    }
}
