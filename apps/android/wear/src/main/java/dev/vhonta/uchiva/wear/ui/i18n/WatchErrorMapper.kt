package dev.vhonta.uchiva.wear.ui.i18n

import dev.vhonta.uchiva.shared.scoreboard.WatchBridgeError
import dev.vhonta.uchiva.wear.R

internal object WatchErrorMapper {
    fun map(
        error: WatchBridgeError,
        fallback: WatchUiText = WatchUiText.Resource(R.string.error_score_change_unavailable),
        forPointRollback: Boolean = false,
    ): WatchUiText {
        if (forPointRollback && error.code == "SCORING_MODE_CHANGED") {
            return WatchUiText.Resource(R.string.error_point_mode_changed)
        }
        fromMessageKey(error.messageKey)?.let { return it }
        fromCode(error.code)?.let { return it }
        if (error.status == "missing") {
            return WatchUiText.Resource(R.string.error_game_unavailable)
        }
        return fallback
    }

    private fun fromMessageKey(messageKey: String?): WatchUiText? = when (messageKey) {
        "watch.game_unavailable" -> WatchUiText.Resource(R.string.error_game_unavailable)
        "watch.courtside_only" -> WatchUiText.Resource(R.string.error_courtside_only)
        "watch.update_to_operate" -> WatchUiText.Resource(R.string.error_update_watch_operate)
        "watch.update_to_score" -> WatchUiText.Resource(R.string.error_update_watch_score)
        "game.access.watch",
        "game.access.score",
        "game.access.abandon",
        -> WatchUiText.Resource(R.string.error_not_game_participant)
        "game.history.stale_correction" -> WatchUiText.Resource(R.string.error_stale_correction)
        "game.history.stale_rematch" -> WatchUiText.Resource(R.string.error_stale_rematch)
        "game.rematch.unavailable",
        "game.rematch.organizer_ineligible",
        -> WatchUiText.Resource(R.string.error_rematch_unavailable)
        "game.players.operator",
        "game.players.player",
        -> WatchUiText.Resource(R.string.error_invalid_game_players)
        else -> null
    }

    private fun fromCode(code: String?): WatchUiText? = when (code) {
        "WATCH_COURTSIDE_ONLY" -> WatchUiText.Resource(R.string.error_courtside_only)
        "WATCH_UPDATE_REQUIRED" -> WatchUiText.Resource(R.string.error_update_watch_score)
        "SCORING_MODE_CHANGED" -> WatchUiText.Resource(R.string.error_scoring_mode_changed)
        "GAME_NOT_IN_PROGRESS" -> WatchUiText.Resource(R.string.error_game_not_in_progress)
        "COMPETITION_ENDED" -> WatchUiText.Resource(R.string.error_competition_ended)
        "NOT_GAME_ORGANIZER" -> WatchUiText.Resource(R.string.error_not_game_organizer)
        "NOT_GAME_PARTICIPANT" -> WatchUiText.Resource(R.string.error_not_game_participant)
        "WATCH_OWN_POINT_ONLY" -> WatchUiText.Resource(R.string.error_watch_own_point_only)
        "STALE_GAME_HISTORY" -> WatchUiText.Resource(R.string.error_stale_correction)
        "GAME_HISTORY_LOCKED" -> WatchUiText.Resource(R.string.error_game_history_locked)
        "GAME_NOT_FINISHED" -> WatchUiText.Resource(R.string.error_game_not_finished)
        "GAME_NOT_ELIGIBLE_FOR_REMATCH" -> WatchUiText.Resource(R.string.error_rematch_unavailable)
        "FINISH_UNAVAILABLE" -> WatchUiText.Resource(R.string.error_finish_unavailable)
        "PLAYER_ALREADY_IN_GAME" -> WatchUiText.Resource(R.string.error_player_already_in_game)
        "RALLY_ALREADY_RECORDED" -> WatchUiText.Resource(R.string.error_rally_already_recorded)
        "SCORING_MODE_UNAVAILABLE" -> WatchUiText.Resource(R.string.error_scoring_mode_unavailable)
        "INVALID_GAME_PLAYERS" -> WatchUiText.Resource(R.string.error_invalid_game_players)
        "COMPETITION_GAME_NOT_FOUND",
        "COMPETITION_NOT_FOUND",
        -> WatchUiText.Resource(R.string.error_game_unavailable)
        "ACTION_ID_CONFLICT",
        "CORRECTION_ACTION_CONFLICT",
        "GAME_CREATION_ACTION_CONFLICT",
        "POINT_ACTION_CONFLICT",
        "SCORING_MODE_ACTION_CONFLICT",
        -> WatchUiText.Resource(R.string.error_action_conflict)
        else -> null
    }
}
