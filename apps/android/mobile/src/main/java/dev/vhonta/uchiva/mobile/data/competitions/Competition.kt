package dev.vhonta.uchiva.mobile.data.competitions

import dev.vhonta.uchiva.mobile.data.players.Player
import dev.vhonta.uchiva.shared.scoreboard.GameRules
import dev.vhonta.uchiva.shared.scoreboard.ScoringMode

internal data class CompetitionSummary(
    val id: String,
    val name: String,
    val organizer: Player?,
    val roster: List<Player>,
    val createdAt: String,
    val isOpen: Boolean,
    val firstServeStrategy: FirstServeStrategy = FirstServeStrategy.Alternate,
)

internal data class Competition(
    val summary: CompetitionSummary,
    val games: List<CompetitionGame>,
    val revision: Long,
)

internal enum class FirstServeStrategy(val wireValue: String, val label: String, val description: String) {
    Alternate("alternate", "Alternate", "Draw randomly the first time a pair plays, then alternate."),
    PreviousWinner("previous-winner", "Previous winner", "Draw randomly until the pair has a winner, then use their last winner."),
    RandomEachGame("random-each-game", "Random each game", "Draw randomly before every game."),
}

internal data class CompetitionScore(val playerId: String, val points: Long)

internal enum class CompetitionGameStatus(val wireValue: String) {
    InProgress("in_progress"),
    Finished("finished"),
    Abandoned("abandoned"),
}

internal data class CompetitionGame(
    val id: String,
    val creatorId: String,
    val target: Int,
    val status: CompetitionGameStatus,
    val tied: Boolean,
    val winnerId: String?,
    val scores: List<CompetitionScore>,
    val createdAt: String,
    val endedAt: String?,
    val rematchOfId: String?,
    val createdRevision: Long?,
    val historyVersion: Long?,
    val history: GameHistory?,
    val dismissalRevision: Long? = null,
    val savedSwitchHands: Boolean? = null,
    val firstServerId: String? = null,
    val scoringMode: ScoringMode = ScoringMode.Single,
    val modeVersion: Long? = null,
    val competitionRevision: Long? = null,
) {
    val nextServerId: String?
        get() {
            if (status != CompetitionGameStatus.InProgress || scores.size != 2) return null
            val starter = scores.find { it.playerId == firstServerId } ?: return null
            val other = scores.first { it.playerId != starter.playerId }
            return when (GameRules.nextServerIsFirst(scores[0].points, scores[1].points, target)) {
                true -> starter.playerId
                false -> other.playerId
                null -> null
            }
        }

    // Older backends omit the saved flag. Fall back to the shared rule for the saved score.
    val switchHands: Boolean
        get() = status == CompetitionGameStatus.InProgress && (savedSwitchHands ?: (scores.size == 2 &&
            GameRules.switchHands(scores[0].points, scores[1].points, target)))
}

internal fun Competition.canFinish(game: CompetitionGame, viewerId: String?) =
    game.creatorId == viewerId && game.status == CompetitionGameStatus.Finished &&
        game.winnerId != null && game.historyVersion != null && game.dismissalRevision == null &&
        games.none { it.rematchOfId == game.id }

internal data class CompetitionGameSetup(
    val firstPlayerId: String, val secondPlayerId: String, val target: Int, val scoringMode: ScoringMode = ScoringMode.Single,
)

internal data class ScoringModeAction(val mode: ScoringMode, val modeVersion: Long, val actionId: String)

internal data class RallyHistory(val gameId: String, val version: Long, val rallies: List<Rally>)

internal data class Rally(val playerId: String, val scores: Map<String, Long>)

internal data class PointAction(
    val playerId: String, val actionId: String, val modeVersion: Long? = null, val expectedSequence: Long? = null,
)

internal enum class CorrectionDirection(val endpoint: String, val label: String) {
    Undo("undo", "Undo"),
    Redo("redo", "Redo"),
}

internal enum class CorrectionKind(val wireValue: String) {
    AwardPoint("award_point"),
    Abandon("abandon");

    companion object {
        fun read(value: String?): CorrectionKind? =
            entries.firstOrNull { it.wireValue == value }
    }
}

internal data class CorrectionTarget(
    val targetId: String,
    val label: String,
    val kind: CorrectionKind? = null,
    val playerName: String? = null,
)

internal data class GameHistory(
    val version: Long,
    val undo: CorrectionTarget?,
    val redo: CorrectionTarget?,
) {
    fun target(direction: CorrectionDirection) = when (direction) {
        CorrectionDirection.Undo -> undo
        CorrectionDirection.Redo -> redo
    }
}

internal data class CorrectionAction(
    val direction: CorrectionDirection,
    val actionId: String,
    val expectedSequence: Long,
    val target: CorrectionTarget,
    val modeVersion: Long? = null,
)

internal data class RematchAction(val id: String, val version: Long)
