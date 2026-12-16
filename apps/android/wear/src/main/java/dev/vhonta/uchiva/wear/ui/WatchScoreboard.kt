package dev.vhonta.uchiva.wear.ui

import androidx.activity.BackEventCompat
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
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
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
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
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.BasicSwipeToDismissBox
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.lazy.ScalingLazyListState
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.foundation.pager.PagerState
import androidx.wear.compose.foundation.pager.VerticalPager
import androidx.wear.compose.foundation.pager.rememberPagerState
import androidx.wear.compose.material3.AnimatedPage
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.PagerScaffoldDefaults
import androidx.wear.compose.material3.ScrollIndicator
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.VerticalPageIndicator
import dev.vhonta.uchiva.shared.scoreboard.GameRules
import dev.vhonta.uchiva.shared.scoreboard.WatchCommandKind
import dev.vhonta.uchiva.shared.scoreboard.WatchGame
import dev.vhonta.uchiva.shared.scoreboard.WatchPlayer
import dev.vhonta.uchiva.shared.scoreboard.WatchSnapshot
import dev.vhonta.uchiva.shared.theme.UchivaTokens
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// A stray swipe up must not leave later taps on Undo or Finish.
private const val MANAGEMENT_RETURN_MILLIS = 8_000L
private val ScoreInk = Color(UchivaTokens.headerText)
private val ServeRose = Color(UchivaTokens.rose)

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
    val listState = rememberScalingLazyListState()

    WatchList(
        listState,
        contentPadding = PaddingValues(horizontal = 24.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (connection != null) item { StatusText(connection) }
        if (connection == null && created == null && invitation == null && pending == null) {
            item { StatusText("Start a game on your paired phone to score here.") }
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
    val managementListState = rememberScalingLazyListState()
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
                            ManagementPage(game, snapshot, state, voice, requestVoice, managementListState)
                        }
                    }
                }
            }
            if (pagerState.currentPage != 1 || !managementListState.isScrollInProgress) {
                VerticalPageIndicator(pagerState = pagerState, modifier = Modifier.align(Alignment.CenterEnd))
            }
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
    val players = snapshot.playersInDisplayOrder()
    val scores = players.map { it.score.toString() }
    Box(Modifier.fillMaxSize().scoreFace(ambient = false)) {
        Column(
            Modifier.align(Alignment.Center).fillMaxWidth(0.78f),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                snapshot.result.orEmpty(), color = ScoreInk, textAlign = TextAlign.Center,
                style = MaterialTheme.typography.titleMedium.copy(fontSize = 17.sp, lineHeight = 19.sp),
                maxLines = 2, overflow = TextOverflow.Ellipsis,
            )
            Text(
                scores.joinToString(" – "), color = ScoreInk, maxLines = 1,
                style = MaterialTheme.typography.displayLarge.copy(
                    fontSize = if (scores.all { it.length <= 2 }) 44.sp else 32.sp,
                    lineHeight = 48.sp, letterSpacing = 0.sp, fontFeatureSettings = "tnum",
                ),
            )
            Text(
                players.joinToString(" · ") { it.name }, color = ScoreInk.copy(alpha = 0.76f),
                maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall,
            )
            if (snapshot.canRematch || state.rematchPending) {
                RematchButton(
                    pending = state.rematchPending,
                    enabled = state.canWrite && snapshot.canRematch,
                ) { state.rematch(snapshot) }
            }
            Canvas(
                Modifier.padding(top = 5.dp).size(12.dp, 7.dp)
                    .semantics { contentDescription = "Swipe up for game actions" },
            ) {
                val chevron = Path().apply {
                    moveTo(size.width * 0.15f, size.height * 0.78f)
                    lineTo(center.x, size.height * 0.22f)
                    lineTo(size.width * 0.85f, size.height * 0.78f)
                }
                drawPath(
                    chevron, ScoreInk.copy(alpha = 0.62f),
                    style = Stroke(width = 1.4.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round),
                )
            }
        }
    }
}

@Composable
private fun RematchButton(pending: Boolean, enabled: Boolean, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.padding(top = 8.dp).widthIn(min = 112.dp)
            .border(1.dp, ServeRose.copy(alpha = if (enabled) 0.48f else 0.20f), CircleShape),
        shape = CircleShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = ServeRose.copy(alpha = 0.15f),
            contentColor = ScoreInk,
            disabledContainerColor = ServeRose.copy(alpha = 0.07f),
            disabledContentColor = ScoreInk.copy(alpha = 0.64f),
        ),
        contentPadding = PaddingValues(horizontal = 13.dp, vertical = 4.dp),
    ) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (!pending) {
                Canvas(Modifier.size(15.dp)) {
                    val stroke = 1.5.dp.toPx()
                    val color = ServeRose.copy(alpha = if (enabled) 1f else 0.62f)
                    drawArc(
                        color, startAngle = 8f, sweepAngle = 300f, useCenter = false,
                        topLeft = Offset(size.width * 0.14f, size.height * 0.14f),
                        size = Size(size.width * 0.72f, size.height * 0.72f),
                        style = Stroke(stroke, cap = StrokeCap.Round),
                    )
                    val arrow = Path().apply {
                        moveTo(size.width * 0.50f, size.height * 0.21f)
                        lineTo(size.width * 0.74f, size.height * 0.21f)
                        lineTo(size.width * 0.74f, size.height * 0.45f)
                    }
                    drawPath(arrow, color, style = Stroke(stroke, cap = StrokeCap.Round, join = StrokeJoin.Round))
                }
            }
            Text(if (pending) "Rematch pending" else "Rematch", style = MaterialTheme.typography.labelMedium)
        }
    }
}

