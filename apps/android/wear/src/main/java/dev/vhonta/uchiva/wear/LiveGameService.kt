package dev.vhonta.uchiva.wear

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.wear.ongoing.OngoingActivity
import androidx.wear.ongoing.Status

/**
 * Keeps a live game in front. The Ongoing Activity stops the system from returning to the watch face
 * when the screen wakes, and puts a chip on the watch face that reopens the game.
 * The foreground service also keeps the process running, so unconfirmed points keep sending.
 */
class LiveGameService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val status = intent?.getStringExtra(EXTRA_STATUS) ?: "Live game"
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL, "Live game", NotificationManager.IMPORTANCE_LOW).apply {
                setShowBadge(false)
            },
        )
        val open = PendingIntent.getActivity(
            this, 0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val notification = NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_live_game)
            .setContentTitle("Uchiva")
            .setContentText(status)
            .setContentIntent(open)
            .setCategory(NotificationCompat.CATEGORY_WORKOUT)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
        OngoingActivity.Builder(this, NOTIFICATION_ID, notification)
            .setStaticIcon(R.drawable.ic_live_game)
            .setTouchIntent(open)
            .setStatus(Status.Builder().addTemplate(status).build())
            .build()
            .apply(this)
        ServiceCompat.startForeground(
            this, NOTIFICATION_ID, notification.build(),
            if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0,
        )
        return START_NOT_STICKY
    }

    companion object {
        private const val CHANNEL = "live-game"
        private const val NOTIFICATION_ID = 1
        private const val EXTRA_STATUS = "status"

        /** Starts or updates the service. Call it only while the activity is visible. */
        fun show(context: Context, status: String) {
            runCatching {
                context.startForegroundService(Intent(context, LiveGameService::class.java).putExtra(EXTRA_STATUS, status))
            }
        }

        fun hide(context: Context) {
            context.stopService(Intent(context, LiveGameService::class.java))
        }
    }
}
