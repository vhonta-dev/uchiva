package dev.vhonta.uchiva.mobile.data.stats

import android.net.Uri
import dev.vhonta.uchiva.mobile.data.network.apiRequest
import dev.vhonta.uchiva.mobile.data.network.objects
import org.json.JSONObject

internal fun parseProfileStatsSummary(data: JSONObject): ProfileStatsSummary {
    val streak = if (data.isNull("currentStreak")) null else data.optJSONObject("currentStreak")?.let {
        ProfileStreak(it.getString("outcome") == "win", it.getInt("count"))
    }
    val formArray = data.optJSONArray("recentForm")
    val form = buildList {
        if (formArray != null) {
            for (index in 0 until formArray.length()) {
                add(formArray.getString(index) == "W")
            }
        }
    }
    return ProfileStatsSummary(
        wins = data.getInt("wins"),
        losses = data.getInt("losses"),
        totalGames = data.getInt("totalGames"),
        winRate = if (data.isNull("winRate")) null else data.getDouble("winRate"),
        currentStreak = streak,
        recentForm = form,
    )
}

internal class StatsApiClient(private val token: String) {
    fun summary(): ProfileStatsSummary = parseProfileStatsSummary(read("summary"))

    fun opponents(): List<StatsOpponent> = read("opponents").getJSONArray("opponents").objects {
        StatsOpponent(it.getString("id"), it.getString("displayName"))
    }

    fun headToHead(opponent: String, zone: String): PairStats {
        val data = read("head-to-head?opponentId=${Uri.encode(opponent)}&timeZone=${Uri.encode(zone)}")
        val record = data.getJSONObject("record")
        val wins = record.getJSONObject("wins")
        val points = record.getJSONObject("points")
        val share = record.getJSONObject("pointShare")
        val streaks = record.getJSONObject("longestStreak")
        val trends = data.optJSONObject("trends")
        fun periods(key: String) = trends?.optJSONArray(key)?.objects { period ->
            val periodWins = period.getJSONObject("wins")
            val periodPoints = period.getJSONObject("points")
            StatsTrend(period.getString("period"), period.getInt("games"), periodWins.getInt("v"), periodWins.getInt("o"), periodPoints.getInt("v"), periodPoints.getInt("o"))
        }.orEmpty()
        fun player(side: String) = PlayerRecord(
            wins.getInt(side), points.getInt(side), share.getDoubleOrNull(side), streaks.getInt(side),
        )
        return PairStats(
            data.getString("timeZone"), record.getInt("games"), data.getInt("excludedGames"),
            player("v"), player("o"),
            record.optJSONObject("currentStreak")?.let {
                WinStreak(it.getString("side") == "v", it.getInt("length"))
            },
            data.getJSONArray("form").objects { it.getString("winner") == "v" },
            data.gamePage(),
            periods("weeks"), periods("months"),
        )
    }

    fun olderGames(opponent: String, before: String): StatsGamePage =
        read("head-to-head/games?opponentId=${Uri.encode(opponent)}&before=${Uri.encode(before)}").gamePage()

    private fun read(path: String) = apiRequest(token, "stats/$path")

    private fun JSONObject.gamePage() = StatsGamePage(
        getJSONArray("games").objects { game ->
            val points = game.getJSONObject("points")
            val leads = game.getJSONObject("biggestLead")
            StatsGame(
                game.getString("id"), game.getString("competitionId"), game.getString("createdAt"),
                game.getString("winner") == "v", points.getInt("v"), points.getInt("o"),
                game.getInt("leadChanges"), leads.getInt("v"), leads.getInt("o"),
                if (game.isNull("turningPoint")) null else game.getInt("turningPoint"),
                game.getJSONArray("progression").objects {
                    StatsRally(it.getInt("index"), it.getInt("vScore"), it.getInt("oScore"), it.getString("at"))
                },
            )
        },
        if (isNull("nextGameCursor")) null else getString("nextGameCursor"),
    )

    private fun JSONObject.getDoubleOrNull(key: String) = if (isNull(key)) null else getDouble(key)
}
