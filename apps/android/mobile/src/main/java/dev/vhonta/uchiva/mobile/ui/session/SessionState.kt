package dev.vhonta.uchiva.mobile.ui.session

import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.data.players.Account
import dev.vhonta.uchiva.mobile.data.players.Player
import dev.vhonta.uchiva.mobile.data.players.PlayerRepository
import dev.vhonta.uchiva.mobile.data.players.ProfileUpdate
import dev.vhonta.uchiva.mobile.data.session.Credential
import dev.vhonta.uchiva.mobile.data.session.ManagedOAuth
import dev.vhonta.uchiva.mobile.data.session.SessionRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

internal class SessionState(
    private val repository: SessionRepository,
    private val players: PlayerRepository,
) {
    var credential: Credential? = null
        private set
    private var generation = 0
    val version get() = generation
    private val renewal = Mutex()
    private val profileLoad = Mutex()
    private var restored = false

    var pending: ManagedOAuth.Pending? = null
    var browserUrl by mutableStateOf<Uri?>(null)
        private set
    var account by mutableStateOf<Account?>(null)
        private set

    val canRetryProfile: Boolean get() = credential != null && account == null

    suspend fun loadProfile(onlyIfMissing: Boolean = false) = profileLoad.withLock {
        if (onlyIfMissing && account != null) return@withLock
        val started = generation
        if (!restored) {
            val saved = repository.loadCredential()
            if (generation != started) return@withLock
            credential = saved
            restored = true
        }
        readProfile()
    }

    suspend fun startSignIn() {
        val (url, attempt) = repository.startSignIn()
        pending = attempt
        browserUrl = url
    }

    fun browserOpened(opened: Boolean) {
        browserUrl = null
        if (!opened) pending = null
    }

    sealed interface Callback {
        data object Incomplete : Callback
        data class Exchange(val code: String, val attempt: ManagedOAuth.Pending) : Callback
    }

    fun receiveCallback(uri: Uri): Callback? {
        val attempt = pending ?: return null
        if (uri.getQueryParameter("state") != attempt.state) return null
        pending = null
        val code = uri.getQueryParameter("code")
        return if (code.isNullOrBlank() || uri.getQueryParameter("error") != null) {
            Callback.Incomplete
        } else {
            Callback.Exchange(code, attempt)
        }
    }

    suspend fun finishSignIn(callback: Callback.Exchange) {
        credential = repository.finishSignIn(callback.code, callback.attempt)
        restored = true
        generation++
        readProfile()
    }

    suspend fun register(name: String): Boolean {
        val email = account?.email ?: return false
        val saved = credential
        if (saved?.registration == true) {
            credential = repository.register(saved, name.trim())
            generation++
            readProfile()
        } else {
            account = authenticated { players.register(it, email, name.trim()) }
        }
        return true
    }

    private suspend fun readProfile() {
        val saved = credential ?: return
        val started = generation
        val profile = if (saved.registration) repository.registration(saved) else authenticated(players::me)
        if (generation == started) account = profile
    }

    suspend fun signOut() = renewal.withLock { repository.signOut() }

    fun updateProfile(player: Player) {
        account = account?.copy(player = player)
    }

    suspend fun updatePlayerProfile(ownerId: String, update: ProfileUpdate): Player = profileLoad.withLock {
        if (account?.player?.id != ownerId) throw CancellationException("The player account changed")
        val saved = authenticated { players.updateProfile(it, update) }
        val player = requireNotNull(saved.player)
        if (player.id != ownerId) throw CancellationException("The player account changed")
        account = saved
        player
    }

    fun requireRegistration() {
        generation++
        account = account?.copy(player = null)
    }

    fun expire() {
        generation++
        restored = true
        credential = null
        account = null
    }

    suspend fun clearStoredCredential() = withContext(NonCancellable) {
        renewal.withLock { repository.clearCredential() }
    }

    suspend fun <T> authenticated(operation: suspend (String) -> T): T {
        val started = generation
        val saved = credential ?: throw signInRequired()
        if (saved.registration) throw signInRequired()
        val usable = if (saved.isExpired()) renew(saved, started) else saved
        try {
            return try {
                operation(usable.token)
            } catch (error: ApiFailure) {
                if (error.code != "APPLICATION_SESSION_REQUIRED" || usable.refresh == null) throw error
                operation(renew(usable, started).token)
            }
        } finally {
            if (generation != started) {
                throw CancellationException("The account session changed")
            }
        }
    }

    private suspend fun renew(previous: Credential, started: Int): Credential = renewal.withLock {
        if (generation != started) throw CancellationException("The account session changed")
        val current = credential ?: throw signInRequired()
        if (current != previous && !current.isExpired()) return@withLock current
        if (current.refresh == null) throw signInRequired()
        val renewed = repository.renew(current)
        if (generation != started) throw CancellationException("The account session changed")
        credential = renewed
        renewed
    }

    private fun signInRequired() = ApiFailure(401, null, "Sign in again to continue.")
}
