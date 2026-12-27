package dev.vhonta.uchiva.mobile.data.watch

import dev.vhonta.uchiva.mobile.data.network.apiOrigin
import dev.vhonta.uchiva.mobile.data.network.requestBytes
import dev.vhonta.uchiva.shared.scoreboard.WatchCreateGame
import dev.vhonta.uchiva.shared.scoreboard.WatchGame
import dev.vhonta.uchiva.shared.scoreboard.WatchSnapshot
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

internal data class WatchScoreboardRead(val snapshot: WatchSnapshot, val competitionOpen: Boolean)

internal class WatchScoreboardApiClient(private val token: String) {
    suspend fun activeGames(): JSONArray = withContext(Dispatchers.IO) {
        val data = requestBytes("$apiOrigin/api/competitions/active-games", bearer = token)
        JSONObject(data.decodeToString()).getJSONArray("games")
    }

    suspend fun watchSetup(): JSONArray = withContext(Dispatchers.IO) {
        val data = requestBytes("$apiOrigin/api/competitions/watch-setup", bearer = token)
        JSONObject(data.decodeToString()).getJSONArray("competitions")
    }

    suspend fun createGameScoreboard(
        request: WatchCreateGame,
        timeoutMillis: Int = 10_000,
    ): WatchScoreboardRead = withContext(Dispatchers.IO) {
        val url = "$apiOrigin/api/competitions/${request.competitionId}/games?view=scoreboard"
        val body = JSONObject()
            .put("firstPlayerId", request.accountId)
            .put("secondPlayerId", request.opponentId)
            .put("target", request.target)
            .put("scoringMode", request.scoringMode.wireValue)
            .put("actionId", request.actionId)
        val data = requestBytes(
            url,
            contentType = "application/json",
            body = body.toString().toByteArray(Charsets.UTF_8),
            bearer = token,
            readTimeoutMillis = timeoutMillis,
            connectTimeoutMillis = timeoutMillis,
        )
        val response = JSONObject(data.decodeToString())
        val snapshot = WatchSnapshot.read(response)
        check(snapshot.game.accountId == request.accountId && snapshot.game.competitionId == request.competitionId) {
            "Created scoreboard belongs to a different account or competition."
        }
        WatchScoreboardRead(snapshot, response.getBoolean("competitionOpen"))
    }

    suspend fun load(game: WatchGame, timeoutMillis: Int = 10_000): WatchScoreboardRead =
        withContext(Dispatchers.IO) {
            val url = "$apiOrigin/api/competitions/${game.competitionId}/games/${game.gameId}/scoreboard"
            val data = requestBytes(
                url,
                bearer = token,
                readTimeoutMillis = timeoutMillis,
                connectTimeoutMillis = timeoutMillis,
            )
            parseScoreboard(game, data)
        }

    suspend fun submitScoreboard(
        game: WatchGame,
        actionPath: String,
        body: JSONObject,
        timeoutMillis: Int = 10_000,
    ): WatchScoreboardRead = withContext(Dispatchers.IO) {
        val url = "$apiOrigin/api/competitions/${game.competitionId}/games/${game.gameId}/$actionPath?view=scoreboard"
        val data = requestBytes(
            url,
            contentType = "application/json",
            body = body.toString().toByteArray(Charsets.UTF_8),
            bearer = token,
            readTimeoutMillis = timeoutMillis,
            connectTimeoutMillis = timeoutMillis,
        )
        parseScoreboard(game, data)
    }

    private fun parseScoreboard(game: WatchGame, data: ByteArray): WatchScoreboardRead {
        val response = JSONObject(data.decodeToString())
        val snapshot = WatchSnapshot.read(response)
        check(snapshot.game == game) { "Scoreboard response belongs to a different game." }
        return WatchScoreboardRead(snapshot, response.getBoolean("competitionOpen"))
    }
}
