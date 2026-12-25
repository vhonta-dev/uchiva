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
import androidx.compose.foundation.layout.Spacer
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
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
import androidx.wear.compose.material3.EdgeButton
import androidx.wear.compose.material3.EdgeButtonSize
import androidx.wear.compose.material3.ListHeader
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.PagerScaffoldDefaults
import androidx.wear.compose.material3.ScrollIndicator
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.TimeText
import androidx.wear.compose.material3.VerticalPageIndicator
import dev.vhonta.uchiva.shared.scoreboard.GameRules
import dev.vhonta.uchiva.shared.scoreboard.ScoringMode
import dev.vhonta.uchiva.shared.scoreboard.ServeTurn
import dev.vhonta.uchiva.shared.scoreboard.WatchCommandKind
import dev.vhonta.uchiva.shared.scoreboard.WatchGame
import dev.vhonta.uchiva.shared.scoreboard.WatchPlayer
import dev.vhonta.uchiva.shared.scoreboard.WatchSnapshot
import dev.vhonta.uchiva.shared.theme.UchivaTokens
import dev.vhonta.uchiva.wear.ui.theme.WatchBarlowCondensed
import dev.vhonta.uchiva.wear.ui.theme.WatchPlusJakartaSans
import kotlinx.coroutines.delay

// A stray swipe up must not leave later taps on Undo or Finish.
private const val MANAGEMENT_RETURN_MILLIS = 8_000L
private val ScoreInk = Color(UchivaTokens.Dark.text)
private val MutedInk = Color(UchivaTokens.Dark.mutedText)
private val ServeRose = Color(UchivaTokens.rose)
private val ServeCranberry = Color(UchivaTokens.Dark.servingRow)
private val ServeCobalt = Color(UchivaTokens.Dark.servingOpponent)
private val OpponentArcBlue = Color(UchivaTokens.Dark.chartSecond)
private val IdleNavy = Color(UchivaTokens.Dark.watchIdle)
private val WatchCanvas = Color(0xFF0A1120)
private val MatchPointGold = Color(UchivaTokens.Dark.liveText)

