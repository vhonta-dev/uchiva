package dev.vhonta.uchiva.shared.scoreboard

import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

internal object WatchScoreboardProtocol {
    const val capability = "ping_pong_scoreboard_phone_v1"
    const val path = "/ping-pong/scoreboard/v1"
    const val changed = "$path/changed"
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

// Point and TakeOver carry no history sequence. TakeOver targets the selected game.
internal enum class WatchCommandKind { Point, Undo, Redo, Finish, TakeOver, Rematch }

internal data class WatchCommand(
    val game: WatchGame,
    val actionId: String,
    val kind: WatchCommandKind,
    val targetId: String,
    val expectedSequence: Long? = null,
) {
    fun json() = JSONObject().put("game", game.json()).put("actionId", actionId)
        .put("kind", kind.name).put("targetId", targetId).put("expectedSequence", expectedSequence)

    companion object {
        fun read(data: JSONObject): WatchCommand {
            val kind = WatchCommandKind.valueOf(data.getString("kind"))
            val sequence = when (kind) {
                WatchCommandKind.Point, WatchCommandKind.TakeOver -> null
                else -> data.getLong("expectedSequence")
            }
            require(sequence == null || sequence in 0..9_007_199_254_740_991L)
            return WatchCommand(
                WatchGame.read(data.getJSONObject("game")), data.uuid("actionId"), kind,
                data.uuid("targetId"), sequence,
            )
        }
    }
}

internal data class WatchPlayer(val id: String, val name: String, val score: Long) {
    fun json() = JSONObject().put("id", id).put("name", name).put("score", score)

    companion object {
        fun read(data: JSONObject) = WatchPlayer(data.uuid("id"), data.getString("name"), data.getLong("score"))
    }
}

internal data class WatchCorrection(val targetId: String, val label: String) {
    fun json() = JSONObject().put("targetId", targetId).put("label", label)

    companion object {
        fun read(data: JSONObject) = WatchCorrection(data.uuid("targetId"), data.getString("label"))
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
    val confirmedActionId: String? = null,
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
) {
    fun json() = JSONObject().put("game", game.json()).put("revision", revision)
        .put("players", JSONArray(players.map { it.json() })).put("result", result)
        .put("organizer", organizer).put("canScore", canScore).put("historyVersion", historyVersion)
        .put("undo", undo?.json()).put("redo", redo?.json())
        .put("dismissalRevision", dismissalRevision).put("canFinish", canFinish)
        .put("switchHands", switchHands).put("confirmedActionId", confirmedActionId)
        .put("target", target).put("recentActionIds", JSONArray(recentActionIds))
        .put("organizerId", organizerId).put("organizerName", organizerName).put("canTakeOver", canTakeOver)
        .put("canRematch", canRematch).put("rematch", rematch?.json()).put("firstServerId", firstServerId)

    companion object {
        fun read(data: JSONObject): WatchSnapshot {
            val players = data.getJSONArray("players")
            require(players.length() == 2)
            return WatchSnapshot(
                WatchGame.read(data.getJSONObject("game")), data.getLong("revision"),
                List(players.length()) { WatchPlayer.read(players.getJSONObject(it)) },
                if (data.isNull("result")) null else data.getString("result"),
                data.getBoolean("organizer"), data.getBoolean("canScore"),
                if (data.isNull("historyVersion")) null else data.getLong("historyVersion"),
                data.optJSONObject("undo")?.let(WatchCorrection::read),
                data.optJSONObject("redo")?.let(WatchCorrection::read),
                if (data.isNull("dismissalRevision")) null else data.getLong("dismissalRevision"),
                data.optBoolean("canFinish"),
                data.optBoolean("switchHands"),
                if (data.isNull("confirmedActionId")) null else data.uuid("confirmedActionId"),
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
            )
        }
    }
}

internal fun JSONObject.uuid(key: String): String {
    val value = getString(key)
    require(UUID.fromString(value).toString() == value)
    return value
}
