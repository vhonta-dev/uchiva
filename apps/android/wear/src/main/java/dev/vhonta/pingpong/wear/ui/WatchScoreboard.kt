package dev.vhonta.pingpong.wear.ui

import androidx.activity.BackEventCompat
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.BasicSwipeToDismissBox
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.pager.PagerState
import androidx.wear.compose.foundation.pager.VerticalPager
import androidx.wear.compose.foundation.pager.rememberPagerState
import androidx.wear.compose.material3.AnimatedPage
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.PagerScaffoldDefaults
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.VerticalPageIndicator
import dev.vhonta.pingpong.scoreboard.GameRules
import dev.vhonta.pingpong.scoreboard.WatchCommandKind
import dev.vhonta.pingpong.scoreboard.WatchGame
import dev.vhonta.pingpong.scoreboard.WatchPlayer
import dev.vhonta.pingpong.scoreboard.WatchSnapshot
import dev.vhonta.pingpong.theme.UchihaTokens
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// A stray swipe up must not leave later taps on Undo or Finish.
private const val MANAGEMENT_RETURN_MILLIS = 8_000L

@Composable
internal fun WatchScoreboard(state: WatchScoreboardState, voice: WatchVoiceState) {
    val game = state.selected
    val activity = LocalActivity.current
    key(game) {
        if (game == null) {
            // The theme turns off system swipe-to-dismiss for the live page. Keep swipe-back here, where it is harmless.
            SwipeBack(enabled = true, onBack = { activity?.finish() }) { WatchGameOffers(state) }
        } else {
            WatchGamePages(game, state, voice)
        }
    }
}

@Composable
private fun SwipeBack(enabled: Boolean, onBack: () -> Unit, content: @Composable () -> Unit) {
    BasicSwipeToDismissBox(onDismissed = onBack, userSwipeEnabled = enabled) { isBackground ->
        if (!isBackground) content()
    }
}

@Composable
private fun WatchGameOffers(state: WatchScoreboardState) {
    val connection = state.connection
    val created = state.created
    val pending = state.pendingGame
    val invitation = state.invitation

    ScalingLazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 24.dp, vertical = 18.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
        autoCentering = null,
    ) {
        if (connection != null) item { StatusText(connection) }
        if (connection == null && created == null && invitation == null && pending == null) {
            item { StatusText("No paired games") }
        }
        if (created != null && connection == null) {
            item { StatusText("Game you started") }
            item { ScoreButton("View game", enabled = !state.busy, prominent = true) { state.select(created) } }
        }
        if (invitation != null && (connection == null || invitation.game == null)) {
            item { StatusText(invitation.name?.let { "Invitation to $it" } ?: "Game invitation") }
            if (invitation.game != null && connection == null) {
                item { ScoreButton("View game", enabled = !state.busy, prominent = true) { state.select(invitation.game) } }
            }
            item { ScoreButton("Open on phone", enabled = !state.busy) { state.openOnPhone(invitation) } }
        }
        if (connection == null && pending != null && pending != created && pending != invitation?.game) {
            item { ScoreButton("Resume score change", enabled = !state.busy) { state.select(pending) } }
        }
        state.feedback?.let { feedback -> item { StatusText(feedback) } }
    }
}

