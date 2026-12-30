package dev.vhonta.uchiva.mobile.data.competitions

import android.net.Uri
import dev.vhonta.uchiva.mobile.data.network.apiRequest
import dev.vhonta.uchiva.mobile.data.network.objects
import dev.vhonta.uchiva.mobile.data.players.toPlayer
import dev.vhonta.uchiva.shared.scoreboard.ScoringMode
import org.json.JSONArray
import org.json.JSONObject

internal class CompetitionApiClient(private val token: String) {
    fun competitions(): List<CompetitionSummary> =
        request("competitions").getJSONArray("competitions").objects { it.toCompetitionSummary() }

    fun competition(id: String): Competition = request("competitions/${Uri.encode(id)}").toCompetition()

    fun gameHistory(id: String, gameId: String): RallyHistory {
        val saved = request("competitions/${Uri.encode(id)}/games/${Uri.encode(gameId)}/history")
        val points = saved.getJSONArray("rallies").objects { row ->
            val scores = row.getJSONObject("scores")
            Rally(row.getString("playerId"), scores.keys().asSequence().associateWith { scores.getLong(it) })
        }
        return RallyHistory(saved.getString("gameId"), saved.getLong("historyVersion"), points)
    }

    fun createCompetition(
        name: String,
        playerIds: List<String>,
        operatorIds: List<String>,
        guests: List<String>,
        strategy: FirstServeStrategy,
    ): Competition {
        val body = JSONObject()
            .put("name", name)
            .put("playerIds", JSONArray(playerIds))
            .put("operatorIds", JSONArray(operatorIds))
            .put("guests", JSONArray(guests.map { JSONObject().put("name", it) }))
            .put("firstServeStrategy", strategy.wireValue)
        return request("competitions", body).toCompetition()
    }

    fun joinAsOperator(id: String): Competition =
        request("competitions/${Uri.encode(id)}/operators/join", JSONObject()).toCompetition()

    fun leaveOperator(id: String): Competition =
        apiRequest(token, "competitions/${Uri.encode(id)}/operators/me", method = "DELETE").toCompetition()

    fun addGuest(id: String, name: String): Competition =
        request("competitions/${Uri.encode(id)}/guests", JSONObject().put("name", name)).toCompetition()

    fun addCompetitionGame(id: String, setup: CompetitionGameSetup): CompetitionGame {
        val body = JSONObject().put("firstPlayerId", setup.firstPlayerId)
            .put("secondPlayerId", setup.secondPlayerId).put("target", setup.target)
            .put("scoringMode", setup.scoringMode.wireValue)
        return request("competitions/${Uri.encode(id)}/games", body).toCompetitionGame()
    }

    fun awardPoint(id: String, gameId: String, action: PointAction): CompetitionGame {
        val body = JSONObject().put("playerId", action.playerId).put("actionId", action.actionId)
            .put("modeVersion", action.modeVersion).put("expectedSequence", action.expectedSequence)
        return request("competitions/${Uri.encode(id)}/games/${Uri.encode(gameId)}/points", body)
            .toCompetitionGame()
    }

    fun correctGame(id: String, gameId: String, action: CorrectionAction): CompetitionGame {
        val body = JSONObject().put("actionId", action.actionId)
            .put("expectedSequence", action.expectedSequence).put("targetId", action.target.targetId)
            .put("modeVersion", action.modeVersion)
        return request("competitions/${Uri.encode(id)}/games/${Uri.encode(gameId)}/${action.direction.endpoint}", body)
            .toCompetitionGame()
    }

    fun takeOverScoring(id: String, gameId: String, modeVersion: Long?): CompetitionGame =
        request("competitions/${Uri.encode(id)}/games/${Uri.encode(gameId)}/scorer", JSONObject().put("modeVersion", modeVersion))
            .toCompetitionGame()

    fun changeScoringMode(id: String, gameId: String, action: ScoringModeAction) =
        request("competitions/${Uri.encode(id)}/games/${Uri.encode(gameId)}/scoring-mode", JSONObject()
            .put("mode", action.mode.wireValue).put("modeVersion", action.modeVersion).put("actionId", action.actionId))
            .toCompetitionGame()

    fun reportWatchReadiness(ready: Boolean) {
        request("competitions/watch-readiness", JSONObject().put("ready", ready))
    }

    fun watchReadiness(id: String, first: String, second: String) = request(
        "competitions/${Uri.encode(id)}/watch-readiness?firstPlayerId=${Uri.encode(first)}&secondPlayerId=${Uri.encode(second)}",
    ).getBoolean("bothReady")

    fun rematch(id: String, gameId: String, action: RematchAction?) =
        request("competitions/${Uri.encode(id)}/games/${Uri.encode(gameId)}/rematch", JSONObject()
            .put("actionId", action?.id).put("expectedHistoryVersion", action?.version)).toCompetitionGame()

    fun abandonGame(id: String, gameId: String): CompetitionGame =
        request("competitions/${Uri.encode(id)}/games/${Uri.encode(gameId)}/abandon", JSONObject())
            .toCompetitionGame()

    fun dismissGame(id: String, gameId: String, expectedHistoryVersion: Long): CompetitionGame =
        request("competitions/${Uri.encode(id)}/games/${Uri.encode(gameId)}/dismiss",
            JSONObject().put("expectedHistoryVersion", expectedHistoryVersion)).toCompetitionGame()

    fun endCompetition(id: String): Competition =
        request("competitions/${Uri.encode(id)}/end", JSONObject()).toCompetition()

    private fun request(path: String, body: JSONObject? = null) = apiRequest(token, path, body)
}

private fun JSONObject.toCompetitionSummary() = CompetitionSummary(
    id = getString("id"),
    name = getString("name"),
    organizer = optJSONObject("organizer")?.toPlayer(),
    roster = getJSONArray("roster").objects { it.toPlayer() },
    createdAt = getString("createdAt"),
    isOpen = getString("status") == "open",
    firstServeStrategy = FirstServeStrategy.entries.find { it.wireValue == optString("firstServeStrategy") }
        ?: FirstServeStrategy.Alternate,
)

private fun JSONObject.toCompetition() = Competition(
    summary = toCompetitionSummary(),
    games = getJSONArray("games").objects { it.toCompetitionGame() },
    revision = optLong("revision", 0),
)

private fun JSONObject.toCompetitionGame(): CompetitionGame {
    val status = getString("status")
    return CompetitionGame(
        id = getString("id"),
        creatorId = getString("creatorId"),
        target = getInt("target"),
        status = CompetitionGameStatus.entries.first { it.wireValue == status },
        tied = getBoolean("tied"),
        winnerId = if (isNull("winnerId")) null else getString("winnerId"),
        createdAt = optString("createdAt"),
        endedAt = if (isNull("endedAt")) null else getString("endedAt"),
        rematchOfId = if (isNull("rematchOfId")) null else getString("rematchOfId"),
        createdRevision = if (isNull("createdRevision")) null else getLong("createdRevision"),
        historyVersion = if (isNull("historyVersion")) null else getLong("historyVersion"),
        history = optJSONObject("history")?.toGameHistory(),
        dismissalRevision = if (isNull("dismissalRevision")) null else getLong("dismissalRevision"),
        savedSwitchHands = if (isNull("switchHands")) null else getBoolean("switchHands"),
        firstServerId = if (isNull("firstServerId")) null else getString("firstServerId"),
        scoringMode = ScoringMode.read(optString("scoringMode", "single")),
        modeVersion = if (isNull("modeVersion")) null else getLong("modeVersion"),
        competitionRevision = if (isNull("competitionRevision")) null else getLong("competitionRevision"),
        scores = getJSONArray("players").objects { CompetitionScore(it.getString("id"), it.getLong("score")) },
    )
}

private fun JSONObject.toGameHistory() = GameHistory(
    version = getLong("version"),
    undo = optJSONObject("undo")?.toCorrectionTarget(),
    redo = optJSONObject("redo")?.toCorrectionTarget(),
)

private fun JSONObject.toCorrectionTarget() = CorrectionTarget(
    targetId = getString("targetId"),
    label = getString("label"),
    kind = if (isNull("kind")) null else CorrectionKind.read(optString("kind")),
    playerName = if (isNull("playerName")) null else optString("playerName").takeIf { it.isNotBlank() },
)
