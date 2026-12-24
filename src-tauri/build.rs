fn main() {
    link_clang_runtime_on_macos();
    tauri_build::build()
}

/// ONNX Runtime's prebuilt static library (read aloud, through `ort`) calls
/// `__isPlatformVersionAtLeast` from its CoreML code. That helper lives in
/// clang's compiler runtime, which rustc does not link, so an optimised
/// macOS build fails with an undefined symbol. Link the runtime explicitly.
/// (Releases link our own CPU-only build, scripts/build-onnxruntime.sh, which
/// has no CoreML; this is for development builds without it.)
fn link_clang_runtime_on_macos() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("macos") {
        return;
    }
    let Ok(out) = std::process::Command::new("xcrun")
        .args(["clang", "--print-resource-dir"])
        .output()
    else {
        return;
    };
    let dir = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let lib = std::path::Path::new(&dir).join("lib/darwin");
    if lib.join("libclang_rt.osx.a").is_file() {
        println!("cargo:rustc-link-search=native={}", lib.display());
        println!("cargo:rustc-link-lib=static=clang_rt.osx");
    }
}
