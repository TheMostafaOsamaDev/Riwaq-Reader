// Bridge from the frontend to the Android-side DownloadNotifier class.
// Three commands:
//
//   update_download_notification — set / update the running download
//     notification. Calls into Kotlin via JNI on Android. No-op on
//     other platforms (frontend's transport layer doesn't call this
//     command on non-Android anyway, so the no-op is just a safety
//     net).
//
//   notify_linux — a desktop notification on Linux.
//
//   consume_launch_intent — drain the launch-intent extra stashed by
//     MainActivity. Returns Some("queue") or None. Used by the
//     frontend's useLaunchIntent hook on mount.
//
// The commands are infallible from the frontend's perspective in the
// sense that they always return a Result; the frontend can log a
// warning and continue.

use tauri::AppHandle;

/// Show a notification on the Linux desktop. False anywhere else, where the
/// notification plugin does it.
///
/// On Linux the plugin sends from inside an async task, and waiting there for
/// the desktop's answer panics: the file window's XDG portal support puts the
/// shared D-Bus library on Tokio, which refuses to block its own threads. So
/// this one waits on a thread of its own.
///
/// The icon has to be named too. The plugin guesses one called after the
/// executable, which no install of ours puts in the icon theme, so the desktop
/// showed a question mark. A file works everywhere, whatever the package, so
/// the app writes its own once. Flatpak is the exception: the desktop can't see
/// the sandbox's files, but it does have our icon, under the app's id.
#[tauri::command]
pub fn notify_linux(app: AppHandle, title: String, body: String) -> bool {
    #[cfg(target_os = "linux")]
    {
        let icon = linux_icon(&app);
        std::thread::spawn(move || {
            let mut n = notify_rust::Notification::new();
            n.appname("Riwaq").summary(&title).body(&body);
            if let Some(icon) = icon {
                n.icon(&icon);
            }
            if let Err(e) = n.show() {
                eprintln!("[notify] {e}");
            }
        });
        true
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (app, title, body);
        false
    }
}

#[cfg(target_os = "linux")]
fn linux_icon(app: &AppHandle) -> Option<String> {
    use tauri::Manager;
    if let Ok(id) = std::env::var("FLATPAK_ID") {
        return Some(id);
    }
    const ICON: &[u8] = include_bytes!("../icons/128x128.png");
    let dir = app.path().app_cache_dir().ok()?;
    let file = dir.join("notification-icon.png");
    // Compared, so a new app icon replaces the old file.
    if std::fs::read(&file).ok().as_deref() != Some(ICON) {
        std::fs::create_dir_all(&dir).ok()?;
        std::fs::write(&file, ICON).ok()?;
    }
    file.to_str().map(str::to_owned)
}

#[cfg(target_os = "android")]
use jni::objects::{JObject, JValue};
#[cfg(target_os = "android")]
use jni::sys::{jboolean, jint, JNI_FALSE, JNI_TRUE};

