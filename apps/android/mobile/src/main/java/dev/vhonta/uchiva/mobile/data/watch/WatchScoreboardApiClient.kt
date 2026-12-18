package dev.vhonta.uchiva.mobile.data.watch

import dev.vhonta.uchiva.mobile.data.network.apiOrigin
import dev.vhonta.uchiva.mobile.data.network.requestBytes
import dev.vhonta.uchiva.shared.scoreboard.WatchGame
import dev.vhonta.uchiva.shared.scoreboard.WatchSnapshot
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import org.json.JSONArray

internal data class WatchScoreboardRead(val snapshot: WatchSnapshot, val competitionOpen: Boolean)

internal class WatchScoreboardApiClient(private val token: String) {
    suspend fun activeGames(): JSONArray = withContext(Dispatchers.IO) {
        val data = requestBytes("$apiOrigin/api/competitions/active-games", bearer = token)
        JSONObject(data.decodeToString()).getJSONArray("games")
    }

    suspend fun load(game: WatchGame, timeoutMillis: Int = 10_000): WatchScoreboardRead =
        withContext(Dispatchers.IO) {
            val url = "$apiOrigin/api/competitions/${game.competitionId}/games/${game.gameId}/scoreboard"
            val data = requestBytes(url, bearer = token,
                readTimeoutMillis = timeoutMillis, connectTimeoutMillis = timeoutMillis)
            val response = JSONObject(data.decodeToString())
            val snapshot = WatchSnapshot.read(response)
            check(snapshot.game == game) { "Scoreboard response belongs to a different game." }
            WatchScoreboardRead(snapshot, response.getBoolean("competitionOpen"))
        }

    // The private container sleeps when idle. A cheap authenticated read starts it before the first write.
    suspend fun warmUp() {
        withContext(Dispatchers.IO) {
            requestBytes("$apiOrigin/api/health", bearer = token, readTimeoutMillis = 30_000)
        }
    }

    suspend fun saved(game: WatchGame, actionId: String): JSONObject {
        val response = JSONObject().put("status", "saved").put("actionId", actionId)
        try {
            response.put("snapshot", load(game, timeoutMillis = 850).snapshot.json())
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // The score was committed. The watch can refresh on its own if the compact read fails.
        }
        return response
    }
}
