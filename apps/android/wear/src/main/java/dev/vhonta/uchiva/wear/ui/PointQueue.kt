package dev.vhonta.uchiva.wear.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.vhonta.uchiva.shared.scoreboard.WatchBridgeError
import dev.vhonta.uchiva.shared.scoreboard.WatchGame
import dev.vhonta.uchiva.shared.scoreboard.WatchSnapshot
import dev.vhonta.uchiva.wear.R
import dev.vhonta.uchiva.wear.data.PendingWatchCommand
import dev.vhonta.uchiva.wear.data.PendingWatchCommandStore
import dev.vhonta.uchiva.wear.data.ScoreboardPhone
import dev.vhonta.uchiva.wear.ui.i18n.WatchErrorMapper
import dev.vhonta.uchiva.wear.ui.i18n.WatchUiText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject

internal const val POINT_QUEUE_LIMIT = 40
private val RETRY_DELAYS = longArrayOf(1_000L, 2_000L, 4_000L, 8_000L)

internal sealed interface PointQueueEvent {
    /** The phone saved the point, or a fresh read proved it committed. */
    data class Saved(val point: PendingWatchCommand, val snapshot: WatchSnapshot?) : PointQueueEvent

    /** The server rejected the head, so it and every later point of the game were dropped. */
    data class RolledBack(val game: WatchGame, val message: WatchUiText, val snapshot: WatchSnapshot?) : PointQueueEvent

    /** The phone signed out or changed account. The queue is already empty. */
    data class AccountChanged(val reply: JSONObject) : PointQueueEvent
}

/**
 * Unconfirmed watch points, persisted in order. One sender delivers the head with its original action ID,
 * waits for the reply, then sends the next point. The backend database stays authoritative. The queue only holds unconfirmed intent.
 */
internal class PointQueue(
    private val scope: CoroutineScope,
    private val phone: ScoreboardPhone,
    private val store: PendingWatchCommandStore,
    private val paused: () -> Boolean,
    private val onEvent: (PointQueueEvent) -> Unit,
) {
    var points by mutableStateOf(store.loadQueue())
        private set
    var retrying by mutableStateOf(false)
        private set

    private var sender: Job? = null
    private val wake = Channel<Unit>(Channel.CONFLATED)
    private val retry = Channel<Unit>(Channel.CONFLATED)

    val running get() = sender?.isActive == true

    fun count(game: WatchGame) = points.count { it.command.game == game }

    /** Persists the point before it is shown. Refuses points beyond the cap or when storage fails. */
    fun append(point: PendingWatchCommand): Boolean {
        if (points.size >= POINT_QUEUE_LIMIT) return false
        val next = points + point
        if (!store.saveQueue(next)) return false
        points = next
        wake.trySend(Unit)
        return true
    }

    /** Removes the game's latest point if it has not left the watch. */
    fun removeLatestUnsent(point: PendingWatchCommand): Boolean {
        if (point.attempted || points.lastOrNull { it.command.game == point.command.game } != point) return false
        val remaining = points - point
        if (!store.saveQueue(remaining)) return false
        points = remaining
        return true
    }

    /** Removes points that a saved read lists as committed. Points are sent in order, so only the head can be. */
    fun confirm(game: WatchGame, committed: Collection<String>) {
        if (committed.isEmpty()) return
        val remaining = points.dropWhile { it.command.game == game && it.command.actionId in committed }
        if (remaining.size != points.size) replace(remaining)
    }

    fun dropGame(game: WatchGame): Int {
        val remaining = points.filter { it.command.game != game }
        val dropped = points.size - remaining.size
        if (dropped > 0) replace(remaining)
        return dropped
    }

    fun clear() {
        if (points.isNotEmpty()) replace(emptyList())
    }

    fun start() {
        if (sender?.isActive == true) return
        sender = scope.launch {
            var failures = 0
            while (true) {
                val head = points.firstOrNull()
                if (head == null || paused()) {
                    failures = 0
                    retrying = false
                    wake.receive()
                    continue
                }
                if (deliver(head)) {
                    failures = 0
                    retrying = false
                } else {
                    retrying = true
                    withTimeoutOrNull(RETRY_DELAYS[minOf(failures++, RETRY_DELAYS.lastIndex)]) { retry.receive() }
                }
            }
        }
    }

    fun stop() {
        sender?.cancel()
        sender = null
    }

    /** Lets a paused sender continue. */
    fun wake() {
        wake.trySend(Unit)
    }

    /** Skips the remaining backoff, for example after the phone answered a read. */
    fun retryNow() {
        retry.trySend(Unit)
        wake.trySend(Unit)
    }

    // Returns false when the head should be sent again after a backoff.
    private suspend fun deliver(head: PendingWatchCommand): Boolean {
        val attempted = head.copy(attempted = true)
        if (!head.attempted) {
            val next = listOf(attempted) + points.drop(1)
            if (!store.commitQueue(next)) return false
            points = next
        }
        val command = attempted.command
        val reply = try {
            phone.request(attempted.phoneId, "command", command.json())
        } catch (_: TimeoutCancellationException) {
            return false
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            return false
        }
        return when (reply.optString("status")) {
            "saved" -> {
                if (reply.optString("actionId") != command.actionId) return false
                remove(attempted)
                onEvent(PointQueueEvent.Saved(attempted, reply.savedWatchSnapshot()))
                true
            }
            "rejected", "invalid", "missing" -> rejected(attempted, reply)
            "account_changed", "signed_out" -> {
                clear()
                onEvent(PointQueueEvent.AccountChanged(reply))
                true
            }
            else -> false
        }
    }

    // A retry whose first delivery committed before a takeover or the game's end must count as saved.
    private suspend fun rejected(head: PendingWatchCommand, reply: JSONObject): Boolean {
        if (points.firstOrNull() != head) return true
        val game = head.command.game
        val fresh = try {
            val read = phone.request(head.phoneId, "snapshot", game.json())
            when (read.optString("status")) {
                "ok" -> WatchSnapshot.read(read.getJSONObject("snapshot")).takeIf { it.game == game } ?: return false
                "missing", "rejected" -> null
                else -> return false
            }
        } catch (_: TimeoutCancellationException) {
            return false
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            return false
        }
        if (points.firstOrNull() != head) return true
        if (fresh != null && head.command.actionId in fresh.recentActionIds) {
            remove(head)
            onEvent(PointQueueEvent.Saved(head, fresh))
            return true
        }
        dropGame(game)
        val message = WatchErrorMapper.map(
            error = WatchBridgeError.read(reply),
            fallback = WatchUiText.Resource(R.string.error_point_not_saved),
            forPointRollback = true,
        )
        onEvent(PointQueueEvent.RolledBack(game, message, fresh))
        return true
    }

    private fun remove(point: PendingWatchCommand) {
        if (point in points) replace(points - point)
    }

    // Removals apply even if storage fails. A point left in storage is resent with its original ID, which is safe.
    private fun replace(next: List<PendingWatchCommand>) {
        store.saveQueue(next)
        points = next
    }
}