/// Update the download-progress notification. Parameters mirror
/// `DownloadNotifier.update(...)` on the Android side.
#[tauri::command]
pub async fn update_download_notification(
    app: AppHandle,
    id: i32,
    title: String,
    body: String,
    progress: i32,
    max: i32,
    indeterminate: bool,
    ongoing: bool,
    taps_to_queue: bool,
) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        android_call_update(
            &app,
            id,
            title,
            body,
            progress,
            max,
            indeterminate,
            ongoing,
            taps_to_queue,
        )
        .map_err(|e| format!("android notify failed: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "android"))]
    {
        // No-op on non-Android. The frontend's transport falls back to
        // the Tauri notification plugin before invoking this command,
        // so this branch should be unreachable in practice. Keep the
        // command registered for symmetric capability declarations.
        let _ = (
            app,
            id,
            title,
            body,
            progress,
            max,
            indeterminate,
            ongoing,
            taps_to_queue,
        );
        Ok(())
    }
}

/// Match the native window chrome to the in-app reading theme, which is
/// independent of the OS DayNight setting.
///
/// `dark_icons = true` paints dark status/navigation-bar icons for a light
/// theme (sepia / light); `false` paints light icons for a dark theme
/// (dark / oled).
///
/// `background` is the theme's `bg` as `#rrggbb`. MainActivity stashes it and
/// paints it as the window background on the NEXT cold launch — that window is
/// what fills the screen between the launcher handing off and the webview's
/// first frame, and without this it is the Material DayNight default (near
/// black on a dark OS), which is the black flash users see at startup.
///
/// No-op on non-Android.
#[tauri::command]
pub async fn set_status_bar_style(
    app: AppHandle,
    dark_icons: bool,
    background: String,
) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let argb = parse_hex_rgb(&background)
            .ok_or_else(|| format!("bad background colour: {background}"))?;
        android_set_bar_appearance(&app, dark_icons, argb)
            .map_err(|e| format!("android status bar failed: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, dark_icons, background);
        Ok(())
    }
}

/// Hide or restore Android's status and navigation bars, for the reader's
/// full-screen mode.
///
/// The app draws edge-to-edge, so the system bars are painted over the reader
/// rather than beside it. When the reader tapped its own chrome away the bars
/// stayed put, leaving the clock and battery icons on top of the first line of
/// the page. Hiding them with the chrome is what makes full screen full.
///
/// The bars return on an edge swipe (transient) and whenever the reader brings
/// its chrome back, so nothing is ever unreachable.
///
/// No-op on non-Android.
#[tauri::command]
pub async fn set_immersive_mode(app: AppHandle, immersive: bool) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        android_set_immersive_mode(&app, immersive)
            .map_err(|e| format!("android immersive mode failed: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, immersive);
        Ok(())
    }
}

/// `#rrggbb` → opaque ARGB, as the `jint` Android's `ColorDrawable` wants.
/// Returns None for anything that isn't exactly six hex digits behind a `#`,
/// so a malformed value leaves the previously stashed colour alone rather
/// than painting the launch window some arbitrary shade.
#[cfg(target_os = "android")]
fn parse_hex_rgb(hex: &str) -> Option<jint> {
    let digits = hex.strip_prefix('#')?;
    if digits.len() != 6 {
        return None;
    }
    let rgb = u32::from_str_radix(digits, 16).ok()?;
    // Widen through u32 and reinterpret: 0xff000000 | rgb overflows i32's
    // positive range, and `as` on the u32 is the defined two's-complement
    // reinterpretation Android expects for a colour int.
    Some((0xff00_0000_u32 | rgb) as jint)
}

/// Start the Android foreground TaskService (keeps the process/webview
/// alive while background work runs). No-op on non-Android.
#[tauri::command]
pub async fn start_task_service(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let _ = &app;
        android_task_service("start").map_err(|e| format!("start service failed: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(())
    }
}

/// Stop the Android foreground TaskService. No-op on non-Android.
#[tauri::command]
pub async fn stop_task_service(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let _ = &app;
        android_task_service("stop").map_err(|e| format!("stop service failed: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(())
    }
}

/// Drain the pending launch-intent extra. Returns `Some(extra)` once,
/// then `None` until the next intent arrives. Used by the frontend
/// `useLaunchIntent` hook on mount.
#[tauri::command]
pub async fn consume_launch_intent(app: AppHandle) -> Result<Option<String>, String> {
    #[cfg(target_os = "android")]
    {
        return Ok(android_consume_intent(&app).ok());
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(None)
    }
}

/// Drain the book URI stashed by MainActivity when another app asked us to
/// open a file ("Open with" or the share sheet). Returns the `content://`
/// or `file://` URI, or None.
#[tauri::command]
pub async fn consume_open_uri(app: AppHandle) -> Result<Option<String>, String> {
    #[cfg(target_os = "android")]
    {
        return Ok(android_consume_open_uri(&app).ok());
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(None)
    }
}

/// Look up an app class via the activity's classloader. JNI-attached
/// Rust threads default to the **system** classloader, which only
/// resolves Android framework classes — `env.find_class("com/.../MainActivity")`
/// hits `ClassNotFoundException`. Going through the activity's loader
/// (which is the app's `PathClassLoader`) is the standard workaround.
///
/// `dot_name` must be dot-separated (e.g. `"com.riwaq.reader.MainActivity"`)
/// because `ClassLoader.loadClass` takes a binary name, not a JNI signature.
#[cfg(target_os = "android")]
pub(crate) fn find_app_class<'local>(
    env: &mut jni::JNIEnv<'local>,
    activity: &JObject<'local>,
    dot_name: &str,
) -> Result<jni::objects::JClass<'local>, Box<dyn std::error::Error>> {
    let loader = env
        .call_method(activity, "getClassLoader", "()Ljava/lang/ClassLoader;", &[])?
        .l()?;
    let name_j = env.new_string(dot_name)?;
    let class_obj = env
        .call_method(
            &loader,
            "loadClass",
            "(Ljava/lang/String;)Ljava/lang/Class;",
            &[JValue::Object(&name_j)],
        )?
        .l()?;
    Ok(jni::objects::JClass::from(class_obj))
}

/// Drain any Java exception left pending on this thread.
///
/// A failed JNI call (missing method, wrong descriptor, a Java-side throw)
/// raises its exception and leaves it **armed** on the attached thread. The
/// `jni` crate reports the failure as a plain `Err`, but the exception is still
/// there — and when the thread detaches, ART reports it as an uncaught
/// `FATAL EXCEPTION` and kills the whole process. That is how a recoverable
/// bridge failure turns into "the app just closed" with no dialog.
///
/// Draining here downgrades every such failure to an ordinary `Err`, which the
/// commands map to a `String` and the frontend already catches (see
/// `syncService` in src/store/backgroundTasks.ts, which simply logs and keeps
/// downloading without the keep-alive service).
///
/// `ExceptionCheck` / `Describe` / `Clear` are the JNI calls that are legal
/// while an exception is pending, so this is safe to call unconditionally.
#[cfg(target_os = "android")]
pub(crate) fn drain_pending_exception(env: &mut jni::JNIEnv<'_>) {
    if let Ok(true) = env.exception_check() {
        let _ = env.exception_describe();
        let _ = env.exception_clear();
    }
}

/// Resolve an app class through the activity's classloader and invoke one of
/// its `void` statics. Every Rust->Kotlin call in this module goes through
/// here so they share one failure shape; callers pair it with
/// [`drain_pending_exception`].
#[cfg(target_os = "android")]
fn call_app_static_void<'local>(
    env: &mut jni::JNIEnv<'local>,
    activity: &JObject<'local>,
    class_name: &str,
    method: &str,
    sig: &str,
    args: &[JValue<'_, '_>],
) -> Result<(), Box<dyn std::error::Error>> {
    let class = find_app_class(env, activity, class_name)?;
    env.call_static_method(&class, method, sig, args)?;
    Ok(())
}

