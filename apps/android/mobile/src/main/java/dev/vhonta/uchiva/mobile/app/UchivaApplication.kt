package dev.vhonta.uchiva.mobile.app

import android.app.Application
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionRepository
import dev.vhonta.uchiva.mobile.data.invitations.GameInvitation
import dev.vhonta.uchiva.mobile.data.invitations.GameInvitationRepository
import dev.vhonta.uchiva.mobile.data.players.PlayerRepository
import dev.vhonta.uchiva.mobile.data.session.SessionRepository
import dev.vhonta.uchiva.mobile.data.watch.WatchScoreboardBridge
import dev.vhonta.uchiva.mobile.ui.i18n.AppLanguageStore
import dev.vhonta.uchiva.mobile.ui.session.SessionState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import java.io.File

class UchivaApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        File(cacheDir, "uchiva-http-cache").deleteRecursively()
    }

    internal val players = PlayerRepository()
    internal val competitions = CompetitionRepository()
    internal val invitations = GameInvitationRepository()
    internal val language by lazy { AppLanguageStore(this) }
    internal val session by lazy {
        SessionState(SessionRepository(this), players)
    }
    internal val watchScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    internal var openWatchInvitation: (suspend (GameInvitation) -> String)? = null
    internal var queuedWatchInvitation: Pair<String, String>? = null
    internal val watchScoreboard by lazy {
        WatchScoreboardBridge(this, watchScope, session, competitions, invitations) { owner, invitation ->
            openWatchInvitation?.invoke(invitation) ?: run {
                queuedWatchInvitation = owner to invitation.id
                "queued"
            }
        }
    }
}