@Composable
private fun WatchGamePages(game: WatchGame, state: WatchScoreboardState, voice: WatchVoiceState) {
    val pagerState = rememberPagerState(pageCount = { 2 })
    val scope = rememberCoroutineScope()
    val requestVoice = rememberVoicePermission(voice, game) { scope.launch { pagerState.scrollToPage(0) } }
    val snapshot = state.snapshot
    val live = state.liveGame == game
    val onPoints = pagerState.currentPage == 0
    var managementInput by remember { mutableIntStateOf(0) }

    LiveBackHandler(live && onPoints, state::showOffers)
    BackHandler(enabled = !(live && onPoints)) { state.showOffers() }
    LaunchedEffect(live, pagerState.currentPage, managementInput) {
        if (live && pagerState.currentPage == 1) {
            delay(MANAGEMENT_RETURN_MILLIS)
            pagerState.animateScrollToPage(0)
        }
    }

    // A reversed or sloppy swipe on the live points page must not leave the game mid-rally.
    SwipeBack(enabled = !(live && onPoints), onBack = state::showOffers) {
        Box(modifier = Modifier.fillMaxSize()) {
            VerticalPager(
                state = pagerState,
                flingBehavior = PagerScaffoldDefaults.snapWithSpringFlingBehavior(state = pagerState),
            ) { page ->
                AnimatedPage(pageIndex = page, pagerState = pagerState) {
                    if (page == 0) {
                        if (snapshot == null) {
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                StatusText(state.connection ?: "Loading game…", Modifier.fillMaxWidth(0.7f))
                            }
                        } else if (snapshot.result != null) {
                            FinalScore(state, snapshot)
                        } else {
                            PointsPage(state, voice, pagerState)
                        }
                    } else {
                        Box(
                            Modifier.pointerInput(Unit) {
                                awaitPointerEventScope {
                                    while (true) {
                                        awaitPointerEvent(PointerEventPass.Initial)
                                        managementInput++
                                    }
                                }
                            },
                        ) {
                            ManagementPage(game, snapshot, state, voice, requestVoice)
                        }
                    }
                }
            }
            VerticalPageIndicator(pagerState = pagerState, modifier = Modifier.align(Alignment.CenterEnd))
        }
    }
}

/**
 * On Wear OS 6, swipe-to-dismiss arrives as predictive back. On the live points page, a back from an edge swipe
 * does nothing, and the hardware back button still returns to game selection.
 */
@Composable
private fun LiveBackHandler(enabled: Boolean, onBack: () -> Unit) {
    PredictiveBackHandler(enabled = enabled) { progress ->
        var edge = BackEventCompat.EDGE_NONE
        progress.collect { event -> edge = event.swipeEdge }
        if (edge == BackEventCompat.EDGE_NONE) onBack()
    }
}

@Composable
private fun FinalScore(state: WatchScoreboardState, snapshot: WatchSnapshot) {
    Box(Modifier.fillMaxSize().clip(CircleShape).background(Color(UchihaTokens.header))) {
        Column(
            Modifier.align(Alignment.Center).fillMaxWidth(0.66f),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            val result = snapshot.result.orEmpty()
            val players = snapshot.playersInDisplayOrder()
            val finalScore = players.joinToString("–") { it.score.toString() }
            val foreground = Color(UchihaTokens.headerText)
            Text(result, color = foreground, textAlign = TextAlign.Center, maxLines = 2)
            Text(finalScore, color = foreground, style = MaterialTheme.typography.displaySmall)
            Text(players.joinToString(" · ") { it.name }, color = foreground, maxLines = 1,
                overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall)
            if (snapshot.canRematch || state.rematchPending) {
                ScoreButton(
                    if (state.rematchPending) "Rematch pending" else "Rematch",
                    enabled = state.canWrite && snapshot.canRematch,
                    prominent = true,
                ) { state.rematch(snapshot) }
            }
            Text("⌃", color = foreground, modifier = Modifier.semantics { contentDescription = "Swipe up for game actions" })
        }
    }
}

