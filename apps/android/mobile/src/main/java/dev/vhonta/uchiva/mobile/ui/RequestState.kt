package dev.vhonta.uchiva.mobile.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.ui.i18n.ApiErrorMapper
import dev.vhonta.uchiva.mobile.ui.i18n.UiText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

internal class RequestState(
    private val scope: CoroutineScope,
    private val resetProfile: suspend (ApiFailure) -> Unit,
) {
    var busy by mutableStateOf(false)
        private set
    var message by mutableStateOf<UiText?>(null)
        private set

    fun showMessage(text: UiText) {
        message = text
    }

    fun clearMessage() {
        message = null
    }

    suspend fun handleError(
        error: Exception,
        fallback: UiText = UiText.Resource(R.string.error_generic),
    ) {
        if (error is ApiFailure && (error.requiresSignIn || error.code == "REGISTRATION_REQUIRED")) {
            message = if (error.requiresSignIn) {
                UiText.Resource(R.string.error_sign_in_again)
            } else {
                ApiErrorMapper.map(error, UiText.Resource(R.string.api_error_registration_profile_required))
            }
            resetProfile(error)
        } else {
            message = if (error is ApiFailure) ApiErrorMapper.map(error, fallback) else fallback
        }
    }

    fun run(
        fallback: UiText = UiText.Resource(R.string.error_generic),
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
