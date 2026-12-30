package dev.vhonta.uchiva.mobile

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import dev.vhonta.uchiva.mobile.app.UchivaScreen
import dev.vhonta.uchiva.mobile.app.UchivaViewModel
import dev.vhonta.uchiva.mobile.ui.i18n.ProvideAppLanguage
import dev.vhonta.uchiva.mobile.ui.players.LocalPlayerDirectory
import dev.vhonta.uchiva.mobile.ui.theme.UchivaTheme

class MainActivity : ComponentActivity() {
    private val model by viewModels<UchivaViewModel>()

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        model.initialize()
        setContent {
            val dark = isSystemInDarkTheme()
            DisposableEffect(dark) {
                enableEdgeToEdge(
                    statusBarStyle = if (dark) SystemBarStyle.dark(Color.TRANSPARENT)
                    else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
                    navigationBarStyle = if (dark) SystemBarStyle.dark(Color.TRANSPARENT)
                    else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
                )
                onDispose {}
            }
            ProvideAppLanguage(model.language) {
                UchivaTheme(darkTheme = dark) {
                    CompositionLocalProvider(LocalPlayerDirectory provides model.directory) {
                        UchivaScreen(model) { provider -> model.signIn(this, provider) }
                    }
                }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        model.language.syncFromSystem()
        model.updateForeground(true)
    }

    override fun onStop() {
        super.onStop()
        model.updateForeground(false)
    }
}
