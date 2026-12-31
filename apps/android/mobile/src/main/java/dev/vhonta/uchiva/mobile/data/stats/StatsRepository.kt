package dev.vhonta.uchiva.mobile.data.stats

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal class StatsRepository {
    suspend fun summary(token: String) =
        withContext(Dispatchers.IO) { StatsApiClient(token).summary() }

    suspend fun opponents(token: String) =
        withContext(Dispatchers.IO) { StatsApiClient(token).opponents() }

    suspend fun headToHead(token: String, opponent: String, zone: String) =
        withContext(Dispatchers.IO) { StatsApiClient(token).headToHead(opponent, zone) }

    suspend fun olderGames(token: String, opponent: String, before: String) =
        withContext(Dispatchers.IO) { StatsApiClient(token).olderGames(opponent, before) }
}

internal data class StatsOpponent(val id: String, val name: String)
internal data class ProfileStreak(val won: Boolean, val count: Int)
internal data class ProfileStatsSummary(
    val wins: Int,
    val losses: Int,
    val totalGames: Int,
    val winRate: Double?,
    val currentStreak: ProfileStreak?,
    val recentForm: List<Boolean>,
)
internal data class PlayerRecord(val wins: Int, val points: Int, val pointShare: Double?, val longestStreak: Int)
internal data class WinStreak(val viewerWon: Boolean, val length: Int)
internal data class StatsRally(val index: Int, val viewerScore: Int, val opponentScore: Int, val at: String)

internal data class StatsGame(
    val id: String,
    val competitionId: String,
    val createdAt: String,
    val viewerWon: Boolean,
    val viewerScore: Int,
    val opponentScore: Int,
    val leadChanges: Int,
    val viewerBiggestLead: Int,
    val opponentBiggestLead: Int,
    val turningPoint: Int?,
    val rallies: List<StatsRally>,
)

internal data class StatsGamePage(val games: List<StatsGame>, val nextCursor: String?)
internal data class StatsTrend(val period: String, val games: Int, val viewerWins: Int, val opponentWins: Int, val viewerPoints: Int, val opponentPoints: Int)

internal data class PairStats(
    val timeZone: String,
    val games: Int,
    val excludedGames: Int,
    val viewer: PlayerRecord,
    val opponent: PlayerRecord,
    val currentStreak: WinStreak?,
    val form: List<Boolean>,
    val firstPage: StatsGamePage,
    val weeks: List<StatsTrend> = emptyList(),
    val months: List<StatsTrend> = emptyList(),
)
