package dev.vhonta.uchiva.shared.i18n

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.Locale

class AppLanguageTest {
    @Test
    fun supportedLanguagesHaveExactOrderEndonymsAndUkFlagForEnglish() {
        val supported = AppLanguage.supportedLanguages
        assertEquals(8, supported.size)
        assertEquals(
            listOf("en", "uk", "cs", "sk", "pl", "de", "fr", "es"),
            supported.map { it.code },
        )
        assertEquals(
            listOf("English", "Українська", "Čeština", "Slovenčina", "Polski", "Deutsch", "Français", "Español"),
            supported.map { it.nativeName },
        )
        assertEquals(
            listOf(
                "\uD83C\uDDEC\uD83C\uDDE7",
                "\uD83C\uDDFA\uD83C\uDDE6",
                "\uD83C\uDDE8\uD83C\uDDFF",
                "\uD83C\uDDF8\uD83C\uDDF0",
                "\uD83C\uDDF5\uD83C\uDDF1",
                "\uD83C\uDDE9\uD83C\uDDEA",
                "\uD83C\uDDEB\uD83C\uDDF7",
                "\uD83C\uDDEA\uD83C\uDDF8",
            ),
            supported.map { it.flag },
        )
        // Explicitly verify UK flag (not US flag) for English.
        assertEquals("\uD83C\uDDEC\uD83C\uDDE7", AppLanguage.English.flag)
        assertNotEquals("\uD83C\uDDFA\uD83C\uDDF8", AppLanguage.English.flag)
    }

    @Test
    fun resolvesRegionalTagsAndFallsBackToEnglish() {
        assertEquals(AppLanguage.Czech, AppLanguage.resolveLocaleTag("cs-CZ"))
        assertEquals(AppLanguage.Ukrainian, AppLanguage.resolveLocaleTag("uk_UA"))
        assertEquals(AppLanguage.Slovak, AppLanguage.resolveLocaleTag("sk-SK"))
        assertEquals(AppLanguage.Polish, AppLanguage.resolveLocaleTag("pl-PL"))
        assertEquals(AppLanguage.German, AppLanguage.resolveLocaleTag("de-AT"))
        assertEquals(AppLanguage.French, AppLanguage.resolveLocaleTag("fr-CA"))
        assertEquals(AppLanguage.Spanish, AppLanguage.resolveLocaleTag("es-MX"))
        assertEquals(AppLanguage.English, AppLanguage.resolveLocaleTag("en-GB"))
        assertEquals(AppLanguage.English, AppLanguage.resolveLocaleTag("ja-JP"))
        assertEquals(AppLanguage.English, AppLanguage.resolveLocaleTag(null))
        assertEquals(AppLanguage.English, AppLanguage.resolveLocaleTag(""))
        assertNull(AppLanguage.fromCode("ja-JP"))
    }

    @Test
    fun resolvesFirstSupportedLocaleFromOrderedList() {
        val locales = listOf(
            Locale.forLanguageTag("ja-JP"),
            Locale.forLanguageTag("uk-UA"),
            Locale.forLanguageTag("cs-CZ"),
        )
        assertEquals(AppLanguage.Ukrainian, AppLanguage.resolveLocales(locales))
        assertEquals(
            AppLanguage.English,
            AppLanguage.resolveLocales(listOf(Locale.forLanguageTag("ja-JP"), Locale.forLanguageTag("ko-KR"))),
        )
    }
}
