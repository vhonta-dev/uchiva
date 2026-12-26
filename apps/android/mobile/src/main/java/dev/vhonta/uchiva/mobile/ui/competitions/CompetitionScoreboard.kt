package dev.vhonta.uchiva.mobile.ui.competitions

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.graphics.Bitmap
import android.provider.Settings
import android.view.WindowManager
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CenterAlignedTopAppBar
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.input.pointer.pointerInput
import kotlinx.coroutines.launch
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGame
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGameStatus
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionScore
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionSummary
import dev.vhonta.uchiva.mobile.data.competitions.CorrectionAction
import dev.vhonta.uchiva.mobile.data.competitions.CorrectionDirection
import dev.vhonta.uchiva.mobile.data.players.Player
import dev.vhonta.uchiva.mobile.ui.players.PlayerAvatar
import dev.vhonta.uchiva.mobile.ui.theme.BarlowCondensedFamily
import dev.vhonta.uchiva.mobile.ui.theme.LocalUchivaPalette
import dev.vhonta.uchiva.mobile.ui.theme.PlusJakartaSansFamily
import dev.vhonta.uchiva.mobile.ui.theme.StatusBadge
import dev.vhonta.uchiva.mobile.ui.theme.badge
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardBorder
import dev.vhonta.uchiva.mobile.ui.theme.uchivaCardColors
import dev.vhonta.uchiva.shared.scoreboard.ScoringMode
import kotlinx.coroutines.delay
import java.time.Instant
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun CompetitionScoreboard(
    state: CompetitionScreenState,
    profile: Player,
    loadAvatar: suspend (String) -> Bitmap?,
    fromStats: Boolean,
    onBack: () -> Unit,
) {
    val palette = LocalUchivaPalette.current
    val summary = state.competition?.summary ?: return
    val game = state.competitionGame
    if (game == null) {
        Column(Modifier.fillMaxSize()) {
            CenterAlignedTopAppBar(
                title = { Text("Scoreboard") },
                navigationIcon = {
                    IconButton(onClick = onBack, enabled = !state.busy) {
                        Icon(painterResource(R.drawable.ic_back), contentDescription = if (fromStats) "Back to stats" else "Back to competition")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = palette.canvas),
                windowInsets = WindowInsets(0),
            )
            Text("This game could not be found in the competition.", Modifier.padding(16.dp), color = palette.mutedText)
        }
        return
    }
    val gameOrganizer = game.creatorId == profile.id
    val isParticipant = game.scores.any { it.playerId == profile.id }
    val isOperatorScoring = gameOrganizer && !isParticipant
    val isCourtside = game.scoringMode == ScoringMode.Courtside
    val scorerIsOperator = game.scores.none { it.playerId == game.creatorId }
    val hasGuest = game.scores.any { score -> summary.scoringPlayer(score.playerId).isGuest }
    val competitionOrganizer = summary.organizer?.id == profile.id
    val live = summary.isOpen && game.status == CompetitionGameStatus.InProgress
    val canScore = gameOrganizer && live &&
        (game.scoringMode == ScoringMode.Single || game.scoringMode == ScoringMode.Courtside)
    val canAbandon = live && (competitionOrganizer || isParticipant || gameOrganizer)
    val canSwitchTwoWatch = live && gameOrganizer && isParticipant && !hasGuest
    val canSwitchMode = live && gameOrganizer
    val canTakeOver = state.canTakeOver(game)
    val hasOverflowActions = canSwitchMode || canTakeOver || canAbandon
    val pendingCorrection = state.pendingCorrection?.takeIf { state.canCorrect(game) }
    var confirmAbandon by rememberSaveable(game.id) { mutableStateOf(false) }
    var showOverflow by rememberSaveable(game.id) { mutableStateOf(false) }
    var swappedSides by rememberSaveable(game.id) { mutableStateOf(false) }
    var courtsideFullscreen by rememberSaveable(game.id) { mutableStateOf(isCourtside && live && gameOrganizer) }
    val displayedScores = if ((isOperatorScoring || isCourtside) && swappedSides) game.scores.reversed() else game.scores
    var sawLive by rememberSaveable(game.id) {
        mutableStateOf(game.status == CompetitionGameStatus.InProgress)
    }
    var celebrated by rememberSaveable(game.id) { mutableStateOf(false) }
    var previousScorerId by rememberSaveable(game.id) { mutableStateOf(game.creatorId) }
    var scorerNotice by rememberSaveable(game.id) { mutableStateOf<String?>(null) }

    LaunchedEffect(game.id, game.scoringMode, live, gameOrganizer) {
        if (isCourtside && live && gameOrganizer) courtsideFullscreen = true
        if (!isCourtside) {
            courtsideFullscreen = false
            state.courtsideLocked = false
        }
    }
    KeepScreenOnEffect(enabled = isCourtside && live && gameOrganizer)
    BackHandler(enabled = state.courtsideLocked) {
        // Blocked while Courtside Lock is active; hold Unlock to exit.
    }

    LaunchedEffect(game.id, game.creatorId) {
        if (previousScorerId == profile.id && game.creatorId != profile.id) {
            scorerNotice = "${summary.scoringPlayer(game.creatorId).displayName} is now scoring"
        } else if (game.creatorId == profile.id) {
            scorerNotice = null
        }
        previousScorerId = game.creatorId
    }
    LaunchedEffect(game.id, game.status) {
        if (game.status == CompetitionGameStatus.InProgress) sawLive = true
    }

    val matchupTitle = game.scores.joinToString(" vs ") { summary.scoringPlayer(it.playerId).displayName }

    if (isCourtside && (state.courtsideLocked || (courtsideFullscreen && gameOrganizer))) {
        CourtsideScoreboardView(
            state = state,
            summary = summary,
            game = game,
            displayedScores = displayedScores,
            live = live,
            canScore = canScore,
            loadAvatar = loadAvatar,
            pendingCorrection = pendingCorrection,
            locked = state.courtsideLocked,
            onLockChange = { state.courtsideLocked = it },
            onSwapSides = { swappedSides = !swappedSides },
            onExitCourtsideView = {
                state.courtsideLocked = false
                courtsideFullscreen = false
            },
            onBack = onBack,
        )
        return
    }

    Column(Modifier.fillMaxSize()) {
        CenterAlignedTopAppBar(
            title = {
                ScoreboardStatusPill(game, summary, live)
            },
            navigationIcon = {
                IconButton(
                    onClick = onBack,
                    enabled = !state.busy,
                    modifier = Modifier.semantics {
                        contentDescription = if (fromStats) "Back to stats" else "Back to competition"
                    },
                ) { Icon(painterResource(R.drawable.ic_back), null) }
            },
            actions = {
                GameRefreshButton(state.refreshingCompetition, state::refreshCompetition)
                if (hasOverflowActions) {
                    Box {
                        IconButton(
                            onClick = { showOverflow = true },
                            enabled = !state.busy,
                            modifier = Modifier.semantics { contentDescription = "Match options" },
                        ) { Icon(painterResource(R.drawable.ic_more_vert), null) }
                        DropdownMenu(expanded = showOverflow, onDismissRequest = { showOverflow = false }) {
                            if (canSwitchTwoWatch) {
                                DropdownMenuItem(
                                    text = {
                                        Text(
                                            if (game.scoringMode == ScoringMode.TwoWatch) "Switch to one scorer"
                                            else "Enable two-watch scoring",
                                        )
                                    },
                                    onClick = {
                                        showOverflow = false
                                        state.changeScoringMode(
                                            game,
                                            if (game.scoringMode == ScoringMode.TwoWatch) ScoringMode.Single else ScoringMode.TwoWatch,
                                        )
                                    },
                                )
                            }
                            if (canSwitchMode) {
                                DropdownMenuItem(
                                    text = {
                                        Text(
                                            if (isCourtside) "Switch to one scorer"
                                            else "Switch to courtside device",
                                        )
                                    },
                                    onClick = {
                                        showOverflow = false
                                        state.changeScoringMode(
                                            game,
                                            if (isCourtside) ScoringMode.Single else ScoringMode.Courtside,
                                        )
                                    },
                                )
                            }
                            if (canTakeOver) {
                                DropdownMenuItem(
                                    text = { Text("Take over scoring") },
                                    onClick = {
                                        showOverflow = false
                                        state.takeOverScoring(game)
                                    },
                                )
                            }
                            if (canAbandon) {
                                if (canSwitchMode || canTakeOver) HorizontalDivider()
                                DropdownMenuItem(
                                    text = { Text("Abandon game", color = MaterialTheme.colorScheme.error) },
                                    enabled = pendingCorrection == null,
                                    onClick = {
                                        showOverflow = false
                                        confirmAbandon = true
                                    },
                                )
                            }
                        }
                    }
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(
                containerColor = palette.canvas,
                navigationIconContentColor = palette.text,
                actionIconContentColor = palette.text,
            ),
            windowInsets = WindowInsets(0),
        )

        PullToRefreshBox(
            isRefreshing = state.refreshingCompetition,
            onRefresh = state::refreshCompetition,
            modifier = Modifier.weight(1f).fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                // Option A Matchup Hero + quiet competition subtitle
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        matchupTitle,
                        style = MaterialTheme.typography.headlineSmall,
                        textAlign = TextAlign.Center,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (isOperatorScoring || scorerIsOperator) {
                        Surface(
                            color = palette.elevated,
                            contentColor = if (isOperatorScoring) palette.action else palette.mutedText,
                            shape = CircleShape,
                        ) {
                            Text(
                                if (isOperatorScoring) "Operator · Keeping score"
                                else "Operator: ${summary.scoringPlayer(game.creatorId).displayName}",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp),
                            )
                        }
                    }
                    Text(
                        "${summary.name} · First to ${game.target} · Win by 2",
                        style = MaterialTheme.typography.bodySmall,
                        color = palette.mutedText,
                        textAlign = TextAlign.Center,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                // Player Score Cards (whole-card tap in single-scorer live mode)
                val largeText = LocalDensity.current.fontScale >= 1.4f
                if (largeText) {
                    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        displayedScores.forEachIndexed { index, score ->
                            ScorePanel(
                                state, loadAvatar, summary, game, score, index, canScore,
                                sawLive && !celebrated, { celebrated = true }, Modifier.fillMaxWidth(),
                            )
                        }
                    }
                } else {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        displayedScores.forEachIndexed { index, score ->
                            ScorePanel(
                                state, loadAvatar, summary, game, score, index, canScore,
                                sawLive && !celebrated, { celebrated = true }, Modifier.weight(1f),
                            )
                        }
                    }
                }

                if (isCourtside && gameOrganizer && live) {
                    OutlinedButton(
                        onClick = { courtsideFullscreen = true },
                        shape = CircleShape,
                    ) {
                        Text("Open courtside screen", style = MaterialTheme.typography.labelLarge)
                    }
                }
                if ((isOperatorScoring || isCourtside) && live) {
                    OutlinedButton(
                        onClick = { swappedSides = !swappedSides },
                        shape = CircleShape,
                    ) {
                        Text("⇄ Swap table sides", style = MaterialTheme.typography.labelLarge)
                    }
                }

                // Compact balanced Undo / Redo pill bar
                if ((gameOrganizer || game.history != null) && (game.historyVersion != null || game.history != null)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        for (direction in CorrectionDirection.entries) {
                            val target = state.correctionTarget(game, direction)
                            val enabled = target != null && !state.busy && !state.canRetryPoint && pendingCorrection == null
                            OutlinedButton(
                                onClick = { state.correctCompetitionGame(game, direction) },
                                enabled = enabled,
                                shape = CircleShape,
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                                border = BorderStroke(
                                    1.dp,
                                    if (enabled) palette.border else palette.border.copy(alpha = 0.45f),
                                ),
                                colors = ButtonDefaults.outlinedButtonColors(
                                    containerColor = if (enabled) palette.card else palette.elevated.copy(alpha = 0.4f),
                                    contentColor = palette.text,
                                    disabledContentColor = palette.mutedText.copy(alpha = 0.5f),
                                ),
                                modifier = Modifier.weight(1f),
                            ) {
                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    Text(direction.label, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                                    Text(
                                        target?.label ?: "None",
                                        style = MaterialTheme.typography.labelSmall,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        textAlign = TextAlign.Center,
                                    )
                                }
                            }
                        }
                    }
                }

                if (game.switchHands) {
                    Surface(
                        color = palette.liveBg,
                        contentColor = palette.liveFg,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
                    ) {
                        Text(
                            "Switch hands",
                            Modifier.padding(12.dp),
                            fontWeight = FontWeight.Bold,
                            textAlign = TextAlign.Center,
                        )
                    }
                }

                scorerNotice?.let { notice ->
                    Text(
                        notice,
                        Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                        fontWeight = FontWeight.SemiBold,
                        color = palette.text,
                    )
                }
                if (game.tied) {
                    Text("Tied", style = MaterialTheme.typography.labelMedium, color = palette.mutedText)
                }
                if (state.savingCorrection) {
                    Text("Saving correction…", style = MaterialTheme.typography.bodySmall, color = palette.mutedText)
                }

                // Subtle scoring-mode / guidance chip
                if (live) {
                    val hint = when {
                        canScore -> "Tap a player card to score"
                        game.scoringMode == ScoringMode.TwoWatch -> "Two-watch scoring · Use watches to score"
                        canTakeOver -> "${summary.scoringPlayer(game.creatorId).displayName} is scoring · Use ⋮ to take over"
                        else -> game.scoringMode.label
                    }
                    Surface(
                        color = palette.elevated,
                        contentColor = palette.mutedText,
                        shape = CircleShape,
                    ) {
                        Text(
                            hint,
                            style = MaterialTheme.typography.labelMedium,
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                        )
                    }
                    if (gameOrganizer && state.scoringModeNotice == (game.id to game.modeVersion)) {
                        Text(
                            "Check any pending rally with the other player before scoring.",
                            style = MaterialTheme.typography.bodySmall,
                            color = palette.mutedText,
                            textAlign = TextAlign.Center,
                        )
                    }
                }

                // Retry banners for failed mutations
                if (pendingCorrection != null && !state.savingCorrection) {
                    Button(onClick = state::retryCompetitionCorrection, enabled = !state.busy) {
                        Text("Retry correction: ${pendingCorrection.target.label}")
                    }
                }
                val retryPoint = state.pendingPoint?.takeIf { !state.savingPoint && state.canCorrect(game) }
                if (retryPoint != null) {
                    Button(onClick = state::retryCompetitionPoint, enabled = !state.busy) {
                        Text("Retry point for ${summary.scoringPlayer(retryPoint.playerId).displayName}")
                    }
                }

                // Finished actions
                if (game.status == CompetitionGameStatus.Finished) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (state.canRematch(game)) {
                            Button(
                                onClick = state::rematchCompetitionGame,
                                enabled = !state.busy && pendingCorrection == null,
                                shape = CircleShape,
                                modifier = Modifier.weight(1.2f).height(48.dp),
                            ) { Text("Rematch", fontWeight = FontWeight.SemiBold) }
                        }
                        if (state.canFinish(game)) {
                            OutlinedButton(
                                onClick = { state.finishGame(game) },
                                enabled = !state.busy && pendingCorrection == null,
                                shape = CircleShape,
                                modifier = Modifier.weight(1f).height(48.dp),
                            ) { Text("Finish", fontWeight = FontWeight.SemiBold) }
                        } else if (!state.canRematch(game)) {
                            OutlinedButton(
                                onClick = onBack,
                                enabled = !state.busy,
                                shape = CircleShape,
                                modifier = Modifier.fillMaxWidth().height(48.dp),
                            ) { Text("Back", fontWeight = FontWeight.SemiBold) }
                        }
                    }
                }

                // Collapsible Rally history card
                var showHistory by rememberSaveable(game.id) { mutableStateOf(!live) }
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = uchivaCardColors(),
                    border = uchivaCardBorder(),
                ) {
                    Column(Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable(role = Role.Button) { showHistory = !showHistory }
                                .padding(horizontal = 16.dp, vertical = 14.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("Rally history", style = MaterialTheme.typography.titleMedium)
                            Text(
                                if (showHistory) "Hide" else "Show",
                                style = MaterialTheme.typography.labelLarge,
                                color = palette.action,
                            )
                        }
                        if (showHistory) {
                            HorizontalDivider(color = palette.border)
                            Box(Modifier.padding(14.dp)) {
                                ScoreboardHistory(state, summary, game, profile.id)
                            }
                        }
                    }
                }
                Spacer(Modifier.height(16.dp))
            }
        }
    }

    if (confirmAbandon && canAbandon) {
        AlertDialog(
            onDismissRequest = { confirmAbandon = false },
            title = { Text("Abandon this game?") },
            text = { Text("The score and elapsed time will be saved. Other games can continue.") },
            dismissButton = { TextButton(onClick = { confirmAbandon = false }) { Text("Keep playing") } },
            confirmButton = {
                Button(
                    onClick = {
                        confirmAbandon = false
                        state.abandonCompetitionGame()
                    },
                    enabled = !state.busy && pendingCorrection == null,
                ) { Text("Abandon game") }
            },
        )
    }
}

