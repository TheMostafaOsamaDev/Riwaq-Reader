mod android_update;
mod archive;
mod display_name;
mod downloads;
mod legacy_identity;
mod notify;
mod opened;
mod sources;
mod title_bar;
mod tts;
mod update_leftovers;
mod updates;
#[cfg(target_os = "macos")]
mod webview_frame;
#[cfg(target_os = "macos")]
mod wheel_device;

// Only needed to call `get_webview_window` from the desktop-only open-path
// handlers below (single-instance callback, RunEvent::Opened) — gated so it
// doesn't warn as unused on the Android build, where neither call site
// compiles.
#[cfg(desktop)]
use tauri::Manager;

/// Book paths out of a command line, skipping argv[0] and anything that
/// isn't a file that exists.
///
/// Windows and Linux deliver a "Open with" cold start as plain arguments,
/// mixed in with whatever flags the launcher added. Requiring the file to
/// exist is what keeps a stray `--flag` from being queued as a book.
#[cfg(desktop)]
fn book_paths_from_argv(argv: &[String]) -> Vec<String> {
    argv.iter()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .filter(|a| std::path::Path::new(a).is_file())
        .cloned()
        .collect()
}

/// True when this process was launched from an AppImage.
///
/// The Linux updater replaces the RUNNING EXECUTABLE in place, which only
/// works for an AppImage — a .deb/.rpm install puts that binary under
/// /usr/bin, owned by root. The AppImage runtime exports APPIMAGE, so its
/// presence is the distinction, and `@tauri-apps/plugin-os` exposes no way to
/// read an environment variable. Always false off Linux, which is correct:
/// the frontend only consults this when the OS is linux.
#[tauri::command]
fn is_appimage() -> bool {
    std::env::var_os("APPIMAGE").is_some()
}

