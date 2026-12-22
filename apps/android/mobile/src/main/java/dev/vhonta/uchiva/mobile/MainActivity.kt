package dev.vhonta.uchiva.mobile

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import dev.vhonta.uchiva.mobile.app.UchivaViewModel
import dev.vhonta.uchiva.mobile.app.UchivaScreen
import dev.vhonta.uchiva.mobile.ui.theme.UchivaTheme

class MainActivity : ComponentActivity() {
    private val model by viewModels<UchivaViewModel>()

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.WHITE),
        )
        super.onCreate(savedInstanceState)
        model.initialize()
        setContent { UchivaTheme { UchivaScreen(model) { provider -> model.signIn(this, provider) } } }
    }

    override fun onStart() {
        super.onStart()
        model.updateForeground(true)
    }

    override fun onStop() {
        model.updateForeground(false)
        super.onStop()
    }

}
