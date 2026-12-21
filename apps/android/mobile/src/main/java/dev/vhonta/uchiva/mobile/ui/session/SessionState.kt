package dev.vhonta.uchiva.mobile.ui.session

import android.app.Activity
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.data.players.Account
import dev.vhonta.uchiva.mobile.data.players.Player
import dev.vhonta.uchiva.mobile.data.players.PlayerRepository
import dev.vhonta.uchiva.mobile.data.players.ProfileUpdate
import dev.vhonta.uchiva.mobile.data.session.Credential
import dev.vhonta.uchiva.mobile.data.session.SignInProvider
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

    suspend fun signIn(activity: Activity, provider: SignInProvider): Boolean {
        val signedIn = repository.signIn(activity, provider) ?: return false
        credential = signedIn
        restored = true
        generation++
        account = null
        readProfile()
        return true
    }

    suspend fun register(name: String?): Boolean {
        val saved = credential ?: return false
        if (!saved.registration) return false
        credential = repository.register(saved, name?.trim())
        generation++
        readProfile()
        return account?.player != null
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
