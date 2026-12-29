package dev.vhonta.uchiva.mobile.app

import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.NavigationRailItemDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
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
import dev.vhonta.uchiva.mobile.data.players.Player
import dev.vhonta.uchiva.mobile.data.session.SignInProvider
import dev.vhonta.uchiva.mobile.ui.competitions.CompetitionDetailScreen
import dev.vhonta.uchiva.mobile.ui.competitions.CompetitionScoreboard
import dev.vhonta.uchiva.mobile.ui.competitions.Competitions
import dev.vhonta.uchiva.mobile.ui.invitations.GameInvitationNotice
import dev.vhonta.uchiva.mobile.ui.players.Directory
import dev.vhonta.uchiva.mobile.ui.players.PlayerAvatar
import dev.vhonta.uchiva.mobile.ui.session.Registration
import dev.vhonta.uchiva.mobile.ui.stats.StatsScreen
import dev.vhonta.uchiva.mobile.ui.theme.LocalUchivaPalette
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardBorder
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardColors
import kotlinx.coroutines.delay

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun UchivaScreen(model: UchivaViewModel, signIn: (SignInProvider) -> Unit) {
    val browser = LocalUriHandler.current
    val context = LocalContext.current
    val palette = LocalUchivaPalette.current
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
    val statsGameId = model.stats.game?.id.takeIf { page == UchivaViewModel.Page.Stats }
    val showTabs = profile != null && !viewingGame && statsGameId == null
    val useNavigationRail = showTabs && LocalConfiguration.current.screenWidthDp >= 600
    val tabDestinations = listOf(
        Triple(UchivaViewModel.Page.Competitions, R.drawable.ic_competitions, "Competitions"),
        Triple(UchivaViewModel.Page.Players, R.drawable.ic_players, "Players"),
        Triple(UchivaViewModel.Page.Stats, R.drawable.ic_stats, "Stats"),
    )
    var showCreateCompetition by rememberSaveable { mutableStateOf(false) }
    var showStartGame by rememberSaveable { mutableStateOf(false) }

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

    if (profile == null) {
        AuthShell(
            model = model,
            signIn = signIn,
            openPrivacyPolicy = openPrivacyPolicy,
            openDeletionPage = openDeletionPage,
        )
        return
    }

    Scaffold(
        containerColor = palette.canvas,
        topBar = {
            if (showTabs) {
                TopAppBar(
                    title = {
                        Text(
                            when (page) {
                                UchivaViewModel.Page.Competitions -> "Competitions"
                                UchivaViewModel.Page.Players -> "Players"
                                UchivaViewModel.Page.Stats -> "Stats"
                                else -> "Uchiva"
                            },
                            style = MaterialTheme.typography.headlineSmall,
                        )
                    },
                    actions = {
                        AccountMenuButton(
                            profile = profile,
                            loadAvatar = model.directory::avatar,
                            busy = model.busy,
                            signOut = model::signOut,
                            openPrivacyPolicy = openPrivacyPolicy,
                            openDeletionPage = openDeletionPage,
                        )
                    },
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = palette.canvas,
                        titleContentColor = palette.text,
                    ),
                )
            }
        },
        bottomBar = {
            if (showTabs && !useNavigationRail) {
                Column {
                    HorizontalDivider(color = palette.border)
                    NavigationBar(
                        containerColor = palette.surface,
                        tonalElevation = 0.dp,
                    ) {
                        for ((destination, icon, label) in tabDestinations) {
                            NavigationBarItem(
                                selected = page == destination,
                                onClick = { model.show(destination) },
                                enabled = !model.busy,
                                icon = { Icon(painterResource(icon), null) },
                                label = { Text(label) },
                                colors = NavigationBarItemDefaults.colors(
                                    selectedIconColor = palette.action,
                                    selectedTextColor = palette.action,
                                    unselectedIconColor = palette.mutedText,
                                    unselectedTextColor = palette.mutedText,
                                    indicatorColor = palette.playerTints[0],
                                ),
                            )
                        }
                    }
                }
            }
        },
    ) { padding ->
        Row(Modifier.fillMaxSize().padding(padding).imePadding()) {
            if (useNavigationRail) {
                NavigationRail(
                    containerColor = palette.surface,
                    contentColor = palette.text,
                ) {
                    Spacer(Modifier.height(12.dp))
                    for ((destination, icon, label) in tabDestinations) {
                        NavigationRailItem(
                            selected = page == destination,
                            onClick = { model.show(destination) },
                            enabled = !model.busy,
                            icon = { Icon(painterResource(icon), null) },
                            label = {
                                Text(
                                    if (destination == UchivaViewModel.Page.Competitions) "Compete" else label,
                                    maxLines = 1,
                                )
                            },
                            colors = NavigationRailItemDefaults.colors(
                                selectedIconColor = palette.action,
                                selectedTextColor = palette.action,
                                unselectedIconColor = palette.mutedText,
                                unselectedTextColor = palette.mutedText,
                                indicatorColor = palette.playerTints[0],
                            ),
                        )
                    }
                }
                VerticalDivider(color = palette.border)
            }
            Box(Modifier.weight(1f).fillMaxSize()) {
            Column(Modifier.fillMaxSize()) {
                if (model.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (liveId != null && !competitions.liveConnected) {
                    Text(
                        "Checking for updates…",
                        style = MaterialTheme.typography.bodySmall,
                        color = palette.mutedText,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                    )
                }
                val notice = (if (viewingGame) competitions.competitionRefreshProblem else null) ?: model.message
                if (notice != null) {
                    ErrorBanner(notice, Modifier.padding(horizontal = 16.dp, vertical = 6.dp))
                }
                Box(Modifier.weight(1f).fillMaxWidth()) {
                    when (page) {
                        UchivaViewModel.Page.Players -> Directory(
                            model.directory, profile, model.busy, model.message,
                            refresh = { model.show(UchivaViewModel.Page.Players) },
                            saveProfile = { update, onSaved -> model.saveProfile(profile.id, update, onSaved) },
                            saveAvatar = model::saveAvatar,
                            updateFriendship = model::updateFriendship,
                        )
                        UchivaViewModel.Page.Competitions -> Competitions(
                            state = competitions,
                            directory = model.directory,
                            profile = profile,
                            refresh = { model.show(UchivaViewModel.Page.Competitions) },
                            showCreateSheet = showCreateCompetition,
                            onShowCreateSheet = { showCreateCompetition = it },
                        )
                        UchivaViewModel.Page.Stats -> StatsScreen(
                            state = model.stats,
                            viewer = profile.displayName,
                            onOpenScoreboard = model::openStatsGame,
                        )
                        UchivaViewModel.Page.CompetitionDetail -> CompetitionDetailScreen(
                            state = competitions,
                            profile = profile,
                            loadAvatar = model.directory::avatar,
                            back = { model.show(UchivaViewModel.Page.Competitions) },
                            showStartSheet = showStartGame,
                            onShowStartSheet = { showStartGame = it },
                        )
                        UchivaViewModel.Page.Scoreboard -> CompetitionScoreboard(
                            state = competitions,
                            profile = profile,
                            loadAvatar = model.directory::avatar,
                            fromStats = model.scoreboardFromStats,
                            onBack = model::backFromScoreboard,
                        )
                    }
                }
            }
            if (model.invitations.current != null && !competitions.courtsideLocked) {
                GameInvitationNotice(
                    state = model.invitations,
                    busy = model.busy,
                    modifier = Modifier.align(Alignment.BottomCenter).padding(16.dp),
                )
            }
            }
        }
    }
}

