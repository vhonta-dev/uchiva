package dev.vhonta.uchiva.wear

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.lifecycle.lifecycleScope
import androidx.wear.ambient.AmbientLifecycleObserver
import dev.vhonta.uchiva.wear.data.InvitationPhoneClient
import dev.vhonta.uchiva.wear.data.PendingWatchCommandStore
import dev.vhonta.uchiva.wear.data.ScoreboardPhoneClient
import dev.vhonta.uchiva.wear.data.WatchCueOutput
import dev.vhonta.uchiva.wear.ui.WatchScoreboard
import dev.vhonta.uchiva.wear.ui.WatchScoreboardState
import dev.vhonta.uchiva.wear.ui.i18n.ProvideWatchLanguage
import dev.vhonta.uchiva.wear.ui.i18n.WatchLanguageStore
import dev.vhonta.uchiva.wear.ui.theme.UchivaTheme
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.launch

private const val REQUEST_POST_NOTIFICATIONS = 1

class MainActivity : ComponentActivity() {
    private val languageStore by lazy { WatchLanguageStore(applicationContext) }
    private val cues by lazy { WatchCueOutput(applicationContext) }
    private val scoreboard by lazy {
        WatchScoreboardState(
            lifecycleScope, ScoreboardPhoneClient(applicationContext), InvitationPhoneClient(applicationContext),
            PendingWatchCommandStore(applicationContext), cues,
            clock = SystemClock::uptimeMillis,
            gesturePreferences = getSharedPreferences("scoring-gesture", MODE_PRIVATE),
        )
    }
    // Ambient only happens through a palm cover or the power button while the screen is kept on.
    // A touch in ambient mode only wakes the screen and never scores.
    private val ambient = AmbientLifecycleObserver(this, object : AmbientLifecycleObserver.AmbientLifecycleCallback {
        override fun onEnterAmbient(ambientDetails: AmbientLifecycleObserver.AmbientDetails) = scoreboard.updateAmbient(true)
        override fun onExitAmbient() = scoreboard.updateAmbient(false)
        override fun onUpdateAmbient() = Unit
    })
    private var askedForNotifications = false
    private var activityStarted by mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        lifecycle.addObserver(ambient)
        // Snapshot reads also run while the activity is stopped, so the service ends once the last point is saved.
        lifecycleScope.launch {
            snapshotFlow {
                val language = languageStore.effectiveLanguage
                val live = scoreboard.displayed?.takeIf { scoreboard.liveGame != null }
                val status = live?.players?.joinToString("–") { it.score.toString() }
                    ?: if (scoreboard.sendingInBackground) {
                        WatchLanguageStore.wrapLocalizedContext(applicationContext, language)
                            .getString(R.string.status_saving_points)
                    } else null
                Triple(activityStarted, language, status)
            }.distinctUntilChanged().collect { (visible, _, status) ->
                if (status == null) {
                    LiveGameService.hide(this@MainActivity)
                } else if (visible) {
                    requestNotifications()
                    LiveGameService.show(this@MainActivity, status)
                }
            }
        }
        setContent {
            // Keep the screen on for the whole live game, so a tap is never spent waking the screen.
            val keepScreenOn = scoreboard.liveGame != null
            DisposableEffect(keepScreenOn) {
                if (keepScreenOn) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                onDispose { window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
            }
            ProvideWatchLanguage(languageStore) {
                UchivaTheme(ambient = scoreboard.ambient) { WatchScoreboard(scoreboard) }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        languageStore.syncFromSystem()
        activityStarted = true
        scoreboard.start()
    }

    override fun onStop() {
        activityStarted = false
        // The live-game service keeps the process in the foreground, so queued points keep sending.
        scoreboard.stop(keepSending = scoreboard.sendingInBackground)
        super.onStop()
    }

    override fun onDestroy() {
        if (!scoreboard.sendingInBackground) LiveGameService.hide(this)
        super.onDestroy()
    }

    private fun requestNotifications() {
        if (askedForNotifications || !activityStarted || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        askedForNotifications = true
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_POST_NOTIFICATIONS)
        }
    }
}
