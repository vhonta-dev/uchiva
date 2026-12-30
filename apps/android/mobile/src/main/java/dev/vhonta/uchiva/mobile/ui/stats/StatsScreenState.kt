package dev.vhonta.uchiva.mobile.ui.stats

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.data.stats.PairStats
import dev.vhonta.uchiva.mobile.data.stats.StatsGame
import dev.vhonta.uchiva.mobile.data.stats.StatsGamePage
import dev.vhonta.uchiva.mobile.data.stats.StatsOpponent
import dev.vhonta.uchiva.mobile.data.stats.StatsRepository
import dev.vhonta.uchiva.mobile.ui.i18n.ApiErrorMapper
import dev.vhonta.uchiva.mobile.ui.i18n.UiText
import dev.vhonta.uchiva.mobile.ui.session.SessionState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import java.time.ZoneId

internal class StatsScreenState(
    private val scope: CoroutineScope,
    private val session: SessionState,
    private val repository: StatsRepository,
    private val onSessionError: suspend (ApiFailure) -> Unit,
) {
    var opponents by mutableStateOf<List<StatsOpponent>?>(null)
        private set
    var opponent by mutableStateOf<StatsOpponent?>(null)
        private set
    var record by mutableStateOf<PairStats?>(null)
        private set
    var gamePage by mutableStateOf<StatsGamePage?>(null)
        private set
    var game by mutableStateOf<StatsGame?>(null)
        private set
    var loading by mutableStateOf(false)
        private set
    var error by mutableStateOf<UiText?>(null)
        private set
    private var cursors by mutableStateOf<List<String>>(emptyList())
    val pageNumber get() = cursors.size + 1
    val hasPrevious get() = cursors.isNotEmpty()

    private var owner: String? = null
    private var preferredOpponent: StatsOpponent? = null
    private var load: Job? = null
    private var generation = 0

    fun clear() {
        generation++
        load?.cancel()
        owner = null
        preferredOpponent = null
        opponents = null
        opponent = null
        resetPair()
        loading = false
        error = null
    }

    fun open(preferred: StatsOpponent? = null) {
        preferredOpponent = preferred
        if (preferred != null && preferred.id != opponent?.id) {
            resetPair()
            opponent = preferred
        }
        refresh()
    }

    fun refresh() {
        val accountId = session.account?.player?.id ?: return
        if (owner != accountId) clear()
        owner = accountId
        request(UiText.Resource(R.string.error_stats_load)) { current ->
            val available = session.authenticated(repository::opponents)
            if (!current()) return@request
            opponents = available
            val target = preferredOpponent
            val selected = when {
                target != null -> available.find { it.id == target.id } ?: target
                else -> available.find { it.id == opponent?.id } ?: available.firstOrNull()
            }
            if (selected?.id != opponent?.id) resetPair()
            opponent = selected
            selected?.let { loadPair(it, current) }
        }
    }

    fun select(next: StatsOpponent) {
        if (next == opponent) return
        if (next !in opponents.orEmpty() && next != preferredOpponent) return
        preferredOpponent = null
        resetPair()
        opponent = next
        refreshPair()
    }

    fun refreshPair() {
        val selected = opponent ?: return
        request(UiText.Resource(R.string.error_stats_h2h_load)) { current -> loadPair(selected, current) }
    }

    fun retry() {
        when {
            opponents == null -> refresh()
            record == null || gamePage != null -> refreshPair()
            else -> showPage(cursors)
        }
    }

    fun nextPage() = gamePage?.nextCursor?.let { showPage(cursors + it) }
    fun previousPage() {
        if (hasPrevious) showPage(cursors.dropLast(1))
    }

    fun showGame(next: StatsGame) {
        game = next
    }

    fun closeGame() {
        game = null
    }

    private fun resetPair() {
        record = null
        gamePage = null
        game = null
        cursors = emptyList()
    }

    private suspend fun loadPair(selected: StatsOpponent, current: () -> Boolean) {
        val summary = session.authenticated {
            repository.headToHead(it, selected.id, ZoneId.systemDefault().id)
        }
        val cursor = cursors.lastOrNull()
        if (!current()) return
        record = summary
        val page = if (cursor == null) summary.firstPage
            else session.authenticated { repository.olderGames(it, selected.id, cursor) }
        if (current()) applyPage(page)
    }

    private fun showPage(next: List<String>) {
        val selected = opponent ?: return
        cursors = next
        gamePage = null
        val cursor = next.lastOrNull()
        request(UiText.Resource(R.string.error_stats_page_load)) { current ->
            val page = if (cursor == null) record?.firstPage
                else session.authenticated { repository.olderGames(it, selected.id, cursor) }
            if (current() && page != null) applyPage(page)
        }
    }

    private fun applyPage(page: StatsGamePage) {
        gamePage = page
        game = game?.let { chosen -> page.games.find { it.id == chosen.id } }
    }

    private fun request(message: UiText, run: suspend (() -> Boolean) -> Unit) {
        load?.cancel()
        val started = ++generation
        val version = session.version
        val current = { generation == started && session.version == version && session.account?.player?.id == owner }
        loading = true
        error = null
        load = scope.launch {
            try {
                run(current)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                if (current()) {
                    if (failure is ApiFailure && (failure.requiresSignIn || failure.code == "REGISTRATION_REQUIRED")) {
                        onSessionError(failure)
                    } else error = if (failure is ApiFailure) ApiErrorMapper.map(failure, message) else message
                }
            } finally {
                if (current()) loading = false
            }
        }
    }
}
