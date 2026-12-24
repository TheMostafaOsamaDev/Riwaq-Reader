package com.riwaq.reader

import android.content.Context
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject
import java.util.Locale

/** The system voice for read aloud on Android, exposed to the page as
 *  `RiwaqSpeech`.
 *
 *  The Android WebView has no `speechSynthesis` (it's a Chrome feature the
 *  WebView never shipped), so the page can't reach the phone's own
 *  TextToSpeech without this. It is deliberately tiny: speak one utterance,
 *  stop, and say what languages are there. Sentence-by-sentence pacing and
 *  everything else stays in the page (readAloud/systemPlayer.ts), which is
 *  also what drives `speechSynthesis` on desktop.
 *
 *  Events go back as `window` CustomEvents named `riwaq-speech`, detail
 *  `{id, type}` with type one of `start`, `done`, `error`, `ready`. */
class SpeechBridge(context: Context, private val webView: WebView) {
    @Volatile
    private var ready = false

    private val tts: TextToSpeech = TextToSpeech(context.applicationContext) { status ->
        ready = status == TextToSpeech.SUCCESS
        emit("", if (ready) "ready" else "error")
    }

    init {
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String) = emit(utteranceId, "start")
            override fun onDone(utteranceId: String) = emit(utteranceId, "done")
            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String) = emit(utteranceId, "error")
            override fun onError(utteranceId: String, errorCode: Int) = emit(utteranceId, "error")
            override fun onStop(utteranceId: String, interrupted: Boolean) = emit(utteranceId, "done")
        })
    }

    private fun emit(id: String, type: String) {
        val detail = JSONObject().put("id", id).put("type", type).toString()
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('riwaq-speech',{detail:$detail}))",
                null,
            )
        }
    }

    @JavascriptInterface
    fun isReady(): Boolean = ready

    /** Whether the engine has a voice for `lang` ("ar" / "en"). */
    @JavascriptInterface
    fun hasLanguage(lang: String): Boolean {
        if (!ready) return false
        val r = tts.isLanguageAvailable(Locale.forLanguageTag(lang))
        return r >= TextToSpeech.LANG_AVAILABLE
    }

    /** Queue-replacing: speaking always flushes whatever was playing. */
    @JavascriptInterface
    fun speak(id: String, text: String, lang: String, rate: Float): Boolean {
        if (!ready) return false
        tts.language = Locale.forLanguageTag(lang)
        tts.setSpeechRate(rate.coerceIn(0.5f, 2.5f))
        return tts.speak(text, TextToSpeech.QUEUE_FLUSH, Bundle(), id) == TextToSpeech.SUCCESS
    }

    @JavascriptInterface
    fun stop() {
        tts.stop()
    }

    fun shutdown() {
        tts.shutdown()
    }
}