@Composable
internal fun WatchScoreboard(state: WatchScoreboardState) {
    val game = state.selected
    val activity = LocalActivity.current
    key(game) {
        if (game == null) {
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
    val primaryActive = activeGames?.firstOrNull().takeIf { connection == null }

    Box(Modifier.fillMaxSize()) {
        WatchList(
            listState,
            contentPadding = PaddingValues(
                start = 20.dp,
                end = 20.dp,
                top = 28.dp,
                bottom = if (primaryActive != null) 48.dp else 22.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            item { ListHeader { Text("Uchiva", style = MaterialTheme.typography.titleMedium) } }
            if (connection != null) item { StatusText(connection) }
            if (connection == null && (activeGames?.isEmpty() ?: (created == null && invitation == null)) && pending == null) {
                item { StatusText("Start a game on your phone or the web.") }
            }
            if (connection == null && activeGames != null) {
                activeGames.forEachIndexed { index, active ->
                    item {
                        StatusText(active.competitionName, color = MutedInk)
                    }
                    item {
                        ScoreButton(
                            label = "vs. ${active.opponentName}",
                            enabled = !state.busy,
                            prominent = index > 0,
                            detail = "${active.ownScore} – ${active.opponentScore}",
                        ) { state.select(active.game) }
                    }
                    if (invitation?.game == active.game) {
                        item { ScoreButton("Open on phone", enabled = !state.busy) { state.openOnPhone(invitation) } }
                    }
                }
            } else if (created != null && connection == null) {
                item { StatusText("Game you started", color = MutedInk) }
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
                activeGames?.none { it.game == pending } != false
            ) {
                item { ScoreButton("Resume score change", enabled = !state.busy) { state.select(pending) } }
            }
            state.feedback?.let { feedback -> item { StatusText(feedback) } }
            item {
                ScoreButton(
                    "Victory haptics",
                    enabled = true,
                    detail = if (state.victoryHaptics) "On" else "Off",
                    onClick = state::toggleVictoryHaptics,
                )
            }
        }
        TimeText(modifier = Modifier.align(Alignment.TopCenter))
        if (primaryActive != null) {
            EdgeButton(
                onClick = { state.select(primaryActive.game) },
                enabled = !state.busy,
                buttonSize = EdgeButtonSize.Small,
                colors = ButtonDefaults.buttonColors(
                    containerColor = Color(UchivaTokens.Dark.action),
                    contentColor = Color(UchivaTokens.Dark.actionText),
                ),
                modifier = Modifier.align(Alignment.BottomCenter),
            ) {
                Text("Resume", fontWeight = FontWeight.Bold)
            }
        }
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
                                else -> ManagementPage(
                                    game,
                                    snapshot,
                                    state,
                                    managementListState,
                                    chooseGesture = { choosingGesture = true },
                                    confirmAbandon = { confirmingAbandon = true },
                                )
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
    Box(
        Modifier
            .fillMaxSize()
            .clip(CircleShape)
            .victoryCue(state.victoryVisible && snapshot.confirmedWearerWin && !state.ambient),
    ) {
        Column(
            Modifier.align(Alignment.Center).fillMaxWidth(0.76f),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                snapshot.result.orEmpty(),
                color = if (snapshot.confirmedWearerWin) ServeRose else ScoreInk,
                textAlign = TextAlign.Center,
                fontFamily = WatchPlusJakartaSans,
                fontWeight = FontWeight.Bold,
                style = MaterialTheme.typography.titleMedium.copy(fontSize = 16.sp, lineHeight = 19.sp),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                scores.joinToString(" – "),
                color = ScoreInk,
                maxLines = 1,
                fontFamily = WatchBarlowCondensed,
                fontWeight = FontWeight.Bold,
                style = MaterialTheme.typography.displayLarge.copy(
                    fontSize = if (scores.all { it.length <= 2 }) 48.sp else 36.sp,
                    lineHeight = 50.sp,
                    letterSpacing = 0.sp,
                    fontFeatureSettings = "tnum",
                ),
            )
            Text(
                players.joinToString(" · ") { it.name },
                color = MutedInk,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                style = MaterialTheme.typography.bodySmall,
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
                    chevron,
                    ScoreInk.copy(alpha = 0.62f),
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
            .border(1.dp, ServeRose.copy(alpha = if (enabled) 0.55f else 0.22f), CircleShape),
        shape = CircleShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = ServeCranberry,
            contentColor = ScoreInk,
            disabledContainerColor = ServeCranberry.copy(alpha = 0.35f),
            disabledContentColor = ScoreInk.copy(alpha = 0.64f),
        ),
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 5.dp),
    ) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (!pending) {
                Canvas(Modifier.size(14.dp)) {
                    val stroke = 1.5.dp.toPx()
                    val color = ServeRose.copy(alpha = if (enabled) 1f else 0.62f)
                    drawArc(
                        color,
                        startAngle = 8f,
                        sweepAngle = 300f,
                        useCenter = false,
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
            Text(if (pending) "Rematch pending" else "Rematch", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
        }
    }
}

/**
 * Dual-Arc Illuminated Dome (Finish 1 — Pure Flat Matte Material 3 Tonal):
 * - Left cranberry bezel arc = wearer progress toward target; right cobalt arc = opponent progress.
 * - Concentric inner circular dome split across the equator with flat matte cranberry/cobalt serving fill.
 * - Generous horizontal chord inset keeps player names and tabular scores clear of the circular edge.
 */
@Composable
private fun PointsPage(state: WatchScoreboardState, pagerState: PagerState) {
    val snapshot = state.displayed ?: return
    val players = snapshot.playersInDisplayOrder()
    if (players.size < 2) return
    val wearer = players[0]
    val opponent = players[1]
    val target = snapshot.target ?: 11
    val starter = players.find { it.id == snapshot.firstServerId }
    val nextServerId = if (starter != null && snapshot.target != null) {
        when (GameRules.nextServerIsFirst(wearer.score, opponent.score, target)) {
            true -> starter.id
            false -> players.first { it.id != starter.id }.id
            null -> null
        }
    } else null
    val serveTurn = GameRules.serveTurn(wearer.score, opponent.score, target)
    val matchPoint = GameRules.isMatchPoint(wearer.score, opponent.score, target)
    val wearerServes = nextServerId == wearer.id
    val opponentServes = nextServerId == opponent.id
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
            Modifier
                .fillMaxSize()
                .clip(CircleShape)
                .background(if (ambient) Color.Black else WatchCanvas)
                .scoreboardCues(state.switchHandsVisible && !ambient, state.switchHandsSequence)
                .then(scoring)
                .semantics {
                    if (snapshot.scoringMode == ScoringMode.TwoWatch && state.canRecord && !ambient) {
                        customActions = listOf(CustomAccessibilityAction("Score my point") { state.record(ScoringSide.Wearer) })
                    }
                },
        ) {
            val compact = maxHeight < 190.dp
            val wideScore = players.any { it.score >= 100 }
            val wearerProgress = (wearer.score.toFloat() / target.coerceAtLeast(1)).coerceIn(0f, 1f)
            val opponentProgress = (opponent.score.toFloat() / target.coerceAtLeast(1)).coerceIn(0f, 1f)

            // Outer Dual-Arc Progress Gauge hugging the circular watch bezel
            DualArcBezelGauge(
                wearerProgress = wearerProgress,
                opponentProgress = opponentProgress,
                ambient = ambient,
                wearerServes = wearerServes,
                opponentServes = opponentServes,
                modifier = Modifier.fillMaxSize(),
            )

            // Inner Concentric Illuminated Dome (pure flat matte M3 tonal surfaces, zero gradients)
            val domeInset = if (compact) 11.dp else 13.dp
            val horizontalChordPadding = if (compact) 18.dp else 22.dp
            Box(
                Modifier
                    .fillMaxSize()
                    .padding(domeInset)
                    .clip(CircleShape)
                    .background(if (ambient) Color.Black else WatchCanvas),
            ) {
                Column(Modifier.fillMaxSize()) {
                    // Upper hemisphere: wearer
                    Box(
                        Modifier
                            .weight(1f)
                            .fillMaxWidth()
                            .background(
                                when {
                                    ambient -> Color.Black
                                    wearerServes -> ServeCranberry
                                    else -> IdleNavy
                                },
                            )
                            .padding(
                                start = horizontalChordPadding,
                                end = horizontalChordPadding,
                                top = if (compact) 16.dp else 20.dp,
                                bottom = if (compact) 8.dp else 11.dp,
                            ),
                        contentAlignment = Alignment.BottomCenter,
                    ) {
                        DomePlayerRow(
                            player = wearer,
                            serves = wearerServes,
                            serveTurn = serveTurn,
                            wideScore = wideScore,
                            compact = compact,
                            ambient = ambient,
                            activeTone = true,
                        )
                    }

                    Spacer(Modifier.height(2.5.dp).fillMaxWidth().background(if (ambient) Color.Black else WatchCanvas))

                    // Lower hemisphere: opponent
                    Box(
                        Modifier
                            .weight(1f)
                            .fillMaxWidth()
                            .background(
                                when {
                                    ambient -> Color.Black
                                    opponentServes -> ServeCobalt
                                    else -> IdleNavy
                                },
                            )
                            .padding(
                                start = horizontalChordPadding,
                                end = horizontalChordPadding,
                                top = if (compact) 8.dp else 11.dp,
                                bottom = if (compact) 18.dp else 22.dp,
                            ),
                        contentAlignment = Alignment.TopCenter,
                    ) {
                        DomePlayerRow(
                            player = opponent,
                            serves = opponentServes,
                            serveTurn = serveTurn,
                            wideScore = wideScore,
                            compact = compact,
                            ambient = ambient,
                            activeTone = opponentServes,
                        )
                    }
                }

                // Equator floating serve / match-point pill
                if (!ambient && (matchPoint || nextServerId != null)) {
                    val pillText = when {
                        matchPoint -> "MATCH POINT"
                        wearerServes -> "${wearer.name.take(10).uppercase()} SERVES"
                        opponentServes -> "${opponent.name.take(10).uppercase()} SERVES"
                        else -> null
                    }
                    val pillAccent = when {
                        matchPoint -> MatchPointGold
                        wearerServes -> ServeRose
                        else -> OpponentArcBlue
                    }
                    if (pillText != null) {
                        Box(
                            Modifier
                                .align(Alignment.Center)
                                .background(WatchCanvas, CircleShape)
                                .border(1.dp, pillAccent.copy(alpha = 0.8f), CircleShape)
                                .padding(horizontal = 8.dp, vertical = 2.dp),
                        ) {
                            Text(
                                pillText,
                                color = pillAccent,
                                fontSize = 8.sp,
                                lineHeight = 10.sp,
                                fontWeight = FontWeight.ExtraBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }

            // Curved system TimeText at the top rim
            if (!ambient) {
                TimeText(modifier = Modifier.align(Alignment.TopCenter))
            }

            // Dedicated bottom status line inside safe circular margin
            val status = when {
                ambient -> null
                state.feedback != null -> state.feedback
                state.waitingForUndo -> "Checking last point…"
                state.switchHandsVisible -> "Switch hands"
                state.queueStatus != null -> state.queueStatus
                state.connection != null -> state.connection
                !snapshot.canScore -> "Opponent is scoring"
                snapshot.scoringMode == ScoringMode.TwoWatch -> if (state.swipeForPoint) "Swipe left to score" else "Tap to score"
                else -> "Tap: you · Swipe: opp"
            }
            if (status != null) {
                Box(
                    Modifier
                        .align(Alignment.BottomCenter)
                        .padding(bottom = if (compact) 11.dp else 14.dp)
                        .fillMaxWidth(0.56f),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        status,
                        color = if (state.switchHandsVisible) ServeRose else MutedInk,
                        fontSize = 9.sp,
                        lineHeight = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    )
                }
            }
        }
    }
}

@Composable
private fun DualArcBezelGauge(
    wearerProgress: Float,
    opponentProgress: Float,
    ambient: Boolean,
    wearerServes: Boolean,
    opponentServes: Boolean,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier) {
        val strokeWidth = if (ambient) 2.dp.toPx() else 5.dp.toPx()
        val inset = strokeWidth / 2f + 2.5.dp.toPx()
        val arcSize = Size(size.width - inset * 2, size.height - inset * 2)
        val topLeft = Offset(inset, inset)
        val span = 104f // sweeps cleanly along left and right sides, leaving top/bottom open for clock & hint

        // Left track (wearer: bottom-left 128° sweeping clockwise up to 232°)
        if (!ambient) {
            drawArc(
                color = ServeRose.copy(alpha = 0.16f),
                startAngle = 128f,
                sweepAngle = span,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(strokeWidth, cap = StrokeCap.Round),
            )
        }
        if (wearerProgress > 0f) {
            drawArc(
                color = ServeRose.copy(alpha = if (ambient) 0.55f else 1f),
                startAngle = 128f,
                sweepAngle = span * wearerProgress,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(strokeWidth, cap = StrokeCap.Round),
            )
        }

        // Right track (opponent: bottom-right 52° sweeping counter-clockwise up to -52°)
        if (!ambient) {
            drawArc(
                color = OpponentArcBlue.copy(alpha = 0.16f),
                startAngle = 52f,
                sweepAngle = -span,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(strokeWidth, cap = StrokeCap.Round),
            )
        }
        if (opponentProgress > 0f) {
            drawArc(
                color = OpponentArcBlue.copy(alpha = if (ambient) 0.45f else 1f),
                startAngle = 52f,
                sweepAngle = -span * opponentProgress,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(strokeWidth, cap = StrokeCap.Round),
            )
        }

        // Ambient mode: low-luminance hemisphere outline marking the server on true black
        if (ambient && (wearerServes || opponentServes)) {
            val domeInset = 13.dp.toPx()
            val domeSize = Size(size.width - domeInset * 2, size.height - domeInset * 2)
            val domeTopLeft = Offset(domeInset, domeInset)
            val strokeColor = if (wearerServes) ServeRose.copy(alpha = 0.65f) else OpponentArcBlue.copy(alpha = 0.65f)
            drawArc(
                color = strokeColor,
                startAngle = if (wearerServes) 180f else 0f,
                sweepAngle = 180f,
                useCenter = false,
                topLeft = domeTopLeft,
                size = domeSize,
                style = Stroke(1.3.dp.toPx()),
            )
            drawLine(
                color = strokeColor,
                start = Offset(domeInset, center.y),
                end = Offset(size.width - domeInset, center.y),
                strokeWidth = 1.3.dp.toPx(),
            )
        }
    }
}

@Composable
private fun DomePlayerRow(
    player: WatchPlayer,
    serves: Boolean,
    serveTurn: ServeTurn?,
    wideScore: Boolean,
    compact: Boolean,
    ambient: Boolean,
    activeTone: Boolean,
) {
    val nameColor = if (serves || activeTone) ScoreInk else MutedInk
    val scoreColor = if (serves || activeTone) ScoreInk else ScoreInk.copy(alpha = 0.78f)
    Row(
        Modifier.fillMaxWidth().semantics(mergeDescendants = true) {
            contentDescription = buildString {
                append("${player.name}, ${player.score}")
                if (serves) append(", serves next")
            }
        },
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                player.name,
                color = nameColor,
                fontFamily = WatchPlusJakartaSans,
                fontWeight = FontWeight.Bold,
                fontSize = if (compact) 13.sp else 14.sp,
                lineHeight = if (compact) 15.sp else 16.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (serves && serveTurn != null) {
                Row(horizontalArrangement = Arrangement.spacedBy(3.5.dp)) {
                    val pips = serveTurn.total.coerceAtMost(5)
                    repeat(pips) { index ->
                        val active = index < serveTurn.remaining
                        Box(
                            Modifier
                                .size(4.5.dp)
                                .background(
                                    color = when {
                                        active && ambient -> ServeRose
                                        active -> ScoreInk
                                        else -> ScoreInk.copy(alpha = 0.28f)
                                    },
                                    shape = CircleShape,
                                ),
                        )
                    }
                }
            }
        }
        Text(
            player.score.toString(),
            color = scoreColor,
            textAlign = TextAlign.End,
            maxLines = 1,
            fontFamily = WatchBarlowCondensed,
            fontWeight = FontWeight.Bold,
            style = MaterialTheme.typography.displayLarge.copy(
                fontSize = if (wideScore) 30.sp else if (compact) 36.sp else 42.sp,
                lineHeight = if (compact) 36.sp else 42.sp,
                letterSpacing = 0.sp,
                fontFeatureSettings = "tnum",
            ),
        )
    }
}

private fun WatchSnapshot.playersInDisplayOrder(): List<WatchPlayer> =
    players.sortedBy { it.id != game.accountId }

@Composable
private fun GestureSelection(state: WatchScoreboardState, back: () -> Unit) {
    val listState = rememberScalingLazyListState()
    Box(Modifier.fillMaxSize()) {
        WatchList(listState, PaddingValues(horizontal = 22.dp, vertical = 28.dp), Arrangement.spacedBy(6.dp)) {
            item { ListHeader { Text("Scoring gesture") } }
            item { GestureChoice("Tap to score", !state.swipeForPoint) { state.setPointGesture(false) } }
            item { GestureChoice("Swipe left to score", state.swipeForPoint) { state.setPointGesture(true) } }
            item { ScoreButton("Back to actions", enabled = true, onClick = back) }
        }
        TimeText(modifier = Modifier.align(Alignment.TopCenter))
    }
}

@Composable
private fun GestureChoice(label: String, isSelected: Boolean, onClick: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    Button(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().semantics { selected = isSelected },
        colors = ButtonDefaults.buttonColors(
            containerColor = if (isSelected) ServeCranberry else colors.surfaceContainer,
            contentColor = ScoreInk,
        ),
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(label, Modifier.weight(1f), maxLines = 2)
            if (isSelected) Text("✓", Modifier.padding(start = 4.dp), fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun AbandonConfirmation(state: WatchScoreboardState, snapshot: WatchSnapshot?, back: () -> Unit) {
    val listState = rememberScalingLazyListState()
    Box(Modifier.fillMaxSize()) {
        WatchList(listState, PaddingValues(horizontal = 22.dp, vertical = 28.dp), Arrangement.spacedBy(6.dp)) {
            item { StatusText("Abandon game? The score will be saved.") }
            item {
                ScoreButton("Abandon game", enabled = snapshot?.canAbandon == true && state.canWrite, destructive = true) {
                    if (snapshot != null) state.abandon(snapshot)
                    back()
                }
            }
            item { ScoreButton("Cancel", enabled = true, onClick = back) }
        }
        TimeText(modifier = Modifier.align(Alignment.TopCenter))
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
    Box(Modifier.fillMaxSize()) {
        WatchList(
            listState,
            contentPadding = PaddingValues(horizontal = 24.dp, vertical = 28.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
        ) {
            item { ListHeader { Text("Game actions") } }
            if (snapshot != null && state.canTakeOver) {
                item { StatusText("${snapshot.organizerName ?: "Your opponent"} is scoring", color = MutedInk) }
                item { ScoreButton("Take over scoring", enabled = true, prominent = true) { state.takeOver(snapshot) } }
            }
            if (snapshot != null && (snapshot.canChangeScoringMode || (snapshot.modeVersion ?: 0) > 0)) {
                item { StatusText(snapshot.scoringMode.label, color = MutedInk) }
            }
            if (snapshot?.scoringMode == ScoringMode.TwoWatch && snapshot.result == null) {
                item {
                    ScoreButton(
                        "Scoring gesture",
                        enabled = true,
                        detail = if (state.swipeForPoint) "Swipe left to score" else "Tap to score",
                        onClick = chooseGesture,
                    )
                }
            }
            if (snapshot != null && state.canChangeScoringMode) {
                item {
                    ScoreButton(
                        if (snapshot.scoringMode == ScoringMode.TwoWatch) "Switch to one scorer" else "Enable two-watch scoring",
                        enabled = true,
                    ) { state.changeScoringMode(snapshot) }
                }
            }
            if (state.modeChangePending) item { StatusText("Checking scoring mode…", color = MutedInk) }
            state.queueStatus?.let { status -> item { StatusText(status) } }
            if (snapshot != null) {
                if (state.pendingGame == game) {
                    item { ScoreButton("Retry same action", state.canRetry, prominent = true, onClick = state::retry) }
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
                item { ScoreButton("Abandon game", enabled = state.canWrite, destructive = true, onClick = confirmAbandon) }
            }
            if (invitation != null && invitation.game == game && connection == null) {
                item { ScoreButton("Open on phone", enabled = !state.busy) { state.openOnPhone(invitation) } }
            }
            item { ScoreButton("Games", enabled = !state.busy, onClick = state::showOffers) }
            item {
                ScoreButton(
                    "Victory haptics",
                    enabled = true,
                    detail = if (state.victoryHaptics) "On" else "Off",
                    onClick = state::toggleVictoryHaptics,
                )
            }
            snapshot?.result?.let { result -> item { StatusText(result) } }
            if (connection != null) item { StatusText(connection) }
            state.feedback?.let { feedback -> item { StatusText(feedback) } }
        }
        TimeText(modifier = Modifier.align(Alignment.TopCenter))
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
internal fun StatusText(text: String, modifier: Modifier = Modifier, color: Color = ScoreInk) {
    Text(
        text,
        color = color,
        style = MaterialTheme.typography.bodySmall,
        textAlign = TextAlign.Center,
        modifier = modifier.semantics { liveRegion = LiveRegionMode.Polite },
    )
}

@Composable
internal fun ScoreButton(
    label: String,
    enabled: Boolean,
    detail: String? = null,
    prominent: Boolean = false,
    destructive: Boolean = false,
    onClick: () -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    val container = when {
        prominent -> colors.primary
        destructive -> Color(UchivaTokens.Dark.abandoned)
        else -> colors.surfaceContainer
    }
    val content = when {
        prominent -> colors.onPrimary
        destructive -> Color(UchivaTokens.Dark.abandonedText)
        else -> colors.onSurface
    }
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.fillMaxWidth(),
        shape = CircleShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = container,
            contentColor = content,
            disabledContainerColor = colors.onBackground.copy(alpha = 0.10f),
            disabledContentColor = colors.onBackground.copy(alpha = 0.45f),
        ),
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
    ) {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(label, textAlign = TextAlign.Center, fontWeight = FontWeight.SemiBold)
            if (detail != null) {
                Text(
                    detail,
                    style = MaterialTheme.typography.labelSmall,
                    color = content.copy(alpha = 0.78f),
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}
