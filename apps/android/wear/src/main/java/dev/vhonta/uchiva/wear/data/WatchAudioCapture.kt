package dev.vhonta.uchiva.wear.data

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.sqrt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext

private const val SAMPLE_RATE = 16000
private const val FRAME_SIZE = SAMPLE_RATE / 50
private const val END_PAUSE_FRAMES = 50 // One second of silence at 20 ms per frame.
private const val SPEECH_START_FRAMES = 3

internal sealed interface WatchCapture {
    data object Ready : WatchCapture
    data object Speech : WatchCapture
    data object Discarded : WatchCapture
    data class Clip(val wav: ByteArray) : WatchCapture
}

internal class WatchAudioCapture {
    @SuppressLint("MissingPermission") // The watch requests RECORD_AUDIO before arming.
    suspend fun listen(
        suppressCapture: () -> Boolean,
        onCapture: suspend (WatchCapture) -> Unit,
    ): Unit = withContext(Dispatchers.IO) {
        val channels = AudioFormat.CHANNEL_IN_MONO
        val encoding = AudioFormat.ENCODING_PCM_16BIT
        val buffer = AudioRecord.getMinBufferSize(SAMPLE_RATE, channels, encoding)
        check(buffer > 0) { "This watch cannot open the microphone." }
        val recorder = AudioRecord(MediaRecorder.AudioSource.MIC,
            SAMPLE_RATE, channels, encoding, maxOf(buffer, FRAME_SIZE * 8))
        try {
            check(recorder.state == AudioRecord.STATE_INITIALIZED) { "Could not open the watch microphone." }
            recorder.startRecording()
            check(recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING) { "Could not start the watch microphone." }
            var detector = WatchSpeechClips()
            var suppressed = false
            val frame = ShortArray(FRAME_SIZE)
            var used = 0
            while (true) {
                currentCoroutineContext().ensureActive()
                val read = recorder.read(frame, used, frame.size - used, AudioRecord.READ_NON_BLOCKING)
                check(read >= 0) { "The watch microphone became unavailable." }
                if (read == 0) delay(10L)
                used += read
                if (used == frame.size) {
                    used = 0
                    if (suppressCapture()) {
                        if (!suppressed) detector = WatchSpeechClips()
                        suppressed = true
                        continue
                    }
                    suppressed = false
                    detector.process(frame)?.let { event ->
                        withContext(Dispatchers.Main) { if (!suppressCapture()) onCapture(event) }
                    }
                }
            }
        } finally {
            try {
                if (recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING) recorder.stop()
            } finally {
                recorder.release()
            }
        }
    }
}

private class WatchSpeechClips {
    private val leadIn = ArrayDeque<ShortArray>()
    private var speech: MutableList<ShortArray>? = null
    private var dropping = false
    private var noiseFloor = 0.002
    private val calibration = mutableListOf<Double>()
    private var speechFrames = 0
    private var quietFrames = 0

    fun process(frame: ShortArray): WatchCapture? {
        val rms = sqrt(frame.sumOf { (it.toDouble() / 32768).let { sample -> sample * sample } } / frame.size)
        if (calibration.size < 16) {
            calibration += rms
            if (calibration.size < 16) return null
            noiseFloor = maxOf(0.002, calibration.sorted()[3])
            return WatchCapture.Ready
        }
        val loud = rms > maxOf(0.006, noiseFloor * 2.2)
        speechFrames = if (loud) speechFrames + 1 else 0
        if (dropping) {
            quietFrames = if (loud) 0 else quietFrames + 1
            noiseFloor = noiseFloor * 0.98 + rms * 0.02
            if (quietFrames >= 20) dropping = false
            return null
        }
        speech?.let { clip ->
            // A brief spike alone does not restart the end-of-command pause.
            quietFrames = if (speechFrames >= SPEECH_START_FRAMES) 0 else quietFrames + 1
            clip += frame.copyOf()
            if (clip.size > 298) {
                speech = null
                dropping = true
                return WatchCapture.Discarded
            }
            if (quietFrames >= END_PAUSE_FRAMES && speechFrames == 0) {
                speech = null
                return WatchCapture.Clip(wav(clip.dropLast(quietFrames - 10)))
            }
            return null
        }
        if (!loud) noiseFloor = noiseFloor * 0.98 + rms * 0.02
        if (leadIn.size == 12) leadIn.removeFirst()
        leadIn.add(frame.copyOf())
        if (speechFrames < SPEECH_START_FRAMES) return null
        quietFrames = 0
        speech = leadIn.toMutableList()
        leadIn.clear()
        return WatchCapture.Speech
    }

    private fun wav(clip: List<ShortArray>): ByteArray {
        val size = clip.size * FRAME_SIZE * 2
        val buffer = ByteBuffer.allocate(44 + size).order(ByteOrder.LITTLE_ENDIAN)
        buffer.put("RIFF".encodeToByteArray()).putInt(36 + size).put("WAVEfmt ".encodeToByteArray())
        buffer.putInt(16).putShort(1).putShort(1).putInt(SAMPLE_RATE).putInt(SAMPLE_RATE * 2).putShort(2).putShort(16)
        buffer.put("data".encodeToByteArray()).putInt(size)
        clip.forEach { frame -> frame.forEach(buffer::putShort) }
        return buffer.array()
    }
}