@Composable
private fun ScoreboardStatusPill(game: CompetitionGame, summary: CompetitionSummary, live: Boolean) {
    val palette = LocalUchivaPalette.current
    val clockText = rememberElapsedTime(game)
    val statusLabel = when {
        live -> "Live"
        game.status == CompetitionGameStatus.Finished ->
            "${summary.scoringPlayer(requireNotNull(game.winnerId)).displayName} wins"
        else -> game.status.badge.label
    }
    val scoreDescription = game.scores.joinToString(" to ") { it.points.toString() }
    Surface(
        color = palette.card,
        border = BorderStroke(1.dp, palette.border),
        shape = CircleShape,
        modifier = Modifier.semantics {
            if (!live) {
                liveRegion = LiveRegionMode.Polite
                contentDescription = "$statusLabel. Score $scoreDescription."
            }
        },
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            StatusBadge(game.status.badge, label = statusLabel)
            if (clockText != null) {
                Text(
                    clockText,
                    fontFamily = BarlowCondensedFamily,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.text,
                    style = MaterialTheme.typography.labelLarge.copy(fontFeatureSettings = "tnum"),
                )
            }
        }
    }
}

@Composable
private fun rememberElapsedTime(game: CompetitionGame): String? {
    var now by remember(game.id) { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(game.id, game.status) {
        while (game.status == CompetitionGameStatus.InProgress) {
            now = System.currentTimeMillis()
            delay(500)
        }
    }
    val start = remember(game.createdAt) { parseTime(game.createdAt) }
    val stop = if (game.status == CompetitionGameStatus.InProgress) now else remember(game.endedAt) { parseTime(game.endedAt) }
    if (start == null || stop == null) return null
    val elapsed = ((stop - start).coerceAtLeast(0L)) / 1000
    return if (elapsed >= 3600) {
        String.format(Locale.ROOT, "%d:%02d:%02d", elapsed / 3600, elapsed / 60 % 60, elapsed % 60)
    } else {
        String.format(Locale.ROOT, "%02d:%02d", elapsed / 60, elapsed % 60)
    }
}

@Composable
private fun GameRefreshButton(refreshing: Boolean, refresh: () -> Unit) {
    val rotation = if (refreshing) {
        val angle by rememberInfiniteTransition(label = "Game refresh").animateFloat(
            initialValue = 0f,
            targetValue = 360f,
            animationSpec = infiniteRepeatable(tween(durationMillis = 850, easing = LinearEasing)),
            label = "Refresh icon rotation",
        )
        angle
    } else 0f
    IconButton(onClick = refresh, enabled = !refreshing) {
        Icon(
            painter = painterResource(R.drawable.ic_refresh_game),
            contentDescription = if (refreshing) "Refreshing game" else "Refresh game",
            modifier = Modifier.size(20.dp).rotate(rotation),
        )
    }
}

@Composable
private fun ScorePanel(
    state: CompetitionScreenState,
    loadAvatar: suspend (String) -> Bitmap?,
    summary: CompetitionSummary,
    game: CompetitionGame,
    score: CompetitionScore,
    sideIndex: Int,
    canScore: Boolean,
    animateWinner: Boolean,
    onCelebrated: () -> Unit,
    modifier: Modifier,
) {
    val palette = LocalUchivaPalette.current
    val haptic = LocalHapticFeedback.current
    val player = summary.scoringPlayer(score.playerId)
    val server = game.nextServerId?.takeIf { summary.isOpen }
    val isServing = server == player.id
    val pointStatus = when {
        canScore && state.savingPoint && state.pendingPoint?.playerId == player.id -> "Saving…"
        state.canCorrect(game) && state.lastPointPlayer(game) == player.id -> "Saved"
        else -> null
    }
    val won = game.status == CompetitionGameStatus.Finished && game.winnerId == player.id
    val tint = palette.playerTints[if (sideIndex == 0) 0 else 1]
    val accent = if (sideIndex == 0) palette.chartFirst else palette.chartSecond
    val canTapCard = canScore && !state.busy && !state.canRetryPoint && state.pendingCorrection == null

    val cardModifier = modifier
        .clip(RoundedCornerShape(18.dp))
        .championshipSweep(
            active = won,
            animate = animateWinner,
            onCelebrated = onCelebrated,
            primaryColor = palette.action,
            roseColor = palette.rose,
        )
        .then(
            if (canScore) {
                Modifier.clickable(
                    enabled = canTapCard,
                    role = Role.Button,
                    onClickLabel = "Add one point for ${player.displayName}",
                ) {
                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                    state.awardCompetitionPoint(score.playerId)
                }
            } else Modifier,
        )

    Card(
        modifier = cardModifier,
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = tint),
        border = BorderStroke(
            if (isServing || won) 1.5.dp else 1.dp,
            if (isServing || won) palette.action else palette.border,
        ),
    ) {
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            PlayerAvatar(
                loadAvatar = loadAvatar,
                player = player,
                size = 42.dp,
                containerColor = if (palette.isDark) accent.copy(alpha = 0.22f) else Color.White,
                contentColor = accent,
            )
            Text(
                player.displayName,
                fontFamily = PlusJakartaSansFamily,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                style = MaterialTheme.typography.titleMedium.copy(lineBreak = LineBreak.Heading),
            )
            if (player.isGuest) {
                Text(
                    "Guest",
                    style = MaterialTheme.typography.labelSmall,
                    color = palette.mutedText,
                )
            }
            Box(Modifier.sizeIn(minHeight = 18.dp), contentAlignment = Alignment.Center) {
                when {
                    won -> Text(
                        "Winner",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = palette.action,
                    )
                    isServing -> Row(
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.clearAndSetSemantics {
                            contentDescription = "${player.displayName} serves next"
                        },
                    ) {
                        Box(Modifier.size(6.dp).background(palette.action, CircleShape))
                        Text(
                            "Serves next",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = palette.action,
                        )
                    }
                }
            }
            AnimatedContent(
                targetState = score.points,
                transitionSpec = {
                    (fadeIn(tween(150)) + scaleIn(initialScale = 0.9f, animationSpec = tween(180)))
                        .togetherWith(fadeOut(tween(110)))
                },
                label = "Score transition",
            ) { points ->
                Text(
                    points.toString(),
                    fontFamily = BarlowCondensedFamily,
                    fontSize = 72.sp,
                    lineHeight = 74.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.text,
                    style = MaterialTheme.typography.displayLarge.copy(fontFeatureSettings = "tnum"),
                    modifier = if (won) Modifier.semantics {
                        contentDescription = "Winner, $points points"
                    } else Modifier,
                )
            }
            if (canScore) {
                Surface(
                    color = accent.copy(alpha = if (palette.isDark) 0.22f else 0.12f),
                    contentColor = accent,
                    shape = CircleShape,
                ) {
                    Text(
                        pointStatus ?: "+1 point",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier
                            .padding(horizontal = 14.dp, vertical = 5.dp)
                            .clearAndSetSemantics {
                                liveRegion = LiveRegionMode.Polite
                                if (pointStatus != null) contentDescription = "${player.displayName}: $pointStatus"
                            },
                    )
                }
            } else if (pointStatus != null) {
                Text(
                    pointStatus,
                    style = MaterialTheme.typography.labelSmall,
                    color = palette.mutedText,
                    modifier = Modifier.clearAndSetSemantics {
                        liveRegion = LiveRegionMode.Polite
                        contentDescription = "${player.displayName}: $pointStatus"
                    },
                )
            }
        }
    }
}

