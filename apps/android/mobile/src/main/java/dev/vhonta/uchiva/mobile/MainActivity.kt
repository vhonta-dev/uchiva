package dev.vhonta.uchiva.mobile

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.runtime.LaunchedEffect
import dev.vhonta.uchiva.mobile.app.UchivaViewModel
import dev.vhonta.uchiva.mobile.app.UchivaScreen
import dev.vhonta.uchiva.mobile.data.session.ManagedOAuth
import dev.vhonta.uchiva.mobile.ui.theme.UchivaTheme

class MainActivity : ComponentActivity() {
    private val redirectUri by lazy { "$packageName:/oauth/callback" }
    private val model by viewModels<UchivaViewModel>()

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.WHITE),
        )
        super.onCreate(savedInstanceState)
        if (model.session.pending == null) {
            model.session.pending = savedInstanceState?.getStringArray("oauthPending")?.takeIf { it.size == 4 }?.let {
                ManagedOAuth.Pending(it[0], it[1], it[2], it[3])
            }
        }
        handleCallback(intent)
        model.initialize()
        setContent {
            val url = model.session.browserUrl
            LaunchedEffect(url) {
                if (url != null) {
                    model.browserOpened(runCatching { startActivity(Intent(Intent.ACTION_VIEW, url)) }.isSuccess)
                }
            }
            UchivaTheme { UchivaScreen(model) }
        }
    }

    override fun onStart() {
        super.onStart()
        model.updateForeground(true)
    }

    override fun onStop() {
        model.updateForeground(false)
        super.onStop()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleCallback(intent)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        model.session.pending?.let {
            outState.putStringArray("oauthPending", arrayOf(it.state, it.verifier, it.clientId, it.tokenEndpoint))
        }
        super.onSaveInstanceState(outState)
    }

    private fun handleCallback(intent: Intent) {
        val uri = intent.data ?: return
        if (uri.toString().substringBefore('?') != redirectUri) return
        intent.data = null
        model.finishSignIn(uri)
    }
}
