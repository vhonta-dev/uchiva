package dev.vhonta.uchiva.shared.i18n

import java.util.Locale

internal enum class AppLanguage(
    val code: String,
    val nativeName: String,
    val flag: String,
) {
    English("en", "English", "\uD83C\uDDEC\uD83C\uDDE7"),
    Ukrainian("uk", "Українська", "\uD83C\uDDFA\uD83C\uDDE6"),
    Czech("cs", "Čeština", "\uD83C\uDDE8\uD83C\uDDFF"),
    Slovak("sk", "Slovenčina", "\uD83C\uDDF8\uD83C\uDDF0"),
    Polish("pl", "Polski", "\uD83C\uDDF5\uD83C\uDDF1"),
    German("de", "Deutsch", "\uD83C\uDDE9\uD83C\uDDEA"),
    French("fr", "Français", "\uD83C\uDDEB\uD83C\uDDF7"),
    Spanish("es", "Español", "\uD83C\uDDEA\uD83C\uDDF8");

    val locale: Locale get() = Locale.forLanguageTag(code)

    companion object {
        val supportedLanguages: List<AppLanguage> = entries

        fun fromCode(code: String?): AppLanguage? {
            if (code.isNullOrBlank()) return null
            val normalized = code.trim().replace('_', '-').lowercase(Locale.ROOT)
            val primary = normalized.substringBefore('-')
            return entries.firstOrNull { it.code == primary }
        }

        fun resolveLocaleTag(tag: String?): AppLanguage = fromCode(tag) ?: English

        fun resolveLocale(locale: Locale?): AppLanguage {
            if (locale == null) return English
            return fromCode(locale.toLanguageTag()) ?: fromCode(locale.language) ?: English
        }

        fun resolveLocales(locales: Iterable<Locale>): AppLanguage {
            for (locale in locales) {
                val matched = fromCode(locale.toLanguageTag()) ?: fromCode(locale.language)
                if (matched != null) return matched
            }
            return English
        }
    }
}