#[cfg(target_os = "android")]
fn android_call_update(
    _app: &AppHandle,
    id: i32,
    title: String,
    body: String,
    progress: i32,
    max: i32,
    indeterminate: bool,
    ongoing: bool,
    taps_to_queue: bool,
) -> Result<(), Box<dyn std::error::Error>> {
    let (vm, activity) = main_activity()?;
    let mut env = vm.attach_current_thread()?;

    let title_j = env.new_string(title)?;
    let body_j = env.new_string(body)?;

    let res = call_app_static_void(
        &mut env,
        &activity,
        "com.riwaq.reader.DownloadNotifier",
        "update",
        "(Landroid/content/Context;ILjava/lang/String;Ljava/lang/String;IIZZZ)V",
        &[
            JValue::Object(&activity),
            JValue::Int(id as jint),
            JValue::Object(&title_j),
            JValue::Object(&body_j),
            JValue::Int(progress as jint),
            JValue::Int(max as jint),
            JValue::Bool(if indeterminate { JNI_TRUE } else { JNI_FALSE } as jboolean),
            JValue::Bool(if ongoing { JNI_TRUE } else { JNI_FALSE } as jboolean),
            JValue::Bool(if taps_to_queue { JNI_TRUE } else { JNI_FALSE } as jboolean),
        ],
    );
    // A missing/renamed notifier method must not take the process down with it.
    drain_pending_exception(&mut env);
    res
}

