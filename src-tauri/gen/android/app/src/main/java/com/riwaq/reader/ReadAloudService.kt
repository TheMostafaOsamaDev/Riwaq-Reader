package com.riwaq.reader

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.IBinder

/**
 * Read aloud's media notification: what is being read, with previous,
 * play/pause and next, on the lock screen and in the shade, and the
 * headset's buttons through the MediaSession.
 *
 * The audio itself plays in the WebView, which (unlike Chrome) never shows
 * a media notification of its own. The page drives this service through
 * [MediaBridge] (`RiwaqMedia.update` / `stop`), and every button press goes
 * back to the page as a `riwaq-media` event; the page stays the one place
 * that decides what plays. Being a mediaPlayback foreground service also
 * keeps the process, and so the reading, going with the screen off.
 *
 * Media-session notifications are exempt from Android 13's notification
 * permission, so this shows without asking.
 */
class ReadAloudService : Service() {
    private lateinit var session: MediaSession
    /** The cover, decoded once per book: the path it came from and the
     *  bitmap (null when the book has none). */
    private var artPath: String? = null
    private var art: Bitmap? = null

    private fun cover(path: String?): Bitmap? {
        if (path == artPath) return art
        artPath = path
        art = path?.let {
            try {
                // The library's thumbnail is at most ~600 px: decode it as is,
                // smaller only if a cover file was used instead.
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeFile(it, bounds)
                var sample = 1
                while (bounds.outWidth / (sample * 2) >= 512) sample *= 2
                BitmapFactory.decodeFile(it, BitmapFactory.Options().apply { inSampleSize = sample })
            } catch (e: Exception) {
                null
            }
        }
        return art
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
        session = MediaSession(this, "riwaq-read-aloud").apply {
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() = MediaBridge.dispatch("play")
                override fun onPause() = MediaBridge.dispatch("pause")
                override fun onSkipToNext() = MediaBridge.dispatch("next")
                override fun onSkipToPrevious() = MediaBridge.dispatch("previous")
                override fun onStop() = MediaBridge.dispatch("stop")
            })
            isActive = true
        }
        ensureChannel(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_PREVIOUS -> MediaBridge.dispatch("previous")
            ACTION_TOGGLE -> MediaBridge.dispatch(if (current.playing) "pause" else "play")
            ACTION_NEXT -> MediaBridge.dispatch("next")
            ACTION_STOP -> MediaBridge.dispatch("stop")
        }
        // A foreground service must call startForeground soon after every
        // startForegroundService, whatever the intent was.
        show()
        return START_NOT_STICKY
    }

    /** Called (on the main thread) with the page's latest state. */
    fun apply(state: State) {
        current = state
        show()
    }

    private fun show() {
        val s = current
        val picture = cover(s.art)
        session.setMetadata(
            MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, s.title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, s.artist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, s.album)
                .apply {
                    // The lock screen and the shade's player draw this.
                    if (picture != null) {
                        putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, picture)
                        putBitmap(MediaMetadata.METADATA_KEY_ART, picture)
                    }
                }
                .build(),
        )
        session.setPlaybackState(
            PlaybackState.Builder()
                .setActions(
                    PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or
                        PlaybackState.ACTION_PLAY_PAUSE or
                        PlaybackState.ACTION_SKIP_TO_NEXT or
                        PlaybackState.ACTION_SKIP_TO_PREVIOUS or
                        PlaybackState.ACTION_STOP,
                )
                .setState(
                    if (s.playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
                    PlaybackState.PLAYBACK_POSITION_UNKNOWN,
                    1f,
                )
                .build(),
        )
        val notification = build(s, picture)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        } else {
            startForeground(NOTIF_ID, notification)
        }
    }

    private fun action(icon: Int, title: String, act: String): Notification.Action {
        val pi = PendingIntent.getService(
            this,
            act.hashCode(),
            Intent(this, ReadAloudService::class.java).setAction(act),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return Notification.Action.Builder(icon, title, pi).build()
    }

    private fun build(s: State, picture: Bitmap?): Notification {
        val open = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java)
                .setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        return builder
            .setSmallIcon(R.drawable.ic_stat_riwaq)
            .setContentTitle(s.title)
            .setContentText(s.artist)
            .setSubText(s.album)
            .apply { if (picture != null) setLargeIcon(picture) }
            .setContentIntent(open)
            .setDeleteIntent(
                PendingIntent.getService(
                    this,
                    ACTION_STOP.hashCode(),
                    Intent(this, ReadAloudService::class.java).setAction(ACTION_STOP),
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                ),
            )
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(s.playing)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .addAction(action(android.R.drawable.ic_media_previous, s.labels[0], ACTION_PREVIOUS))
            .addAction(
                if (s.playing) {
                    action(android.R.drawable.ic_media_pause, s.labels[1], ACTION_TOGGLE)
                } else {
                    action(android.R.drawable.ic_media_play, s.labels[2], ACTION_TOGGLE)
                },
            )
            .addAction(action(android.R.drawable.ic_media_next, s.labels[3], ACTION_NEXT))
            .addAction(action(android.R.drawable.ic_menu_close_clear_cancel, s.labels[4], ACTION_STOP))
            .setStyle(
                Notification.MediaStyle()
                    .setMediaSession(session.sessionToken)
                    .setShowActionsInCompactView(0, 1, 2),
            )
            .build()
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        super.onTaskRemoved(rootIntent)
        // The WebView playing the audio goes with the task.
        stopSelf()
    }

    override fun onDestroy() {
        instance = null
        art = null
        session.isActive = false
        session.release()
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }

    /** What the notification shows. `labels`: previous, pause, play, next,
     *  stop, in the app's language. */
    data class State(
        val title: String = "",
        val artist: String = "",
        val album: String = "",
        val playing: Boolean = false,
        /** The book's cover thumbnail on disk, if it has one. */
        val art: String? = null,
        val labels: List<String> = listOf("Previous", "Pause", "Play", "Next", "Stop"),
    )

    companion object {
        private const val CHANNEL_ID = "read_aloud"
        private const val NOTIF_ID = 1201
        private const val ACTION_PREVIOUS = "com.riwaq.reader.readaloud.PREVIOUS"
        private const val ACTION_TOGGLE = "com.riwaq.reader.readaloud.TOGGLE"
        private const val ACTION_NEXT = "com.riwaq.reader.readaloud.NEXT"
        private const val ACTION_STOP = "com.riwaq.reader.readaloud.STOP"

        @Volatile
        var instance: ReadAloudService? = null
            private set

        /** The latest state, kept for a service (re)started before the
         *  page's next update. */
        @Volatile
        var current = State()

        fun ensureChannel(context: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val nm = context.getSystemService(NotificationManager::class.java)
            if (nm.getNotificationChannel(CHANNEL_ID) != null) return
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "Read aloud", NotificationManager.IMPORTANCE_LOW).apply {
                    setShowBadge(false)
                    setSound(null, null)
                },
            )
        }
    }
}
