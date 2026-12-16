package dev.vhonta.uchiva.mobile.data.competitions

import android.net.Uri
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.data.network.apiOrigin
import dev.vhonta.uchiva.mobile.data.network.readLimited
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.EOFException
import java.io.IOException
import java.io.Reader
import java.net.HttpURLConnection
import java.net.URL

internal sealed interface CompetitionEvent {
    data object Ready : CompetitionEvent
    data class Changed(val revision: Long) : CompetitionEvent
}

internal fun competitionEvents(id: String, bearer: String) = callbackFlow {
    val endpoint = "$apiOrigin/api/competitions/${Uri.encode(id)}/events"
    val connection = URL(endpoint).openConnection() as HttpURLConnection
    connection.instanceFollowRedirects = false
    connection.connectTimeout = 10_000
    connection.readTimeout = 40_000
    connection.setRequestProperty("Accept", "text/event-stream")
    connection.setRequestProperty("Authorization", "Bearer $bearer")

    val reader = launch(Dispatchers.IO) {
        try {
            val status = connection.responseCode
            if (status != 200) {
                val error = connection.errorStream?.use {
                    runCatching { JSONObject(it.readLimited(4096).toString(Charsets.UTF_8)) }.getOrNull()
                }
                throw ApiFailure(
                    status,
                    error?.optString("code")?.takeIf { it.isNotBlank() },
                    error?.optString("message")?.takeIf { it.isNotBlank() } ?: "Live updates are unavailable.",
                )
            }
            if (connection.contentType?.substringBefore(';') != "text/event-stream") {
                throw IOException("Expected a competition event stream")
            }

            connection.inputStream.bufferedReader(Charsets.UTF_8).use { input ->
                var event = ""
                var data = ""
                while (true) {
                    val line = input.readEventLine()
                    when {
                        line.isEmpty() -> {
                            when (event) {
                                "ready" -> trySend(CompetitionEvent.Ready)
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
        } catch (error: Exception) {
            close(error)
        } finally {
            connection.disconnect()
        }
    }

    awaitClose {
        reader.cancel()
        connection.disconnect()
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
