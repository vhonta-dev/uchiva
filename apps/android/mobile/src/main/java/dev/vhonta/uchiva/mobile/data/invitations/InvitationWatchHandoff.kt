package dev.vhonta.uchiva.mobile.data.invitations

import android.content.Context
import com.google.android.gms.tasks.TaskCompletionSource
import com.google.android.gms.wearable.MessageClient
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

internal class InvitationWatchHandoff(
    context: Context,
    scope: CoroutineScope,
    pending: () -> String?,
    open: suspend (String) -> String,
) {
    private val messages = Wearable.getMessageClient(context)
    private val service = MessageClient.RpcService { _, path, payload ->
        val result = TaskCompletionSource<ByteArray>()
        val job = scope.launch {
            val reply = when (path) {
                "$prefix/pending" -> pending().orEmpty()
                "$prefix/open" -> {
                    val id = payload.decodeToString()
                    if (id.length == 36) open(id) else "unavailable"
                }
                else -> "unavailable"
            }
            result.trySetResult(reply.encodeToByteArray())
        }
        job.invokeOnCompletion { result.trySetResult("unavailable".encodeToByteArray()) }
        result.task
    }

    init {
        messages.addRpcService(service, prefix)
    }

    fun close() {
        messages.removeRpcService(service)
    }

    private companion object {
        const val prefix = "/ping-pong/invitations"
    }
}
