package dev.vhonta.uchiva.mobile.app

import android.widget.Toast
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
import androidx.compose.material3.Card
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.network.apiOrigin
import dev.vhonta.uchiva.mobile.data.players.ApprovalStatus
import dev.vhonta.uchiva.mobile.data.session.SignInProvider
import dev.vhonta.uchiva.mobile.ui.competitions.CompetitionDetailScreen
import dev.vhonta.uchiva.mobile.ui.competitions.CompetitionScoreboard
import dev.vhonta.uchiva.mobile.ui.competitions.Competitions
import dev.vhonta.uchiva.mobile.ui.invitations.GameInvitationNotice
import dev.vhonta.uchiva.mobile.ui.players.Directory
import dev.vhonta.uchiva.mobile.ui.session.Registration
import dev.vhonta.uchiva.mobile.ui.stats.StatsScreen
import dev.vhonta.uchiva.shared.theme.UchivaTokens
import kotlinx.coroutines.delay

@Composable
internal fun UchivaScreen(model: UchivaViewModel, signIn: (SignInProvider) -> Unit) {
    val browser = LocalUriHandler.current
    val context = LocalContext.current
    fun openBrowser(url: String) {
        try {
            browser.openUri(url)
        } catch (_: IllegalArgumentException) {
            Toast.makeText(context, "Open $url in a browser.", Toast.LENGTH_LONG).show()
        }
    }
    val openPrivacyPolicy = { openBrowser(PRIVACY_POLICY_URL) }
    val openDeletionPage = { openBrowser("$apiOrigin/delete-account") }
    val account = model.session.account
    val profile = account?.player
    val page = model.page
    val viewingGame = page == UchivaViewModel.Page.CompetitionDetail || page == UchivaViewModel.Page.Scoreboard
    val competitions = model.competition
    val current = competitions.competition
    val liveId = current?.summary?.id?.takeIf { viewingGame && competitions.foreground && current.summary.isOpen }
    val scroll = rememberScrollState()
    val statsGameId = model.stats.game?.id.takeIf { page == UchivaViewModel.Page.Stats }
    val showTabs = profile != null && !viewingGame && statsGameId == null
    LaunchedEffect(page, statsGameId) { scroll.scrollTo(0) }
    LaunchedEffect(profile?.id, competitions.foreground) {
        if (profile == null || !competitions.foreground) return@LaunchedEffect
        while (true) {
            model.reportWatchReadiness()
            delay(600_000L)
        }
    }
    BackHandler(enabled = page == UchivaViewModel.Page.CompetitionDetail) { model.show(UchivaViewModel.Page.Competitions) }
    BackHandler(enabled = page == UchivaViewModel.Page.Scoreboard) { model.backFromScoreboard() }
    BackHandler(enabled = page == UchivaViewModel.Page.Stats && model.stats.game != null) { model.stats.closeGame() }
    Scaffold(
        topBar = {
            Surface(color = Color(UchivaTokens.header), contentColor = Color(UchivaTokens.headerText)) {
                Row(
                    Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 16.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Image(painterResource(R.drawable.uchiva_mark), null, Modifier.size(32.dp))
                        Text("Uchiva", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    }
                    if (profile != null) PhoneNavigation(model, openPrivacyPolicy, openDeletionPage, !showTabs)
                }
            }
        },
        bottomBar = {
            if (showTabs) {
                NavigationBar(containerColor = Color(UchivaTokens.card)) {
                    for ((destination, icon, label) in listOf(
                        Triple(UchivaViewModel.Page.Competitions, R.drawable.ic_competitions, "Competitions"),
                        Triple(UchivaViewModel.Page.Players, R.drawable.ic_players, "Players"),
                        Triple(UchivaViewModel.Page.Stats, R.drawable.ic_stats, "Stats"),
                    )) {
                        NavigationBarItem(
                            selected = page == destination,
                            onClick = { model.show(destination) },
                            enabled = !model.busy,
                            icon = { Icon(painterResource(icon), null) },
                            label = { Text(label) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = Color(UchivaTokens.action),
                                selectedTextColor = Color(UchivaTokens.action),
                                indicatorColor = Color(UchivaTokens.playerTints[0]),
                            ),
                        )
                    }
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
                    Card(Modifier.fillMaxWidth().padding(top = 40.dp)) {
                        Column(
                            Modifier.fillMaxWidth().padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(14.dp),
                        ) {
                            Text("Sign in to Uchiva", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold)
                            Text("Keep score and follow your competitions.", textAlign = TextAlign.Center,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                            if (retry) {
                                Button(onClick = model::retryProfile, modifier = Modifier.fillMaxWidth(), enabled = !model.busy) { Text("Retry loading profile") }
                            } else {
                                Button(onClick = { signIn(SignInProvider.Google) }, modifier = Modifier.fillMaxWidth(), enabled = !model.busy) { Text("Continue with Google") }
                                Button(onClick = { signIn(SignInProvider.Apple) }, modifier = Modifier.fillMaxWidth(), enabled = !model.busy) { Text("Continue with Apple") }
                                Text("If you cannot sign in to your original account, contact Uchiva support (info@vhonta.dev).", style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
                profile == null && account.approval != null -> {
                    Text("Account approval", style = MaterialTheme.typography.titleLarge)
                    Text(when (account.approval) {
                        ApprovalStatus.Pending -> "Your profile is awaiting the owner's approval."
                        ApprovalStatus.Rejected -> "Your request was declined. Contact Uchiva support if you need help."
                        ApprovalStatus.Suspended -> "Your account is currently suspended."
                        ApprovalStatus.Approved -> "Your account has been approved. Continue to Uchiva."
                    })
                    Button(onClick = model::retryApproval, enabled = !model.busy) { Text("Check approval") }
                    TextButton(onClick = model::signOut, enabled = !model.busy) { Text("Sign out") }
                }
                profile == null -> {
                    Registration(account.email, model.busy, model::register)
                    TextButton(onClick = model::signOut, enabled = !model.busy) { Text("Sign out") }
                }
                page == UchivaViewModel.Page.Players -> Directory(
                    model.directory, profile, model.busy, model.message,
                    refresh = { model.show(UchivaViewModel.Page.Players) },
                    saveProfile = { update, onSaved -> model.saveProfile(profile.id, update, onSaved) },
                    saveAvatar = model::saveAvatar,
                    updateFriendship = model::updateFriendship,
                )
                page == UchivaViewModel.Page.Competitions -> Competitions(competitions, model.directory, profile) {
                    model.show(UchivaViewModel.Page.Competitions)
                }
                page == UchivaViewModel.Page.Stats -> StatsScreen(model.stats, profile.displayName, model::openStatsGame)
                page == UchivaViewModel.Page.CompetitionDetail -> CompetitionDetailScreen(
                    competitions, profile, model.directory::avatar,
                ) { model.show(UchivaViewModel.Page.Competitions) }
                page == UchivaViewModel.Page.Scoreboard -> CompetitionScoreboard(
                    competitions, profile, model.directory::avatar, model.scoreboardFromStats, model::backFromScoreboard,
                )
            }
            if (profile == null) {
                TextButton(
                    onClick = openPrivacyPolicy,
                    modifier = Modifier.align(Alignment.CenterHorizontally),
                ) { Text("Privacy policy") }
                TextButton(onClick = openDeletionPage, modifier = Modifier.align(Alignment.CenterHorizontally)) { Text("Delete account") }
            }
        }
    }
}

@Composable
private fun PhoneNavigation(
    model: UchivaViewModel,
    openPrivacyPolicy: () -> Unit,
    openDeletionPage: () -> Unit,
    showSections: Boolean,
) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    Box {
        IconButton(
            onClick = { expanded = true },
            enabled = !model.busy,
            modifier = Modifier.semantics { contentDescription = if (showSections) "Navigation menu" else "Account menu" },
        ) {
            Icon(painterResource(if (showSections) R.drawable.ic_menu else R.drawable.ic_account), null)
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            if (showSections) {
                DropdownMenuItem(
                    text = { Text("Competitions") },
                    onClick = {
                        expanded = false
                        model.show(UchivaViewModel.Page.Competitions)
                    },
                )
                DropdownMenuItem(
                    text = { Text("Stats") },
                    onClick = {
                        expanded = false
                        model.show(UchivaViewModel.Page.Stats)
                    },
                )
                DropdownMenuItem(
                    text = { Text("Players") },
                    onClick = {
                        expanded = false
                        model.show(UchivaViewModel.Page.Players)
                    },
                )
            }
            DropdownMenuItem(
                text = { Text("Sign out") },
                onClick = {
                    expanded = false
                    model.signOut()
                },
            )
            DropdownMenuItem(
                text = { Text("Delete account") },
                onClick = {
                    expanded = false
                    openDeletionPage()
                },
            )
            DropdownMenuItem(
                text = { Text("Privacy policy") },
                onClick = {
                    expanded = false
                    openPrivacyPolicy()
                },
            )
        }
    }
}

private const val PRIVACY_POLICY_URL = "https://uchiva.vhonta.dev/privacy"
