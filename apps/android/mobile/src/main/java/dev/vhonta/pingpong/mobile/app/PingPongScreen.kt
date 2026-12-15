package dev.vhonta.pingpong.mobile.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.vhonta.pingpong.mobile.R
import dev.vhonta.pingpong.mobile.data.network.applicationSessions
import dev.vhonta.pingpong.mobile.ui.competitions.CompetitionDetailScreen
import dev.vhonta.pingpong.mobile.ui.competitions.CompetitionScoreboard
import dev.vhonta.pingpong.mobile.ui.competitions.Competitions
import dev.vhonta.pingpong.mobile.ui.invitations.GameInvitationNotice
import dev.vhonta.pingpong.mobile.ui.players.Directory
import dev.vhonta.pingpong.mobile.ui.session.Registration
import dev.vhonta.pingpong.mobile.ui.stats.StatsScreen
import dev.vhonta.pingpong.theme.UchihaTokens

@Composable
internal fun PingPongScreen(model: PingPongViewModel) {
    val account = model.session.account
    val profile = account?.player
    val page = model.page
    val viewingGame = page == PingPongViewModel.Page.CompetitionDetail || page == PingPongViewModel.Page.Scoreboard
    val competitions = model.competition
    val current = competitions.competition
    val liveId = current?.summary?.id?.takeIf { viewingGame && competitions.foreground && current.summary.isOpen }
    val scroll = rememberScrollState()
    val statsGameId = model.stats.game?.id.takeIf { page == PingPongViewModel.Page.Stats }
    LaunchedEffect(page, statsGameId) { scroll.scrollTo(0) }
    BackHandler(enabled = page == PingPongViewModel.Page.CompetitionDetail) { model.show(PingPongViewModel.Page.Competitions) }
    BackHandler(enabled = page == PingPongViewModel.Page.Scoreboard) { model.backFromScoreboard() }
    BackHandler(enabled = page == PingPongViewModel.Page.Stats && model.stats.game != null) { model.stats.closeGame() }
    Scaffold(
        topBar = {
            Surface(color = Color(UchihaTokens.header), contentColor = Color(UchihaTokens.headerText)) {
                Row(
                    Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 16.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Image(painterResource(R.drawable.ping_pong_mark), null, Modifier.size(32.dp))
                        Text("Ping Pong", style = MaterialTheme.typography.headlineSmall)
                    }
                    if (profile != null) PhoneNavigation(model)
                }
            }
        },
        snackbarHost = {
            if (profile != null && model.invitations.current != null) {
                Box(Modifier.padding(16.dp)) { GameInvitationNotice(model.invitations, model.busy) }
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier.fillMaxSize().padding(padding).imePadding()
                .verticalScroll(scroll).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (model.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (liveId != null && !competitions.liveConnected) {
                Text("Checking for updates…", style = MaterialTheme.typography.bodySmall)
            }
            if (viewingGame) competitions.competitionRefreshProblem?.let {
                Text(it, color = MaterialTheme.colorScheme.onSurface)
            }
            model.message?.let { Text(it, color = MaterialTheme.colorScheme.onSurface) }
            when {
                account == null -> {
                    val retry = model.session.canRetryProfile
                    Button(
                        onClick = if (retry) model::retryProfile else model::signIn,
                        modifier = Modifier.align(Alignment.CenterHorizontally),
                        enabled = !model.busy,
                    ) { Text(if (retry) "Retry loading profile" else "Sign in") }
                }
                profile == null -> Registration(account.email, model.busy, model::register)
                page == PingPongViewModel.Page.Players -> Directory(
                    model.directory, profile, account.aliases, model.busy, model.message,
                    refresh = { model.show(PingPongViewModel.Page.Players) },
                    saveProfile = { update, onSaved -> model.saveProfile(profile.id, update, onSaved) },
                    saveAvatar = model::saveAvatar,
                    updateFriendship = model::updateFriendship,
                )
                page == PingPongViewModel.Page.Competitions -> Competitions(competitions, model.directory, profile) {
                    model.show(PingPongViewModel.Page.Competitions)
                }
                page == PingPongViewModel.Page.Stats -> StatsScreen(model.stats, profile.displayName, model::openStatsGame)
                page == PingPongViewModel.Page.CompetitionDetail -> CompetitionDetailScreen(
                    competitions, profile, model.directory::avatar,
                ) { model.show(PingPongViewModel.Page.Competitions) }
                page == PingPongViewModel.Page.Scoreboard -> CompetitionScoreboard(
                    competitions, profile, model.directory::avatar, model.scoreboardFromStats, model::backFromScoreboard,
                )
            }
        }
    }
}

@Composable
private fun PhoneNavigation(model: PingPongViewModel) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    Box {
        IconButton(
            onClick = { expanded = true },
            enabled = !model.busy,
            modifier = Modifier.semantics { contentDescription = "Navigation menu" },
        ) {
            Text("☰", Modifier.clearAndSetSemantics {}, style = MaterialTheme.typography.headlineSmall)
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            DropdownMenuItem(
                text = { Text("Competitions") },
                onClick = {
                    expanded = false
                    model.show(PingPongViewModel.Page.Competitions)
                },
            )
            if (applicationSessions) {
                DropdownMenuItem(
                    text = { Text("Sign out") },
                    onClick = {
                        expanded = false
                        model.signOut()
                    },
                )
            }
            DropdownMenuItem(
                text = { Text("Stats") },
                onClick = {
                    expanded = false
                    model.show(PingPongViewModel.Page.Stats)
                },
            )
            DropdownMenuItem(
                text = { Text("Players") },
                onClick = {
                    expanded = false
                    model.show(PingPongViewModel.Page.Players)
                },
            )
        }
    }
}
