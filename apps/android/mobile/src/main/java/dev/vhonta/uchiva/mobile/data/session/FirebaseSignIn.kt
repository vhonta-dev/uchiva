package dev.vhonta.uchiva.mobile.data.session

import android.app.Activity
import android.content.Context
import android.util.Log
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthException
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.auth.OAuthProvider
import dev.vhonta.uchiva.mobile.R
import kotlinx.coroutines.tasks.await

internal enum class SignInProvider { Google, Apple }

internal class FirebaseSignIn(private val context: Context) {
    private val auth: FirebaseAuth get() = FirebaseAuth.getInstance().apply {
        setCustomAuthDomain("auth.uchiva.vhonta.dev")
    }

    /** The Firebase token is used once to bootstrap the encrypted Uchiva session. */
    suspend fun proof(activity: Activity, provider: SignInProvider): String? {
        val firebase = auth
        try {
            val result = when (provider) {
                SignInProvider.Google -> {
                    val request = GetCredentialRequest.Builder().addCredentialOption(
                        GetSignInWithGoogleOption.Builder(context.getString(R.string.default_web_client_id))
                            .build(),
                    ).build()
                    val credential = CredentialManager.create(activity).getCredential(activity, request).credential
                    require(credential is CustomCredential && credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL)
                    val token = GoogleIdTokenCredential.createFrom(credential.data).idToken
                    firebase.signInWithCredential(GoogleAuthProvider.getCredential(token, null)).await()
                }
                SignInProvider.Apple -> {
                    val task = firebase.pendingAuthResult ?: firebase.startActivityForSignInWithProvider(
                        activity, OAuthProvider.newBuilder("apple.com").setScopes(listOf("email")).build(),
                    )
                    task.await()
                }
            }
            return checkNotNull(result.user?.getIdToken(false)?.await()?.token)
        } catch (_: GetCredentialCancellationException) {
            return null
        } catch (error: GetCredentialException) {
            Log.w("UchivaSignIn", "Google credential request failed (${error.type})")
            throw error
        } catch (error: FirebaseAuthException) {
            if (error.errorCode == "ERROR_WEB_CONTEXT_CANCELED") return null
            Log.w("UchivaSignIn", "Firebase ${provider.name} sign-in failed (${error.errorCode})")
            throw error
        } finally {
            firebase.signOut()
        }
    }

    fun clearFirebaseCredential() { auth.signOut() }

    suspend fun clearProviderCredential() {
        clearFirebaseCredential()
        runCatching { CredentialManager.create(context).clearCredentialState(ClearCredentialStateRequest()) }
    }
}
