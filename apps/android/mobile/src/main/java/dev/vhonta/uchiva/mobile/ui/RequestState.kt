package dev.vhonta.uchiva.mobile.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

internal class RequestState(
    private val scope: CoroutineScope,
    private val resetProfile: suspend (ApiFailure) -> Unit,
) {
    var busy by mutableStateOf(false)
        private set
    var message by mutableStateOf<String?>(null)
        private set

    fun showMessage(text: String) {
        message = text
    }

    fun clearMessage() {
        message = null
    }

    suspend fun handleError(error: Exception, fallback: String) {
        if (error is ApiFailure && (error.requiresSignIn || error.code == "REGISTRATION_REQUIRED")) {
            message = if (error.requiresSignIn) "Sign in again to continue." else error.message
            resetProfile(error)
        } else {
            message = if (error is ApiFailure) error.message else fallback
        }
    }

    fun run(
        fallback: String = "Could not complete the request. Try again.",
        operation: suspend () -> Unit,
    ) {
        if (busy) return
        busy = true
        clearMessage()
        scope.launch {
            try {
                operation()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                handleError(error, fallback)
            } finally {
                busy = false
            }
        }
    }
}