private fun Modifier.scoreFace(ambient: Boolean): Modifier {
    val face = clip(CircleShape).background(Color.Black)
    if (ambient) return face
    return face.drawWithCache {
        val rimWidth = 1.dp.toPx()
        val rim = Brush.verticalGradient(listOf(ScoreInk.copy(alpha = 0.14f), ScoreInk.copy(alpha = 0.03f)))
        onDrawBehind {
            drawCircle(rim, radius = (size.minDimension - rimWidth) / 2f, style = Stroke(rimWidth))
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
            Modifier.fillMaxSize().scoreFace(ambient)
                .scoreboardCues(voice.activity.takeUnless { ambient }, state.switchHandsVisible && !ambient)
                .then(scoring),
        ) {
            val wideScore = players.any { it.score >= 100 }
            Column(
                Modifier.align(Alignment.Center).fillMaxWidth(0.78f),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                players.forEachIndexed { index, player ->
                    if (index > 0) {
                        Box(
                            Modifier.fillMaxWidth().height(1.dp).drawBehind {
                                val divider = ScoreInk.copy(alpha = if (ambient) 0.32f else 0.23f)
                                drawRect(Brush.horizontalGradient(listOf(Color.Transparent, divider, Color.Transparent)))
                            },
                        )
                    }
                    PlayerScoreRow(player, player.id == nextServerId, wideScore, ambient)
                }
            }
            if (state.waitingForUndo && !ambient) {
                StatusText("Checking last point…", Modifier.align(Alignment.BottomCenter).padding(bottom = 22.dp))
            }
            if (state.queuedPoints > 0 && !ambient) {
                val count = state.queuedPoints
                Text(
                    "$count ${if (count == 1) "point" else "points"} waiting",
                    modifier = Modifier.align(Alignment.TopCenter).padding(top = 18.dp)
                        .fillMaxWidth(0.65f).semantics { liveRegion = LiveRegionMode.Polite },
                    color = ScoreInk,
                    style = MaterialTheme.typography.labelSmall,
                    textAlign = TextAlign.Center,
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
private fun PlayerScoreRow(player: WatchPlayer, serves: Boolean, wideScore: Boolean, ambient: Boolean) {
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.size(13.dp).then(if (serves) Modifier
                .drawBehind {
                    if (!ambient) {
                        drawCircle(
                            Brush.radialGradient(
                                listOf(ServeRose.copy(alpha = 0.60f), Color.Transparent),
                                center = center, radius = 11.dp.toPx(),
                            ),
                            radius = 11.dp.toPx(),
                        )
                        drawCircle(ServeRose.copy(alpha = 0.25f), radius = 5.dp.toPx(), style = Stroke(1.dp.toPx()))
                    }
                    drawCircle(ServeRose, radius = 3.dp.toPx())
                }
            else Modifier),
        )
        Column(Modifier.weight(1f).semantics(mergeDescendants = true) {}) {
            Text(
                player.name, color = ScoreInk,
                style = MaterialTheme.typography.titleLarge.copy(fontSize = 21.sp, lineHeight = 24.sp),
                maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
            if (serves) {
                Text("Serves next", color = ScoreInk, style = MaterialTheme.typography.labelSmall, maxLines = 1)
            }
        }
        Text(
            player.score.toString(), color = ScoreInk, textAlign = TextAlign.End, maxLines = 1,
            style = MaterialTheme.typography.displayLarge.copy(
                fontSize = if (wideScore) 30.sp else 39.sp, lineHeight = 44.sp,
                letterSpacing = (-0.5).sp, fontFeatureSettings = "tnum",
            ),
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
    listState: ScalingLazyListState,
) {
    val invitation = state.invitation
    val connection = state.connection
    WatchList(
        listState,
        contentPadding = PaddingValues(horizontal = 32.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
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
            item { StatusText("${snapshot.organizerName ?: "Your opponent"} is scoring") }
            item { ScoreButton("Take over scoring", enabled = true) { state.takeOver(snapshot) } }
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
private fun WatchList(
    listState: ScalingLazyListState,
    contentPadding: PaddingValues,
    verticalArrangement: Arrangement.Vertical,
    content: ScalingLazyListScope.() -> Unit,
) {
    Box(Modifier.fillMaxSize()) {
        ScalingLazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize().clip(CircleShape),
            contentPadding = contentPadding,
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = verticalArrangement,
            autoCentering = null,
            content = content,
        )
        if (listState.isScrollInProgress) {
            ScrollIndicator(state = listState, modifier = Modifier.align(Alignment.CenterEnd))
        }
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