/**
 * Championship Shimmer & Rim Sweep: a luminous perimeter sweep + soft diagonal card sheen
 * when a game finishes, settling into a clean steady highlight (and skipping motion if disabled).
 */
@Composable
private fun Modifier.championshipSweep(
    active: Boolean,
    animate: Boolean,
    onCelebrated: () -> Unit,
    primaryColor: Color,
    roseColor: Color,
): Modifier {
    if (!active) return this
    val context = LocalContext.current
    val progress = remember { Animatable(if (animate) 0f else 1f) }
    LaunchedEffect(animate) {
        val scale = Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
        if (animate && scale > 0f) {
            progress.snapTo(0f)
            progress.animateTo(1f, tween(durationMillis = 1_150, easing = FastOutSlowInEasing))
        } else {
            progress.snapTo(1f)
        }
        if (animate) onCelebrated()
    }
    val p = progress.value
    val popScale = if (p < 0.28f) 1f + 0.03f * (p / 0.28f) else if (p < 0.56f) 1.03f - 0.03f * ((p - 0.28f) / 0.28f) else 1f
    return this
        .graphicsLayer {
            scaleX = popScale
            scaleY = popScale
        }
        .drawWithContent {
            drawContent()
            if (p < 1f) {
                val fade = if (p < 0.78f) 1f else (1f - p) / 0.22f
                val sheenX = size.width * (-0.4f + 1.8f * p)
                drawRect(
                    brush = Brush.linearGradient(
                        colors = listOf(
                            Color.Transparent,
                            Color.White.copy(alpha = 0.20f * fade),
                            roseColor.copy(alpha = 0.16f * fade),
                            Color.Transparent,
                        ),
                        start = Offset(sheenX - size.width * 0.35f, 0f),
                        end = Offset(sheenX + size.width * 0.35f, size.height),
                    ),
                )
                val corner = CornerRadius(18.dp.toPx(), 18.dp.toPx())
                rotate(degrees = p * 360f) {
                    drawRoundRect(
                        brush = Brush.sweepGradient(
                            0f to Color.Transparent,
                            0.55f to Color.Transparent,
                            0.78f to primaryColor.copy(alpha = 0.85f * fade),
                            0.92f to Color.White.copy(alpha = 0.95f * fade),
                            1f to Color.Transparent,
                        ),
                        cornerRadius = corner,
                        style = Stroke(width = 3.dp.toPx()),
                    )
                }
            }
        }
}

