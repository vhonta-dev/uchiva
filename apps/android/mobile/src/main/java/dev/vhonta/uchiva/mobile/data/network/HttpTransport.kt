package dev.vhonta.uchiva.mobile.data.network

import dev.vhonta.uchiva.mobile.BuildConfig
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

internal val applicationSessions = BuildConfig.APPLICATION_SESSION_ORIGIN.isNotEmpty()
internal val apiOrigin = BuildConfig.APPLICATION_SESSION_ORIGIN.ifEmpty { "https://uchiva.vhonta.dev" }

internal class ApiFailure(
    val status: Int,
    val code: String?,
    message: String,
) : Exception(message) {
    val requiresSignIn: Boolean
        get() = status in 300..399 || status == 401 || (status == 403 && (code == null || code == "ACCOUNT_DELETION_PENDING"))
}

internal fun requestJson(
    endpoint: String,
    contentType: String? = null,
    body: String? = null,
    bearer: String? = null,
): JSONObject {
    val bytes = requestBytes(endpoint, contentType, body?.toByteArray(Charsets.UTF_8), bearer)
    return JSONObject(bytes.toString(Charsets.UTF_8))
}

internal fun requestBytes(
    endpoint: String,
    contentType: String? = null,
    body: ByteArray? = null,
    bearer: String? = null,
    accept: String = "application/json",
    responseLimit: Int = 0,
    readTimeoutMillis: Int = 10_000,
    connectTimeoutMillis: Int = 10_000,
): ByteArray {
    val url = URL(endpoint)
    check(url.protocol == "https") { "Requests must use HTTPS" }
    val connection = url.openConnection() as HttpURLConnection
    try {
        connection.instanceFollowRedirects = false
        connection.connectTimeout = connectTimeoutMillis
        connection.readTimeout = readTimeoutMillis
        connection.setRequestProperty("Accept", accept)
        if (bearer != null) connection.setRequestProperty("Authorization", "Bearer $bearer")
        if (body != null) {
            connection.requestMethod = "POST"
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", contentType)
            connection.setFixedLengthStreamingMode(body.size)
            connection.outputStream.use { it.write(body) }
        }
        val status = connection.responseCode
        if (status !in 200..299) {
            val error = connection.errorStream?.bufferedReader()?.use { reader ->
                runCatching { JSONObject(reader.readText()) }.getOrNull()
            }
            throw ApiFailure(
                status,
                error?.optString("code")?.takeIf { it.isNotBlank() },
                error?.optString("message")?.takeIf { it.isNotBlank() } ?: "Request failed (HTTP $status).",
            )
        }
        return connection.inputStream.use {
            if (responseLimit == 0) it.readBytes()
            else it.readLimited(responseLimit)
        }
    } finally {
        connection.disconnect()
    }
}

internal fun <T> JSONArray.objects(transform: (JSONObject) -> T): List<T> =
    List(length()) { transform(getJSONObject(it)) }

internal fun apiRequest(token: String, path: String, body: JSONObject? = null): JSONObject =
    requestJson("${apiOrigin}/api/$path", "application/json", body?.toString(), token)

internal fun java.io.InputStream.readLimited(limit: Int): ByteArray {
    val output = java.io.ByteArrayOutputStream()
    val buffer = ByteArray(8192)
    while (true) {
        val count = read(buffer)
        if (count < 0) return output.toByteArray()
        if (count > limit - output.size()) throw ApiFailure(413, "PHOTO_TOO_LARGE", "Choose a photo under 5 MB.")
        output.write(buffer, 0, count)
    }
}
