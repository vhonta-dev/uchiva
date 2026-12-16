package dev.vhonta.uchiva.wear.data

import android.content.Context
import android.content.SharedPreferences
import dev.vhonta.uchiva.shared.scoreboard.WatchCommand
import dev.vhonta.uchiva.shared.scoreboard.WatchCommandKind
import org.json.JSONArray
import org.json.JSONObject

internal data class PendingWatchCommand(
    val phoneId: String,
    val command: WatchCommand,
    val attempted: Boolean = false,
)

/** String storage behind the command store, so the queue can be tested without Android. */
internal interface CommandPreferences {
    fun read(key: String): String?

    /** Writes every value at once. A null value removes the key. */
    fun write(values: Map<String, String?>): Boolean
}

private class SharedCommandPreferences(private val preferences: SharedPreferences) : CommandPreferences {
    override fun read(key: String): String? = preferences.getString(key, null)

    override fun write(values: Map<String, String?>): Boolean = preferences.edit().apply {
        values.forEach { (key, value) -> if (value == null) remove(key) else putString(key, value) }
    }.commit()
}

/**
 * Keeps unconfirmed watch commands across restarts in one preferences file.
 * Points form an ordered queue. Undo, Redo, Finish and TakeOver use a single correction slot.
 * Each entry carries its account, phone and game, so a change of scope can discard it.
 */
internal class PendingWatchCommandStore(private val preferences: CommandPreferences) {
    constructor(context: Context) : this(
        SharedCommandPreferences(context.getSharedPreferences("scoreboard-command", Context.MODE_PRIVATE)),
    )

    fun loadQueue(): List<PendingWatchCommand> {
        val queue = preferences.read(QUEUE)?.let(::readQueue).orEmpty()
        // Earlier watch builds stored one pending command. A pending point becomes a queue of one.
        val legacy = preferences.read(PENDING)?.let(::parseEntry)
        if (legacy == null || legacy.command.kind != WatchCommandKind.Point) return queue
        val migrated = if (queue.any { it.command.actionId == legacy.command.actionId }) queue else listOf(legacy) + queue
        preferences.write(mapOf(QUEUE to queueJson(migrated), PENDING to null))
        return migrated
    }

    fun saveQueue(queue: List<PendingWatchCommand>): Boolean =
        preferences.write(mapOf(QUEUE to queue.takeIf { it.isNotEmpty() }?.let(::queueJson)))

    fun load(): PendingWatchCommand? =
        preferences.read(PENDING)?.let(::parseEntry)?.takeIf { it.command.kind != WatchCommandKind.Point }

    fun save(pending: PendingWatchCommand): Boolean = preferences.write(mapOf(PENDING to entryJson(pending).toString()))

    fun clear() {
        preferences.write(mapOf(PENDING to null))
    }

    private fun readQueue(value: String): List<PendingWatchCommand> = runCatching {
        val entries = JSONArray(value)
        List(entries.length()) { index -> readEntry(entries.getJSONObject(index)) }.filterNotNull()
    }.getOrDefault(emptyList())

    private fun parseEntry(value: String): PendingWatchCommand? = runCatching { readEntry(JSONObject(value)) }.getOrNull()

    private fun readEntry(data: JSONObject): PendingWatchCommand? = runCatching {
        val command = WatchCommand.read(data.getJSONObject("command"))
        PendingWatchCommand(data.getString("phoneId"), command, data.optBoolean("attempted", command.kind == WatchCommandKind.Point))
    }.getOrNull()

    private fun entryJson(pending: PendingWatchCommand) =
        JSONObject().put("phoneId", pending.phoneId).put("command", pending.command.json()).put("attempted", pending.attempted)

    private fun queueJson(queue: List<PendingWatchCommand>) = JSONArray(queue.map(::entryJson)).toString()

    private companion object {
        const val QUEUE = "queue"
        const val PENDING = "pending"
    }
}
