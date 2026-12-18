package dev.vhonta.uchiva.wear.ui

import dev.vhonta.uchiva.shared.scoreboard.ScoringMode
import dev.vhonta.uchiva.shared.scoreboard.WatchCommand
import dev.vhonta.uchiva.shared.scoreboard.WatchSnapshot

internal enum class ScoringSide { Wearer, Opponent }

/** Haptic feedback for watch scoring and switch-hands reminders. */
internal interface ScoreboardCues {
    fun point(side: ScoringSide, switchHands: Boolean)
    fun switchHands()
    fun rollback()
    fun undo()
    fun victory()
}

/** The confirmed snapshot with the queued points of the same game applied in order. */
internal fun WatchSnapshot.withQueued(points: List<WatchCommand>): WatchSnapshot {
    val queued = points.filter {
        it.game == game && (it.modeVersion ?: 0L) == (modeVersion ?: 0L) &&
            (scoringMode != ScoringMode.TwoWatch || it.expectedSequence == historyVersion)
    }
    if (queued.isEmpty()) return this
    return copy(players = players.map { player -> player.copy(score = player.score + queued.count { it.targetId == player.id }) })
}
