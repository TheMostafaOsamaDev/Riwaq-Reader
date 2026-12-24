package com.riwaq.reader

import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject
import java.lang.ref.WeakReference

/** The page's handle on read aloud's media notification, exposed as
 *  `RiwaqMedia` (see readAloud/mediaControls.ts).
 *
 *  `update(json)` shows or refreshes it — `{title, artist, album, playing,
 *  labels}` — and `stop()` takes it away. Its buttons come back to the page
 *  as `window` CustomEvents named `riwaq-media`, detail one of `play`,
 *  `pause`, `next`, `previous`, `stop`. */
class MediaBridge(context: Context, webView: WebView) {
    private val app = context.applicationContext
    private val main = Handler(Looper.getMainLooper())

    init {
        page = WeakReference(webView)
    }

    @JavascriptInterface
    fun update(json: String) {
        val o = JSONObject(json)
        val labels = o.optJSONArray("labels")
        val state = ReadAloudService.State(
            title = o.optString("title"),
            artist = o.optString("artist"),
            album = o.optString("album"),
            playing = o.optBoolean("playing"),
            art = o.optString("art").takeIf { it.isNotEmpty() && it != "null" },
            labels = if (labels != null && labels.length() == 5) {
                List(5) { labels.optString(it) }
            } else {
                ReadAloudService.State().labels
            },
        )
        main.post {
            ReadAloudService.current = state
            val running = ReadAloudService.instance
            if (running != null) {
                running.apply(state)
                return@post
            }
            try {
                val intent = Intent(app, ReadAloudService::class.java)
                if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                    app.startForegroundService(intent)
                } else {
                    app.startService(intent)
                }
            } catch (e: Exception) {
                // Started from the background (Android 12+ refuses): the
                // reading goes on without the notification until the next
                // update made with the app in front.
                Log.w("RiwaqMedia", "couldn't start the read aloud notification", e)
            }
        }
    }

    @JavascriptInterface
    fun stop() {
        main.post { app.stopService(Intent(app, ReadAloudService::class.java)) }
    }

    companion object {
        private var page: WeakReference<WebView>? = null

        /** A button was pressed: tell the page. */
        fun dispatch(action: String) {
            val webView = page?.get() ?: return
            webView.post {
                webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('riwaq-media',{detail:'$action'}))",
                    null,
                )
            }
        }
    }
}
