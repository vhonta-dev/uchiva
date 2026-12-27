package dev.vhonta.uchiva.wear.data

import dev.vhonta.uchiva.shared.scoreboard.WatchSnapshot
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow

/**
 * Process-level bus bridging Wear OS background Data Layer updates (DataClient / MessageClient)
 * directly into the active WatchScoreboardState even while the watch is in ambient mode.
 */
internal object WatchSnapshotBus {
    private val _snapshots = MutableSharedFlow<WatchSnapshot>(replay = 1, extraBufferCapacity = 8)
    val snapshots: SharedFlow<WatchSnapshot> = _snapshots.asSharedFlow()

    fun emit(snapshot: WatchSnapshot) {
        _snapshots.tryEmit(snapshot)
    }
}