@Composable
private fun PointsPage(state: WatchScoreboardState, voice: WatchVoiceState, pagerState: PagerState) {
    // Show the confirmed score with the queued points applied, so a gesture changes the score at once.
    val snapshot = state.displayed ?: return
    val players = snapshot.playersInDisplayOrder()
    val starter = players.find { it.id == snapshot.firstServerId }
    val nextServerId = if (starter != null && snapshot.target != null) {
        when (GameRules.nextServerIsFirst(players[0].score, players[1].score, snapshot.target)) {
            true -> starter.id
            false -> players.first { it.id != starter.id }.id
            null -> null
        }
    } else null
    val colors = MaterialTheme.colorScheme
    val ambient = state.ambient
    val scoring = Modifier.scoringSurface(
        enabled = snapshot.canScore,
        gate = {
            state.scoringGate().copy(
                settling = pagerState.isScrollInProgress || pagerState.currentPageOffsetFraction != 0f,
            )
        },
        pagerMoved = { pagerState.isScrollInProgress || pagerState.currentPage != 0 },
    ) { outcome ->
        when (outcome) {
            GestureOutcome.Tap -> state.record(ScoringSource.Tap, ScoringSide.Wearer)
            GestureOutcome.Swipe -> state.record(ScoringSource.Swipe, ScoringSide.Opponent)
            GestureOutcome.Hold -> state.undoLatest(hold = true)
            GestureOutcome.Ignored -> Unit
        }
    }

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        Box(
            Modifier.fillMaxSize().clip(CircleShape)
                .background(if (ambient) Color.Black else Color(UchihaTokens.header))
                .scoreboardCues(voice.activity.takeUnless { ambient }, state.switchHandsVisible && !ambient)
                .then(scoring),
        ) {
            Column(
                Modifier.align(Alignment.Center).fillMaxWidth(0.74f),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                players.forEach { player ->
                    PlayerScoreRow(player, Color(UchihaTokens.headerText), player.id == nextServerId)
                }
            }
            if (state.waitingForUndo && !ambient) {
                StatusText("Checking last point…", Modifier.align(Alignment.BottomCenter).padding(bottom = 22.dp))
            }
            if (state.queuedPoints > 0 && !ambient) {
                // A small dot while points wait for the phone. The management page says how many.
                Box(
                    Modifier.align(Alignment.TopCenter).padding(top = 10.dp).size(6.dp)
                        .clip(CircleShape).background(colors.onBackground)
                        .border(1.dp, colors.background, CircleShape),
                )
            }
        }
    }
}

private fun WatchSnapshot.playersInDisplayOrder(): List<WatchPlayer> {
    val scorer = organizerId ?: players.firstOrNull { (it.id == game.accountId) == organizer }?.id
    return players.sortedBy { it.id != scorer }
}

@Composable
private fun PlayerScoreRow(player: WatchPlayer, foreground: Color, serves: Boolean) {
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.size(14.dp).then(if (serves) Modifier
                .drawBehind {
                    val rose = Color(UchihaTokens.rose)
                    drawCircle(rose.copy(alpha = 0.18f))
                    drawCircle(rose.copy(alpha = 0.38f), radius = size.minDimension * 0.38f)
                    drawCircle(rose, radius = size.minDimension * 0.25f)
                }
                .semantics { contentDescription = "${player.name} serves next" }
            else Modifier),
        )
        Text(
            player.name, modifier = Modifier.weight(1f), color = foreground,
            style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
        Text(
            player.score.toString(), color = foreground, textAlign = TextAlign.End, maxLines = 1,
            style = if (player.score < 100) MaterialTheme.typography.displayMedium else MaterialTheme.typography.displaySmall,
        )
    }
}

