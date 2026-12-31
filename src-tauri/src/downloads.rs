// The heavy parts of a chapter download, done here instead of in the page.
//
// On Android every byte array the page sends to Rust is turned into a JSON
// array with one number per byte, on the page's only thread (Tauri cannot
// read a request body there). A 200 KB picture became ~700 KB of text, and a
// long novel's whole listing was read, changed and sent back for each chapter
// that arrived. While downloads ran, the app stuttered. Here the picture goes
// from the network to the disk, and the listing is changed in place.

use std::fs;
use std::path::Path;

use serde_json::Value;
use tauri::{AppHandle, Runtime};

use crate::archive::{ensure_parent, resolve};
use crate::sources::fetch_capped;

/// Write through a second file, so an app that ends part-way leaves the old
/// one whole.
fn write_whole(dest: &Path, bytes: &[u8]) -> Result<(), String> {
    ensure_parent(dest)?;
    let mut part = dest.as_os_str().to_owned();
    part.push(".part");
    fs::write(&part, bytes).map_err(|e| format!("write {}: {e}", dest.display()))?;
    fs::rename(&part, dest).map_err(|e| format!("replace {}: {e}", dest.display()))
}

/// `write_whole` for what a reader cannot get back. The file is on the disk
/// before it takes the old one's place, so a phone that loses power does not
/// come back to an empty one, and the old one stays beside it as `.bak`. A
/// damaged file never replaces a good backup.
fn write_kept_file(dest: &Path, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write;
    ensure_parent(dest)?;
    let beside = |end: &str| {
        let mut name = dest.as_os_str().to_owned();
        name.push(end);
        std::path::PathBuf::from(name)
    };
    let part = beside(".part");
    let fail = |what: &str, e: std::io::Error| format!("{what} {}: {e}", dest.display());
    let mut file = fs::File::create(&part).map_err(|e| fail("write", e))?;
    file.write_all(bytes)
        .and_then(|()| file.sync_all())
        .map_err(|e| fail("write", e))?;
    drop(file);
    if let Ok(old) = fs::read(dest) {
        // Best effort: a backup that cannot be made must not stop the save.
        if serde_json::from_slice::<serde::de::IgnoredAny>(&old).is_ok() {
            let _ = write_whole(&beside(".bak"), &old);
        }
    }
    fs::rename(&part, dest).map_err(|e| fail("replace", e))
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| format!("file task failed: {e}"))?
}

/// Write a text file under app-data. The text crosses as one string, which
/// is what makes it cheaper than the fs plugin on Android.
#[tauri::command]
pub async fn write_text<R: Runtime>(
    app: AppHandle<R>,
    path: String,
    text: String,
) -> Result<(), String> {
    let dest = resolve(&app, &path)?;
    blocking(move || write_whole(&dest, text.as_bytes())).await
}

/// Write one of the reader's own files. See src/lib/keptFile.ts.
#[tauri::command]
pub async fn write_kept<R: Runtime>(
    app: AppHandle<R>,
    path: String,
    text: String,
) -> Result<(), String> {
    let dest = resolve(&app, &path)?;
    blocking(move || write_kept_file(&dest, text.as_bytes())).await
}

/// Fetch a URL straight into a file under app-data.
#[tauri::command]
pub async fn save_url<R: Runtime>(
    app: AppHandle<R>,
    url: String,
    path: String,
) -> Result<(), String> {
    let dest = resolve(&app, &path)?;
    let bytes = fetch_capped(&url, None).await?;
    blocking(move || write_whole(&dest, &bytes)).await
}

/// Set `downloadedAt` on one chapter of a novel's `source.json`. False when
/// the listing no longer has that chapter.
#[tauri::command]
pub async fn mark_chapter_downloaded<R: Runtime>(
    app: AppHandle<R>,
    path: String,
    chapter_id: i64,
    at: i64,
) -> Result<bool, String> {
    let file = resolve(&app, &path)?;
    blocking(move || {
        let text = fs::read(&file).map_err(|e| format!("read {}: {e}", file.display()))?;
        let mut listing: Value =
            serde_json::from_slice(&text).map_err(|e| format!("listing: {e}"))?;
        let Some(chapter) = find_chapter(&mut listing, chapter_id) else {
            return Ok(false);
        };
        chapter["downloadedAt"] = at.into();
        let text = serde_json::to_vec(&listing).map_err(|e| e.to_string())?;
        write_whole(&file, &text)?;
        Ok(true)
    })
    .await
}

fn find_chapter(listing: &mut Value, id: i64) -> Option<&mut Value> {
    listing
        .get_mut("volumes")?
        .as_array_mut()?
        .iter_mut()
        .filter_map(|v| v.get_mut("chapters")?.as_array_mut())
        .flatten()
        .find(|c| c["id"].as_i64() == Some(id))
}

/// A timer for the page. Android slows a hidden page's own timers to one a
/// second, and later to one a minute; an answer from here is not a timer.
#[tauri::command]
pub async fn wait_ms(ms: u64) {
    tokio::time::sleep(std::time::Duration::from_millis(ms)).await;
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn finds_a_chapter_in_any_volume_and_leaves_the_rest() {
        let mut listing = json!({
            "title": "N",
            "volumes": [
                { "id": 1, "chapters": [{ "id": 1, "readAt": 5 }] },
                { "id": 2, "chapters": [] },
                { "id": 3, "chapters": [{ "id": 7, "url": "u", "readAt": 9 }] },
            ],
        });
        let before = listing.clone();
        find_chapter(&mut listing, 7).unwrap()["downloadedAt"] = 42.into();
        assert_eq!(
            listing["volumes"][2]["chapters"][0],
            json!({ "id": 7, "url": "u", "readAt": 9, "downloadedAt": 42 })
        );
        assert_eq!(listing["volumes"][0], before["volumes"][0]);
        assert!(find_chapter(&mut listing, 99).is_none());
        assert!(find_chapter(&mut json!({}), 1).is_none());
    }

    #[test]
    fn replaces_a_file_whole_and_leaves_no_part() {
        let dir = std::env::temp_dir().join(format!("riwaq-dl-{}", uuid::Uuid::new_v4()));
        let file = dir.join("deep/source.json");
        write_whole(&file, b"a longer first text").unwrap();
        write_whole(&file, b"second").unwrap();
        assert_eq!(fs::read(&file).unwrap(), b"second");
        assert_eq!(fs::read_dir(file.parent().unwrap()).unwrap().count(), 1);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn keeps_the_last_good_file_and_never_a_damaged_one() {
        let dir = std::env::temp_dir().join(format!("riwaq-kept-{}", uuid::Uuid::new_v4()));
        let file = dir.join("library.json");
        let bak = dir.join("library.json.bak");
        write_kept_file(&file, b"[1]").unwrap();
        assert!(!bak.exists());
        write_kept_file(&file, b"[2]").unwrap();
        assert_eq!(fs::read(&bak).unwrap(), b"[1]");
        // Cut short by something else: the backup outlives the next save.
        fs::write(&file, b"[2").unwrap();
        write_kept_file(&file, b"[3]").unwrap();
        assert_eq!(fs::read(&file).unwrap(), b"[3]");
        assert_eq!(fs::read(&bak).unwrap(), b"[1]");
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 2);
        fs::remove_dir_all(&dir).unwrap();
    }
}
