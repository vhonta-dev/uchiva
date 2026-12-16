package dev.vhonta.uchiva.mobile.data.watch

import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.TaskCompletionSource
import com.google.android.gms.wearable.ChannelClient
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.WearableListenerService
import dev.vhonta.uchiva.mobile.app.UchivaApplication
import dev.vhonta.uchiva.shared.scoreboard.WatchVoiceProtocol
import dev.vhonta.uchiva.shared.scoreboard.awaitWearable
import dev.vhonta.uchiva.shared.scoreboard.readVoiceFrame
import dev.vhonta.uchiva.shared.scoreboard.useVoiceChannel
import dev.vhonta.uchiva.shared.scoreboard.writeVoiceFrame
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject

class WatchVoiceService : WearableListenerService() {
    private val app get() = application as UchivaApplication

    override fun onChannelOpened(channel: ChannelClient.Channel) {
        val client = Wearable.getChannelClient(this)
        if (channel.path != WatchVoiceProtocol.clipPath) {
            client.close(channel)
            return
        }
        app.watchScope.launch {
            try {
                withTimeoutOrNull(WatchVoiceProtocol.clipTimeoutMillis) {
                    client.useVoiceChannel(channel) {
                        client.getInputStream(channel).awaitWearable().use { input ->
                            client.getOutputStream(channel).awaitWearable().use { output ->
                                val packet = withContext(Dispatchers.IO) { input.readVoiceFrame(WatchVoiceProtocol.packetLimit) }
                                val result = app.watchVoice.prepare(channel.nodeId, packet)
                                withContext(Dispatchers.IO) {
                                    output.writeVoiceFrame(result.toString().encodeToByteArray())
                                    input.read() // Keep the channel open until the watch has received the reply.
                                }
                            }
                        }
                    }
                }
            } catch (_: java.io.IOException) {
                // The watch ended the session or disconnected before receiving a reply.
            } catch (_: IllegalArgumentException) {
                client.close(channel)
            } catch (_: com.google.android.gms.common.api.ApiException) {
                client.close(channel)
            }
        }
    }

    override fun onRequest(nodeId: String, path: String, request: ByteArray): Task<ByteArray> {
        val response = TaskCompletionSource<ByteArray>()
        val job = app.watchScope.launch {
            val data = runCatching { JSONObject(request.decodeToString()) }.getOrNull()
            if (path == WatchVoiceProtocol.savePath && data != null) {
                response.trySetResult(app.watchVoice.save(nodeId, data).toString().encodeToByteArray())
            }
        }
        job.invokeOnCompletion { response.trySetResult("""{"status":"unavailable"}""".encodeToByteArray()) }
        return response.task
    }
}
