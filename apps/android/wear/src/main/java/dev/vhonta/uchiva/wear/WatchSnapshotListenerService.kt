package dev.vhonta.uchiva.wear

import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService
import dev.vhonta.uchiva.shared.scoreboard.WatchScoreboardProtocol
import dev.vhonta.uchiva.shared.scoreboard.WatchSnapshot
import dev.vhonta.uchiva.wear.data.WatchSnapshotBus
import org.json.JSONObject

class WatchSnapshotListenerService : WearableListenerService() {
    override fun onMessageReceived(messageEvent: MessageEvent) {
        if (messageEvent.path != WatchScoreboardProtocol.snapshotPush) return
        val snapshot = runCatching {
            WatchSnapshot.read(JSONObject(messageEvent.data.decodeToString()))
        }.getOrNull() ?: return
        WatchSnapshotBus.emit(snapshot)
    }

    override fun onDataChanged(dataEvents: DataEventBuffer) {
        try {
            for (event in dataEvents) {
                if (event.type != DataEvent.TYPE_CHANGED) continue
                if (event.dataItem.uri.path != WatchScoreboardProtocol.liveSnapshotDataPath) continue
                val json = DataMapItem.fromDataItem(event.dataItem).dataMap.getString("snapshot") ?: continue
                val snapshot = runCatching { WatchSnapshot.read(JSONObject(json)) }.getOrNull() ?: continue
                WatchSnapshotBus.emit(snapshot)
            }
        } finally {
            dataEvents.release()
        }
    }
}
