package dev.vhonta.uchiva.wear.data

import android.content.Context
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.MessageClient
import com.google.android.gms.wearable.Node
import com.google.android.gms.wearable.Wearable
import dev.vhonta.uchiva.shared.scoreboard.WatchScoreboardProtocol
import dev.vhonta.uchiva.shared.scoreboard.awaitWearable
import kotlinx.coroutines.withTimeout
import org.json.JSONObject

/** The paired phone that relays scoreboard reads and commands to the API. */
internal interface ScoreboardPhone {
    /** Returns the reachable phone's node ID, preferring the given one. */
    suspend fun find(preferred: String?): String?

    suspend fun request(phoneId: String, action: String, body: JSONObject = JSONObject()): JSONObject

    fun listen(onChanged: (String) -> Unit): () -> Unit
}

internal class ScoreboardPhoneClient(context: Context) : ScoreboardPhone {
    private val capabilities = Wearable.getCapabilityClient(context)
    private val messages = Wearable.getMessageClient(context)

    override suspend fun find(preferred: String?): String? = withTimeout(4_000L) {
        val reachable = capabilities.getCapability(
            WatchScoreboardProtocol.capability, CapabilityClient.FILTER_REACHABLE,
        ).awaitWearable().nodes
        (reachable.firstOrNull { it.id == preferred } ?:
            reachable.sortedWith(compareByDescending<Node> { it.isNearby }.thenBy { it.id }).firstOrNull())?.id
    }

    override suspend fun request(phoneId: String, action: String, body: JSONObject): JSONObject =
        withTimeout(12_000L) {
            val reply = messages.sendRequest(
                phoneId, "${WatchScoreboardProtocol.path}/$action", body.toString().encodeToByteArray(),
            ).awaitWearable()
            JSONObject(reply.decodeToString())
        }

    override fun listen(onChanged: (String) -> Unit): () -> Unit {
        val listener = MessageClient.OnMessageReceivedListener { event ->
            if (event.path == WatchScoreboardProtocol.changed) onChanged(event.sourceNodeId)
        }
        messages.addListener(listener)
        return { messages.removeListener(listener) }
    }
}
