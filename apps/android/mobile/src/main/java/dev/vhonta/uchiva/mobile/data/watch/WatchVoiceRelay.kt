package dev.vhonta.uchiva.mobile.data.watch

import dev.vhonta.uchiva.mobile.BuildConfig

import android.os.SystemClock
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.data.network.apiOrigin
import dev.vhonta.uchiva.mobile.data.network.apiRequest
import dev.vhonta.uchiva.mobile.data.network.requestBytes
import dev.vhonta.uchiva.mobile.ui.session.SessionState
import dev.vhonta.uchiva.shared.scoreboard.VoiceOutcome
import dev.vhonta.uchiva.shared.scoreboard.VoiceStage
import dev.vhonta.uchiva.shared.scoreboard.WatchGame
import dev.vhonta.uchiva.shared.scoreboard.WatchVoiceProtocol
import dev.vhonta.uchiva.shared.scoreboard.recordVoice
import dev.vhonta.uchiva.shared.scoreboard.uuid
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

internal class WatchVoiceRelay(private val session: SessionState) {
    private data class Action(val game: WatchGame, val sessionId: String, val utteranceId: String) {
        val path get() = "competitions/${game.competitionId}/games/${game.gameId}/voice"
        fun saveRequest() = JSONObject().put("sessionId", sessionId).put("utteranceId", utteranceId)
    }

    private data class Prepared(val nodeId: String, val applicationVersion: Int, val expiresAt: Long)
    private val pending = mutableMapOf<Action, Prepared>()

    suspend fun prepare(nodeId: String, packet: ByteArray): JSONObject =
        relay(VoiceStage.PhonePrepare, { readAction(WatchVoiceProtocol.metadata(packet)) }) { action ->
            if (!signedInFor(action.game)) return@relay outcome("signed_out", "Sign in to Uchiva on your phone.")
            val version = session.version
            val result = session.authenticated { token ->
                withContext(Dispatchers.IO) {
                    val data = requestBytes("$apiOrigin/api/${action.path}/prepare", WatchVoiceProtocol.contentType,
                        packet, bearer = token, responseLimit = WatchVoiceProtocol.responseLimit, readTimeoutMillis = 15_000)
                    JSONObject(data.decodeToString())
                }
            }
            if (result.optString("status") == "ready") {
                val now = SystemClock.elapsedRealtime()
                pending.entries.removeAll { it.value.expiresAt <= now }
                if (pending.size >= 128) return@relay outcome("rejected", "Too many active voice commands. Try again.")
                pending[action] = Prepared(nodeId, version, now + 30_000)
            }
            result
        }

    suspend fun save(nodeId: String, request: JSONObject): JSONObject =
        relay(VoiceStage.PhoneSave, { readAction(request) }) { action ->
            if (!signedInFor(action.game)) return@relay outcome("signed_out", "Sign in to Uchiva on your phone.")
            val prepared = pending[action]
            if (prepared == null || prepared.nodeId != nodeId || prepared.applicationVersion != session.version ||
                prepared.expiresAt <= SystemClock.elapsedRealtime()
            ) return@relay outcome("rejected", "The voice command expired. Say it again.")
            session.authenticated { token ->
                withContext(Dispatchers.IO) { apiRequest(token, "${action.path}/save", action.saveRequest()) }
                WatchScoreboardApiClient(token).saved(action.game, action.utteranceId)
            }
        }

    private suspend fun signedInFor(game: WatchGame): Boolean {
        session.loadProfile(onlyIfMissing = true)
        return session.account?.player?.id == game.accountId
    }

    private fun readAction(input: JSONObject) = Action(WatchGame.read(input), input.uuid("sessionId"), input.uuid("utteranceId"))

    private suspend fun relay(
        stage: VoiceStage,
        read: () -> Action,
        block: suspend (Action) -> JSONObject,
    ): JSONObject {
        val started = SystemClock.elapsedRealtime()
        var action: Action? = null
        var diagnostic = VoiceOutcome.Failed
        try {
            action = read()
            val result = block(action)
            diagnostic = when (result.optString("status")) {
                "ready" -> VoiceOutcome.Ready
                "preview" -> VoiceOutcome.Preview
                "unclear" -> VoiceOutcome.Unclear
                "saved" -> VoiceOutcome.Saved
                "signed_out", "rejected", "ineligible" -> VoiceOutcome.Rejected
                else -> VoiceOutcome.Failed
            }
            return result
        } catch (cancelled: CancellationException) {
            diagnostic = VoiceOutcome.Cancelled
            throw cancelled
        } catch (failure: ApiFailure) {
            return when {
                failure.requiresSignIn -> {
                    diagnostic = VoiceOutcome.Rejected
                    outcome("signed_out", "Sign in to Uchiva on your phone.")
                }
                failure.code == "VOICE_GAME_UNAVAILABLE" -> outcome("unavailable", failure.message.orEmpty())
                failure.status in 400..499 && failure.status !in listOf(408, 429) -> {
                    diagnostic = VoiceOutcome.Rejected
                    outcome("rejected", failure.message.orEmpty())
                }
                else -> outcome("unavailable", failure.message.orEmpty())
            }
        } catch (_: Exception) {
            return outcome("unavailable", "Could not reach the voice scoring service.")
        } finally {
            if (BuildConfig.DEBUG) {
                action?.let { recordVoice(stage, diagnostic, started, it.sessionId, it.utteranceId) }
            }
        }
    }

    private fun outcome(status: String, message: String) = JSONObject().put("status", status).put("message", message)
}
