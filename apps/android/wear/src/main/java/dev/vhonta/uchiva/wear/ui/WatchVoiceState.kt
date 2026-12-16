package dev.vhonta.uchiva.wear.ui

import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import dev.vhonta.uchiva.shared.scoreboard.VoiceOutcome
import dev.vhonta.uchiva.shared.scoreboard.VoiceStage
import dev.vhonta.uchiva.shared.scoreboard.WatchGame
import dev.vhonta.uchiva.shared.scoreboard.recordVoice as logVoice
import dev.vhonta.uchiva.wear.BuildConfig
import dev.vhonta.uchiva.wear.data.WatchAudioCapture
import dev.vhonta.uchiva.wear.data.WatchCapture
import dev.vhonta.uchiva.wear.data.WatchVoicePhoneClient
import dev.vhonta.uchiva.wear.data.WatchVoicePreferences
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject

internal enum class VoiceActivity(val description: String) {
    Listening("Listening for a command"),
    Recording("Recording a command"),
    Waiting("Waiting for a response"),
    Failed("Voice command failed. Try again."),
    Unconfirmed("Save unconfirmed. Check the score."),
}

private fun recordVoice(
    stage: VoiceStage,
    outcome: VoiceOutcome,
    started: Long,
    sessionId: String,
    utteranceId: String? = null,
) {
    if (BuildConfig.DEBUG) logVoice(stage, outcome, started, sessionId, utteranceId)
}

