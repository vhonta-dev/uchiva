package dev.vhonta.uchiva.mobile.data.session

import dev.vhonta.uchiva.mobile.data.players.ApprovalStatus
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class FirebaseBootstrapTest {
    @Test fun approvalGrantDoesNotAuthorizeProductAccess() {
        val response = JSONObject("""{"kind":"approval","approvalStatus":"pending","player":{"id":"p","email":"player@example.test"},"registrationToken":"grant","expiresAt":4102444800}""")
        val credential = response.toBootstrapCredential()
        assertTrue(credential.registration)
        assertNull(credential.refresh)
        assertEquals("grant", credential.token)
        val account = response.toRegistrationAccount()
        assertEquals(ApprovalStatus.Pending, account.approval)
        assertNull(account.player)
    }

    @Test fun approvedSessionUsesApplicationCredentials() {
        val response = JSONObject("""{"kind":"session","access":{"token":"access","expiresAt":4102444800},"refresh":"refresh"}""")
        val credential = response.toBootstrapCredential()
        assertFalse(credential.registration)
        assertEquals("access", credential.token)
        assertEquals("refresh", credential.refresh)
    }
}
