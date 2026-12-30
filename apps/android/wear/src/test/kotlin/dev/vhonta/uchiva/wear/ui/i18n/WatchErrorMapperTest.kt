package dev.vhonta.uchiva.wear.ui.i18n

import dev.vhonta.uchiva.shared.scoreboard.WatchBridgeError
import dev.vhonta.uchiva.wear.R
import org.junit.Assert.assertEquals
import org.junit.Test

class WatchErrorMapperTest {
    @Test
    fun mapsBridgeMessageKeysAndCodesToWatchResources() {
        assertEquals(
            WatchUiText.Resource(R.string.error_courtside_only),
            WatchErrorMapper.map(
                WatchBridgeError(
                    status = "rejected",
                    code = "WATCH_COURTSIDE_ONLY",
                    messageKey = "watch.courtside_only",
                    legacyMessage = "This game is scored on a courtside device.",
                ),
            ),
        )
        assertEquals(
            WatchUiText.Resource(R.string.error_stale_rematch),
            WatchErrorMapper.map(
                WatchBridgeError(
                    status = "rejected",
                    code = "STALE_GAME_HISTORY",
                    messageKey = "game.history.stale_rematch",
                    legacyMessage = "The result changed.",
                ),
            ),
        )
        assertEquals(
            WatchUiText.Resource(R.string.error_point_mode_changed),
            WatchErrorMapper.map(
                WatchBridgeError(status = "rejected", code = "SCORING_MODE_CHANGED"),
                fallback = WatchUiText.Resource(R.string.error_point_not_saved),
                forPointRollback = true,
            ),
        )
    }

    @Test
    fun legacyEnglishOnlyReplyUsesLocalizedFallback() {
        val legacyOnly = WatchBridgeError(
            status = "rejected",
            code = null,
            messageKey = null,
            legacyMessage = "Some older phone English error prose.",
        )
        assertEquals(
            WatchUiText.Resource(R.string.error_score_change_unavailable),
            WatchErrorMapper.map(legacyOnly),
        )
        assertEquals(
            WatchUiText.Resource(R.string.error_game_unavailable),
            WatchErrorMapper.map(WatchBridgeError(status = "missing", legacyMessage = "Unavailable")),
        )
    }
}