internal class WatchVoiceState(
    private val scope: CoroutineScope,
    private val scoreboard: WatchScoreboardState,
    private val capture: WatchAudioCapture,
    private val phone: WatchVoicePhoneClient,
    private val preferences: WatchVoicePreferences,
    private val isWatchLocked: () -> Boolean,
    private val hasMicrophonePermission: () -> Boolean,
    private val suppressCapture: () -> Boolean,
    private val onSaved: () -> Unit,
    private val onTryAgain: () -> Unit,
) {
    private data class Utterance(
        val historyVersion: Long,
        val id: String = UUID.randomUUID().toString(),
        val started: Long = SystemClock.elapsedRealtime(),
    )

    private class Session(
        val game: WatchGame,
        val phoneId: String,
        val preview: Boolean,
    ) {
        val id = UUID.randomUUID().toString()
        val started = SystemClock.elapsedRealtime()
        var utterance: Utterance? = null
        var captureReady = false
        var request: Job? = null
        var captureActivity by mutableStateOf<VoiceActivity?>(null)
        var waiting by mutableStateOf(false)
    }

    private var session by mutableStateOf<Session?>(null)
    private var listening: Job? = null
    private var foreground: Job? = null
    private var previewGame: WatchGame? = null
    private val enabledAccounts = mutableStateMapOf<String, Boolean>()
    private val pendingSaves = mutableStateMapOf<WatchGame, String?>()
    private var scoreCheck by mutableStateOf<Pair<WatchGame, Long>?>(null)
    private var recoverAfterRead: Pair<WatchGame, Long>? = null
    private var retryAt = 0L
    private var feedbackActivity by mutableStateOf<VoiceActivity?>(null)
    private var feedbackTimer: Job? = null
    val active get() = session != null
    val preview get() = session?.preview == true
    val activity get() = if (session?.waiting == true) VoiceActivity.Waiting
        else feedbackActivity ?: session?.captureActivity
    var status by mutableStateOf<String?>(null)
        private set
    var lastHeard by mutableStateOf<String?>(null)
        private set
    var microphoneAllowed by mutableStateOf(false)
        private set

    init {
        scope.launch {
            snapshotFlow { scoreboard.voiceGame }.collect { game ->
                val current = session
                if (current != null && current.game != game) stopUnavailable(current.game)
            }
        }
        scope.launch {
            snapshotFlow { scoreboard.selected }.collect {
                if (previewGame != it) previewGame = null
                if (scoreCheck?.first != it) scoreCheck = null
                if (session == null) {
                    clearFeedback()
                    status = null
                    lastHeard = null
                }
            }
        }
    }

    fun permissionDenied() {
        microphoneAllowed = false
        status = "Allow microphone access in Settings to use voice scoring."
    }

    fun enabled(game: WatchGame): Boolean = enabledAccounts[game.accountId] ?: preferences.enabled(game.accountId)

    fun enable(game: WatchGame) {
        if (scoreboard.selected != game) return
        preferences.setEnabled(game.accountId, true)
        enabledAccounts[game.accountId] = true
        reconcileCapture()
    }

    fun mute(game: WatchGame) {
        preferences.setEnabled(game.accountId, false)
        enabledAccounts[game.accountId] = false
        stopCapture("Voice muted", VoiceOutcome.Muted)
    }

    fun preview(game: WatchGame) {
        if (scoreboard.voiceGame != game || pendingSave(game) != null) return
        stopCapture("Opening preview…")
        previewGame = game
        reconcileCapture()
    }

    fun closePreview() {
        previewGame = null
        stopCapture("Preview closed")
        reconcileCapture()
    }

    fun enterForeground() {
        if (foreground?.isActive == true) return
        foreground = scope.launch {
            while (true) {
                reconcileCapture()
                delay(500L)
            }
        }
    }

    fun leaveForeground() {
        foreground?.cancel()
        foreground = null
        previewGame = null
        scoreCheck = null
        stopCapture("Voice paused while the watch app is in the background.", VoiceOutcome.Background)
    }

    fun pendingSave(game: WatchGame): String? =
        if (pendingSaves.containsKey(game)) pendingSaves[game] else preferences.pendingSave(game)

    fun checkScore(game: WatchGame) {
        if (scoreboard.selected != game || pendingSave(game) == null) return
        scoreCheck = game to scoreboard.snapshotReads
        scoreboard.refreshVoiceScore()
    }

    fun scoreChecked(game: WatchGame): Boolean = scoreCheck?.let { (checked, baseline) ->
        checked == game && scoreboard.snapshotReads > baseline && scoreboard.connection == null
    } == true

    fun resumeAfterCheck(game: WatchGame) {
        if (scoreboard.selected != game || !scoreChecked(game)) return
        clearPendingSave(game)
        scoreCheck = null
        status = null
        reconcileCapture()
    }

    private fun reconcileCapture() {
        microphoneAllowed = hasMicrophonePermission()
        val current = session
        if (current != null) {
            if (!isCurrent(current)) stopUnavailable(current.game)
            return
        }
        if (foreground?.isActive != true || isWatchLocked()) return
        val game = scoreboard.selected ?: return
        val pending = pendingSave(game)
        if (pending != null) {
            if (scoreboard.snapshot?.confirmedActionId != pending) return
            clearPendingSave(game)
            scoreCheck = null
            status = "Score change confirmed."
            onSaved()
        }
        if (scoreboard.voiceGame != game || !microphoneAllowed ||
            listening?.isCompleted == false || !scoreboard.canWrite
        ) return
        val preview = previewGame == game
        if (!preview && !enabled(game)) return
        if (recoverAfterRead?.let { (failedGame, reads) ->
                failedGame == game && (scoreboard.snapshotReads <= reads || SystemClock.elapsedRealtime() < retryAt)
            } == true
        ) return
        start(game, preview)
    }

    private fun start(game: WatchGame, preview: Boolean) {
        val phoneId = scoreboard.voicePhoneId
        if (phoneId == null) return

        val current = Session(game, phoneId, preview)
        clearFeedback()
        session = current
        recordVoice(VoiceStage.Session, VoiceOutcome.Started, current.started, current.id)
        status = "Opening microphone…"
        lastHeard = null
        listening = scope.launch {
            try {
                capture.listen(suppressCapture) { event -> if (isCurrent(current)) onCapture(current, event) }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: SecurityException) {
                retryAfterRefresh(current, "Allow microphone access to use voice scoring.")
            } catch (_: Exception) {
                retryAfterRefresh(current, "Could not capture speech from the watch microphone.")
            }
        }
    }

    private fun onCapture(current: Session, event: WatchCapture) {
        when (event) {
            WatchCapture.Ready -> {
                finishCapture(current, VoiceOutcome.Discarded)
                if (!current.captureReady) {
                    current.captureReady = true
                    recordVoice(VoiceStage.Capture, VoiceOutcome.Ready, current.started, current.id)
                }
                recoverAfterRead = null
                current.captureActivity = VoiceActivity.Listening
                if (feedbackActivity == null) status = "Listening…"
            }
            WatchCapture.Speech -> {
                clearFeedback()
                current.captureActivity = VoiceActivity.Recording
                current.utterance = Utterance(scoreboard.snapshot?.historyVersion ?: 0L)
                if (current.request?.isActive != true) status = "Speech detected…"
            }
            WatchCapture.Discarded -> {
                finishCapture(current, VoiceOutcome.Discarded)
                current.captureActivity = VoiceActivity.Listening
                if (current.request?.isActive != true) {
                    status = "Say one short command at a time."
                    retryFeedback(current)
                }
            }
            is WatchCapture.Clip -> {
                current.captureActivity = VoiceActivity.Listening
                if (current.request?.isActive == true) {
                    finishCapture(current, VoiceOutcome.Busy)
                    status = "Still processing. Try the command again."
                    return
                }
                val utterance = finishCapture(current, VoiceOutcome.Captured) ?: return
                current.waiting = true
                current.request = scope.launch {
                    try {
                        process(current, utterance, event.wav)
                    } finally {
                        current.waiting = false
                    }
                }
            }
        }
    }

    private fun finishCapture(current: Session, outcome: VoiceOutcome): Utterance? {
        val utterance = current.utterance ?: return null
        current.utterance = null
        recordVoice(VoiceStage.Capture, outcome, utterance.started, current.id, utterance.id)
        return utterance
    }

    private suspend fun process(current: Session, clip: Utterance, audio: ByteArray) {
        val utterance = clip.id
        val scope = current.game.json().put("sessionId", current.id).put("utteranceId", utterance)
        val metadata = JSONObject(scope.toString()).put("preview", current.preview).put("historyVersion", clip.historyVersion)
        lastHeard = null
        status = "Sending speech to Whisper…"
        var saving = false
        var started = SystemClock.elapsedRealtime()
        try {
            val reply = phone.transcribe(current.phoneId, metadata, audio)
            recordVoice(VoiceStage.WatchRelay, VoiceOutcome.Delivered, started, current.id, utterance)
            if (!isCurrent(current)) return
            if (current.preview) lastHeard = reply.optString("transcript").takeIf { it.isNotBlank() }
            status = when (reply.optString("status")) {
                "preview" -> reply.optString("label")
                "unclear", "ineligible", "rejected" -> {
                    retryFeedback(current)
                    when (reply.optString("status")) {
                        "unclear" -> "Say who scored or say “cancel”."
                        "ineligible" -> "That score change is unavailable."
                        else -> reply.optString("message").ifBlank { "Command rejected. Try again." }
                    }
                }
                "ready" -> {
                    if (current.preview || !scoreboard.canWrite) return
                    if (!preferences.beginSave(current.game, utterance)) {
                        status = "Could not keep track of the score change. Try again."
                        retryFeedback(current)
                        return
                    }
                    pendingSaves[current.game] = utterance
                    saving = true
                    started = SystemClock.elapsedRealtime()
                    status = "Saving score change…"
                    val saved = phone.save(current.phoneId, scope)
                    if (!isCurrent(current)) return
                    when {
                        saved.optString("status") == "saved" && saved.optString("actionId") == utterance -> {
                            clearPendingSave(current.game)
                            // A saved point takes the same path as a gesture, with its point haptic and switch-hands check.
                            val point = scoreboard.refreshVoiceScore(saved.savedWatchSnapshot())
                            recordVoice(VoiceStage.WatchSave, VoiceOutcome.Saved, started, current.id, utterance)
                            if (!point) onSaved()
                            "${reply.optString("label")} · Saved"
                        }
                        saved.optString("status") == "rejected" -> {
                            clearPendingSave(current.game)
                            recordVoice(VoiceStage.WatchSave, VoiceOutcome.Rejected, started, current.id, utterance)
                            retryFeedback(current)
                            saved.optString("message").ifBlank { "Command rejected. Try again." }
                        }
                        else -> {
                            recordVoice(VoiceStage.WatchSave, VoiceOutcome.Unconfirmed, started, current.id, utterance)
                            failed(current, saving = true)
                            return
                        }
                    }
                }
                else -> {
                    retryAfterRefresh(current, reply.optString("message").ifBlank { "Could not reach Whisper through the phone." })
                    retryFeedback(current)
                    return
                }
            }
        } catch (_: TimeoutCancellationException) {
            recordVoice(if (saving) VoiceStage.WatchSave else VoiceStage.WatchRelay,
                if (saving) VoiceOutcome.Unconfirmed else VoiceOutcome.TimedOut,
                started, current.id, utterance)
            failed(current, saving)
        } catch (cancelled: CancellationException) {
            recordVoice(if (saving) VoiceStage.WatchSave else VoiceStage.WatchRelay,
                VoiceOutcome.Cancelled, started, current.id, utterance)
            throw cancelled
        } catch (_: Exception) {
            recordVoice(if (saving) VoiceStage.WatchSave else VoiceStage.WatchRelay,
                if (saving) VoiceOutcome.Unconfirmed else VoiceOutcome.Failed,
                started, current.id, utterance)
            failed(current, saving)
        }
    }

    private fun failed(current: Session, saving: Boolean) {
        if (saving) scoreboard.refreshVoiceScore()
        if (session !== current) return
        if (saving) {
            stopCapture("Save unconfirmed. Check the score before repeating.", VoiceOutcome.Unconfirmed)
            checkScore(current.game)
            showFeedback(VoiceActivity.Unconfirmed)
        } else {
            retryAfterRefresh(current, "Could not send speech through the paired phone.")
            retryFeedback(current)
        }
    }

    private fun retryAfterRefresh(current: Session, message: String) {
        if (session !== current) return
        if (current.preview) previewGame = null
        recoverAfterRead = current.game to scoreboard.snapshotReads
        retryAt = SystemClock.elapsedRealtime() + 2_000
        stopCapture(message, VoiceOutcome.Failed)
        scoreboard.refreshVoiceScore()
    }

    private fun clearPendingSave(game: WatchGame) {
        preferences.clearSave(game)
        pendingSaves[game] = null
    }

    private fun retryFeedback(current: Session) {
        if (current.preview || scoreboard.selected != current.game || isWatchLocked()) return
        showFeedback(VoiceActivity.Failed)
        onTryAgain()
    }

    private fun showFeedback(activity: VoiceActivity) {
        clearFeedback()
        feedbackActivity = activity
        feedbackTimer = scope.launch {
            delay(1_400)
            feedbackActivity = null
        }
    }

    private fun clearFeedback() {
        feedbackTimer?.cancel()
        feedbackActivity = null
    }

    private fun stopCapture(message: String, outcome: VoiceOutcome = VoiceOutcome.Cancelled) {
        clearFeedback()
        status = message
        val current = session ?: return
        finishCapture(current, VoiceOutcome.Discarded)
        recordVoice(VoiceStage.Session, outcome, current.started, current.id)
        session = null
        current.request?.cancel()
        listening?.cancel()
        lastHeard = null
    }

    private fun isCurrent(current: Session) = session === current && scoreboard.voiceGame == current.game &&
        scoreboard.voicePhoneId == current.phoneId && !isWatchLocked() && hasMicrophonePermission() &&
        foreground?.isActive == true

    private fun stopUnavailable(game: WatchGame) = stopCapture(unavailable(game), when {
        scoreboard.selected != game -> VoiceOutcome.ScopeChanged
        isWatchLocked() -> VoiceOutcome.Locked
        !hasMicrophonePermission() -> VoiceOutcome.PermissionLost
        scoreboard.connection != null -> VoiceOutcome.LinkLost
        else -> VoiceOutcome.ScopeChanged
    })

    private fun unavailable(game: WatchGame) = when {
        scoreboard.selected != game -> "Voice stopped when the game or account changed."
        isWatchLocked() -> "Voice stopped while the watch is locked."
        scoreboard.connection != null && scoreboard.voiceGame == null -> scoreboard.connection.orEmpty()
        scoreboard.voiceGame == null -> "Voice is unavailable for this game."
        else -> "Wait for the score to refresh before starting voice."
    }
}
