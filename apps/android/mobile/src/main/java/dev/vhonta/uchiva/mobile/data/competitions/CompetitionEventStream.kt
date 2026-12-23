package dev.vhonta.uchiva.mobile.data.competitions

import android.net.Uri
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.data.network.apiOrigin
import dev.vhonta.uchiva.mobile.data.network.httpClient
import dev.vhonta.uchiva.mobile.data.network.readLimited
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.launch
import okhttp3.CacheControl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.Request
import org.json.JSONObject
import java.io.EOFException
import java.io.IOException
import java.io.Reader
import java.util.concurrent.TimeUnit

internal sealed interface CompetitionEvent {
    data class Ready(val revision: Long?) : CompetitionEvent
    data object Heartbeat : CompetitionEvent
    data class Changed(val revision: Long) : CompetitionEvent
}

internal fun competitionEvents(id: String, bearer: String) = callbackFlow {
    val httpUrl = "$apiOrigin/api/competitions/${Uri.encode(id)}/events".toHttpUrl()
    check(httpUrl.scheme == "https") { "Requests must use HTTPS" }

    val request = Request.Builder()
        .url(httpUrl)
        .header("Accept", "text/event-stream")
        .header("Authorization", "Bearer $bearer")
        .cacheControl(CacheControl.FORCE_NETWORK)
        .build()

    val client = httpClient().newBuilder()
        .readTimeout(45, TimeUnit.SECONDS)
        .build()
    val call = client.newCall(request)

    val reader = launch(Dispatchers.IO) {
        try {
            call.execute().use { response ->
                val status = response.code
                if (status != 200) {
                    val error = response.body?.byteStream()?.use {
                        runCatching { JSONObject(it.readLimited(4096).toString(Charsets.UTF_8)) }.getOrNull()
                    }
                    throw ApiFailure(
                        status,
                        error?.optString("code")?.takeIf { it.isNotBlank() },
                        error?.optString("message")?.takeIf { it.isNotBlank() } ?: "Live updates are unavailable.",
                    )
                }
                if (response.header("Content-Type")?.substringBefore(';')?.trim() != "text/event-stream") {
                    throw IOException("Expected a competition event stream")
                }

                val stream = response.body?.byteStream() ?: throw EOFException("Competition stream ended")
                stream.bufferedReader(Charsets.UTF_8).use { input ->
                    var event = ""
                    var data = ""
                    while (true) {
                        val line = input.readEventLine()
                        when {
                            line.isEmpty() -> {
                                when (event) {
                                    "ready" -> {
                                        val revision = runCatching {
                                            JSONObject(data).takeIf { !it.isNull("revision") }?.getLong("revision")
                                        }.getOrNull()?.takeIf { it >= 0 }
                                        trySend(CompetitionEvent.Ready(revision))
                                    }
                                    "heartbeat" -> trySend(CompetitionEvent.Heartbeat)
                                    "competition-changed" -> {
                                        val revision = runCatching { JSONObject(data).getLong("revision") }.getOrNull()
                                        if (revision != null && revision >= 0) trySend(CompetitionEvent.Changed(revision))
                                    }
                                }
                                event = ""
                                data = ""
                            }
                            line.startsWith("event:") -> event = line.substringAfter(':').trimStart()
                            line.startsWith("data:") -> data = line.substringAfter(':').trimStart()
                        }
                    }
                }
            }
        } catch (error: Exception) {
            close(error)
        }
    }

    awaitClose {
        call.cancel()
        reader.cancel()
    }
}

private fun Reader.readEventLine(): String {
    val line = StringBuilder()
    while (line.length < 1024) {
        when (val character = read()) {
            -1 -> throw EOFException("Competition stream ended")
            '\n'.code -> return line.toString().removeSuffix("\r")
            else -> line.append(character.toChar())
        }
    }
    throw IOException("Competition event line is too large")
}
