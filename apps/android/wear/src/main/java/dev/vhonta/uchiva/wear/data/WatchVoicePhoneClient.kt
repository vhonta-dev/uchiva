package dev.vhonta.uchiva.wear.data

import android.content.Context
import com.google.android.gms.wearable.Wearable
import dev.vhonta.uchiva.shared.scoreboard.WatchVoiceProtocol
import dev.vhonta.uchiva.shared.scoreboard.awaitWearable
import dev.vhonta.uchiva.shared.scoreboard.readVoiceFrame
import dev.vhonta.uchiva.shared.scoreboard.useVoiceChannel
import dev.vhonta.uchiva.shared.scoreboard.writeVoiceFrame
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.json.JSONObject

internal class WatchVoicePhoneClient(context: Context) {
    private val channels = Wearable.getChannelClient(context)
    private val messages = Wearable.getMessageClient(context)

    suspend fun transcribe(phoneId: String, metadata: JSONObject, wav: ByteArray): JSONObject = withTimeout(WatchVoiceProtocol.clipTimeoutMillis) {
        val packet = WatchVoiceProtocol.pack(metadata, wav)
        val channel = channels.openChannel(phoneId, WatchVoiceProtocol.clipPath).awaitWearable()
        channels.useVoiceChannel(channel) {
            channels.getOutputStream(channel).awaitWearable().use { output ->
                channels.getInputStream(channel).awaitWearable().use { input ->
                    withContext(Dispatchers.IO) {
                        output.writeVoiceFrame(packet)
                        val reply = input.readVoiceFrame(WatchVoiceProtocol.responseLimit)
                        output.write(1)
                        output.flush()
                        JSONObject(reply.decodeToString())
                    }
                }
            }
        }
    }

    suspend fun save(phoneId: String, request: JSONObject): JSONObject = withTimeout(12_000L) {
        val result = messages.sendRequest(phoneId, WatchVoiceProtocol.savePath, request.toString().encodeToByteArray())
            .awaitWearable()
        JSONObject(result.decodeToString())
    }
}
