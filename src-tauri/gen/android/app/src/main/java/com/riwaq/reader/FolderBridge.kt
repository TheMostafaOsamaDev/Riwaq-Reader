package com.riwaq.reader

import android.content.ContentResolver
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONArray
import org.json.JSONObject
import kotlin.concurrent.thread

/** Choosing a folder of books, exposed to the page as `RiwaqFolder`.
 *
 *  Tauri's dialog plugin has no folder picker on Android, and its fs plugin
 *  cannot list one. This opens the system's own picker and lists the books in
 *  what was chosen, folders inside it included; the page decides which of
 *  them to import (store/bookFolder.ts). Each file comes back as a content
 *  URI, which the importer opens exactly like one from the file picker.
 *
 *  The answer goes back as a `riwaq-folder` CustomEvent on `window`. Its
 *  detail is null when nothing was chosen, `{error: true}` when the folder
 *  could not be read, else `{name, files: [{uri, name, sub}]}`, where `sub`
 *  says the file is in a folder inside the chosen one. */
class FolderBridge(
    private val resolver: ContentResolver,
    private val webView: WebView,
    private val openPicker: () -> Unit,
) {
    @JavascriptInterface
    fun pick() {
        webView.post {
            try {
                openPicker()
            } catch (e: Exception) {
                // A phone with no app that can answer the request.
                Log.w(TAG, "no folder picker", e)
                emit(JSONObject().put("error", true))
            }
        }
    }

    fun onPicked(tree: Uri?) {
        if (tree == null) return emit(null)
        // Off the UI thread: every folder is a query to another app.
        thread(name = "folder-list") {
            val result =
                try {
                    list(tree)
                } catch (e: Exception) {
                    Log.w(TAG, "could not read the folder", e)
                    JSONObject().put("error", true)
                }
            emit(result)
        }
    }

    private fun list(tree: Uri): JSONObject {
        val root = DocumentsContract.getTreeDocumentId(tree)
        val files = JSONArray()
        // Breadth first, so the chosen folder's own books come first.
        val folders = ArrayDeque(listOf(root to 0))
        while (folders.isNotEmpty() && files.length() < MAX_FILES) {
            val (folder, depth) = folders.removeFirst()
            try {
                children(tree, folder) { id, name, mime ->
                    if (mime == Document.MIME_TYPE_DIR) {
                        if (depth < MAX_DEPTH) folders.addLast(id to depth + 1)
                    } else if (BOOK.containsMatchIn(name) && files.length() < MAX_FILES) {
                        val uri = DocumentsContract.buildDocumentUriUsingTree(tree, id)
                        files.put(
                            JSONObject()
                                .put("uri", uri.toString())
                                .put("name", name)
                                .put("sub", depth > 0),
                        )
                    }
                }
            } catch (e: Exception) {
                // One unreadable folder inside must not lose the others.
                if (depth == 0) throw e
                Log.w(TAG, "skipped a folder", e)
            }
        }
        return JSONObject().put("name", nameOf(tree, root)).put("files", files)
    }

    private fun children(tree: Uri, folder: String, each: (String, String, String) -> Unit) {
        val uri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, folder)
        val columns =
            arrayOf(
                Document.COLUMN_DOCUMENT_ID,
                Document.COLUMN_DISPLAY_NAME,
                Document.COLUMN_MIME_TYPE,
            )
        val cursor =
            resolver.query(uri, columns, null, null, null)
                ?: throw IllegalStateException("the provider gave no answer")
        cursor.use {
            while (it.moveToNext()) {
                each(
                    it.getString(0) ?: continue,
                    it.getString(1) ?: continue,
                    it.getString(2) ?: "",
                )
            }
        }
    }

    private fun nameOf(tree: Uri, root: String): String {
        val uri = DocumentsContract.buildDocumentUriUsingTree(tree, root)
        return try {
            resolver
                .query(uri, arrayOf(Document.COLUMN_DISPLAY_NAME), null, null, null)
                ?.use { if (it.moveToFirst()) it.getString(0) else null }
        } catch (e: Exception) {
            null
        } ?: ""
    }

    private fun emit(detail: JSONObject?) {
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('riwaq-folder',{detail:$detail}))",
                null,
            )
        }
    }

    private companion object {
        const val TAG = "RiwaqFolder"
        val BOOK = Regex("\\.(epub|pdf|docx)$", RegexOption.IGNORE_CASE)

        /** Bounds for someone choosing the top of a very full card. */
        const val MAX_FILES = 2000
        const val MAX_DEPTH = 8
    }
}