private fun parseTime(value: String?): Long? =
    value?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

@Composable
private fun KeepScreenOnEffect(enabled: Boolean) {
    val context = LocalContext.current
    DisposableEffect(context, enabled) {
        val window = context.findActivity()?.window
        if (enabled) window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose {
            if (enabled) window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }
}

@Composable
private fun HoldToUnlockPill(onUnlock: () -> Unit) {
    val palette = LocalUchivaPalette.current
    val scope = rememberCoroutineScope()
    var progress by remember { mutableFloatStateOf(0f) }

    Surface(
        shape = CircleShape,
        color = palette.card,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.5f)),
        modifier = Modifier
            .height(42.dp)
            .clip(CircleShape)
            .semantics { contentDescription = "Hold 2 seconds to unlock courtside screen" }
            .pointerInput(onUnlock) {
                detectTapGestures(
                    onPress = {
                        val job = scope.launch {
                            val steps = 40
                            for (step in 1..steps) {
                                delay(50L)
                                progress = step.toFloat() / steps.toFloat()
                            }
                            progress = 0f
                            onUnlock()
                        }
                        tryAwaitRelease()
                        if (job.isActive) {
                            job.cancel()
                            progress = 0f
                        }
                    },
                )
            },
    ) {
        Box(contentAlignment = Alignment.Center) {
            if (progress > 0f) {
                Box(
                    Modifier
                        .matchParentSize()
                        .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.22f * progress)),
                )
            }
            Text(
                if (progress > 0f) "Keep holding…" else "Hold 2s to unlock",
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.SemiBold,
                color = palette.text,
                modifier = Modifier.padding(horizontal = 16.dp),
            )
        }
    }
}

