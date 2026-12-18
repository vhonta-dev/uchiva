package dev.vhonta.uchiva.mobile.ui.competitions

import android.graphics.Bitmap
import android.provider.Settings
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedIconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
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
import dev.vhonta.uchiva.mobile.data.competitions.CorrectionDirection
import dev.vhonta.uchiva.mobile.data.players.Player
import dev.vhonta.uchiva.mobile.ui.players.PlayerAvatar
import dev.vhonta.uchiva.mobile.ui.theme.StatusBadge
import dev.vhonta.uchiva.mobile.ui.theme.badge
import dev.vhonta.uchiva.shared.theme.UchivaTokens
import dev.vhonta.uchiva.shared.scoreboard.ScoringMode
import kotlinx.coroutines.delay
import java.time.Instant
import java.util.Locale
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

@Composable
internal fun CompetitionScoreboard(
    state: CompetitionScreenState,
    profile: Player,
    loadAvatar: suspend (String) -> Bitmap?,
    fromStats: Boolean,
    onBack: () -> Unit,
) {
    val summary = state.competition?.summary ?: return
    TextButton(onClick = onBack, enabled = !state.busy) { Text(if (fromStats) "Back to stats" else "Back to competition") }
    val game = state.competitionGame
    if (game == null) {
        Text("This game could not be found in the competition.")
        return
    }
    val gameOrganizer = game.creatorId == profile.id
    val competitionOrganizer = summary.organizer?.id == profile.id
    val live = summary.isOpen && game.status == CompetitionGameStatus.InProgress
    val canScore = gameOrganizer && live && game.scoringMode == ScoringMode.Single
    val canAbandon = live && (competitionOrganizer || game.scores.any { it.playerId == profile.id })
    val pendingCorrection = state.pendingCorrection?.takeIf { state.canCorrect(game) }
    var confirmAbandon by rememberSaveable(game.id) { mutableStateOf(false) }
    var sawLive by rememberSaveable(game.id) {
        mutableStateOf(game.status == CompetitionGameStatus.InProgress)
    }
    var celebrated by rememberSaveable(game.id) { mutableStateOf(false) }
    var previousScorerId by rememberSaveable(game.id) { mutableStateOf(game.creatorId) }
    var scorerNotice by rememberSaveable(game.id) { mutableStateOf<String?>(null) }
    LaunchedEffect(game.id, game.creatorId) {
        // Another participant took over scoring from this viewer.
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

    Text("First to ${game.target} · Win by 2", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        FlowRow(
            Modifier.weight(1f),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
            itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            GameClock(game)
            if (live) StatusBadge(game.status.badge)
            if (game.status != CompetitionGameStatus.InProgress) {
                val label = if (game.status == CompetitionGameStatus.Finished) {
                    "${summary.scoringPlayer(requireNotNull(game.winnerId)).displayName} wins"
                } else game.status.badge.label
                val scoreDescription = game.scores.joinToString(" to ") { it.points.toString() }
                StatusBadge(game.status.badge, Modifier.semantics {
                    liveRegion = LiveRegionMode.Polite
                    contentDescription = "$label. Score $scoreDescription."
                }, label = label)
            }
        }
        GameRefreshButton(state.refreshingCompetition, state::refreshCompetition)
    }
    val largeText = LocalDensity.current.fontScale >= 1.4f
    if (largeText) {
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            game.scores.forEach { score ->
                ScorePanel(state, loadAvatar, summary, game, score, canScore, sawLive && !celebrated, { celebrated = true }, Modifier.fillMaxWidth())
            }
        }
    } else {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            game.scores.forEach { score ->
                ScorePanel(state, loadAvatar, summary, game, score, canScore, sawLive && !celebrated, { celebrated = true }, Modifier.weight(1f))
            }
        }
    }
    if ((gameOrganizer || game.history != null) && (game.historyVersion != null || game.history != null)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (direction in CorrectionDirection.entries) {
                val target = state.correctionTarget(game, direction)
                OutlinedButton(
                    onClick = { state.correctCompetitionGame(game, direction) },
                    enabled = target != null && !state.busy && !state.canRetryPoint && pendingCorrection == null,
                    modifier = Modifier.weight(1f),
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(direction.label, style = MaterialTheme.typography.labelLarge)
                        Text(
                            target?.label.orEmpty(),
                            style = MaterialTheme.typography.labelSmall,
                            minLines = 2,
                            maxLines = 2,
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
            color = Color(UchivaTokens.live),
            contentColor = Color(UchivaTokens.liveText),
            shape = MaterialTheme.shapes.small,
            modifier = Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
        ) {
            Text("Switch hands", Modifier.padding(12.dp), fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
        }
    }
    scorerNotice?.let { notice ->
        Text(notice, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, fontWeight = FontWeight.Bold)
    }
    if (game.tied) Text("Tied")
    if (state.savingCorrection) Text("Saving correction…")
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        if (live && (gameOrganizer || game.modeVersion != null)) {
            Text(game.scoringMode.label)
            if (gameOrganizer) {
                OutlinedButton(onClick = { state.changeScoringMode(game) }, enabled = !state.busy) {
                    Text(if (game.scoringMode == ScoringMode.TwoWatch) "Switch to one scorer" else "Enable two-watch scoring")
                }
                if (state.scoringModeNotice == (game.id to game.modeVersion)) {
                    Text("Check any pending rally with the other player before scoring.")
                }
            }
        }
        if (state.canTakeOver(game)) {
            Text("${summary.scoringPlayer(game.creatorId).displayName} is scoring this game.")
            OutlinedButton(onClick = { state.takeOverScoring(game) }, enabled = !state.busy) { Text("Take over scoring") }
        }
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
        if (canAbandon) {
            TextButton(
                onClick = { confirmAbandon = true },
                enabled = !state.busy && pendingCorrection == null,
                colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
            ) { Text("Abandon game") }
        }
        if (state.canRematch(game)) {
            Button(onClick = state::rematchCompetitionGame, enabled = !state.busy && pendingCorrection == null) {
                Text("Rematch")
            }
        }
        if (game.status == CompetitionGameStatus.Finished) {
            if (state.canFinish(game)) {
                Button(onClick = { state.finishGame(game) }, enabled = !state.busy && pendingCorrection == null) {
                    Text("Finish")
                }
            }
            OutlinedButton(onClick = onBack, enabled = !state.busy) {
                Text("Exit Game")
            }
        }
    }
    var showHistory by rememberSaveable(game.id) { mutableStateOf(!live) }
    TextButton(onClick = { showHistory = !showHistory }) {
        Text(if (showHistory) "Hide game history" else "Show game history")
    }
    if (showHistory) ScoreboardHistory(state, summary, game, profile.id)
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
    OutlinedIconButton(onClick = refresh, enabled = !refreshing) {
        Icon(
            painter = painterResource(R.drawable.ic_refresh_game),
            contentDescription = if (refreshing) "Refreshing game" else "Refresh game",
            modifier = Modifier.size(20.dp).rotate(rotation),
        )
    }
}

@Composable
private fun GameClock(game: CompetitionGame) {
    var now by remember(game.id) { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(game.id, game.status) {
        while (game.status == CompetitionGameStatus.InProgress) {
            now = System.currentTimeMillis()
            delay(250)
        }
    }
    val start = remember(game.createdAt) { parseTime(game.createdAt) }
    val stop = if (game.status == CompetitionGameStatus.InProgress) now else remember(game.endedAt) { parseTime(game.endedAt) }
    if (start == null || stop == null) {
        Text("Duration unavailable", style = MaterialTheme.typography.bodySmall)
        return
    }
    val elapsed = ((stop - start).coerceAtLeast(0L)) / 1000
    val time = String.format(Locale.ROOT, "%02d:%02d", elapsed / 60, elapsed % 60)
    SurfaceClock(time, game.status == CompetitionGameStatus.InProgress)
}

@Composable
private fun SurfaceClock(time: String, running: Boolean) {
    val state = if (running) "running" else "stopped"
    Surface(
        color = Color(UchivaTokens.secondary),
        contentColor = Color(UchivaTokens.text),
        shape = MaterialTheme.shapes.small,
        modifier = Modifier.semantics { contentDescription = "Elapsed game time, $state: $time" },
    ) {
        Text(time, Modifier.padding(horizontal = 12.dp, vertical = 4.dp), fontSize = 24.sp, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleLarge.copy(fontFeatureSettings = "tnum"))
    }
}

@Composable
private fun ScorePanel(
    state: CompetitionScreenState,
    loadAvatar: suspend (String) -> Bitmap?,
    summary: CompetitionSummary,
    game: CompetitionGame,
    score: CompetitionScore,
    canScore: Boolean,
    animateWinner: Boolean,
    onCelebrated: () -> Unit,
    modifier: Modifier,
) {
    val player = summary.scoringPlayer(score.playerId)
    val server = game.nextServerId?.takeIf { summary.isOpen }
    val pointStatus = when {
        canScore && state.savingPoint && state.pendingPoint?.playerId == player.id -> "Saving point…"
        state.canCorrect(game) && state.lastPointPlayer(game) == player.id -> "Point saved"
        else -> null
    }
    val won = game.status == CompetitionGameStatus.Finished && game.winnerId == player.id
    val tint = UchivaTokens.playerTints[if (game.scores.firstOrNull()?.playerId == player.id) 0 else 1]
    Card(
        modifier = modifier,
        colors = CardDefaults.cardColors(containerColor = Color(tint)),
        border = BorderStroke(
            1.dp,
            if (server == player.id || won) Color(UchivaTokens.action) else Color(UchivaTokens.border),
        ),
    ) {
        Column(
            Modifier.fillMaxWidth().padding(UchivaTokens.spaceMedium.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(UchivaTokens.spaceSmall.dp),
        ) {
            PlayerAvatar(loadAvatar, player, 44.dp)
            Text(
                player.displayName,
                fontSize = UchivaTokens.typePlayer.sp,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center,
                style = MaterialTheme.typography.titleLarge.copy(lineBreak = LineBreak.Heading),
            )
            if (server != null) {
                Text(
                    if (server == player.id) "Serves next" else "",
                    modifier = if (server == player.id) Modifier.clearAndSetSemantics {
                        contentDescription = "${player.displayName} serves next"
                    } else Modifier,
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary,
                    textAlign = TextAlign.Center,
                )
            }
            Box(Modifier.fillMaxWidth().sizeIn(minHeight = 86.dp), contentAlignment = Alignment.Center) {
                if (won) VictoryHalo(Modifier.matchParentSize(), animateWinner, onCelebrated)
                Text(
                    score.points.toString(), fontSize = UchivaTokens.typeScore.sp, fontWeight = FontWeight.Bold,
                    style = MaterialTheme.typography.displayLarge.copy(fontFeatureSettings = "tnum"),
                    modifier = if (won) Modifier.semantics { contentDescription = "Winner, ${score.points} points" } else Modifier,
                )
            }
            if (canScore || pointStatus != null) {
                Text(
                    pointStatus.orEmpty(),
                    modifier = Modifier.clearAndSetSemantics {
                        liveRegion = LiveRegionMode.Polite
                        if (pointStatus != null) contentDescription = "${player.displayName}: $pointStatus"
                    },
                    style = MaterialTheme.typography.labelMedium,
                    textAlign = TextAlign.Center,
                )
            }
            if (canScore) {
                Button(
                    onClick = { state.awardCompetitionPoint(score.playerId) },
                    enabled = !state.busy && !state.canRetryPoint && state.pendingCorrection == null,
                    modifier = Modifier.semantics { contentDescription = "Add one point for ${player.displayName}" },
                ) { Text("+1 point") }
            }
        }
    }
}

@Composable
private fun VictoryHalo(modifier: Modifier, animate: Boolean, onCelebrated: () -> Unit) {
    val context = LocalContext.current
    val progress = remember { Animatable(if (animate) 0f else 1f) }
    LaunchedEffect(animate) {
        val scale = Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
        if (animate && scale > 0f) {
            repeat(3) {
                progress.snapTo(0f)
                progress.animateTo(1f, tween(durationMillis = 950))
            }
        } else {
            progress.snapTo(1f)
        }
        if (animate) onCelebrated()
    }
    Canvas(modifier) {
        val spread = progress.value
        for (index in 0 until 10) {
            val angle = index * (2 * PI / 10)
            val distance = if (index % 2 == 0) 0.47f else 0.36f
            val offset = Offset(
                cos(angle).toFloat() * size.width * distance,
                sin(angle).toFloat() * size.height * distance,
            ) * spread
            drawCircle(
                color = Color(if (index % 2 == 0) UchivaTokens.action else UchivaTokens.rose),
                radius = (4f - spread * 1.6f).dp.toPx(),
                center = center + offset,
                alpha = if (spread < 0.12f) spread / 0.12f else 1f - 0.38f * spread,
            )
        }
    }
}

private fun parseTime(value: String?): Long? =
    value?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }
