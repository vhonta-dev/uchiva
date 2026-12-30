package dev.vhonta.uchiva.shared.scoreboard

import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

internal object WatchScoreboardProtocol {
    const val capability = "ping_pong_scoreboard_phone_v1"
    const val path = "/ping-pong/scoreboard/v1"
    const val changed = "$path/changed"
    const val snapshotPush = "$path/snapshot-push"
    const val liveSnapshotDataPath = "$path/live-snapshot"
    const val twoWatchCapability = "uchiva_two_watch_scoring"
    const val scoringVersion = 5
}

internal enum class WatchViewerRole(val wireValue: String) {
    Player("player"),
    Operator("operator");

    companion object {
        fun read(value: String) = entries.firstOrNull { it.wireValue == value } ?: Player
    }
}

internal data class WatchGame(
    val accountId: String,
    val competitionId: String,
    val gameId: String,
) {
    fun json() = JSONObject().put("accountId", accountId).put("competitionId", competitionId).put("gameId", gameId)

    companion object {
        fun read(data: JSONObject) = WatchGame(
            data.uuid("accountId"), data.uuid("competitionId"), data.uuid("gameId"),
        )
    }
}

internal data class WatchActiveGame(
    val game: WatchGame,
    val competitionName: String,
    val opponentName: String,
    val ownScore: Long,
    val opponentScore: Long,
    val role: WatchViewerRole = WatchViewerRole.Player,
    val firstPlayerName: String? = null,
    val secondPlayerName: String? = null,
    val firstScore: Long = ownScore,
    val secondScore: Long = opponentScore,
) {
    val isOperator: Boolean get() = role == WatchViewerRole.Operator
    val title: String
        get() = if (isOperator && !firstPlayerName.isNullOrBlank() && !secondPlayerName.isNullOrBlank()) {
            "$firstPlayerName vs $secondPlayerName"
        } else if (isOperator) {
            opponentName
        } else {
            "vs. $opponentName"
        }

    companion object {
        fun read(accountId: String, data: JSONObject): WatchActiveGame {
            val ownScore = data.getLong("ownScore")
            val opponentScore = data.getLong("opponentScore")
            return WatchActiveGame(
                game = WatchGame(accountId, data.uuid("competitionId"), data.uuid("gameId")),
                competitionName = data.getString("competitionName"),
                opponentName = data.getString("opponentName"),
                ownScore = ownScore,
                opponentScore = opponentScore,
                role = WatchViewerRole.read(data.optString("role", "player")),
                firstPlayerName = if (data.isNull("firstPlayerName")) null else data.optString("firstPlayerName").takeIf { it.isNotBlank() },
                secondPlayerName = if (data.isNull("secondPlayerName")) null else data.optString("secondPlayerName").takeIf { it.isNotBlank() },
                firstScore = data.optLong("firstScore", ownScore),
                secondScore = data.optLong("secondScore", opponentScore),
            )
        }
    }
}

// Point and TakeOver carry no history sequence. TakeOver targets the selected game.
internal enum class ScoringMode(val wireValue: String, val label: String) {
    Single("single", "One scorer"),
    TwoWatch("two-watch", "Each player scores their own points"),
    Courtside("courtside", "Courtside device");

    companion object {
        fun read(value: String) = entries.first { it.wireValue == value }
    }
}

internal enum class WatchCommandKind { Point, Undo, Redo, Finish, TakeOver, Rematch, ScoringMode, Abandon }

internal data class WatchCommand(
    val game: WatchGame,
    val actionId: String,
    val kind: WatchCommandKind,
    val targetId: String,
    val expectedSequence: Long? = null,
    val modeVersion: Long? = null,
    val scoringMode: ScoringMode? = null,
) {
    fun json() = JSONObject().put("game", game.json()).put("actionId", actionId)
        .put("kind", kind.name).put("targetId", targetId).put("expectedSequence", expectedSequence)
        .put("modeVersion", modeVersion).put("scoringMode", scoringMode?.wireValue)

    companion object {
        fun read(data: JSONObject): WatchCommand {
            val kind = WatchCommandKind.valueOf(data.getString("kind"))
            val sequence = when (kind) {
                WatchCommandKind.Point -> if (data.isNull("expectedSequence")) null else data.getLong("expectedSequence")
                WatchCommandKind.TakeOver, WatchCommandKind.ScoringMode, WatchCommandKind.Abandon -> null
                else -> data.getLong("expectedSequence")
            }
            require(sequence == null || sequence in 0..9_007_199_254_740_991L)
            return WatchCommand(
                WatchGame.read(data.getJSONObject("game")), data.uuid("actionId"), kind,
                data.uuid("targetId"), sequence,
                if (data.isNull("modeVersion")) null else data.getLong("modeVersion").also { require(it in 0..9_007_199_254_740_991L) },
                if (kind == WatchCommandKind.ScoringMode) ScoringMode.read(data.getString("scoringMode")) else null,
            )
        }
    }
}

internal data class WatchPlayer(val id: String, val name: String, val score: Long, val isGuest: Boolean = false) {
    fun json() = JSONObject().put("id", id).put("name", name).put("score", score).put("isGuest", isGuest)

    companion object {
        fun read(data: JSONObject) = WatchPlayer(
            data.uuid("id"),
            data.getString("name"),
            data.getLong("score"),
            data.optBoolean("isGuest"),
        )
    }
}

internal enum class WatchCorrectionKind(val wireValue: String) {
    AwardPoint("award_point"),
    Abandon("abandon");

    companion object {
        fun read(value: String?): WatchCorrectionKind? =
            entries.firstOrNull { it.wireValue == value }
    }
}

internal data class WatchCorrection(
    val targetId: String,
    val label: String,
    val playerId: String? = null,
    val kind: WatchCorrectionKind? = null,
    val playerName: String? = null,
) {
    fun json(): JSONObject = JSONObject()
        .put("targetId", targetId)
        .put("label", label)
        .put("playerId", playerId)
        .apply {
            if (kind != null) put("kind", kind.wireValue)
            if (!playerName.isNullOrBlank()) put("playerName", playerName)
        }

    companion object {
        fun read(data: JSONObject) = WatchCorrection(
            targetId = data.uuid("targetId"),
            label = data.getString("label"),
            playerId = if (data.isNull("playerId")) null else data.uuid("playerId"),
            kind = if (data.isNull("kind")) null else WatchCorrectionKind.read(data.optString("kind")),
            playerName = if (data.isNull("playerName")) null else data.optString("playerName").takeIf { it.isNotBlank() },
        )
    }
}

internal data class WatchBridgeError(
    val status: String,
    val code: String? = null,
    val messageKey: String? = null,
    val params: Map<String, String> = emptyMap(),
    val legacyMessage: String? = null,
) {
    fun writeTo(target: JSONObject = JSONObject()): JSONObject {
        target.put("status", status)
        if (!code.isNullOrBlank()) target.put("code", code)
        if (!messageKey.isNullOrBlank()) target.put("messageKey", messageKey)
        if (params.isNotEmpty()) {
            val jsonParams = JSONObject()
            params.forEach { (key, value) -> jsonParams.put(key, value) }
            target.put("params", jsonParams)
        }
        if (!legacyMessage.isNullOrBlank()) target.put("message", legacyMessage)
        return target
    }

    companion object {
        fun read(data: JSONObject): WatchBridgeError {
            val paramsObj = data.optJSONObject("params")
            val params = buildMap {
                if (paramsObj != null) {
                    val keys = paramsObj.keys()
                    while (keys.hasNext()) {
                        val key = keys.next()
                        if (!paramsObj.isNull(key)) {
                            put(key, paramsObj.get(key).toString())
                        }
                    }
                }
            }
            return WatchBridgeError(
                status = data.optString("status"),
                code = if (data.isNull("code")) null else data.optString("code").takeIf { it.isNotBlank() },
                messageKey = if (data.isNull("messageKey")) null else data.optString("messageKey").takeIf { it.isNotBlank() },
                params = params,
                legacyMessage = if (data.isNull("message")) null else data.optString("message").takeIf { it.isNotBlank() },
            )
        }
    }
}

internal data class WatchRematch(val gameId: String, val createdRevision: Long) {
    fun json() = JSONObject().put("gameId", gameId).put("createdRevision", createdRevision)

    companion object {
        fun read(data: JSONObject) =
            WatchRematch(data.uuid("gameId"), data.getLong("createdRevision").also { require(it > 0) })
    }
}

internal data class WatchSnapshot(
    val game: WatchGame,
    val revision: Long,
    val players: List<WatchPlayer>,
    val result: String?,
    val organizer: Boolean,
    val canScore: Boolean,
    val historyVersion: Long?,
    val undo: WatchCorrection?,
    val redo: WatchCorrection?,
    val dismissalRevision: Long? = null,
    val canFinish: Boolean = false,
    val switchHands: Boolean = false,
    // Absent from older phones, which rebuild the snapshot without unknown fields.
    // Without a target, the watch waits for saved state to decide game point and switch hands.
    val target: Int? = null,
    val recentActionIds: List<String> = emptyList(),
    val organizerId: String? = null,
    val organizerName: String? = null,
    val canTakeOver: Boolean = false,
    val canRematch: Boolean = false,
    val rematch: WatchRematch? = null,
    val firstServerId: String? = null,
    val scoringMode: ScoringMode = ScoringMode.Single,
    val modeVersion: Long? = null,
    val canChangeScoringMode: Boolean = false,
    val canAbandon: Boolean = false,
    val winnerId: String? = null,
    val viewerRole: WatchViewerRole = WatchViewerRole.Player,
) {
    val isOperator: Boolean
        get() = viewerRole == WatchViewerRole.Operator || players.none { it.id == game.accountId }

    val isCourtside: Boolean
        get() = scoringMode == ScoringMode.Courtside

    val confirmedWearerWin: Boolean
        get() {
            if (result == null || isOperator) return false
            if (winnerId != null) return winnerId == game.accountId
            val wearer = players.find { it.id == game.accountId } ?: return false
            val opponent = players.find { it.id != game.accountId } ?: return false
            // Older phones omit the winner ID. Recognize their confirmed winning result using the score.
            return target != null && result == "${wearer.name} wins" && wearer.score > opponent.score &&
                GameRules.outcome(wearer.score, opponent.score, target) == GameOutcome.Finished
        }

    fun json() = JSONObject().put("game", game.json()).put("revision", revision)
        .put("players", JSONArray(players.map { it.json() })).put("result", result)
        .put("organizer", organizer).put("canScore", canScore).put("historyVersion", historyVersion)
        .put("undo", undo?.json()).put("redo", redo?.json())
        .put("dismissalRevision", dismissalRevision).put("canFinish", canFinish)
        .put("switchHands", switchHands)
        .put("target", target).put("recentActionIds", JSONArray(recentActionIds))
        .put("organizerId", organizerId).put("organizerName", organizerName).put("canTakeOver", canTakeOver)
        .put("canRematch", canRematch).put("rematch", rematch?.json()).put("firstServerId", firstServerId)
        .put("scoringMode", scoringMode.wireValue).put("modeVersion", modeVersion).put("canChangeScoringMode", canChangeScoringMode)
        .put("canAbandon", canAbandon).put("winnerId", winnerId).put("viewerRole", viewerRole.wireValue)

    companion object {
        fun read(data: JSONObject): WatchSnapshot {
            val players = data.getJSONArray("players")
            require(players.length() == 2)
            val game = WatchGame.read(data.getJSONObject("game"))
            val parsedPlayers = List(players.length()) { WatchPlayer.read(players.getJSONObject(it)) }
            val defaultRole = if (parsedPlayers.any { it.id == game.accountId }) WatchViewerRole.Player else WatchViewerRole.Operator
            val viewerRole = if (data.has("viewerRole") && !data.isNull("viewerRole")) {
                WatchViewerRole.read(data.getString("viewerRole"))
            } else {
                defaultRole
            }
            return WatchSnapshot(
                game, data.getLong("revision"),
                parsedPlayers,
                if (data.isNull("result")) null else data.getString("result"),
                data.getBoolean("organizer"), data.getBoolean("canScore"),
                if (data.isNull("historyVersion")) null else data.getLong("historyVersion"),
                data.optJSONObject("undo")?.let(WatchCorrection::read),
                data.optJSONObject("redo")?.let(WatchCorrection::read),
                if (data.isNull("dismissalRevision")) null else data.getLong("dismissalRevision"),
                data.optBoolean("canFinish"),
                data.optBoolean("switchHands"),
                if (data.isNull("target")) null else data.getInt("target").also { require(it > 0) },
                data.optJSONArray("recentActionIds")?.let { ids ->
                    List(ids.length()) { index ->
                        ids.getString(index).also { require(UUID.fromString(it).toString() == it) }
                    }
                }.orEmpty(),
                if (data.isNull("organizerId")) null else data.uuid("organizerId"),
                if (data.isNull("organizerName")) null else data.getString("organizerName"),
                data.optBoolean("canTakeOver"),
                data.optBoolean("canRematch"),
                data.optJSONObject("rematch")?.let(WatchRematch::read),
                if (data.isNull("firstServerId")) null else data.uuid("firstServerId"),
                ScoringMode.read(data.optString("scoringMode", "single")),
                if (data.isNull("modeVersion")) null else data.getLong("modeVersion"),
                data.optBoolean("canChangeScoringMode"),
                data.optBoolean("canAbandon"),
                if (data.isNull("winnerId")) null else data.uuid("winnerId"),
                viewerRole,
            )
        }
    }
}

internal data class WatchOpponentOption(
    val id: String,
    val name: String,
    val role: String,
    val wins: Int,
    val inActiveGame: Boolean,
    val twoWatchEligible: Boolean,
) {
    val isGuest: Boolean get() = role == "guest"
    val initials: String
        get() {
            val parts = name.trim().split(Regex("\\s+")).filter { it.isNotBlank() }
            return if (parts.size >= 2) {
                "${parts.first().first()}${parts.last().first()}".uppercase()
            } else {
                name.trim().take(2).uppercase()
            }
        }

    fun json() = JSONObject()
        .put("id", id)
        .put("name", name)
        .put("role", role)
        .put("wins", wins)
        .put("inActiveGame", inActiveGame)
        .put("twoWatchEligible", twoWatchEligible)

    companion object {
        fun read(data: JSONObject) = WatchOpponentOption(
            id = data.uuid("id"),
            name = data.getString("name"),
            role = data.optString("role", "player"),
            wins = data.optInt("wins", 0),
            inActiveGame = data.optBoolean("inActiveGame", false),
            twoWatchEligible = data.optBoolean("twoWatchEligible", false),
        )
    }
}

internal data class WatchCompetitionSetup(
    val competitionId: String,
    val competitionName: String,
    val defaultTarget: Int,
    val viewerRole: WatchViewerRole = WatchViewerRole.Player,
    val lastOpponentId: String? = null,
    val opponents: List<WatchOpponentOption>,
) {
    val availableCount: Int get() = opponents.count { !it.inActiveGame }
    val leader: WatchOpponentOption? get() = opponents.maxWithOrNull(compareBy<WatchOpponentOption> { it.wins }.thenByDescending { it.name })

    fun json() = JSONObject()
        .put("competitionId", competitionId)
        .put("competitionName", competitionName)
        .put("defaultTarget", defaultTarget)
        .put("viewerRole", viewerRole.wireValue)
        .put("lastOpponentId", lastOpponentId)
        .put("opponents", JSONArray(opponents.map { it.json() }))

    companion object {
        fun read(data: JSONObject): WatchCompetitionSetup {
            val rawOpponents = data.getJSONArray("opponents")
            val opponents = List(rawOpponents.length()) { index ->
                WatchOpponentOption.read(rawOpponents.getJSONObject(index))
            }
            return WatchCompetitionSetup(
                competitionId = data.uuid("competitionId"),
                competitionName = data.getString("competitionName"),
                defaultTarget = data.optInt("defaultTarget", 11).let { if (it == 21) 21 else 11 },
                viewerRole = WatchViewerRole.read(data.optString("viewerRole", "player")),
                lastOpponentId = if (data.isNull("lastOpponentId")) null else data.optString("lastOpponentId").takeIf { it.isNotBlank() }?.also { UUID.fromString(it) },
                opponents = opponents,
            )
        }
    }
}

internal data class WatchCreateGame(
    val accountId: String,
    val actionId: String,
    val competitionId: String,
    val opponentId: String,
    val target: Int,
    val scoringMode: ScoringMode,
) {
    fun json() = JSONObject()
        .put("accountId", accountId)
        .put("actionId", actionId)
        .put("competitionId", competitionId)
        .put("opponentId", opponentId)
        .put("target", target)
        .put("scoringMode", scoringMode.wireValue)

    companion object {
        fun read(data: JSONObject): WatchCreateGame {
            val target = data.getInt("target")
            require(target == 11 || target == 21)
            val mode = ScoringMode.read(data.getString("scoringMode"))
            require(mode == ScoringMode.Single || mode == ScoringMode.TwoWatch)
            return WatchCreateGame(
                accountId = data.uuid("accountId"),
                actionId = data.uuid("actionId"),
                competitionId = data.uuid("competitionId"),
                opponentId = data.uuid("opponentId"),
                target = target,
                scoringMode = mode,
            )
        }
    }
}

internal fun JSONObject.uuid(key: String): String {
    val value = getString(key)
    require(UUID.fromString(value).toString() == value)
    return value
}
