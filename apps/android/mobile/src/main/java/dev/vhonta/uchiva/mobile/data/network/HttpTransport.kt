package dev.vhonta.uchiva.mobile.data.network

import dev.vhonta.uchiva.mobile.BuildConfig
import okhttp3.Cache
import okhttp3.CacheControl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

internal val apiOrigin = BuildConfig.APPLICATION_SESSION_ORIGIN

private const val DEFAULT_TIMEOUT_MILLIS = 10_000L
private const val HTTP_CACHE_BYTES = 32L * 1024L * 1024L

@Volatile
private var sharedClient: OkHttpClient = buildBaseClient(cache = null)

private fun buildBaseClient(cache: Cache?): OkHttpClient = OkHttpClient.Builder()
    .followRedirects(false)
    .followSslRedirects(false)
    .connectTimeout(DEFAULT_TIMEOUT_MILLIS, TimeUnit.MILLISECONDS)
    .readTimeout(DEFAULT_TIMEOUT_MILLIS, TimeUnit.MILLISECONDS)
    .writeTimeout(DEFAULT_TIMEOUT_MILLIS, TimeUnit.MILLISECONDS)
    .apply { if (cache != null) cache(cache) }
    .build()

internal fun configureHttpCache(cacheDir: File) {
    val directory = File(cacheDir, "uchiva-http-cache")
    sharedClient = sharedClient.newBuilder()
        .cache(Cache(directory, HTTP_CACHE_BYTES))
        .build()
}

internal fun httpClient(): OkHttpClient = sharedClient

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
    method: String? = null,
): JSONObject {
    val bytes = requestBytes(endpoint, contentType, body?.toByteArray(Charsets.UTF_8), bearer, method = method)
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
    allowCache: Boolean = false,
    method: String? = null,
): ByteArray {
    val httpUrl = endpoint.toHttpUrl()
    check(httpUrl.scheme == "https") { "Requests must use HTTPS" }

    val requestBuilder = Request.Builder()
        .url(httpUrl)
        .header("Accept", accept)
    if (bearer != null) {
        requestBuilder.header("Authorization", "Bearer $bearer")
    }
    if (!allowCache || body != null || method != null) {
        requestBuilder.cacheControl(CacheControl.FORCE_NETWORK)
    }
    when {
        method == "DELETE" -> requestBuilder.delete(body?.toRequestBody(contentType?.toMediaType()))
        body != null -> requestBuilder.post(body.toRequestBody(contentType?.toMediaType()))
    }

    val client = if (readTimeoutMillis.toLong() == DEFAULT_TIMEOUT_MILLIS &&
        connectTimeoutMillis.toLong() == DEFAULT_TIMEOUT_MILLIS
    ) {
        sharedClient
    } else {
        sharedClient.newBuilder()
            .connectTimeout(connectTimeoutMillis.toLong(), TimeUnit.MILLISECONDS)
            .readTimeout(readTimeoutMillis.toLong(), TimeUnit.MILLISECONDS)
            .build()
    }

    client.newCall(requestBuilder.build()).execute().use { response ->
        val status = response.code
        if (status !in 200..299) {
            val error = response.body?.byteStream()?.use { stream ->
                runCatching { JSONObject(stream.readLimited(16 * 1024).toString(Charsets.UTF_8)) }.getOrNull()
            }
            throw ApiFailure(
                status,
                error?.optString("code")?.takeIf { it.isNotBlank() },
                error?.optString("message")?.takeIf { it.isNotBlank() } ?: "Request failed (HTTP $status).",
            )
        }
        val responseBody = response.body ?: return ByteArray(0)
        return if (responseLimit == 0) {
            responseBody.bytes()
        } else {
            responseBody.byteStream().use { it.readLimited(responseLimit) }
        }
    }
}

internal fun <T> JSONArray.objects(transform: (JSONObject) -> T): List<T> =
    List(length()) { transform(getJSONObject(it)) }

internal fun apiRequest(token: String, path: String, body: JSONObject? = null, method: String? = null): JSONObject =
    requestJson("${apiOrigin}/api/$path", "application/json", body?.toString(), token, method)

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