#[cfg(target_os = "android")]
fn android_task_service(op: &str) -> Result<(), Box<dyn std::error::Error>> {
    let (vm, activity) = main_activity()?;
    let mut env = vm.attach_current_thread()?;

    let method = if op == "stop" { "stop" } else { "start" };
    // The descriptor here, TaskService.kt's @JvmStatic companion methods, and
    // the -keep rule in gen/android/app/proguard-rules.pro have to agree.
    // When they didn't, R8 pruned start/stop from release builds and this
    // lookup threw NoSuchMethodError — which, left pending, killed the app the
    // moment any download was queued.
    let res = call_app_static_void(
        &mut env,
        &activity,
        "com.riwaq.reader.TaskService",
        method,
        "(Landroid/content/Context;)V",
        &[JValue::Object(&activity)],
    );
    // Losing the keep-alive service is survivable — downloads still run while
    // the app is foregrounded. Dying is not. Clear before returning.
    drain_pending_exception(&mut env);
    res
}

#[cfg(target_os = "android")]
fn android_set_bar_appearance(
    _app: &AppHandle,
    dark_icons: bool,
    background: jint,
) -> Result<(), Box<dyn std::error::Error>> {
    let (vm, activity) = main_activity()?;
    let mut env = vm.attach_current_thread()?;

    // Kotlin's `lightIcons` flag means "light (white) icons for a dark
    // background" — the inverse of our `dark_icons`. `main_activity()` IS
    // the MainActivity instance, so we hand it straight to the static method.
    let light_icons = !dark_icons;
    // The descriptor here, the Kotlin signature, and the -keep rule in
    // gen/android/app/proguard-rules.pro have to agree. When they don't, R8
    // strips the method out of release builds and this lookup throws.
    let res = call_app_static_void(
        &mut env,
        &activity,
        "com.riwaq.reader.MainActivity",
        "setBarAppearance",
        "(Landroid/app/Activity;ZI)V",
        &[
            JValue::Object(&activity),
            JValue::Bool(if light_icons { JNI_TRUE } else { JNI_FALSE } as jboolean),
            JValue::Int(background),
        ],
    );
    // Keeps a signature mismatch to what it should be — the bars just don't
    // get restyled.
    drain_pending_exception(&mut env);
    res
}

#[cfg(target_os = "android")]
fn android_set_immersive_mode(
    _app: &AppHandle,
    immersive: bool,
) -> Result<(), Box<dyn std::error::Error>> {
    let (vm, activity) = main_activity()?;
    let mut env = vm.attach_current_thread()?;

    // Same three-way agreement as android_set_bar_appearance: the descriptor
    // here, the Kotlin signature, and the -keep rule in
    // gen/android/app/proguard-rules.pro. When they drift, R8 strips the method
    // from release builds and this lookup throws — debug builds stay fine,
    // which is what makes the mismatch easy to ship.
    let res = call_app_static_void(
        &mut env,
        &activity,
        "com.riwaq.reader.MainActivity",
        "setImmersiveMode",
        "(Landroid/app/Activity;Z)V",
        &[
            JValue::Object(&activity),
            JValue::Bool(if immersive { JNI_TRUE } else { JNI_FALSE } as jboolean),
        ],
    );
    // A stripped or renamed method means the system bars simply stay as they
    // are — full screen keeps the reader's own chrome hidden and nothing
    // crashes.
    drain_pending_exception(&mut env);
    res
}

#[cfg(target_os = "android")]
fn android_consume_intent(_app: &AppHandle) -> Result<String, Box<dyn std::error::Error>> {
    let (vm, activity) = main_activity()?;
    let mut env = vm.attach_current_thread()?;

    let res = read_pending_intent(&mut env, &activity);
    // Same rule as everywhere else in this module: a field lookup that R8
    // renamed away must degrade to "no launch intent", not to a dead process.
    drain_pending_exception(&mut env);
    res
}

/// Field-access half of [`android_consume_intent`], split out so the caller can
/// drain a pending exception on every exit path.
#[cfg(target_os = "android")]
fn read_pending_intent<'local>(
    env: &mut jni::JNIEnv<'local>,
    activity: &JObject<'local>,
) -> Result<String, Box<dyn std::error::Error>> {
    let class = find_app_class(env, activity, "com.riwaq.reader.MainActivity")?;
    let value = env.get_static_field(&class, "pendingLaunchIntent", "Ljava/lang/String;")?;
    let obj: JObject = value.l()?;

    if obj.is_null() {
        return Err("no pending intent".into());
    }

    let jstr: jni::objects::JString = obj.into();
    let rust_str: String = env.get_string(&jstr)?.into();

    // Clear so subsequent calls return None. `set_static_field` in jni
    // 0.21 expects a `JStaticFieldID`, not a (name, sig) tuple — look
    // up the field id explicitly here.
    let field_id = env.get_static_field_id(&class, "pendingLaunchIntent", "Ljava/lang/String;")?;
    env.set_static_field(&class, field_id, JValue::Object(&JObject::null()))?;

    Ok(rust_str)
}