/// True when this process is running inside a Flatpak sandbox.
///
/// Flathub updates a Flatpak install itself, so the in-app updater has
/// nothing to offer there — and its manual channel would point the user at a
/// .deb/.rpm download for an app the store has already updated. `flatpak run`
/// exports FLATPAK_ID, so its presence is the signal. Always false off Linux,
/// which is correct: Flatpak does not exist anywhere else.
#[tauri::command]
fn is_flatpak() -> bool {
    std::env::var_os("FLATPAK_ID").is_some()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    // MUST be the first plugin registered — the plugin's own requirement.
    // Fires in the ALREADY-RUNNING instance when a second launch happens,
    // which is how Windows and Linux deliver "Open with" to a live window.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
        opened::push(app, book_paths_from_argv(&argv));
        // The whole point of this callback firing is that a second
        // launch handed us a book while Riwaq was already running,
        // typically behind other windows — the plugin's own documented
        // usage calls set_focus() here. Without it the import lands in
        // a window the user can't see and the second process just
        // exits, so nothing visibly happened.
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }));

    // Desktop-only, for the same reason as the Cargo block above: neither
    // crate is compiled into the Android build. Registered here rather than
    // in the chain below so the #[cfg] applies to just these two.
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init());

    // A reload forgets what the page was told about the wheel; tell it again
    // on the next scroll. See wheel_device.rs.
    #[cfg(target_os = "macos")]
    let builder = builder.on_page_load(|webview, _| {
        if webview.label() == "main" {
            wheel_device::forget();
        }
    });

    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_os::init())
        .invoke_handler(tauri::generate_handler![
            is_appimage,
            is_flatpak,
            updates::check_update_manifest,
            updates::check_beta_manifest,
            #[cfg(desktop)]
            updates::check_beta_update,
            updates::fetch_release_notes,
            updates::fetch_apk_details,
            legacy_identity::migrate_legacy_identity,
            sources::source_fetch,
            sources::source_fetch_bytes,
            sources::source_render_and_extract,
            sources::source_session_fetch,
            notify::update_download_notification,
            notify::notify_linux,
            notify::set_status_bar_style,
            notify::set_immersive_mode,
            title_bar::style_title_bar,
            notify::consume_launch_intent,
            notify::consume_open_uri,
            notify::start_task_service,
            notify::stop_task_service,
            downloads::write_text,
            downloads::write_kept,
            downloads::save_url,
            downloads::mark_chapter_downloaded,
            downloads::wait_ms,
            archive::stage_import_file,
            archive::cancel_stage,
            archive::zip_entries,
            archive::zip_read_texts,
            archive::zip_extract,
            archive::zip_read_bytes,
            archive::read_file_range,
            archive::write_chunk_b64,
            archive::rename_staged,
            archive::delete_staged,
            opened::take_pending_opens,
            opened::classify_drop,
            display_name::display_name,
            android_update::install_source,
            android_update::open_store,
            android_update::android_update_start,
            android_update::android_update_status,
            android_update::android_update_cancel,
            android_update::android_network_metered,
            android_update::android_update_can_install,
            android_update::android_update_open_permission,
            android_update::android_update_install,
            tts::tts_voices,
            tts::tts_install,
            tts::tts_cancel_install,
            tts::tts_delete,
            tts::tts_assign,
            tts::tts_storage,
            tts::tts_clear_cache,
            tts::tts_synthesize,
            tts::tts_cancel,
            tts::tts_edge_voices,
            tts::tts_warm,
            tts::tts_release,
        ])
        .setup(|app| {
            // Unfinished voice installs from a previous run. Off the main
            // thread: it walks the voices folder.
            {
                let handle = app.handle().clone();
                std::thread::spawn(move || tts::sweep_at_launch(&handle));
            }

            // TEMP dev hook (remove before commit): run scripts dropped in
            // $RIWAQ_DEV_EVAL_DIR/eval.js in the main webview.
            #[cfg(all(debug_assertions, desktop))]
            if let Some(dir) = std::env::var_os("RIWAQ_DEV_EVAL_DIR") {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    let file = std::path::PathBuf::from(dir).join("eval.js");
                    loop {
                        std::thread::sleep(std::time::Duration::from_millis(400));
                        if let Ok(js) = std::fs::read_to_string(&file) {
                            let _ = std::fs::remove_file(&file);
                            if let Some(w) = handle.get_webview_window("main") {
                                let _ = w.eval(&js);
                            }
                        }
                    }
                });
            }

            // Linux creates the window hidden (tauri.linux.conf.json): GTK
            // takes a title bar only before the window is first drawn.
            #[cfg(target_os = "linux")]
            if let Some(window) = app.get_webview_window("main") {
                if let Err(e) = title_bar::install(&window) {
                    eprintln!("[title bar] keeping the system's: {e}");
                }
                window.show()?;
            }

            // Mouse or trackpad, for the reader's wheel smoothing.
            #[cfg(target_os = "macos")]
            wheel_device::install(app.handle());

            // Cold start on Windows / Linux: the file double-clicked in the
            // file manager arrives as an argument. macOS doesn't use argv
            // for this — it sends RunEvent::Opened, handled below.
            #[cfg(desktop)]
            {
                // args(), not args_os(): panics on ANY non-UTF-8 argument,
                // on every desktop launch — not just an Open-with one. A
                // lossy conversion turns a mangled argument into garbage
                // that harmlessly fails the is_file() filter below instead
                // of aborting the whole process before it can even show a
                // window.
                let argv: Vec<String> = std::env::args_os()
                    .map(|a| a.to_string_lossy().into_owned())
                    .collect();
                opened::push_silent(book_paths_from_argv(&argv));

                // Windows' updater leaves each downloaded installer in %TEMP%
                // and exits, so clear the ones for this version or older. Off
                // the main thread, never awaited: it must not gate first paint.
                let product = app
                    .config()
                    .product_name
                    .clone()
                    .unwrap_or_else(|| "Riwaq".to_string());
                let version = app.package_info().version.to_string();
                std::thread::spawn(move || {
                    let n = update_leftovers::sweep(&std::env::temp_dir(), &product, &version);
                    if n > 0 {
                        println!("[updater] removed {n} leftover installer folder(s)");
                    }
                });
            }

            // Dev harness for the session-webview transport. Off unless
            // LEAFLET_SESSION_SELFTEST names a URL to fetch, so normal
            // runs are unaffected.
            //
            // Desktop-only: it calls the `#[cfg(desktop)]` two-argument
            // `source_session_fetch`, whereas the mobile build compiles the
            // one-argument stub. Without this gate the Android target fails
            // to build at all.
            #[cfg(desktop)]
            if let Ok(target) = std::env::var("LEAFLET_SESSION_SELFTEST") {
                let handle = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    // Twice: the first call pays session creation + the
                    // Cloudflare clear, the second reuses the warm session.
                    // Sequential pass first: cold (session build +
                    // challenge) then warm (reuse).
                    for label in ["cold", "warm"] {
                        let input = serde_json::from_value(serde_json::json!({
                            "url": target.clone(),
                        }))
                        .expect("selftest input");
                        let t0 = std::time::Instant::now();
                        match sources::source_session_fetch(handle.clone(), input).await {
                            Ok(resp) => println!(
                                "[selftest:{label}] status={} bytes={} elapsed={:?}",
                                resp.status_for_test(),
                                resp.text_for_test().len(),
                                t0.elapsed(),
                            ),
                            Err(e) => println!("[selftest:{label}] ERROR: {e}"),
                        }
                    }

                    // Then the case the sequential pass cannot catch: the
                    // app fires overlapping fetches per novel (page, then
                    // admin-ajax). The bridge has one payload slot, so
                    // without per-origin serialization these clobber each
                    // other and the transfer comes up short.
                    let mut set = Vec::new();
                    for i in 0..4 {
                        let h = handle.clone();
                        let u = target.clone();
                        set.push(tauri::async_runtime::spawn(async move {
                            let input = serde_json::from_value(serde_json::json!({ "url": u }))
                                .expect("selftest input");
                            let t0 = std::time::Instant::now();
                            match sources::source_session_fetch(h, input).await {
                                Ok(r) => format!(
                                    "[selftest:concurrent{i}] status={} bytes={} elapsed={:?}",
                                    r.status_for_test(),
                                    r.text_for_test().len(),
                                    t0.elapsed()
                                ),
                                Err(e) => format!("[selftest:concurrent{i}] ERROR: {e}"),
                            }
                        }));
                    }
                    for j in set {
                        match j.await {
                            Ok(line) => println!("{line}"),
                            Err(e) => println!("[selftest:concurrent] join error: {e}"),
                        }
                    }
                    println!("[selftest] done");
                });
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app, _event| {
            // macOS delivers "Open with" here, for BOTH cold and warm
            // launches — never as argv. The urls are file:// and have to be
            // converted back to paths before staging can open them.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = &_event {
                let paths: Vec<String> = urls
                    .iter()
                    .filter_map(|u| u.to_file_path().ok())
                    .map(|p| p.to_string_lossy().into_owned())
                    .collect();
                opened::push(_app, paths);
                // A book opened by double-click while Riwaq sits minimized
                // activates the app (RunEvent::Opened already implies
                // that) but previously left the window itself minimized in
                // the Dock — the import happened somewhere the user
                // couldn't see it land.
                if let Some(window) = _app.get_webview_window("main") {
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }

            // macOS can leave the webview shorter than its window after a
            // full-screen or maximize transition — see webview_frame.rs.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::WindowEvent {
                label,
                event: tauri::WindowEvent::Resized(_),
                ..
            } = &_event
            {
                if label == "main" {
                    if let Some(window) = _app.get_webview_window("main") {
                        webview_frame::on_resized(window);
                    }
                }
            }

            // The main window going away must end the app.
            //
            // Closing the last window does not quit a macOS app, and that is
            // correct — but Riwaq also opens HIDDEN helper webviews (the
            // Cenele session window that holds a Cloudflare clearance, and the
            // render-and-extract scratch window). Those count as windows, so
            // once one of them is alive, destroying the main window leaves the
            // process running with nothing on screen and no way back: the Dock
            // icon is lit, clicking it does nothing, and only Force Quit
            // recovers. Seen in 0.2.1 with a "Verifying your browser…" session
            // window still open — the process idle in -[NSApplication run],
            // System Events reporting 0 windows.
            //
            // Helper webviews are implementation detail; the main window IS
            // the app. When it is destroyed, take the helpers with it.
            //
            // Desktop only, and not merely because the situation cannot arise
            // on Android: `webview_windows` comes from `tauri::Manager`, whose
            // import is itself `#[cfg(desktop)]`, so leaving this ungated
            // fails the Android build outright.
            #[cfg(desktop)]
            if let tauri::RunEvent::WindowEvent { label, event, .. } = &_event {
                if label == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                    let others_visible = _app
                        .webview_windows()
                        .iter()
                        .any(|(l, w)| l != "main" && w.is_visible().unwrap_or(false));
                    if !others_visible {
                        _app.exit(0);
                    }
                }
            }

            // Clicking the Dock icon with no window open.
            //
            // On macOS, closing the last window does NOT quit the app — that
            // is the platform convention, and Tauri follows it. The only way
            // back is this event, and without a handler for it the click goes
            // nowhere: the process is alive and idle in its event loop, the
            // Dock shows it running, and no window ever appears. Observed in
            // 0.2.1 with the process healthy (`sample` parked in
            // -[NSApplication run]) and System Events reporting 0 windows,
            // while CGWindowList still listed the old ones as offscreen.
            //
            // Two cases, because closing a window in Tauri destroys it:
            // a window that is merely hidden or minimised is shown again,
            // and a destroyed one is rebuilt from the same config the
            // first launch used.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen {
                has_visible_windows,
                ..
            } = &_event
            {
                if !has_visible_windows {
                    if let Some(window) = _app.get_webview_window("main") {
                        let _ = window.unminimize();
                        let _ = window.show();
                        let _ = window.set_focus();
                    } else if let Some(config) = _app.config().app.windows.first().cloned() {
                        let _ = tauri::WebviewWindowBuilder::from_config(_app, &config)
                            .and_then(|builder| builder.build());
                    }
                }
            }
        });
}
