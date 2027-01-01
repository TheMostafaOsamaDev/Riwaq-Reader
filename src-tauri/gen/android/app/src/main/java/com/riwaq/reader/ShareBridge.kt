package com.riwaq.reader

import android.app.Activity
import android.content.ClipData
import android.content.ContentValues
import android.content.Intent
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.util.Log
import android.webkit.JavascriptInterface
import androidx.core.content.FileProvider
import java.io.File

/** Saving and sharing a quote image, exposed to the page as `RiwaqShare` (see
 *  src/quote/shareImage.ts). The picture arrives as base64: bytes would cross
 *  as one JSON number each. */
class ShareBridge(private val activity: Activity) {
    /** Put it in the gallery, under Pictures/Riwaq. False when that can't be
     *  done: before Android 10 it needs a permission the app doesn't ask for,
     *  and the page then asks where to save instead. */
    @JavascriptInterface
    fun save(name: String, base64: String): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
        val resolver = activity.contentResolver
        val values =
            ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, name)
                put(MediaStore.Images.Media.MIME_TYPE, "image/png")
                put(
                    MediaStore.Images.Media.RELATIVE_PATH,
                    "${Environment.DIRECTORY_PICTURES}/Riwaq",
                )
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
        val uri =
            try {
                resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
            } catch (e: Exception) {
                Log.w(TAG, "the gallery refused the image", e)
                null
            } ?: return false
        return try {
            val out = resolver.openOutputStream(uri) ?: throw IllegalStateException("no stream")
            out.use { it.write(Base64.decode(base64, Base64.DEFAULT)) }
            values.clear()
            values.put(MediaStore.Images.Media.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            true
        } catch (e: Exception) {
            Log.w(TAG, "could not save the image", e)
            resolver.delete(uri, null, null)
            false
        }
    }

    /** Open the system's share menu with it. False when it can't. */
    @JavascriptInterface
    fun share(name: String, base64: String): Boolean {
        val uri =
            try {
                // Only the last one is kept: the app it went to has read it.
                val dir = File(activity.cacheDir, "shared").apply { deleteRecursively(); mkdirs() }
                val file = File(dir, File(name).name)
                file.writeBytes(Base64.decode(base64, Base64.DEFAULT))
                FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", file)
            } catch (e: Exception) {
                Log.w(TAG, "could not share the image", e)
                return false
            }
        val send =
            Intent(Intent.ACTION_SEND).apply {
                type = "image/png"
                putExtra(Intent.EXTRA_STREAM, uri)
                // What lets the share menu show the picture itself.
                clipData = ClipData.newRawUri(name, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        activity.runOnUiThread { activity.startActivity(Intent.createChooser(send, null)) }
        return true
    }

    private companion object {
        const val TAG = "RiwaqShare"
    }
}
