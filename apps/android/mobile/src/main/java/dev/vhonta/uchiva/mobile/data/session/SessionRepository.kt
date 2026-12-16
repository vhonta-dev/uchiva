package dev.vhonta.uchiva.mobile.data.session

import android.content.Context
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.data.network.apiOrigin
import dev.vhonta.uchiva.mobile.data.network.applicationSessions
import java.security.MessageDigest
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal class SessionRepository(context: Context, redirectUri: String) {
    private val oauth = ManagedOAuth(redirectUri)
    private val app = ApplicationSessionClient()
    private val store = if (applicationSessions) {
        val fingerprint = MessageDigest.getInstance("SHA-256").digest(apiOrigin.toByteArray()).toHexString()
        CredentialStore(context, "application-credential-$fingerprint")
    } else CredentialStore(context)

    suspend fun loadCredential() = withContext(Dispatchers.IO) {
        val stored = store.load()
        if (stored?.signedOut != true) stored
        else {
            stored.refresh?.let { app.signOut(it) }
            store.clear()
            null
        }
    }

    suspend fun startSignIn() = withContext(Dispatchers.IO) { oauth.start() }

    suspend fun finishSignIn(code: String, pending: ManagedOAuth.Pending) = withContext(Dispatchers.IO) {
        val proof = oauth.exchange(code, pending)
        (if (applicationSessions) app.bootstrap(proof.token) else proof).also(store::save)
    }

    suspend fun registration(credential: Credential) = withContext(Dispatchers.IO) {
        app.registration(credential.token)
    }

    suspend fun register(credential: Credential, name: String) = withContext(Dispatchers.IO) {
        app.register(credential.token, name).also(store::save)
    }

    suspend fun renew(credential: Credential) = withContext(Dispatchers.IO) {
        val refresh = credential.refresh ?: throw ApiFailure(401, null, "Sign in again to continue.")
        val stored = store.load()?.takeIf { it.refresh == refresh && !it.signedOut }
        val operation = stored?.operationId ?: UUID.randomUUID().toString()
        store.save(credential.copy(operationId = operation))
        app.renew(refresh, operation).also(store::save)
    }

    suspend fun signOut() = withContext(Dispatchers.IO) {
        val credential = store.load()
        if (credential?.refresh != null) {
            store.save(credential.copy(signedOut = true))
            app.signOut(credential.refresh)
        }
        store.clear()
    }

    suspend fun clearCredential() = withContext(Dispatchers.IO) { store.clear() }
}
