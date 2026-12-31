package dev.vhonta.uchiva.mobile.ui.profile

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.data.stats.ProfileStatsSummary
import dev.vhonta.uchiva.mobile.data.stats.StatsRepository
import dev.vhonta.uchiva.mobile.ui.i18n.ApiErrorMapper
import dev.vhonta.uchiva.mobile.ui.i18n.UiText
import dev.vhonta.uchiva.mobile.ui.session.SessionState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

internal class ProfileStatsState(
    private val scope: CoroutineScope,
    private val accountId: () -> String?,
    private val sessionVersion: () -> Int,
    private val fetchSummary: suspend () -> ProfileStatsSummary,
    private val onSessionError: suspend (ApiFailure) -> Unit,
) {
    constructor(
        scope: CoroutineScope,
        session: SessionState,
        repository: StatsRepository,
        onSessionError: suspend (ApiFailure) -> Unit,
    ) : this(
        scope = scope,
        accountId = { session.account?.player?.id },
        sessionVersion = { session.version },
        fetchSummary = { session.authenticated(repository::summary) },
        onSessionError = onSessionError,
    )

    var summary by mutableStateOf<ProfileStatsSummary?>(null)
        private set
    var loading by mutableStateOf(false)
        private set
    var error by mutableStateOf<UiText?>(null)
        private set

    private var owner: String? = null
    private var load: Job? = null
    private var generation = 0

    fun clear() {
        generation++
        load?.cancel()
        owner = null
        summary = null
        loading = false
        error = null
    }

    fun refresh() {
        val viewerId = accountId() ?: return
        if (owner != viewerId) clear()
        owner = viewerId
        load?.cancel()
        val started = ++generation
        val version = sessionVersion()
        val current = {
            generation == started && sessionVersion() == version && accountId() == owner
        }
        loading = true
        error = null
        load = scope.launch {
            try {
                val result = fetchSummary()
                if (current()) summary = result
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                if (current()) {
                    if (failure is ApiFailure && (failure.requiresSignIn || failure.code == "REGISTRATION_REQUIRED")) {
                        onSessionError(failure)
                    } else {
                        val fallback = UiText.Resource(R.string.error_stats_load)
                        error = if (failure is ApiFailure) ApiErrorMapper.map(failure, fallback) else fallback
                    }
                }
            } finally {
                if (current()) loading = false
            }
        }
    }
}
