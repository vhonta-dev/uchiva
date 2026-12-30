package dev.vhonta.uchiva.mobile.ui.i18n

import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.network.ApiFailure
import dev.vhonta.uchiva.mobile.ui.stats.periodLabel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test
import java.util.Locale

class ApiErrorMapperTest {
    @Test
    fun prefersMessageKeyOverCodeAndExtractsNumericParams() {
        val minCompetitors = ApiFailure(
            status = 400,
            code = "INVALID_ROSTER",
            message = "Choose at least two competitors for the roster.",
            messageKey = "roster.min_competitors",
            params = mapOf("min" to "2"),
        )
        assertEquals(
            UiText.Resource(R.string.api_error_roster_min_competitors, 2),
            ApiErrorMapper.map(minCompetitors),
        )

        val includeSelf = ApiFailure(
            status = 400,
            code = "INVALID_ROSTER",
            message = "Include yourself on the roster as a player or operator.",
            messageKey = "roster.include_self",
        )
        assertEquals(
            UiText.Resource(R.string.api_error_roster_include_self),
            ApiErrorMapper.map(includeSelf),
        )

        val abandonAccess = ApiFailure(
            status = 403,
            code = "NOT_GAME_PARTICIPANT",
            message = "Only the players, active scorer, or competition organizer can abandon this game.",
            messageKey = "game.access.abandon",
        )
        assertEquals(
            UiText.Resource(R.string.api_error_game_access_abandon),
            ApiErrorMapper.map(abandonAccess),
        )
    }

    @Test
    fun fallsBackToCodeWhenMessageKeyIsAbsent() {
        val stale = ApiFailure(
            status = 409,
            code = "STALE_GAME_HISTORY",
            message = "Refresh the game before correcting it.",
        )
        assertEquals(
            UiText.Resource(R.string.api_error_stale_correction),
            ApiErrorMapper.map(stale),
        )

        val throttled = ApiFailure(
            status = 429,
            code = "PLAYER_SEARCH_THROTTLED",
            message = "Too many searches. Try again in a minute.",
        )
        assertEquals(
            UiText.Resource(R.string.api_error_player_search_throttled),
            ApiErrorMapper.map(throttled),
        )
    }

    @Test
    fun usesLocalizedFallbackInsteadOfRawEnglishForUnknownErrors() {
        val unknown = ApiFailure(
            status = 500,
            code = "SOME_NEW_SERVER_CODE",
            message = "Untranslated raw English server error.",
            messageKey = "unknown.server.key",
        )
        val fallback = UiText.Resource(R.string.error_stats_load)
        assertEquals(fallback, ApiErrorMapper.map(unknown, fallback))
    }

    @Test
    fun winTrendPeriodLabelRespectsActiveLocale() {
        val english = periodLabel("2026-03", Locale.forLanguageTag("en"))
        val ukrainian = periodLabel("2026-03", Locale.forLanguageTag("uk"))
        val czech = periodLabel("2026-03", Locale.forLanguageTag("cs"))
        assertNotEquals(english, ukrainian)
        assertNotEquals(english, czech)
    }
}
