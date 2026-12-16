package dev.vhonta.uchiva.shared.scoreboard

import android.os.SystemClock
import android.util.Log
import org.json.JSONObject

internal enum class VoiceStage { Session, Capture, WatchRelay, WatchSave, PhonePrepare, PhoneSave }

internal enum class VoiceOutcome {
    Started, Ready, Captured, Discarded, Busy, Delivered, Unclear, Preview, Rejected, Saved,
    Unconfirmed, Failed, TimedOut, Cancelled, Background, Locked, Muted, ScopeChanged, PermissionLost, LinkLost,
}

internal fun recordVoice(
    stage: VoiceStage,
    outcome: VoiceOutcome,
    started: Long,
    sessionId: String,
    utteranceId: String? = null,
) {
    val event = JSONObject()
        .put("stage", stage.name)
        .put("outcome", outcome.name)
        .put("elapsedMs", SystemClock.elapsedRealtime() - started)
        .put("sessionId", sessionId)
        .put("utteranceId", utteranceId)
    Log.i("UchivaVoice", event.toString())
}