#[cfg(target_os = "android")]
fn android_consume_open_uri(_app: &AppHandle) -> Result<String, Box<dyn std::error::Error>> {
    let (vm, activity) = main_activity()?;
    let mut env = vm.attach_current_thread()?;

    let res = read_pending_open_uri(&mut env, &activity);
    // Same rule as everywhere else in this module: a field lookup R8
    // renamed away must degrade to "no pending file", not a dead process.
    drain_pending_exception(&mut env);
    res
}

/// Field-access half of [`android_consume_open_uri`], split out so the
/// caller can drain a pending exception on every exit path.
#[cfg(target_os = "android")]
fn read_pending_open_uri<'local>(
    env: &mut jni::JNIEnv<'local>,
    activity: &JObject<'local>,
) -> Result<String, Box<dyn std::error::Error>> {
    let class = find_app_class(env, activity, "com.riwaq.reader.MainActivity")?;
    let value = env.get_static_field(&class, "pendingOpenUri", "Ljava/lang/String;")?;
    let obj: JObject = value.l()?;

    if obj.is_null() {
        return Err("no pending open uri".into());
    }

    let jstr: jni::objects::JString = obj.into();
    let rust_str: String = env.get_string(&jstr)?.into();

    // Clear so subsequent calls return None. `set_static_field` in jni
    // 0.21 expects a `JStaticFieldID`, not a (name, sig) tuple — look up
    // the field id explicitly here.
    let field_id = env.get_static_field_id(&class, "pendingOpenUri", "Ljava/lang/String;")?;
    env.set_static_field(&class, field_id, JValue::Object(&JObject::null()))?;

    Ok(rust_str)
}

/// The MainActivity and the JavaVM it runs in, as `MainActivity.onCreate`
/// registers them through [`Java_com_riwaq_reader_MainActivity_registerWithRust`].
/// Every JNI helper in this crate starts from here.
///
/// Kept here rather than in `ndk_context`'s global, which belongs to tao and
/// has changed under us twice: tao 0.35 (Tauri 2.11) stopped setting it, so we
/// set it ourselves, and tao 0.37 (Tauri 2.12) sets it again, which made our
/// second `initialize_android_context` abort the app on launch. tao also sets
/// it to the *Application* context, and `setBarAppearance` and
/// `setImmersiveMode` need the Activity and its window.
#[cfg(target_os = "android")]
static MAIN_ACTIVITY: std::sync::OnceLock<(jni::JavaVM, jni::objects::GlobalRef)> =
    std::sync::OnceLock::new();

/// The JavaVM and MainActivity. An error, not a panic, before `onCreate` has
/// registered them: with `panic = "abort"` a panic is a dead process.
#[cfg(target_os = "android")]
pub(crate) fn main_activity(
) -> Result<(&'static jni::JavaVM, &'static JObject<'static>), Box<dyn std::error::Error>> {
    let (vm, activity) = MAIN_ACTIVITY
        .get()
        .ok_or("MainActivity has not registered with Rust yet")?;
    Ok((vm, activity.as_obj()))
}

/// Called from `MainActivity.onCreate`, before the WebView/frontend mounts and
/// fires the first Android command. The global ref keeps the Activity alive
/// for the whole process; the broad `configChanges` in AndroidManifest mean it
/// is not recreated, and if it ever is, the first registration stands.
#[cfg(target_os = "android")]
#[no_mangle]
pub extern "system" fn Java_com_riwaq_reader_MainActivity_registerWithRust<'local>(
    env: jni::JNIEnv<'local>,
    activity: JObject<'local>,
) {
    if MAIN_ACTIVITY.get().is_some() {
        return;
    }
    let (Ok(vm), Ok(activity)) = (env.get_java_vm(), env.new_global_ref(&activity)) else {
        return;
    };
    let _ = MAIN_ACTIVITY.set((vm, activity));
}
