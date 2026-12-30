package dev.vhonta.uchiva.mobile.ui.players

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.data.players.Player
import dev.vhonta.uchiva.mobile.ui.i18n.ApiErrorMapper
import dev.vhonta.uchiva.mobile.ui.i18n.UiText
import dev.vhonta.uchiva.mobile.ui.i18n.asString
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay

internal class PlayerSearchState {
    var input by mutableStateOf("")
    var retry by mutableIntStateOf(0)
    var result by mutableStateOf<Pair<String, Result<List<Player>>>?>(null)
    val query get() = input.trim()
    val current get() = result?.takeIf { it.first == query }?.second
    val players get() = current?.getOrNull().orEmpty()
}

@Composable
internal fun rememberPlayerSearch(viewerId: String, directory: PlayerDirectoryState): PlayerSearchState {
    val state = remember(viewerId) { PlayerSearchState() }
    val query = state.query
    LaunchedEffect(viewerId, query, state.retry) {
        state.result = null
        if (query.isBlank()) return@LaunchedEffect
        delay(300)
        state.result = try {
            val players = directory.search(query)
            query to Result.success(players)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            query to Result.failure(error)
        }
    }
    return state
}

@Composable
internal fun PlayerSearch(state: PlayerSearchState, enabled: Boolean) {
    OutlinedTextField(
        value = state.input,
        onValueChange = { if (it.length <= 160) state.input = it },
        label = { Text(stringResource(R.string.players_search_label)) },
        singleLine = true,
        enabled = enabled,
        modifier = Modifier.fillMaxWidth(),
    )
    if (state.query.isBlank()) return
    val result = state.current
    when {
        result == null -> Text(stringResource(R.string.players_searching))
        result.isFailure -> {
            val failure = result.exceptionOrNull()
            val errorText = if (failure is ApiFailure) {
                ApiErrorMapper.map(failure, UiText.Resource(R.string.players_search_failed)).asString()
            } else {
                stringResource(R.string.players_search_failed)
            }
            Text(errorText, color = MaterialTheme.colorScheme.error)
            TextButton(onClick = { state.retry++ }, enabled = enabled) {
                Text(stringResource(R.string.players_retry_search))
            }
        }
        state.players.isEmpty() -> Text(stringResource(R.string.players_no_matches))
    }
}
