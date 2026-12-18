package dev.vhonta.uchiva.wear.data

import android.content.Context
import android.media.AudioAttributes
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import dev.vhonta.uchiva.wear.ui.HapticPattern
import dev.vhonta.uchiva.wear.ui.HapticPatterns
import dev.vhonta.uchiva.wear.ui.HapticUsage
import dev.vhonta.uchiva.wear.ui.ScoreboardCues
import dev.vhonta.uchiva.wear.ui.ScoringSide

/** Plays scoreboard cues as vibrations the player can count without looking. */
internal class WatchCueOutput(context: Context) : ScoreboardCues {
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
        play(HapticPatterns.pointThenSwitchHands(side, amplitudeControl))
    }

    override fun switchHands() = play(HapticPatterns.switchHands(amplitudeControl))

    override fun undo() = play(HapticPatterns.undo(amplitudeControl))

    override fun victory() = play(HapticPatterns.victory(amplitudeControl))

    override fun rollback() = play(HapticPatterns.rollback(amplitudeControl))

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
