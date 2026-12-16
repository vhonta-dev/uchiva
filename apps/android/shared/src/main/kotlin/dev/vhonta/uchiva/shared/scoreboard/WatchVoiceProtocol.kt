package dev.vhonta.uchiva.shared.scoreboard

import com.google.android.gms.tasks.Task
import com.google.android.gms.wearable.ChannelClient
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.nio.ByteBuffer
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import org.json.JSONObject

internal object WatchVoiceProtocol {
    const val clipPath = "/ping-pong/voice/v1/clip"
    const val savePath = "/ping-pong/voice/v1/save"
    const val contentType = "application/vnd.ping-pong.voice"
    const val responseLimit = 4096
    const val clipTimeoutMillis = 20_000L

    private const val metadataLimit = 4096
    private const val maxClipBytes = 44 + 6 * 16000 * 2
    const val packetLimit = 4 + metadataLimit + maxClipBytes

    fun pack(metadata: JSONObject, wav: ByteArray): ByteArray {
        val json = metadata.toString().encodeToByteArray()
        require(json.size in 1..metadataLimit && wav.size in 45..maxClipBytes)
        return ByteBuffer.allocate(4 + json.size + wav.size).putInt(json.size).put(json).put(wav).array()
    }

    fun metadata(packet: ByteArray): JSONObject {
        require(packet.size in 49..packetLimit)
        val size = ByteBuffer.wrap(packet).int
        require(size in 1..metadataLimit && packet.size - 4 - size in 45..maxClipBytes)
        return JSONObject(packet.decodeToString(4, 4 + size, throwOnInvalidSequence = true))
    }
}

internal fun InputStream.readVoiceFrame(limit: Int): ByteArray {
    val input = DataInputStream(this)
    val length = input.readInt()
    require(length in 1..limit)
    return ByteArray(length).also(input::readFully)
}

internal fun OutputStream.writeVoiceFrame(bytes: ByteArray) {
    val output = DataOutputStream(this)
    output.writeInt(bytes.size)
    output.write(bytes)
    output.flush()
}

// Channel streams can block while the remote peer disappears. Close the channel on cancellation.
internal suspend fun <T> ChannelClient.useVoiceChannel(channel: ChannelClient.Channel, block: suspend () -> T): T =
    coroutineScope {
        suspendCancellableCoroutine { continuation ->
            continuation.invokeOnCancellation { close(channel) }
            launch {
                try {
                    continuation.resume(block())
                } catch (cancelled: CancellationException) {
                    continuation.cancel(cancelled)
                } catch (failure: Exception) {
                    continuation.resumeWithException(failure)
                } finally {
                    close(channel)
                }
            }
        }
    }

internal suspend fun <T> Task<T>.awaitWearable(): T = suspendCancellableCoroutine { continuation ->
    addOnCompleteListener { result ->
        when {
            result.isCanceled -> continuation.cancel()
            result.isSuccessful -> continuation.resume(result.result)
            else -> continuation.resumeWithException(result.exception ?: IllegalStateException("Data Layer request failed"))
        }
    }
}
