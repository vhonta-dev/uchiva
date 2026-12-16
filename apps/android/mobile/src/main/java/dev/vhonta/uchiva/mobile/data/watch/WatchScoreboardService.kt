package dev.vhonta.uchiva.mobile.data.watch

import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.TaskCompletionSource
import com.google.android.gms.wearable.WearableListenerService
import dev.vhonta.uchiva.mobile.app.UchivaApplication
import kotlinx.coroutines.launch

class WatchScoreboardService : WearableListenerService() {
    override fun onRequest(nodeId: String, path: String, request: ByteArray): Task<ByteArray> {
        val app = application as UchivaApplication
        val response = TaskCompletionSource<ByteArray>()
        val job = app.watchScope.launch {
            val reply = app.watchScoreboard.request(nodeId, path, request)
            response.trySetResult(reply.toString().encodeToByteArray())
        }
        job.invokeOnCompletion {
            response.trySetResult("""{"status":"unavailable"}""".encodeToByteArray())
        }
        return response.task
    }
}
