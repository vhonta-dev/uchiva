package dev.vhonta.uchiva.mobile.ui.competitions

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGame
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionGameStatus
import dev.vhonta.uchiva.mobile.data.competitions.CompetitionSummary
import dev.vhonta.uchiva.mobile.data.competitions.RallyHistory
import dev.vhonta.uchiva.mobile.ui.stats.RallyProgression
import dev.vhonta.uchiva.mobile.ui.stats.RallyScore
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay

@Composable
internal fun ScoreboardHistory(
    state: CompetitionScreenState,
    competition: CompetitionSummary,
    game: CompetitionGame,
    viewerId: String,
) = key(viewerId, competition.id, game.id, game.historyVersion) {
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
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text("Game history", Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium)
        val rallies = history?.rallies
        val status = Modifier.semantics { liveRegion = LiveRegionMode.Polite }
        when {
            failed || version == null -> {
                Text("Game history unavailable.", status)
                TextButton(onClick = {
                    if (version == null) state.refreshCompetition() else retry++
                }) { Text("Retry history") }
            }
            rallies == null -> Text("Loading game history…", status)
            rallies.isEmpty() -> Text("No points recorded yet.")
            else -> {
                val first = game.scores.getOrNull(0)?.playerId
                val second = game.scores.getOrNull(1)?.playerId
                if (game.status == CompetitionGameStatus.Finished && first != null && second != null) {
                    RallyProgression(
                        rallies.map { RallyScore(it.scores.getValue(first).toInt(), it.scores.getValue(second).toInt()) },
                        competition.scoringPlayer(first).displayName,
                        competition.scoringPlayer(second).displayName,
                    )
                }
                LazyColumn(
                    Modifier.fillMaxWidth().heightIn(max = 360.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    itemsIndexed(rallies) { index, rally ->
                        val player = competition.scoringPlayer(rally.playerId)
                        val score = game.scores.joinToString("–") { rally.scores.getValue(it.playerId).toString() }
                        FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text("${index + 1}. ${player.displayName} scored", style = MaterialTheme.typography.bodyMedium)
                            Text(score, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            }
        }
    }
}
