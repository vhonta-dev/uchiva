package dev.vhonta.pingpong.wear.data

import android.content.Context
import android.media.AudioAttributes
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import dev.vhonta.pingpong.wear.ui.HapticPattern
import dev.vhonta.pingpong.wear.ui.HapticPatterns
import dev.vhonta.pingpong.wear.ui.HapticUsage
import dev.vhonta.pingpong.wear.ui.ScoreboardCues
import dev.vhonta.pingpong.wear.ui.ScoringSide

/** Plays scoreboard cues as vibrations the player can count without looking, with speech after switch hands. */
internal class WatchCueOutput(context: Context) : ScoreboardCues {
    val speech = WatchSpeechCue(context)
    private val main = Handler(Looper.getMainLooper())
    @Suppress("DEPRECATION")
    private val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= 31) {
        context.getSystemService(VibratorManager::class.java)?.defaultVibrator
    } else {
        context.getSystemService(Vibrator::class.java)
    }
    private val amplitudeControl = vibrator?.hasAmplitudeControl() == true

    override fun point(side: ScoringSide, switchHands: Boolean) {
        if (!switchHands) {
            play(HapticPatterns.point(side, amplitudeControl))
            return
        }
        val pattern = HapticPatterns.pointThenSwitchHands(side, amplitudeControl)
        play(pattern)
        // Speak once the switch-hands pulses have started, so speech never delays the vibration.
        val point = HapticPatterns.point(side, amplitudeControl)
        main.postDelayed(speech::switchHands, point.durationMillis + HapticPatterns.SWITCH_HANDS_DELAY_MILLIS)
    }

    override fun switchHands() {
        play(HapticPatterns.switchHands(amplitudeControl))
        speech.switchHands()
    }

    override fun undo() = play(HapticPatterns.undo(amplitudeControl))

    override fun rollback() = play(HapticPatterns.rollback(amplitudeControl))

    override fun stop() {
        main.removeCallbacksAndMessages(null)
        speech.stop()
    }

    /** Confirms a voice action that is not a single point, such as an undo. */
    fun confirm() = vibrate(VibrationEffect.createOneShot(85L, VibrationEffect.DEFAULT_AMPLITUDE), HapticUsage.Touch)

    fun close() {
        stop()
        speech.close()
    }

    // Without amplitude control, the patterns use the default amplitude, which still turns each pulse on.
    private fun play(pattern: HapticPattern) =
        vibrate(VibrationEffect.createWaveform(pattern.timings, pattern.amplitudes, -1), pattern.usage)

    // Alarm usage keeps switch-hands and rollback vibrations in battery saver and from the background service.
    @Suppress("DEPRECATION")
    private fun vibrate(effect: VibrationEffect, usage: HapticUsage) {
        val device = vibrator ?: return
        runCatching {
            if (Build.VERSION.SDK_INT >= 33) {
                device.vibrate(
                    effect,
                    VibrationAttributes.createForUsage(
                        if (usage == HapticUsage.Alarm) VibrationAttributes.USAGE_ALARM else VibrationAttributes.USAGE_TOUCH,
                    ),
                )
            } else {
                device.vibrate(
                    effect,
                    AudioAttributes.Builder().setUsage(
                        if (usage == HapticUsage.Alarm) AudioAttributes.USAGE_ALARM else AudioAttributes.USAGE_ASSISTANCE_SONIFICATION,
                    ).build(),
                )
            }
        }
    }
}