@Composable
internal fun ErrorBanner(message: String, modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        color = MaterialTheme.colorScheme.errorContainer,
        contentColor = MaterialTheme.colorScheme.onErrorContainer,
        shape = RoundedCornerShape(12.dp),
    ) {
        Text(
            message,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
        )
    }
}

@Composable
private fun AuthShell(
    model: UchivaViewModel,
    signIn: (SignInProvider) -> Unit,
    openPrivacyPolicy: () -> Unit,
    openDeletionPage: () -> Unit,
) {
    val palette = LocalUchivaPalette.current
    val account = model.session.account
    Scaffold(containerColor = palette.canvas) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 24.dp, vertical = 32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (model.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            Spacer(Modifier.height(20.dp))
            Image(
                painterResource(R.drawable.uchiva_mark),
                contentDescription = null,
                modifier = Modifier.size(64.dp).clip(RoundedCornerShape(16.dp)),
            )
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("Uchiva", style = MaterialTheme.typography.headlineMedium, color = palette.text)
                Text(
                    "Keep score and follow your competitions.",
                    textAlign = TextAlign.Center,
                    style = MaterialTheme.typography.bodyMedium,
                    color = palette.mutedText,
                )
            }
            model.message?.let { ErrorBanner(it) }
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = uchivaCardColors(),
                border = uchivaCardBorder(),
            ) {
                Column(
                    Modifier.fillMaxWidth().padding(22.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    when {
                        account == null -> {
                            val retry = model.session.canRetryProfile
                            Text("Sign in to Uchiva", style = MaterialTheme.typography.titleLarge)
                            if (retry) {
                                Button(
                                    onClick = model::retryProfile,
                                    modifier = Modifier.fillMaxWidth(),
                                    enabled = !model.busy,
                                ) { Text("Retry loading profile") }
                            } else {
                                OutlinedButton(
                                    onClick = { signIn(SignInProvider.Google) },
                                    modifier = Modifier.fillMaxWidth().height(48.dp),
                                    enabled = !model.busy,
                                    border = BorderStroke(1.dp, palette.border),
                                    colors = ButtonDefaults.outlinedButtonColors(
                                        containerColor = palette.elevated,
                                        contentColor = palette.text,
                                    ),
                                ) { Text("Continue with Google", fontWeight = FontWeight.SemiBold) }
                                Button(
                                    onClick = { signIn(SignInProvider.Apple) },
                                    modifier = Modifier.fillMaxWidth().height(48.dp),
                                    enabled = !model.busy,
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = if (palette.isDark) Color.White else Color(0xFF111827),
                                        contentColor = if (palette.isDark) Color(0xFF111827) else Color.White,
                                    ),
                                ) { Text("Continue with Apple", fontWeight = FontWeight.SemiBold) }
                                Text(
                                    "If you cannot sign in to your original account, contact Uchiva support (info@vhonta.dev).",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = palette.mutedText,
                                    textAlign = TextAlign.Center,
                                )
                            }
                        }
                        account.approval != null -> {
                            Text("Account approval", style = MaterialTheme.typography.titleLarge)
                            Text(
                                when (account.approval) {
                                    ApprovalStatus.Pending -> "Your profile is awaiting the owner's approval."
                                    ApprovalStatus.Rejected -> "Your request was declined. Contact Uchiva support if you need help."
                                    ApprovalStatus.Suspended -> "Your account is currently suspended."
                                    ApprovalStatus.Approved -> "Your account has been approved. Continue to Uchiva."
                                },
                                textAlign = TextAlign.Center,
                                color = palette.mutedText,
                            )
                            Button(onClick = model::retryApproval, enabled = !model.busy, modifier = Modifier.fillMaxWidth()) {
                                Text("Check approval")
                            }
                            TextButton(onClick = model::signOut, enabled = !model.busy) { Text("Sign out") }
                        }
                        else -> {
                            Registration(model.session.version, model.busy, model::register)
                            TextButton(onClick = model::signOut, enabled = !model.busy) { Text("Sign out") }
                        }
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TextButton(onClick = openPrivacyPolicy) { Text("Privacy policy") }
                TextButton(onClick = openDeletionPage) { Text("Delete account") }
            }
        }
    }
}