@Composable
private fun CourtsideScoreboardView(
    state: CompetitionScreenState,
    summary: CompetitionSummary,
    game: CompetitionGame,
    displayedScores: List<CompetitionScore>,
    live: Boolean,
    canScore: Boolean,
    loadAvatar: suspend (String) -> Bitmap?,
    pendingCorrection: CorrectionAction?,
    locked: Boolean,
    onLockChange: (Boolean) -> Unit,
    onSwapSides: () -> Unit,
    onExitCourtsideView: () -> Unit,
    onBack: () -> Unit,
) {
    val palette = LocalUchivaPalette.current
    val haptic = LocalHapticFeedback.current
    val endedRemotely = !live && (game.status == CompetitionGameStatus.Abandoned || !summary.isOpen)

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val isWide = maxWidth >= 600.dp
        val totalPoints = game.scores.sumOf { it.points }
        val isDeuce = game.scores.size == 2 && game.scores.all { it.points >= game.target - 1 }
        val servesLeft = if (isDeuce) 1 else (2 - (totalPoints % 2))
        val undoTarget = state.correctionTarget(game, CorrectionDirection.Undo)
        val redoTarget = state.correctionTarget(game, CorrectionDirection.Redo)

        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(palette.canvas)
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    if (!locked) {
                        OutlinedButton(
                            onClick = onExitCourtsideView,
                            shape = CircleShape,
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                        ) { Text("‹ Standard", style = MaterialTheme.typography.labelLarge) }
                    }
                    ScoreboardStatusPill(game, summary, live)
                    if (isWide) {
                        Text(
                            "${summary.name} · To ${game.target}",
                            style = MaterialTheme.typography.bodySmall,
                            color = palette.mutedText,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                if (locked) {
                    if (endedRemotely) {
                        Button(
                            onClick = {
                                onLockChange(false)
                                onBack()
                            },
                            shape = CircleShape,
                        ) { Text("Unlock") }
                    } else {
                        HoldToUnlockPill(onUnlock = { onLockChange(false) })
                    }
                } else {
                    Button(
                        onClick = { onLockChange(true) },
                        shape = CircleShape,
                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                    ) { Text("Lock screen", style = MaterialTheme.typography.labelLarge) }
                }
            }

            if (game.switchHands) {
                Surface(
                    color = palette.liveBg,
                    contentColor = palette.liveFg,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
                ) {
                    Text(
                        "⇄ Switch hands",
                        Modifier.padding(10.dp),
                        fontWeight = FontWeight.Bold,
                        textAlign = TextAlign.Center,
                    )
                }
            }

            BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
                val sideBySide = maxWidth > maxHeight
                val compactHeight = maxHeight < 280.dp
                val isTablet = minOf(maxWidth, maxHeight) >= 500.dp
                val scoreFontSize = when {
                    compactHeight -> 68.sp
                    isTablet && sideBySide -> 176.sp
                    isTablet -> 136.sp
                    sideBySide -> 92.sp
                    else -> 88.sp
                }
                val tileContent: @Composable (CompetitionScore, Int, Modifier) -> Unit = { score, index, tileModifier ->
                    val originalIndex = game.scores.indexOfFirst { it.playerId == score.playerId }.takeIf { it >= 0 } ?: index
                    val player = summary.scoringPlayer(score.playerId)
                    val serving = live && game.nextServerId == score.playerId
                    val winner = game.winnerId == score.playerId
                    val accent = if (originalIndex == 0) palette.chartFirst else palette.chartSecond
                    val canTap = canScore && !state.busy && !state.canRetryPoint && pendingCorrection == null
                    Card(
                        modifier = tileModifier
                            .clip(RoundedCornerShape(22.dp))
                            .clickable(enabled = canTap, role = Role.Button) {
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                state.awardCompetitionPoint(score.playerId)
                            },
                        shape = RoundedCornerShape(22.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = palette.playerTints[originalIndex % palette.playerTints.size],
                        ),
                        border = BorderStroke(
                            if (serving || winner) 3.dp else 1.dp,
                            if (serving || winner) accent else palette.border,
                        ),
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(horizontal = 16.dp, vertical = if (compactHeight) 8.dp else 16.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(if (compactHeight) 4.dp else 10.dp, Alignment.CenterVertically),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                PlayerAvatar(
                                    loadAvatar,
                                    player,
                                    size = if (compactHeight) 28.dp else if (isTablet) 38.dp else 34.dp,
                                    containerColor = palette.card,
                                    contentColor = accent,
                                )
                                Text(
                                    player.displayName,
                                    style = if (compactHeight) MaterialTheme.typography.titleMedium else if (isTablet) MaterialTheme.typography.headlineSmall else MaterialTheme.typography.titleLarge,
                                    fontWeight = FontWeight.Bold,
                                    color = palette.text,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                if (player.isGuest) {
                                    Surface(
                                        shape = CircleShape,
                                        color = palette.card.copy(alpha = 0.7f),
                                        border = BorderStroke(1.dp, palette.border),
                                    ) {
                                        Text(
                                            "Guest",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = palette.mutedText,
                                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                                        )
                                    }
                                }
                            }
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                modifier = Modifier.height(22.dp),
                            ) {
                                if (serving) {
                                    Box(
                                        Modifier
                                            .size(7.dp)
                                            .clip(CircleShape)
                                            .background(accent),
                                    )
                                    Box(
                                        Modifier
                                            .size(7.dp)
                                            .clip(CircleShape)
                                            .background(accent.copy(alpha = if (servesLeft >= 2) 1f else 0.24f)),
                                    )
                                    Text(
                                        "Serves next",
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.Bold,
                                        color = accent,
                                    )
                                } else if (winner) {
                                    Text(
                                        "★ Winner",
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.Bold,
                                        color = accent,
                                    )
                                }
                            }
                            Text(
                                score.points.toString(),
                                fontFamily = BarlowCondensedFamily,
                                fontSize = scoreFontSize,
                                fontWeight = FontWeight.Bold,
                                color = palette.text,
                                style = MaterialTheme.typography.displayLarge.copy(fontFeatureSettings = "tnum"),
                            )
                            if (canScore) {
                                Surface(
                                    color = accent,
                                    contentColor = Color.White,
                                    shape = CircleShape,
                                ) {
                                    Text(
                                        "+1 point",
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(
                                            horizontal = 20.dp,
                                            vertical = if (compactHeight) 5.dp else 8.dp,
                                        ),
                                    )
                                }
                            } else {
                                Spacer(Modifier.height(8.dp))
                            }
                        }
                    }
                }

                if (sideBySide) {
                    Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        displayedScores.forEachIndexed { index, score ->
                            tileContent(score, index, Modifier.weight(1f).fillMaxHeight())
                        }
                    }
                } else {
                    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        displayedScores.forEachIndexed { index, score ->
                            tileContent(score, index, Modifier.fillMaxWidth().weight(1f))
                        }
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = CircleShape,
                    color = palette.card,
                    border = BorderStroke(1.dp, palette.border),
                    tonalElevation = 2.dp,
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        TextButton(
                            onClick = onSwapSides,
                            shape = CircleShape,
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                        ) { Text("⇄ Swap", maxLines = 1, color = palette.text, fontWeight = FontWeight.SemiBold) }

                        Box(Modifier.width(1.dp).height(20.dp).background(palette.border))

                        val undoEnabled = undoTarget != null && !state.busy && !state.canRetryPoint && pendingCorrection == null
                        TextButton(
                            onClick = { state.correctCompetitionGame(game, CorrectionDirection.Undo) },
                            enabled = undoEnabled,
                            shape = CircleShape,
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                        ) {
                            Text(
                                "↶ Undo",
                                maxLines = 1,
                                fontWeight = FontWeight.SemiBold,
                                color = if (undoEnabled) palette.text else palette.mutedText.copy(alpha = 0.45f),
                            )
                        }

                        Box(Modifier.width(1.dp).height(20.dp).background(palette.border))

                        val redoEnabled = redoTarget != null && !state.busy && !state.canRetryPoint && pendingCorrection == null
                        TextButton(
                            onClick = { state.correctCompetitionGame(game, CorrectionDirection.Redo) },
                            enabled = redoEnabled,
                            shape = CircleShape,
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                        ) {
                            Text(
                                "↷ Redo",
                                maxLines = 1,
                                fontWeight = FontWeight.SemiBold,
                                color = if (redoEnabled) palette.text else palette.mutedText.copy(alpha = 0.45f),
                            )
                        }

                        if (game.status == CompetitionGameStatus.Finished) {
                            if (state.canRematch(game)) {
                                Box(Modifier.width(1.dp).height(20.dp).background(palette.border))
                                Button(
                                    onClick = state::rematchCompetitionGame,
                                    enabled = !state.busy && pendingCorrection == null,
                                    shape = CircleShape,
                                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                                    modifier = Modifier.padding(start = 4.dp),
                                ) { Text("Rematch", maxLines = 1) }
                            }
                            if (state.canFinish(game)) {
                                TextButton(
                                    onClick = {
                                        onLockChange(false)
                                        state.finishGame(game)
                                    },
                                    enabled = !state.busy && pendingCorrection == null,
                                    shape = CircleShape,
                                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                                ) { Text("Finish", maxLines = 1, color = palette.text, fontWeight = FontWeight.SemiBold) }
                            }
                        }
                    }
                }
                if (isWide && live && undoTarget != null) {
                    Text(
                        "Last: ${undoTarget.label}",
                        style = MaterialTheme.typography.bodySmall,
                        color = palette.mutedText,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}
