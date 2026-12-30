package dev.vhonta.uchiva.mobile.ui.i18n

import android.app.LocaleManager
import android.content.Context
import android.content.ContextWrapper
import android.content.res.AssetManager
import android.content.res.Configuration
import android.content.res.Resources
import android.os.Build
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

internal class AppLanguageStore(private val appContext: Context) {
    private val preferences = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    var selectedOverride by mutableStateOf<AppLanguage?>(
        AppLanguage.fromCode(preferences.getString(KEY_LANGUAGE, null)),
    )
        private set

    var systemLanguage by mutableStateOf(resolveSystemLanguage())
        private set

    val effectiveLanguage: AppLanguage
        get() = selectedOverride ?: systemLanguage

    init {
        syncFromSystem()
    }

    fun select(language: AppLanguage?) {
        selectedOverride = language
        preferences.edit().apply {
            if (language == null) remove(KEY_LANGUAGE) else putString(KEY_LANGUAGE, language.code)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                putBoolean(KEY_SYNCED_LOCALE_MANAGER, true)
            }
        }.apply()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            runCatching {
                val manager = appContext.getSystemService(LocaleManager::class.java)
                manager?.applicationLocales = if (language == null) {
                    LocaleList.getEmptyLocaleList()
                } else {
                    LocaleList.forLanguageTags(language.code)
                }
            }
        }
    }

    fun syncFromSystem() {
        systemLanguage = resolveSystemLanguage()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            runCatching {
                val manager = appContext.getSystemService(LocaleManager::class.java) ?: return@runCatching
                val appLocales = manager.applicationLocales
                if (!appLocales.isEmpty) {
                    val matched = AppLanguage.fromCode(appLocales[0].toLanguageTag())
                    if (matched != null) {
                        selectedOverride = matched
                        preferences.edit()
                            .putString(KEY_LANGUAGE, matched.code)
                            .putBoolean(KEY_SYNCED_LOCALE_MANAGER, true)
                            .apply()
                    }
                } else if (preferences.getBoolean(KEY_SYNCED_LOCALE_MANAGER, false)) {
                    selectedOverride = null
                    preferences.edit().remove(KEY_LANGUAGE).apply()
                } else if (selectedOverride != null) {
                    manager.applicationLocales = LocaleList.forLanguageTags(selectedOverride!!.code)
                    preferences.edit().putBoolean(KEY_SYNCED_LOCALE_MANAGER, true).apply()
                }
            }
        }
    }

    private fun resolveSystemLanguage(): AppLanguage {
        val locales = Resources.getSystem().configuration.locales
        val list = List(locales.size()) { index -> locales[index] }
        return if (list.isNotEmpty()) AppLanguage.resolveLocales(list)
        else AppLanguage.resolveLocale(Locale.getDefault())
    }

    private companion object {
        const val PREFS_NAME = "uchiva-language"
        const val KEY_LANGUAGE = "language_code"
        const val KEY_SYNCED_LOCALE_MANAGER = "synced_locale_manager"
    }
}

internal val LocalAppLanguage = staticCompositionLocalOf { AppLanguage.English }
internal val LocalAppLanguageStore = staticCompositionLocalOf<AppLanguageStore?> { null }

private class LocalizedContextWrapper(
    base: Context,
    private val localized: Context,
) : ContextWrapper(base) {
    override fun getResources(): Resources = localized.resources
    override fun getAssets(): AssetManager = localized.assets
}

@Composable
internal fun ProvideAppLanguage(
    store: AppLanguageStore,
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
        LocalizedContextWrapper(baseContext, baseContext.createConfigurationContext(localizedConfig))
    }
    CompositionLocalProvider(
        LocalContext provides localizedContext,
        LocalConfiguration provides localizedConfig,
        LocalAppLanguage provides effectiveLanguage,
        LocalAppLanguageStore provides store,
    ) {
        content()
    }
}
