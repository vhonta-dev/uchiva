package dev.vhonta.uchiva.mobile.ui.invitations

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.invitations.GameInvitation
import dev.vhonta.uchiva.mobile.data.invitations.GameInvitationRepository
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.ui.RequestState
import dev.vhonta.uchiva.mobile.ui.i18n.UiText
import dev.vhonta.uchiva.mobile.ui.session.SessionState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

internal class GameInvitationState(
    private val scope: CoroutineScope,
    private val repository: GameInvitationRepository,
    private val session: SessionState,
    private val requests: RequestState,
    private val openGame: suspend (GameInvitation) -> Unit,
) {
    private var pending by mutableStateOf<List<GameInvitation>>(emptyList())
    private var watchSelection by mutableStateOf<String?>(null)
    private var ownerId: String? = null
    private var foreground = false
    private var polling: Job? = null
    private var generation = 0
    val current get() = pending.find { it.id == watchSelection } ?: pending.firstOrNull()

    fun updateForeground(active: Boolean) {
        foreground = active
        refreshAccount()
    }

    fun refreshAccount() {
        val playerId = session.account?.player?.id
        if (ownerId != playerId) {
            clear()
            ownerId = playerId
        }
        if (!foreground || playerId == null) {
            polling?.cancel()
            polling = null
        } else if (polling?.isActive != true) {
            polling = scope.launch {
                while (true) {
                    try {
                        refresh()
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (error: ApiFailure) {
                        if (error.requiresSignIn || error.code == "REGISTRATION_REQUIRED") {
                            requests.handleError(error, UiText.Resource(R.string.error_invitations_check))
                            break
                        }
                    } catch (_: Exception) {
                        // Keep the pending notice and retry on the next foreground read.
                    }
                    delay(5_000)
                }
            }
        }
    }

    fun clear() {
        generation++
        polling?.cancel()
        polling = null
        pending = emptyList()
        watchSelection = null
        ownerId = null
    }

    private suspend fun refresh(): List<GameInvitation> {
        val started = generation
        val invitations = session.authenticated(repository::list)
        if (generation == started) pending = invitations
        return invitations
    }

    fun open(invitation: GameInvitation) = requests.run(fallback = UiText.Resource(R.string.error_invitation_open)) {
        openGame(invitation)
        acknowledge(invitation)
    }

    fun dismiss(invitation: GameInvitation) = requests.run(fallback = UiText.Resource(R.string.error_invitation_dismiss)) {
        acknowledge(invitation)
    }

    fun pendingForWatch(): String? {
        val signedIn = session.account?.player?.id != null && session.account?.player?.id == ownerId &&
            session.credential?.let { !it.isExpired() || it.refresh != null } == true
        return current?.id?.takeIf { signedIn }
    }

    suspend fun openFromWatch(id: String): String {
        if (pendingForWatch() != id) return "unavailable"
        return try {
            val invitation = refresh().find { it.id == id } ?: return "unavailable"
            openResolvedFromWatch(invitation)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            "unavailable"
        }
    }

    fun highlightFromWatch(id: String) {
        watchSelection = id
    }

    suspend fun openResolvedFromWatch(invitation: GameInvitation): String {
        if (!foreground || requests.busy) {
            highlightFromWatch(invitation.id)
            return "queued"
        }
        openGame(invitation)
        acknowledge(invitation)
        return "opened"
    }

    private suspend fun acknowledge(invitation: GameInvitation) {
        val started = ++generation
        session.authenticated { repository.acknowledge(it, invitation.id) }
        if (generation == started) {
            generation++
            pending = pending.filterNot { it.id == invitation.id }
            if (watchSelection == invitation.id) watchSelection = null
        }
    }
}
