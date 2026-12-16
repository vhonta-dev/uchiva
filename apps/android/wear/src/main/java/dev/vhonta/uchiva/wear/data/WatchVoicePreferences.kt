package dev.vhonta.uchiva.wear.data

import android.content.Context
import dev.vhonta.uchiva.shared.scoreboard.WatchGame

internal class WatchVoicePreferences(context: Context) {
    private val preferences = context.getSharedPreferences("watch-voice", Context.MODE_PRIVATE)

    fun enabled(accountId: String): Boolean = preferences.getBoolean("enabled:$accountId", false)

    fun setEnabled(accountId: String, enabled: Boolean) {
        preferences.edit().putBoolean("enabled:$accountId", enabled).apply()
    }

    fun pendingSave(game: WatchGame): String? = preferences.getString(pendingKey(game), null)

    fun beginSave(game: WatchGame, utteranceId: String): Boolean =
        preferences.edit().putString(pendingKey(game), utteranceId).commit()

    fun clearSave(game: WatchGame) {
        preferences.edit().remove(pendingKey(game)).apply()
    }

    private fun pendingKey(game: WatchGame) = "save:${game.accountId}:${game.competitionId}:${game.gameId}"
}