@Composable
private fun AccountMenuButton(
    profile: Player,
    loadAvatar: suspend (String) -> android.graphics.Bitmap?,
    busy: Boolean,
    signOut: () -> Unit,
    openPrivacyPolicy: () -> Unit,
    openDeletionPage: () -> Unit,
) {
    val palette = LocalUchivaPalette.current
    var expanded by rememberSaveable { mutableStateOf(false) }
    Box(Modifier.padding(end = 4.dp)) {
        IconButton(
            onClick = { expanded = true },
            enabled = !busy,
            modifier = Modifier.semantics { contentDescription = "Account menu" },
        ) {
            PlayerAvatar(
                loadAvatar = loadAvatar,
                player = profile,
                size = 32.dp,
                containerColor = palette.playerTints[0],
                contentColor = palette.action,
            )
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            DropdownMenuItem(
                text = { Text(profile.displayName, fontWeight = FontWeight.SemiBold) },
                enabled = false,
                onClick = {},
            )
            HorizontalDivider()
            DropdownMenuItem(
                text = { Text("Privacy policy") },
                onClick = {
                    expanded = false
                    openPrivacyPolicy()
                },
            )
            DropdownMenuItem(
                text = { Text("Delete account") },
                onClick = {
                    expanded = false
                    openDeletionPage()
                },
            )
            HorizontalDivider()
            DropdownMenuItem(
                text = { Text("Sign out", color = MaterialTheme.colorScheme.error) },
                onClick = {
                    expanded = false
                    signOut()
                },
            )
        }
    }
}

private const val PRIVACY_POLICY_URL = "https://uchiva.vhonta.dev/privacy"
