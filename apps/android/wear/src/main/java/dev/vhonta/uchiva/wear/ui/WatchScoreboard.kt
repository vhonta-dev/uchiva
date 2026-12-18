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
import androidx.compose.foundation.layout.BoxWithConstraints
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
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
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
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
import dev.vhonta.uchiva.shared.scoreboard.ScoringMode
import dev.vhonta.uchiva.shared.scoreboard.WatchCommandKind
import dev.vhonta.uchiva.shared.scoreboard.WatchGame
import dev.vhonta.uchiva.shared.scoreboard.WatchPlayer
import dev.vhonta.uchiva.shared.scoreboard.WatchSnapshot
import dev.vhonta.uchiva.shared.theme.UchivaTokens
import kotlinx.coroutines.delay

// A stray swipe up must not leave later taps on Undo or Finish.
private const val MANAGEMENT_RETURN_MILLIS = 8_000L
private val ScoreInk = Color(UchivaTokens.headerText)
private val ServeRose = Color(UchivaTokens.rose)

@Composable
internal fun WatchScoreboard(state: WatchScoreboardState) {
    val game = state.selected
    val activity = LocalActivity.current
    key(game) {
        if (game == null) {
            // The theme turns off system swipe-to-dismiss for the live page. Keep swipe-back here, where it is harmless.
            SwipeBack(enabled = true, onBack = { activity?.finish() }) { WatchGameOffers(state) }
        } else {
            WatchGamePages(game, state)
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
    val activeGames = state.activeGames
    val pending = state.pendingGame
    val invitation = state.invitation
    val listState = rememberScalingLazyListState()

    WatchList(
        listState,
        contentPadding = PaddingValues(horizontal = 24.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (connection != null) item { StatusText(connection) }
        if (connection == null && (activeGames?.isEmpty() ?: (created == null && invitation == null)) && pending == null) {
            item { StatusText("Start a game on your phone or the web.") }
        }
        if (connection == null && activeGames != null) {
            activeGames.forEach { active ->
                item { StatusText(active.competitionName) }
                item {
                    ScoreButton("Resume game", enabled = !state.busy, prominent = true,
                        detail = "vs. ${active.opponentName} · ${active.ownScore}–${active.opponentScore}") {
                        state.select(active.game)
                    }
                }
                if (invitation?.game == active.game) {
                    item { ScoreButton("Open on phone", enabled = !state.busy) { state.openOnPhone(invitation) } }
                }
            }
        } else if (created != null && connection == null) {
            item { StatusText("Game you started") }
            item { ScoreButton("View game", enabled = !state.busy, prominent = true) { state.select(created) } }
        }
        if (activeGames == null && invitation != null && (connection == null || invitation.game == null)) {
            item { StatusText(invitation.name?.let { "Invitation to $it" } ?: "Game invitation") }
            if (invitation.game != null && connection == null) {
                item { ScoreButton("View game", enabled = !state.busy, prominent = true) { state.select(invitation.game) } }
            }
            item { ScoreButton("Open on phone", enabled = !state.busy) { state.openOnPhone(invitation) } }
        }
        if (connection == null && pending != null && pending != created && pending != invitation?.game &&
            activeGames?.none { it.game == pending } != false) {
            item { ScoreButton("Resume score change", enabled = !state.busy) { state.select(pending) } }
        }
        state.feedback?.let { feedback -> item { StatusText(feedback) } }
        item { ScoreButton("Victory haptics", enabled = true, detail = if (state.victoryHaptics) "On" else "Off", onClick = state::toggleVictoryHaptics) }
    }
}

@Composable
private fun WatchGamePages(game: WatchGame, state: WatchScoreboardState) {
    val pagerState = rememberPagerState(pageCount = { 2 })
    val managementListState = rememberScalingLazyListState()
    val snapshot = state.snapshot
    val live = state.liveGame == game
    val onPoints = pagerState.currentPage == 0
    var managementInput by remember { mutableIntStateOf(0) }
    var choosingGesture by remember { mutableStateOf(false) }
    var confirmingAbandon by remember { mutableStateOf(false) }
    val choosingAction = choosingGesture || confirmingAbandon
    val closeActions = {
        choosingGesture = false
        confirmingAbandon = false
        managementInput++
        Unit
    }

    LiveBackHandler(live && onPoints, state::showOffers)
    BackHandler(enabled = !(live && onPoints)) {
        if (choosingAction) closeActions() else state.showOffers()
    }
    LaunchedEffect(live, pagerState.currentPage, managementInput, choosingAction, managementListState.isScrollInProgress) {
        if (live && pagerState.currentPage == 1 && !choosingAction && !managementListState.isScrollInProgress) {
            delay(MANAGEMENT_RETURN_MILLIS)
            pagerState.animateScrollToPage(0)
        }
    }

    // A reversed or sloppy swipe on the live points page must not leave the game mid-rally.
    SwipeBack(enabled = !(live && onPoints) && !choosingAction, onBack = state::showOffers) {
        Box(modifier = Modifier.fillMaxSize()) {
            VerticalPager(
                state = pagerState,
                userScrollEnabled = !choosingAction,
                flingBehavior = PagerScaffoldDefaults.snapWithSpringFlingBehavior(state = pagerState),
            ) { page ->
                AnimatedPage(pageIndex = page, pagerState = pagerState) {
                    if (page == 0) {
                        if (snapshot == null) {
                            Column(
                                Modifier.fillMaxSize().padding(horizontal = 32.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterVertically),
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                StatusText(state.connection ?: "Loading game…")
                                ScoreButton("Games", enabled = !state.busy, onClick = state::showOffers)
                            }
                        } else if (snapshot.result != null) {
                            FinalScore(state, snapshot)
                        } else {
                            PointsPage(state, pagerState)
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
                            when {
                                choosingGesture -> GestureSelection(state, closeActions)
                                confirmingAbandon -> AbandonConfirmation(state, snapshot, closeActions)
                                else -> ManagementPage(game, snapshot, state, managementListState,
                                    chooseGesture = { choosingGesture = true },
                                    confirmAbandon = { confirmingAbandon = true })
                            }
                        }
                    }
                }
            }
            if (!choosingAction && (pagerState.currentPage != 1 || !managementListState.isScrollInProgress)) {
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
    Box(Modifier.fillMaxSize().scoreFace(ambient = state.ambient).victoryCue(state.victoryVisible && snapshot.confirmedWearerWin && !state.ambient)) {
        Column(
            Modifier.align(Alignment.Center).fillMaxWidth(0.78f),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                snapshot.result.orEmpty(), color = if (snapshot.confirmedWearerWin) ServeRose else ScoreInk, textAlign = TextAlign.Center,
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
            val otherGames = state.activeGames.orEmpty().filter { it.game != snapshot.game }
            if (otherGames.size == 1) {
                ScoreButton("Resume game", enabled = !state.busy && state.connection == null, prominent = true) {
                    state.select(otherGames.single().game)
                }
            } else if (otherGames.isNotEmpty()) {
                ScoreButton("Games", enabled = !state.busy, prominent = true, onClick = state::showOffers)
            } else if (snapshot.canRematch || state.rematchPending) {
                RematchButton(
                    pending = state.rematchPending,
                    enabled = state.canWrite && snapshot.canRematch,
                ) { state.rematch(snapshot) }
            } else {
                ScoreButton("Games", enabled = !state.busy, prominent = true, onClick = state::showOffers)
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
    val face = clip(CircleShape)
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
private fun PointsPage(state: WatchScoreboardState, pagerState: PagerState) {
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
            GestureOutcome.Tap -> state.scoreGesture(swipe = false)
            GestureOutcome.Swipe -> state.scoreGesture(swipe = true)
            GestureOutcome.Hold -> state.undoLatest(hold = true)
            GestureOutcome.Ignored -> Unit
        }
    }

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        BoxWithConstraints(
            Modifier.fillMaxSize().scoreFace(ambient)
                .scoreboardCues(state.switchHandsVisible && !ambient, state.switchHandsSequence)
                .then(scoring)
                .semantics {
                    if (snapshot.scoringMode == ScoringMode.TwoWatch && state.canRecord && !ambient) {
                        customActions = listOf(CustomAccessibilityAction("Score my point") { state.record(ScoringSide.Wearer) })
                    }
                },
        ) {
            val wideScore = players.any { it.score >= 100 }
            val compact = maxHeight < 180.dp
            val status = when {
                ambient -> null
                state.feedback != null -> state.feedback
                state.waitingForUndo -> "Checking last point…"
                state.switchHandsVisible -> "Switch hands"
                state.queueStatus != null -> state.queueStatus
                state.connection != null -> state.connection
                !snapshot.canScore -> "Opponent is scoring"
                snapshot.scoringMode == ScoringMode.TwoWatch -> if (state.swipeForPoint) "Swipe left to score" else "Tap to score"
                else -> "Tap: you\nSwipe left: opponent"
            }
            Column(
                Modifier.fillMaxSize().padding(top = if (compact) 17.dp else 30.dp, bottom = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Column(
                    Modifier.weight(1f).fillMaxWidth(0.78f),
                    verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterVertically),
                ) {
                    players.forEach { player ->
                        PlayerScoreRow(player, player.id == nextServerId, wideScore, ambient, compact)
                    }
                }
                Box(
                    Modifier.height(26.dp).fillMaxWidth(0.68f),
                    contentAlignment = Alignment.TopCenter,
                ) {
                    if (status != null) Text(
                        status,
                        color = ScoreInk,
                        style = MaterialTheme.typography.labelSmall,
                        textAlign = TextAlign.Center,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    )
                }
            }
        }
    }
}

private fun WatchSnapshot.playersInDisplayOrder(): List<WatchPlayer> =
    players.sortedBy { it.id != game.accountId }

@Composable
private fun PlayerScoreRow(player: WatchPlayer, serves: Boolean, wideScore: Boolean, ambient: Boolean, compact: Boolean) {
    val shape = RoundedCornerShape(10.dp)
    Row(
        Modifier.fillMaxWidth()
            .then(if (serves) {
                if (ambient) Modifier.border(1.dp, ServeRose, shape)
                else Modifier.background(Color(UchivaTokens.servingRow), shape)
            } else Modifier)
            .padding(horizontal = 8.dp, vertical = if (compact) 3.dp else 4.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f).semantics(mergeDescendants = true) {}) {
            Text(
                player.name, color = ScoreInk,
                style = MaterialTheme.typography.titleLarge.copy(fontSize = if (compact) 18.sp else 20.sp, lineHeight = if (compact) 20.sp else 23.sp),
                maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
            Box(Modifier.height(15.dp)) {
                if (serves) Text(
                    "Serves next", color = ScoreInk,
                    style = MaterialTheme.typography.labelSmall,
                    maxLines = 1,
                )
            }
        }
        Text(
            player.score.toString(), color = ScoreInk, textAlign = TextAlign.End, maxLines = 1,
            style = MaterialTheme.typography.displayLarge.copy(
                fontSize = if (wideScore) 30.sp else if (compact) 34.sp else 39.sp,
                lineHeight = if (compact) 38.sp else 44.sp,
                letterSpacing = (-0.5).sp, fontFeatureSettings = "tnum",
            ),
        )
    }
}

@Composable
private fun GestureSelection(state: WatchScoreboardState, back: () -> Unit) {
    WatchList(rememberScalingLazyListState(), PaddingValues(horizontal = 24.dp, vertical = 18.dp),
        Arrangement.spacedBy(6.dp)) {
        item { StatusText("Scoring gesture") }
        item { GestureChoice("Tap to score", !state.swipeForPoint) { state.setPointGesture(false) } }
        item { GestureChoice("Swipe left to score", state.swipeForPoint) { state.setPointGesture(true) } }
        item { ScoreButton("Back to actions", enabled = true, onClick = back) }
    }
}

@Composable
private fun GestureChoice(label: String, isSelected: Boolean, onClick: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    Button(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().semantics { selected = isSelected },
        colors = ButtonDefaults.buttonColors(
            containerColor = if (isSelected) Color(UchivaTokens.servingRow) else colors.surfaceContainer,
            contentColor = if (isSelected) ScoreInk else colors.onSurface,
        ),
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(label, Modifier.weight(1f), maxLines = 2)
            if (isSelected) Text("✓", Modifier.padding(start = 4.dp))
        }
    }
}

@Composable
private fun AbandonConfirmation(state: WatchScoreboardState, snapshot: WatchSnapshot?, back: () -> Unit) {
    WatchList(rememberScalingLazyListState(), PaddingValues(horizontal = 24.dp, vertical = 18.dp),
        Arrangement.spacedBy(6.dp)) {
        item { StatusText("Abandon game? The score will be saved.") }
        item {
            ScoreButton("Abandon game", enabled = snapshot?.canAbandon == true && state.canWrite, prominent = true) {
                if (snapshot != null) state.abandon(snapshot)
                back()
            }
        }
        item { ScoreButton("Cancel", enabled = true, onClick = back) }
    }
}

@Composable
private fun ManagementPage(
    game: WatchGame,
    snapshot: WatchSnapshot?,
    state: WatchScoreboardState,
    listState: ScalingLazyListState,
    chooseGesture: () -> Unit,
    confirmAbandon: () -> Unit,
) {
    val invitation = state.invitation
    val connection = state.connection
    WatchList(
        listState,
        contentPadding = PaddingValues(horizontal = 32.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
    ) {
        if (snapshot != null && state.canTakeOver) {
            item { StatusText("${snapshot.organizerName ?: "Your opponent"} is scoring") }
            item { ScoreButton("Take over scoring", enabled = true) { state.takeOver(snapshot) } }
        }
        if (snapshot != null && (snapshot.canChangeScoringMode || (snapshot.modeVersion ?: 0) > 0)) {
            item { StatusText(snapshot.scoringMode.label) }
        }
        if (snapshot?.scoringMode == ScoringMode.TwoWatch && snapshot.result == null) {
            item { ScoreButton("Scoring gesture", enabled = true,
                detail = if (state.swipeForPoint) "Swipe left to score" else "Tap to score", onClick = chooseGesture) }
        }
        if (snapshot != null && state.canChangeScoringMode) {
            item { ScoreButton(
                if (snapshot.scoringMode == ScoringMode.TwoWatch) "Switch to one scorer" else "Enable two-watch scoring",
                enabled = true,
            ) { state.changeScoringMode(snapshot) } }
        }
        if (state.modeChangePending) item { StatusText("Checking scoring mode…") }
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
        if (snapshot?.canAbandon == true) {
            item { ScoreButton("Abandon game", enabled = state.canWrite, onClick = confirmAbandon) }
        }
        if (invitation != null && invitation.game == game && connection == null) {
            item { ScoreButton("Open on phone", enabled = !state.busy) { state.openOnPhone(invitation) } }
        }
        item { ScoreButton("Games", enabled = !state.busy, onClick = state::showOffers) }
        item { ScoreButton("Victory haptics", enabled = true, detail = if (state.victoryHaptics) "On" else "Off", onClick = state::toggleVictoryHaptics) }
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
