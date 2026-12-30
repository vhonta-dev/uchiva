package dev.vhonta.uchiva.wear.ui.i18n

import android.content.Context
import android.content.ContextWrapper
import android.content.res.AssetManager
import android.content.res.Configuration
import android.content.res.Resources
import android.os.LocaleList
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import dev.vhonta.uchiva.shared.i18n.AppLanguage
import java.util.Locale

internal class WatchLanguageStore(appContext: Context) {
    private val preferences = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    var selectedOverride by mutableStateOf<AppLanguage?>(
        AppLanguage.fromCode(preferences.getString(KEY_LANGUAGE, null)),
    )
        private set

    var systemLanguage by mutableStateOf(resolveSystemLanguage())
        private set

    val effectiveLanguage: AppLanguage
        get() = selectedOverride ?: systemLanguage

    fun select(language: AppLanguage?) {
        selectedOverride = language
        preferences.edit().apply {
            if (language == null) remove(KEY_LANGUAGE) else putString(KEY_LANGUAGE, language.code)
        }.apply()
    }

    fun syncFromSystem() {
        selectedOverride = AppLanguage.fromCode(preferences.getString(KEY_LANGUAGE, null))
        systemLanguage = resolveSystemLanguage()
    }

    fun localizedContext(base: Context): Context = wrapLocalizedContext(base, effectiveLanguage)

    private fun resolveSystemLanguage(): AppLanguage {
        val locales = Resources.getSystem().configuration.locales
        val list = List(locales.size()) { index -> locales[index] }
        return if (list.isNotEmpty()) AppLanguage.resolveLocales(list)
        else AppLanguage.resolveLocale(Locale.getDefault())
    }

    companion object {
        private const val PREFS_NAME = "uchiva-language"
        private const val KEY_LANGUAGE = "language_code"

        fun wrapLocalizedContext(base: Context, language: AppLanguage): Context {
            val config = Configuration(base.resources.configuration).apply {
                setLocale(language.locale)
                setLocales(LocaleList(language.locale))
            }
            return WatchLocalizedContextWrapper(base, base.createConfigurationContext(config))
        }
    }
}

internal val LocalWatchLanguage = staticCompositionLocalOf { AppLanguage.English }
internal val LocalWatchLanguageStore = staticCompositionLocalOf<WatchLanguageStore?> { null }

private class WatchLocalizedContextWrapper(
    base: Context,
    private val localized: Context,
) : ContextWrapper(base) {
    override fun getResources(): Resources = localized.resources
    override fun getAssets(): AssetManager = localized.assets
}

@Composable
internal fun ProvideWatchLanguage(
    store: WatchLanguageStore,
    content: @Composable () -> Unit,
) {
    val baseContext = LocalContext.current
    val baseConfig = LocalConfiguration.current
    val effectiveLanguage = store.effectiveLanguage
    val localizedConfig = remember(baseConfig, effectiveLanguage) {
        Configuration(baseConfig).apply {
            setLocale(effectiveLanguage.locale)
            setLocales(LocaleList(effectiveLanguage.locale))
        }
    }
    val localizedContext = remember(baseContext, localizedConfig) {
        WatchLocalizedContextWrapper(baseContext, baseContext.createConfigurationContext(localizedConfig))
    }
    CompositionLocalProvider(
        LocalContext provides localizedContext,
        LocalConfiguration provides localizedConfig,
        LocalWatchLanguage provides effectiveLanguage,
        LocalWatchLanguageStore provides store,
    ) {
        content()
    }
}
