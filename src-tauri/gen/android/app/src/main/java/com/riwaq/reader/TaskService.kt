package com.riwaq.reader

import android.app.Notification
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat

/**
 * Foreground service that keeps the app process — and therefore the
 * WebView JS loop that runs downloads/imports/conversions — alive while
 * background-eligible work is in flight. It owns notification id
 * [NOTIF_ID], the same id DownloadNotifier.update() writes to, so
 * progress flows through unchanged and no duplicate notification appears.
 *
 * Lifecycle is driven from JS via Rust (notify.rs). On task removal
 * (the user swipes the app away) the WebView/JS engine that this service
 * exists to keep fed is gone, so [onTaskRemoved] stops the service
 * itself rather than lingering as a zombie holding a wake lock and a
 * stale notification. START_NOT_STICKY additionally means the system
 * won't pointlessly restart us after a memory-kill with no work to do.
 *
 * Starting and stopping follow the same handshake as [UpdateService], and for
 * the same reason: a download that ends at once used to stop the service
 * before it had gone foreground, which Android answers by killing the app.
 */
class TaskService : Service() {
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        DownloadNotifier.ensureChannelPublic(this)
        // Always first: the platform demands it of every
        // startForegroundService, even one we are about to stop.
        val shown = startInForeground(NOTIF_ID, buildPlaceholderNotification())
        val keep = synchronized(lock) {
            val keep = shown && !stopRequested
            stopRequested = false
            phase = if (keep) Phase.FOREGROUND else Phase.NONE
            keep
        }
        if (keep) holdWakeLock() else stopSelf(startId)
        onChange?.invoke()
        return START_NOT_STICKY
    }

    /** Android 15 allows this kind of service six hours a day away from the
     *  app, and kills an app that does not stop when told. */
    override fun onTimeout(startId: Int, fgsType: Int) {
        stopSelf()
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        super.onTaskRemoved(rootIntent)
        // The app's WebView/JS engine dies with the task, so there is no
        // more work for this service to keep alive for. Stop cleanly
        // instead of lingering as a zombie foreground service.
        stopSelf()
    }

    override fun onDestroy() {
        synchronized(lock) { if (phase == Phase.FOREGROUND) phase = Phase.NONE }
        onChange?.invoke()
        releaseWakeLock()
        // REMOVE, not DETACH: the terminal "all done" summary is a
        // separate notification id (1002), so removing 1001 here just
        // clears the stale progress bar. Runs on every teardown path
        // (stopService and task removal), so the notification never
        // outlives the service.
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }

    /** False when Android refuses, as it does once the day's hours are used. */
    private fun startInForeground(id: Int, notification: Notification): Boolean =
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(id, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
            } else {
                startForeground(id, notification)
            }
            true
        } catch (e: IllegalStateException) {
            Log.w("riwaq", "download service refused", e)
            false
        }

    private fun buildPlaceholderNotification(): Notification =
        NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("…")
            .setSmallIcon(R.drawable.ic_stat_riwaq)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()

    private val handler = Handler(Looper.getMainLooper())

    /** The lock lapses by itself, in case nothing ever releases it; while the
     *  service runs it is renewed, so a long queue outlasts the cap. */
    private fun holdWakeLock() {
        val lock = wakeLock ?: (getSystemService(Context.POWER_SERVICE) as PowerManager)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "riwaq:tasks")
            .apply { setReferenceCounted(false) }
            .also { wakeLock = it }
        lock.acquire(WAKE_LOCK_MS)
        handler.removeCallbacksAndMessages(null)
        handler.postDelayed({ holdWakeLock() }, WAKE_LOCK_MS / 2)
    }

    private fun releaseWakeLock() {
        handler.removeCallbacksAndMessages(null)
        wakeLock?.let { if (it.isHeld) it.release() }
        wakeLock = null
    }

    private enum class Phase { NONE, STARTING, FOREGROUND }

    companion object {
        private const val WAKE_LOCK_MS = 30 * 60 * 1000L

        private val lock = Any()
        private var phase = Phase.NONE
        private var stopRequested = false

        /** Whether work is being kept going. */
        val running: Boolean
            get() = synchronized(lock) { phase == Phase.FOREGROUND }

        /** Told on the main thread when [running] may have changed. */
        var onChange: (() -> Unit)? = null

        const val CHANNEL_ID = "riwaq-downloads"
        const val NOTIF_ID = 1001

        @JvmStatic
        fun start(ctx: Context): Unit = synchronized(lock) {
            stopRequested = false
            if (phase != Phase.NONE) return
            val intent = Intent(ctx, TaskService::class.java)
            phase = Phase.STARTING
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    ctx.startForegroundService(intent)
                } else {
                    ctx.startService(intent)
                }
            } catch (e: Exception) {
                phase = Phase.NONE
                throw e
            }
        }

        @JvmStatic
        fun stop(ctx: Context): Unit = synchronized(lock) {
            // stopService on a non-running service is a safe no-op, so
            // this is fine to call defensively (double-stop, or a stop
            // issued when no start ever happened). Never route a stop
            // through startForegroundService: if the service isn't
            // already running, Android would spin up a fresh instance
            // that must call startForeground() within the platform's
            // time limit — and onStartCommand has no such call for a
            // stop request, which throws
            // ForegroundServiceDidNotStartInTimeException on API 26+.
            // One that is still starting stops itself in onStartCommand.
            if (phase == Phase.STARTING) {
                stopRequested = true
            } else {
                phase = Phase.NONE
                ctx.stopService(Intent(ctx, TaskService::class.java))
            }
            // Defensive fallback: if the stop is dropped or onDestroy's
            // teardown gets interrupted before stopForeground() runs,
            // this ensures the ongoing "Downloading…" notification can't
            // strand itself indefinitely.
            DownloadNotifier.cancel(ctx, NOTIF_ID)
        }
    }
}
