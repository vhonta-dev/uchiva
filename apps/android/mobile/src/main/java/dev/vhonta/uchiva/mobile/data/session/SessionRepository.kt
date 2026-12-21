package dev.vhonta.uchiva.mobile.data.session

import android.app.Activity
import android.content.Context
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.data.network.apiOrigin
import java.security.MessageDigest
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal class SessionRepository(context: Context) {
    private val firebase = FirebaseSignIn(context)
    private val legacy = CredentialStore(context)
    private val app = ApplicationSessionClient()
    private val fingerprint = MessageDigest.getInstance("SHA-256").digest(apiOrigin.toByteArray()).toHexString()
    private val store = CredentialStore(context, "firebase-application-credential-$fingerprint")
    private val formerApplication = CredentialStore(context, "application-credential-$fingerprint")

    suspend fun loadCredential() = withContext(Dispatchers.IO) {
        val stored = store.load()
        if (stored?.signedOut != true) stored
        else {
            stored.refresh?.let { app.signOut(it) }
            store.clear()
            null
        }
    }

    suspend fun signIn(activity: Activity, provider: SignInProvider): Credential? {
        val proof = firebase.proof(activity, provider) ?: return null
        return withContext(Dispatchers.IO) {
            app.bootstrap(proof).also {
                store.save(it)
                legacy.clear()
                formerApplication.clear()
            }
        }
    }

    suspend fun registration(credential: Credential) = withContext(Dispatchers.IO) {
        app.registration(credential.token)
    }

    suspend fun register(credential: Credential, name: String?) = withContext(Dispatchers.IO) {
        app.register(credential.token, name).also(store::save)
    }

    suspend fun renew(credential: Credential) = withContext(Dispatchers.IO) {
        val refresh = credential.refresh ?: throw ApiFailure(401, null, "Sign in again to continue.")
        val stored = store.load()?.takeIf { it.refresh == refresh && !it.signedOut }
        val operation = stored?.operationId ?: UUID.randomUUID().toString()
        store.save(credential.copy(operationId = operation))
        app.renew(refresh, operation).also(store::save)
    }

    suspend fun signOut() {
        firebase.clearProviderCredential()
        withContext(Dispatchers.IO) {
            val credential = store.load()
            if (credential?.refresh != null) {
                store.save(credential.copy(signedOut = true))
                app.signOut(credential.refresh)
            }
            store.clear()
        }
    }

    suspend fun clearCredential() = withContext(Dispatchers.IO) { firebase.clearFirebaseCredential(); store.clear() }
}
