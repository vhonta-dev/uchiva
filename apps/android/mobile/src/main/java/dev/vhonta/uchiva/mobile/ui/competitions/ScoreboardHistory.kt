package dev.vhonta.uchiva.mobile.ui.competitions

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGame
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGameStatus
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionSummary
import dev.vhonta.uchiva.mobile.data.competitions.RallyHistory
import dev.vhonta.uchiva.mobile.ui.stats.RallyProgression
import dev.vhonta.uchiva.mobile.ui.stats.RallyScore
import dev.vhonta.uchiva.mobile.ui.theme.LocalUchivaPalette
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay

@Composable
internal fun ScoreboardHistory(
    state: CompetitionScreenState,
    competition: CompetitionSummary,
    game: CompetitionGame,
    viewerId: String,
) = key(viewerId, competition.id, game.id, game.historyVersion) {
    val palette = LocalUchivaPalette.current
    val version = game.historyVersion
    var history by remember { mutableStateOf<RallyHistory?>(null) }
    var failed by remember { mutableStateOf(false) }
    var retry by remember { mutableIntStateOf(0) }
    LaunchedEffect(state.foreground, retry) {
        if (!state.foreground || version == null || history != null) return@LaunchedEffect
        failed = false
        try {
            repeat(3) { attempt ->
                val saved = state.gameHistory(competition.id, game.id)
                check(saved.gameId == game.id)
                if (saved.version == version) {
                    history = saved
                    return@LaunchedEffect
                }
                if (saved.version > version) state.refreshCompetition()
                if (attempt < 2) delay(250L shl attempt)
            }
            failed = true
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            failed = true
        }
    }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        val rallies = history?.rallies
        val status = Modifier.semantics { liveRegion = LiveRegionMode.Polite }
        when {
            failed || version == null -> {
                Text(stringResource(R.string.history_unavailable), status, color = palette.mutedText)
                TextButton(onClick = {
                    if (version == null) state.refreshCompetition() else retry++
                }) { Text(stringResource(R.string.history_retry)) }
            }
            rallies == null -> Text(stringResource(R.string.history_loading), status, color = palette.mutedText)
            rallies.isEmpty() -> Text(stringResource(R.string.history_empty), color = palette.mutedText)
            else -> {
                val first = game.scores.getOrNull(0)?.playerId
                val second = game.scores.getOrNull(1)?.playerId
                val fallbackPlayerName = stringResource(R.string.role_player)
                if (game.status == CompetitionGameStatus.Finished && first != null && second != null) {
                    RallyProgression(
                        rallies.map { RallyScore(it.scores.getValue(first).toInt(), it.scores.getValue(second).toInt()) },
                        competition.scoringPlayer(first, fallbackPlayerName).displayName,
                        competition.scoringPlayer(second, fallbackPlayerName).displayName,
                    )
                    HorizontalDivider(color = palette.border, modifier = Modifier.padding(vertical = 4.dp))
                }
                rallies.forEachIndexed { index, rally ->
                    val player = competition.scoringPlayer(rally.playerId, fallbackPlayerName)
                    val score = game.scores.joinToString(" – ") { rally.scores.getValue(it.playerId).toString() }
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 2.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            stringResource(R.string.history_rally_scored, index + 1, player.displayName),
                            style = MaterialTheme.typography.bodyMedium,
                            color = palette.text,
                        )
                        Text(
                            score,
                            style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = "tnum"),
                            fontWeight = FontWeight.SemiBold,
                            color = palette.mutedText,
                        )
                    }
                }
            }
        }
    }
}
