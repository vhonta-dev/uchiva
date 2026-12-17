package dev.vhonta.uchiva.mobile.app

import android.app.Application
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import dev.vhonta.uchiva.mobile.data.invitations.InvitationWatchHandoff
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.data.players.ProfileUpdate
import dev.vhonta.uchiva.mobile.data.stats.StatsGame
import dev.vhonta.uchiva.mobile.data.stats.StatsRepository
import dev.vhonta.uchiva.mobile.ui.RequestState
import dev.vhonta.uchiva.mobile.ui.competitions.CompetitionDestination
import dev.vhonta.uchiva.mobile.ui.competitions.CompetitionScreenState
import dev.vhonta.uchiva.mobile.ui.invitations.GameInvitationState
import dev.vhonta.uchiva.mobile.ui.players.PlayerDirectoryState
import dev.vhonta.uchiva.mobile.ui.session.SessionState
import dev.vhonta.uchiva.mobile.ui.stats.StatsScreenState

internal class UchivaViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as UchivaApplication
    val session = app.session
    val directory = PlayerDirectoryState(app.players, session, application.contentResolver)
    private val requests = RequestState(viewModelScope, ::resetProfile)
    val stats = StatsScreenState(viewModelScope, session, StatsRepository()) {
        requests.handleError(it, "Could not load stats. Try again.")
    }
    var scoreboardFromStats by mutableStateOf(false)
        private set
    val competition = CompetitionScreenState(
        viewModelScope,
        app.competitions,
        session,
        requests,
        app.watchScoreboard::publish,
    ) { destination ->
        page = when (destination) {
            CompetitionDestination.Detail -> Page.CompetitionDetail
            CompetitionDestination.Scoreboard -> Page.Scoreboard
        }
    }
    val invitations = GameInvitationState(viewModelScope, app.invitations, session, requests) {
        competition.openInvitedGame(it.competitionId, it.gameId)
        scoreboardFromStats = false
    }
    private val watchHandoff = InvitationWatchHandoff(
        application, viewModelScope, invitations::pendingForWatch, invitations::openFromWatch,
    )
    private val openWatchInvitation = invitations::openResolvedFromWatch

    private var initialized = false
    val busy get() = requests.busy
    val message get() = requests.message
    var page by mutableStateOf(Page.Competitions)
        private set

    enum class Page { Competitions, Players, Stats, CompetitionDetail, Scoreboard }

    fun initialize() {
        if (initialized) return
        initialized = true
        app.openWatchInvitation = openWatchInvitation
        if (session.pending == null) loadProfile()
    }

    override fun onCleared() {
        if (app.openWatchInvitation === openWatchInvitation) app.openWatchInvitation = null
        watchHandoff.close()
        super.onCleared()
    }

    private fun loadProfile() = requests.run {
        session.loadProfile()
        if (session.account?.player != null) loadCompetitions()
    }

    fun retryProfile() = loadProfile()

    fun signIn() = requests.run(fallback = "Could not start sign-in. Try again.") {
        session.startSignIn()
    }

    fun browserOpened(opened: Boolean) {
        session.browserOpened(opened)
        requests.showMessage(if (opened) "Finish signing in in your browser." else "Could not open the sign-in page.")
    }

    fun finishSignIn(uri: Uri) {
        when (val callback = session.receiveCallback(uri)) {
            null -> Unit
            SessionState.Callback.Incomplete -> requests.showMessage("Sign-in did not complete. Try again.")
            is SessionState.Callback.Exchange -> requests.run(fallback = "Could not complete sign-in. Try again.") {
                session.finishSignIn(callback)
                if (session.account?.player != null) loadCompetitions()
            }
        }
    }

    fun register(name: String) = requests.run {
        if (session.register(name)) loadCompetitions()
    }

    fun signOut() = requests.run(fallback = "Signed out on this device. Try again to finish signing out on the server.") {
        session.expire()
        clearPlayerState()
        session.signOut()
    }

    fun show(page: Page) = requests.run {
        scoreboardFromStats = false
        this.page = page
        if (page == Page.Competitions || page == Page.Players || page == Page.Stats) competition.leaveDetail()
        when (page) {
            Page.Competitions -> loadCompetitions()
            Page.Players -> {
                session.loadProfile()
                if (session.account?.player != null) directory.load()
            }
            Page.Stats -> stats.refresh()
            Page.CompetitionDetail, Page.Scoreboard -> Unit
        }
    }

    fun openStatsGame(game: StatsGame) = requests.run {
        competition.openInvitedGame(game.competitionId, game.id)
        scoreboardFromStats = true
    }

    fun backFromScoreboard() {
        if (busy) return
        if (scoreboardFromStats) {
            scoreboardFromStats = false
            requests.clearMessage()
            competition.leaveDetail()
            page = Page.Stats
            stats.refreshPair()
        } else competition.backToCompetition()
    }

    fun updateFriendship(playerId: String, accept: Boolean) = requests.run {
        directory.updateFriendship(playerId, accept)
    }

    fun saveAvatar(photo: ByteArray?) = requests.run(fallback = "Could not update your photo. Try again.") {
        directory.saveAvatar(photo)
    }

    fun saveProfile(ownerId: String, update: ProfileUpdate, onSaved: () -> Unit) =
        requests.run(fallback = "Could not update your profile. Try again.") {
            val saved = session.updatePlayerProfile(ownerId, update)
            directory.replacePlayer(saved)
            onSaved()
            directory.load()
            competition.load()
        }

    suspend fun reportWatchReadiness() = app.watchScoreboard.reportReadiness()

    fun updateForeground(active: Boolean) {
        competition.updateForeground(active)
        invitations.updateForeground(active)
    }

    private suspend fun loadCompetitions() {
        invitations.refreshAccount()
        app.queuedWatchInvitation?.let { (owner, id) ->
            if (owner == session.account?.player?.id) invitations.highlightFromWatch(id)
            app.queuedWatchInvitation = null
        }
        competition.load()
        directory.load()
    }

    private suspend fun resetProfile(error: ApiFailure) {
        if (error.requiresSignIn) session.expire() else session.requireRegistration()
        clearPlayerState()
        if (error.requiresSignIn) session.clearStoredCredential()
    }

    private fun clearPlayerState() {
        app.queuedWatchInvitation = null
        app.watchScoreboard.clearSubscriptions()
        directory.clear()
        competition.clear()
        invitations.clear()
        stats.clear()
        scoreboardFromStats = false
        page = Page.Competitions
    }
}
