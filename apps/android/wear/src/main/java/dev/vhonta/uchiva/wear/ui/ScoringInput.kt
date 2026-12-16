package dev.vhonta.uchiva.wear.ui

import dev.vhonta.uchiva.shared.scoreboard.WatchCommand
import dev.vhonta.uchiva.shared.scoreboard.WatchSnapshot

internal enum class ScoringSource { Tap, Swipe, Voice, Button }

internal enum class ScoringSide { Wearer, Opponent }

/**
 * The one entry point for watch scoring. Tap, swipe and voice use it, and a table-side button can be another source.
 * Gestures queue the point and show it at once. A voice point is already saved, so it only gets the same
 * confirmation, lockout and switch-hands handling.
 */
internal fun interface ScoringInput {
    fun record(source: ScoringSource, side: ScoringSide): Boolean
}

/** Touch and sound cues. The switch-hands vibration always plays before any speech. */
internal interface ScoreboardCues {
    fun point(side: ScoringSide, switchHands: Boolean)
    fun switchHands()
    fun rollback()
    fun undo()
    fun stop()
}

/** The confirmed snapshot with the queued points of the same game applied in order. */
internal fun WatchSnapshot.withQueued(points: List<WatchCommand>): WatchSnapshot {
    val queued = points.filter { it.game == game }
    if (queued.isEmpty()) return this
    return copy(players = players.map { player -> player.copy(score = player.score + queued.count { it.targetId == player.id }) })
}

/** The side of a single saved point between two snapshots of the same game, or null for anything else. */
internal fun pointSide(before: WatchSnapshot, after: WatchSnapshot): ScoringSide? {
    if (before.game != after.game || before.players.size != after.players.size) return null
    val changed = after.players.filter { player ->
        player.score != before.players.firstOrNull { it.id == player.id }?.score
    }
    val player = changed.singleOrNull() ?: return null
    val previous = before.players.firstOrNull { it.id == player.id } ?: return null
    if (player.score != previous.score + 1) return null
    return if (player.id == after.game.accountId) ScoringSide.Wearer else ScoringSide.Opponent
}
