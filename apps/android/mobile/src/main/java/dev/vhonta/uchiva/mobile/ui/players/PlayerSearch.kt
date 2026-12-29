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
import dev.vhonta.uchiva.mobile.data.players.Player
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
        label = { Text("Find a player by name") },
        singleLine = true,
        enabled = enabled,
        modifier = Modifier.fillMaxWidth(),
    )
    if (state.query.isBlank()) return
    val result = state.current
    when {
        result == null -> Text("Searching…")
        result.isFailure -> {
            Text(result.exceptionOrNull()?.message ?: "Could not search for players.", color = MaterialTheme.colorScheme.error)
            TextButton(onClick = { state.retry++ }, enabled = enabled) { Text("Retry search") }
        }
        state.players.isEmpty() -> Text("No matching players.")
    }
}
