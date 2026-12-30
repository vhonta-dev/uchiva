package dev.vhonta.uchiva.mobile.app

import android.app.Activity
import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.invitations.InvitationWatchHandoff
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.data.players.ProfileUpdate
import dev.vhonta.uchiva.mobile.data.session.SignInProvider
import dev.vhonta.uchiva.mobile.data.stats.StatsGame
import dev.vhonta.uchiva.mobile.data.stats.StatsOpponent
import dev.vhonta.uchiva.mobile.data.stats.StatsRepository
import dev.vhonta.uchiva.mobile.ui.RequestState
import dev.vhonta.uchiva.mobile.ui.competitions.CompetitionDestination
import dev.vhonta.uchiva.mobile.ui.competitions.CompetitionScreenState
import dev.vhonta.uchiva.mobile.ui.i18n.UiText
import dev.vhonta.uchiva.mobile.ui.invitations.GameInvitationState
import dev.vhonta.uchiva.mobile.ui.players.PlayerDirectoryState
import dev.vhonta.uchiva.mobile.ui.profile.ProfileStatsState
import dev.vhonta.uchiva.mobile.ui.stats.StatsScreenState
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch

internal class UchivaViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as UchivaApplication
    val language = app.language
    val session = app.session
    val directory = PlayerDirectoryState(app.players, session, application.contentResolver)
    private val requests = RequestState(viewModelScope, ::resetProfile)
    private val statsRepository = StatsRepository()
    val stats = StatsScreenState(viewModelScope, session, statsRepository) {
        requests.handleError(it, UiText.Resource(R.string.error_stats_load))
    }
    val profileStats = ProfileStatsState(viewModelScope, session, statsRepository) {
        requests.handleError(it, UiText.Resource(R.string.error_stats_load))
    }
    var scoreboardFromStats by mutableStateOf(false)
        private set
    var statsReturnPage by mutableStateOf(Page.Profile)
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

    enum class Page { Competitions, Players, Profile, Stats, CompetitionDetail, Scoreboard }

    fun initialize() {
        if (initialized) return
        initialized = true
        app.openWatchInvitation = openWatchInvitation
        loadProfile()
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

    fun signIn(activity: Activity, provider: SignInProvider) =
        requests.run(fallback = UiText.Resource(R.string.error_sign_in_failed)) {
            if (session.signIn(activity, provider)) {
                clearPlayerState()
                if (session.account?.player != null) loadCompetitions()
            }
        }

    fun register(name: String) = requests.run {
        if (session.register(name)) loadCompetitions()
    }

    fun retryApproval() = requests.run {
        if (session.register(null)) loadCompetitions()
    }

    fun signOut() = requests.run(fallback = UiText.Resource(R.string.error_sign_out_partial)) {
        session.expire()
        clearPlayerState()
        session.signOut()
    }

    fun show(page: Page) = requests.run {
        scoreboardFromStats = false
        this.page = page
        if (page == Page.Competitions || page == Page.Players || page == Page.Profile || page == Page.Stats) {
            competition.leaveDetail()
        }
        when (page) {
            Page.Competitions -> loadCompetitions()
            Page.Players -> {
                session.loadProfile(onlyIfMissing = true)
                if (session.account?.player != null) directory.load()
            }
            Page.Profile -> {
                session.loadProfile(onlyIfMissing = true)
                if (session.account?.player != null) {
                    profileStats.refresh()
                    directory.load()
                }
            }
            Page.Stats -> stats.refresh()
            Page.CompetitionDetail, Page.Scoreboard -> Unit
        }
    }

    fun openHeadToHead(from: Page, opponent: StatsOpponent? = null) {
        statsReturnPage = if (from == Page.Players) Page.Players else Page.Profile
        scoreboardFromStats = false
        competition.leaveDetail()
        page = Page.Stats
        stats.open(opponent)
    }

    fun backFromStats() {
        if (busy) return
        if (stats.game != null) {
            stats.closeGame()
            return
        }
        show(statsReturnPage)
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

    fun saveAvatar(photo: ByteArray?) = requests.run(fallback = UiText.Resource(R.string.error_photo_update)) {
        directory.saveAvatar(photo)
    }

    fun saveProfile(ownerId: String, update: ProfileUpdate, onSaved: () -> Unit) =
        requests.run(fallback = UiText.Resource(R.string.error_profile_update)) {
            session.updatePlayerProfile(ownerId, update)
            onSaved()
            coroutineScope {
                val dirTask = async { directory.load() }
                val compTask = async { competition.load() }
                dirTask.await()
                compTask.await()
            }
        }

    suspend fun reportWatchReadiness() = app.watchScoreboard.reportReadiness()

    fun updateForeground(active: Boolean) {
        competition.updateForeground(active)
        invitations.updateForeground(active)
        if (active && session.account?.player != null) {
            viewModelScope.launch { directory.load() }
            if (page == Page.Profile) profileStats.refresh()
        }
    }

    private suspend fun loadCompetitions() = coroutineScope {
        invitations.refreshAccount()
        app.queuedWatchInvitation?.let { (owner, id) ->
            if (owner == session.account?.player?.id) invitations.highlightFromWatch(id)
            app.queuedWatchInvitation = null
        }
        val compTask = async { competition.load() }
        val dirTask = async { directory.load() }
        compTask.await()
        dirTask.await()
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
        profileStats.clear()
        scoreboardFromStats = false
        statsReturnPage = Page.Profile
        page = Page.Competitions
    }
}
