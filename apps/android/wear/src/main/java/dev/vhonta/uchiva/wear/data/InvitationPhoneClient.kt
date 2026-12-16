package dev.vhonta.uchiva.wear.data

import android.content.Context
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.Wearable
import dev.vhonta.uchiva.shared.scoreboard.awaitWearable
import kotlinx.coroutines.withTimeout

internal data class LegacyInvitation(val phoneId: String?, val invitationId: String?)

/** The invitation path of phone builds without the scoreboard capability. */
internal interface InvitationPhone {
    suspend fun pending(): LegacyInvitation
    suspend fun open(phoneId: String, id: String): String
}

internal class InvitationPhoneClient(context: Context) : InvitationPhone {
    private val capabilities = Wearable.getCapabilityClient(context)
    private val messages = Wearable.getMessageClient(context)

    override suspend fun pending(): LegacyInvitation {
        val phones = withTimeout(4_000L) {
            capabilities.getCapability("ping_pong_invitation_phone", CapabilityClient.FILTER_REACHABLE).awaitWearable().nodes
        }
        val phone = phones.firstOrNull { it.isNearby } ?: phones.firstOrNull() ?: return LegacyInvitation(null, null)
        val invitation = request(phone.id, "pending", "").takeIf { it.length == 36 }
        return LegacyInvitation(phone.id, invitation)
    }

    override suspend fun open(phoneId: String, id: String): String = request(phoneId, "open", id)

    private suspend fun request(phoneId: String, action: String, data: String): String = withTimeout(4_000L) {
        messages.sendRequest(phoneId, "/ping-pong/invitations/$action", data.encodeToByteArray())
            .awaitWearable().decodeToString()
    }
}
