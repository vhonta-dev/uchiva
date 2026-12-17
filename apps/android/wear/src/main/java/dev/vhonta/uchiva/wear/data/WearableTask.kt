package dev.vhonta.uchiva.wear.data

import com.google.android.gms.tasks.Task
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

internal suspend fun <T> Task<T>.awaitWearable(): T = suspendCancellableCoroutine { continuation ->
    addOnCompleteListener { result ->
        when {
            result.isCanceled -> continuation.cancel()
            result.isSuccessful -> continuation.resume(result.result)
            else -> continuation.resumeWithException(result.exception ?: IllegalStateException("Data Layer request failed"))
        }
    }
}
