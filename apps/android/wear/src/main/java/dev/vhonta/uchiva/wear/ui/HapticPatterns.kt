package dev.vhonta.uchiva.wear.ui

internal enum class HapticUsage { Touch, Alarm }

/** One waveform for `VibrationEffect.createWaveform(timings, amplitudes, -1)`. Amplitude 0 is off. */
internal class HapticPattern(val timings: LongArray, val amplitudes: IntArray, val usage: HapticUsage) {
    init {
        require(timings.size == amplitudes.size && timings.isNotEmpty())
    }

    val pulses: List<Long> get() = timings.filterIndexed { index, _ -> amplitudes[index] != 0 }
    val durationMillis: Long get() = timings.sum()
}

// Point haptics are short and counted. Rollback is a rattle. Switch hands is three long, countable pulses.
// Without amplitude control, the patterns still differ by the number and length of pulses.
internal object HapticPatterns {
    // VibrationEffect.DEFAULT_AMPLITUDE, kept here so the builder stays free of Android types.
    const val DEFAULT_AMPLITUDE = -1
    const val SWITCH_HANDS_DELAY_MILLIS = 250L

    fun wearerPoint(amplitudeControl: Boolean) =
        pattern(HapticUsage.Touch, level(200, amplitudeControl), listOf(40L))

    fun opponentPoint(amplitudeControl: Boolean) =
        pattern(HapticUsage.Touch, level(200, amplitudeControl), listOf(40L, 110L, 40L))

    fun victory(amplitudeControl: Boolean) =
        pattern(HapticUsage.Touch, level(180, amplitudeControl), listOf(35L, 65L, 100L))

    fun undo(amplitudeControl: Boolean) =
        pattern(HapticUsage.Touch, level(200, amplitudeControl), listOf(160L))

    fun rollback(amplitudeControl: Boolean) =
        pattern(HapticUsage.Alarm, level(255, amplitudeControl), List(11) { if (it % 2 == 0) 25L else 35L })

    fun switchHands(amplitudeControl: Boolean) =
        pattern(HapticUsage.Alarm, level(255, amplitudeControl), listOf(400L, 200L, 400L, 200L, 400L))

    fun point(side: ScoringSide, amplitudeControl: Boolean) = when (side) {
        ScoringSide.Wearer -> wearerPoint(amplitudeControl)
        ScoringSide.Opponent -> opponentPoint(amplitudeControl)
    }

    /** The point haptic, then the switch-hands pattern 250 ms later, as one waveform so neither cancels the other. */
    fun pointThenSwitchHands(side: ScoringSide, amplitudeControl: Boolean): HapticPattern {
        val point = point(side, amplitudeControl)
        val switchHands = switchHands(amplitudeControl)
        return HapticPattern(
            point.timings + SWITCH_HANDS_DELAY_MILLIS + switchHands.timings,
            point.amplitudes + 0 + switchHands.amplitudes,
            HapticUsage.Alarm,
        )
    }

    private fun level(amplitude: Int, amplitudeControl: Boolean) = if (amplitudeControl) amplitude else DEFAULT_AMPLITUDE

    // Segments alternate on and off, starting with on.
    private fun pattern(usage: HapticUsage, amplitude: Int, segments: List<Long>) = HapticPattern(
        segments.toLongArray(),
        IntArray(segments.size) { if (it % 2 == 0) amplitude else 0 },
        usage,
    )
}
