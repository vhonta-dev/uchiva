package dev.vhonta.uchiva.wear.data

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

// Speech is an extra cue. The caller plays the switch-hands vibration before it, every time.
internal class WatchSpeechCue(context: Context) {
    private val main = Handler(Looper.getMainLooper())
    private val audio = context.getSystemService(AudioManager::class.java)
    private var engine: TextToSpeech? = runCatching {
        TextToSpeech(context) { status -> main.post { configure(status) } }
    }.getOrNull()
    private var ready = false
    private var sequence = 0L
    private var activeUtterance: String? = null
    @Volatile private var captureHeldUntil = 0L

    val suppressCapture get() = SystemClock.elapsedRealtime() < captureHeldUntil

    private fun configure(status: Int) {
        if (status != TextToSpeech.SUCCESS) return
        val speech = engine ?: return
        val voice = speech.voices.orEmpty()
            .filter { !it.isNetworkConnectionRequired && it.locale.language == Locale.ENGLISH.language }
            .sortedByDescending { it.locale == Locale.US }
            .firstOrNull() ?: return
        if (speech.setVoice(voice) != TextToSpeech.SUCCESS) return
        speech.setAudioAttributes(AudioAttributes.Builder()
            // A muted media volume must not hide the cue.
            .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build())
        ready = speech.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String) = Unit
            override fun onDone(utteranceId: String) { main.post { complete(utteranceId) } }
            @Suppress("OVERRIDE_DEPRECATION")
            override fun onError(utteranceId: String) { main.post { complete(utteranceId) } }
        }) == TextToSpeech.SUCCESS
    }

    fun switchHands() = play("Switch hands")

    fun tryAgain() {
        if (activeUtterance == null) play("Try again")
    }

    private fun play(message: String) {
        val speech = engine
        if (speech == null || !ready || audio?.getDevices(AudioManager.GET_DEVICES_OUTPUTS).isNullOrEmpty()) return
        val id = "watch-cue-${++sequence}"
        activeUtterance = id
        captureHeldUntil = Long.MAX_VALUE
        if (speech.speak(message, TextToSpeech.QUEUE_FLUSH, null, id) != TextToSpeech.SUCCESS) {
            complete(id)
            return
        }
        main.postDelayed({ if (activeUtterance == id) stop() }, 3_000)
    }

    private fun complete(id: String) {
        if (activeUtterance != id) return
        activeUtterance = null
        captureHeldUntil = SystemClock.elapsedRealtime() + 250
    }

    fun stop() {
        val id = activeUtterance ?: return
        engine?.stop()
        complete(id)
    }

    fun close() {
        stop()
        main.removeCallbacksAndMessages(null)
        engine?.shutdown()
        engine = null
    }
}