@Composable
private fun ManagementPage(
    game: WatchGame,
    snapshot: WatchSnapshot?,
    state: WatchScoreboardState,
    voice: WatchVoiceState,
    requestVoice: (Boolean) -> Unit,
) {
    val invitation = state.invitation
    val connection = state.connection
    ScalingLazyColumn(
        modifier = Modifier.fillMaxSize().clip(CircleShape),
        contentPadding = PaddingValues(horizontal = 32.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
        autoCentering = null,
    ) {
        if (snapshot?.organizer == true) {
            val eligible = state.voiceGame == game && state.canWrite
            if (voice.pendingSave(game) != null) {
                if (voice.scoreChecked(game)) {
                    item { StatusText(snapshot.players.joinToString("–") { it.score.toString() }) }
                    item { ScoreButton("Resume voice", enabled = true) { voice.resumeAfterCheck(game) } }
                } else {
                    item { ScoreButton("Check score", enabled = connection == null) { voice.checkScore(game) } }
                }
                item { StatusText("Save unconfirmed. Review the score before continuing.") }
            } else if (voice.preview) {
                item { ScoreButton("Close preview", enabled = true, onClick = voice::closePreview) }
                item { StatusText("Preview · scores stay unchanged") }
            } else {
                if (voice.enabled(game)) {
                    item { ScoreButton("Mute voice", enabled = true) { voice.mute(game) } }
                    if (!voice.microphoneAllowed) {
                        item { ScoreButton("Allow microphone", eligible) { requestVoice(false) } }
                    }
                } else {
                    item {
                        ScoreButton("Enable voice", eligible, detail = "Cloudflare transcription", prominent = true) {
                            requestVoice(false)
                        }
                    }
                }
                item { ScoreButton("Preview commands", eligible, detail = "Cloudflare transcription") { requestVoice(true) } }
            }
            voice.status?.let { status -> item { StatusText(status) } }
            voice.lastHeard?.let { heard -> item { StatusText("Heard “$heard”") } }
        }
        if (snapshot != null && state.canTakeOver) {
            item { ScoreButton("Score from this watch", enabled = true, prominent = true) { state.takeOver(snapshot) } }
            item { StatusText("${snapshot.organizerName ?: "Your opponent"} is scoring") }
        }
        state.queueStatus?.let { status -> item { StatusText(status) } }
        if (snapshot != null) {
            if (state.pendingGame == game) {
                item { ScoreButton("Retry same action", state.canRetry, onClick = state::retry) }
            } else if (state.hasQueuedUndo) {
                item { ScoreButton("Undo", enabled = true, detail = "Latest point") { state.undoLatest(hold = false) } }
            } else {
                if (snapshot.canFinish) {
                    item { ScoreButton("Finish", state.canWrite, prominent = true) { state.finish(snapshot) } }
                }
                state.correctionTarget(snapshot, WatchCommandKind.Undo)?.let { target ->
                    item {
                        ScoreButton("Undo", state.canWrite, detail = target.label) {
                            state.undoLatest(hold = false)
                        }
                    }
                }
                state.correctionTarget(snapshot, WatchCommandKind.Redo)?.let { target ->
                    item {
                        ScoreButton("Redo", state.canWrite, detail = target.label) {
                            state.correct(snapshot, WatchCommandKind.Redo)
                        }
                    }
                }
            }
        }
        if (invitation != null && invitation.game == game && connection == null) {
            item { ScoreButton("Open on phone", enabled = !state.busy) { state.openOnPhone(invitation) } }
        }
        item { ScoreButton("Games", enabled = !state.busy, onClick = state::showOffers) }
        snapshot?.result?.let { result -> item { StatusText(result) } }
        if (connection != null) item { StatusText(connection) }
        state.feedback?.let { feedback -> item { StatusText(feedback) } }
    }
}

@Composable
internal fun StatusText(text: String, modifier: Modifier = Modifier) {
    Text(
        text, textAlign = TextAlign.Center,
        modifier = modifier.semantics { liveRegion = LiveRegionMode.Polite },
    )
}

@Composable
internal fun ScoreButton(
    label: String,
    enabled: Boolean,
    detail: String? = null,
    prominent: Boolean = false,
    onClick: () -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.small,
        colors = ButtonDefaults.buttonColors(
            containerColor = if (prominent) colors.primary else colors.surfaceContainer,
            contentColor = if (prominent) colors.onPrimary else colors.onSurface,
            disabledContainerColor = colors.onBackground.copy(alpha = 0.12f),
            disabledContentColor = colors.onBackground.copy(alpha = 0.65f),
        ),
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
    ) {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(label, textAlign = TextAlign.Center)
            if (detail != null) {
                Text(
                    detail, style = MaterialTheme.typography.labelSmall, textAlign = TextAlign.Center,
                    maxLines = 2, overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}
