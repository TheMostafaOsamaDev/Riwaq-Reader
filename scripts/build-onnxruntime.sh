#!/usr/bin/env bash
# Build ONNX Runtime (read aloud's inference engine) from source, as one
# static library per Rust target, and tell cargo to link it.
#
#   bash scripts/build-onnxruntime.sh aarch64-linux-android armv7-linux-androideabi
#   bash scripts/build-onnxruntime.sh            # this machine
#
# Why not the prebuilt libraries the `ort` crate downloads (still what a
# plain `cargo build` uses when this script has not run):
#   - there are none for 32-bit Android or Intel Macs, so the universal APK
#     and the universal .dmg could not be built at all;
#   - the Linux ones need glibc 2.38, newer than the Ubuntu 22.04 we support;
#   - the macOS ones target 13.4, while Riwaq supports 11.0;
#   - F-Droid builds everything from source.
# Building it also settles what is inside: CPU only, telemetry compiled out.
# NO VOICE MODEL is built or bundled here: readers download those in the app.
#
# Output, all git-ignored:
#   src-tauri/.onnxruntime/lib/<target>/   the library
#   .cargo/config.toml                     a [target.<t>.onnxruntime] override
#                                          per library, which replaces the
#                                          ort-sys build script (its `links`)
#
# Needs git, python3, CMake 3.28+, and a C++20 compiler; Ninja is used when
# present. Android also needs NDK_HOME. JOBS caps the parallel compiles.
set -euo pipefail

VERSION=1.31.0
# The commit v$VERSION names. Fetched by hash, so a moved tag cannot change
# what we ship; its own deps are pinned by hash in its cmake/deps.txt.
COMMIT=402979ac1bef89dcd55add41eaa7277c407599eb
ANDROID_API=24        # minSdk in gen/android/app/build.gradle.kts
MACOS_MIN=11.0        # bundle.macOS.minimumSystemVersion in tauri.conf.json

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# cmake.exe and cargo on Windows want C:/..., not Git Bash's /c/...
command -v cygpath >/dev/null && root="$(cygpath -m "$root")"
work="$root/src-tauri/.onnxruntime"
src="$work/src"
mirror="$work/mirror"
# At the root, not in src-tauri: cargo looks for it from the folder it is run
# in, and Gradle runs the Android build from here.
config="$root/.cargo/config.toml"

die() { echo "build-onnxruntime: $*" >&2; exit 1; }

lib_name() { case "$1" in *windows*) echo onnxruntime.lib ;; *) echo libonnxruntime.a ;; esac; }

# What each finished library was built from. A change to this script or to the
# pinned version rebuilds; anything else reuses.
stamp() { git hash-object "${BASH_SOURCE[0]}"; }

fetch_source() {
  if [ "$(git -C "$src" rev-parse HEAD 2>/dev/null || true)" = "$COMMIT" ] && [ -f "$src/.fetched" ]; then
    return
  fi
  rm -rf "$src"
  mkdir -p "$src"
  git -C "$src" init -q
  git -C "$src" fetch -q --depth 1 https://github.com/microsoft/onnxruntime.git "$COMMIT"
  git -C "$src" -c advice.detachedHead=false checkout -q FETCH_HEAD
  touch "$src/.fetched"
}

# ONNX Runtime downloads its dependencies one at a time, again for every
# target. Fetch them once, together, into the local mirror it looks in first.
# CMake still checks each against the hash in deps.txt, and downloads any
# that is missing here, so a failure in this step costs only time.
fetch_deps() {
  local protoc
  case "$(uname -s)-$(uname -m)" in
    Darwin-*) protoc=protoc_mac_universal ;;
    Linux-x86_64) protoc=protoc_linux_x64 ;;
    Linux-aarch64) protoc=protoc_linux_aarch64 ;;
    *) protoc=protoc_win64 ;;
  esac
  local want=" abseil_cpp date dlpack eigen flatbuffers fp16 fxdiv json microsoft_gsl microsoft_wil mp11 onnx protobuf psimd pthreadpool pytorch_cpuinfo re2 safeint $protoc "
  local name url hash file pids=()
  while IFS=';' read -r name url hash; do
    case "$want" in *" $name "*) ;; *) continue ;; esac
    file="$mirror/${url#https://}"
    [ -f "$file" ] && continue
    mkdir -p "$(dirname "$file")"
    { curl -fsSL --retry 3 -o "$file.part" "$url" && mv "$file.part" "$file"; } &
    pids+=($!)
  done < <(tr -d '\r' < "$src/cmake/deps.txt")
  local pid
  for pid in ${pids[@]+"${pids[@]}"}; do wait "$pid" || echo "build-onnxruntime: a prefetch failed; CMake will retry it" >&2; done
}

build_target() {
  local target="$1"
  local build="$work/build/$target" out="$work/lib/$target"
  local lib; lib="$out/$(lib_name "$target")"
  if [ -f "$lib" ] && [ "$(cat "$out/stamp" 2>/dev/null)" = "$(stamp)" ]; then
    echo "build-onnxruntime: $target is up to date"
    return
  fi

  fetch_source
  fetch_deps
  rm -rf "$build" "$out"
  mkdir -p "$build" "$out"

  # Keep this machine's paths out of the library (asserts carry __FILE__), so
  # F-Droid's build can match ours, and drop the NDK's always-on -g. Injected
  # rather than passed as CMAKE_CXX_FLAGS because ONNX Runtime embeds those.
  cat > "$build/flags.cmake" <<CMAKE
if(NOT MSVC)
  add_compile_options(
    "\$<\$<COMPILE_LANGUAGE:C,CXX>:-ffile-prefix-map=$build=/ort-build>"
    "\$<\$<COMPILE_LANGUAGE:C,CXX>:-ffile-prefix-map=$src=/ort>"
    "\$<\$<COMPILE_LANGUAGE:C,CXX>:-ffunction-sections;-fdata-sections;-g0>")
endif()
CMAKE

  local args=(
    -S "$src/cmake" -B "$build"
    -DCMAKE_BUILD_TYPE=Release
    -DCMAKE_PROJECT_INCLUDE="$build/flags.cmake"
    -DCMAKE_POSITION_INDEPENDENT_CODE=ON
    -DCMAKE_TLS_VERIFY=ON
    -Donnxruntime_BUILD_SHARED_LIB=OFF
    -Donnxruntime_BUILD_UNIT_TESTS=OFF
    -Donnxruntime_USE_TELEMETRY=OFF
    -Donnxruntime_DISABLE_DEVICE_DISCOVERY=ON
    -Donnxruntime_DISABLE_ML_OPS=ON
    -Donnxruntime_DISABLE_GENERATION_OPS=ON
    # Never pick up a machine's own protobuf, abseil...: same inputs everywhere.
    -DFETCHCONTENT_TRY_FIND_PACKAGE_MODE=NEVER
    -Donnxruntime_CMAKE_DEPS_MIRROR_DIR="$mirror"
  )
  case "$target" in
    *windows*) ;;
    *) command -v ninja >/dev/null && args+=(-G Ninja) ;;
  esac

  case "$target" in
    *-linux-android*)
      local ndk="${NDK_HOME:-${ANDROID_NDK_HOME:-}}" abi
      [ -d "$ndk" ] || die "set NDK_HOME to build $target"
      case "$target" in
        aarch64-*) abi=arm64-v8a ;;
        armv7-*) abi=armeabi-v7a ;;
        x86_64-*) abi=x86_64 ;;
        *) die "no Android ABI for $target" ;;
      esac
      args+=(-DCMAKE_TOOLCHAIN_FILE="$ndk/build/cmake/android.toolchain.cmake"
             -DANDROID_ABI="$abi" -DANDROID_PLATFORM="android-$ANDROID_API"
             -DANDROID_STL=c++_static)
      ;;
    *-apple-darwin)
      local arch=arm64
      [ "${target%%-*}" = x86_64 ] && arch=x86_64
      args+=(-DCMAKE_OSX_ARCHITECTURES="$arch" -DCMAKE_OSX_DEPLOYMENT_TARGET="$MACOS_MIN")
      ;;
    *-pc-windows-msvc)
      local platform=x64
      [ "${target%%-*}" = aarch64 ] && platform=ARM64
      # The static C++ runtime, to match the one Tauri links into the app
      # (tauri-build's static_vcruntime): otherwise the app would need
      # msvcp140.dll, which a clean Windows does not have, and not start.
      args+=(-A "$platform"
             "-DCMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded"
             -DONNX_USE_MSVC_STATIC_RUNTIME=ON
             -Dprotobuf_MSVC_STATIC_RUNTIME=ON
             -DABSL_MSVC_STATIC_RUNTIME=ON)
      ;;
    *-unknown-linux-gnu)
      [ "${target%%-*}" = "$(uname -m)" ] || die "build $target on a ${target%%-*} machine"
      ;;
    *) die "unsupported target $target" ;;
  esac

  echo "build-onnxruntime: building $VERSION for $target"
  cmake "${args[@]}"
  local jobs="${JOBS:-$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 4)}"
  cmake --build "$build" --config Release --parallel "$jobs"
  # Only a final link would pull re2 in, and there is none here.
  # Visual Studio looks for a bare name in the top folder only, so there it is
  # given with its path (CMake adds .vcxproj).
  local re2=re2
  case "$target" in *windows*) re2=_deps/re2-build/re2 ;; esac
  cmake --build "$build" --config Release --parallel "$jobs" --target "$re2"

  merge "$target" "$build" "$lib"
  check "$target" "$build" "$lib"
  stamp > "$out/stamp"
  # Objects are gigabytes per target and nothing reads them again.
  [ -n "${KEEP_BUILD:-}" ] || rm -rf "$build"
  echo "build-onnxruntime: $lib ($(($(wc -c < "$lib") / 1048576)) MB)"
}

# One archive out of ONNX Runtime's and its dependencies' ~100. Sorted, so
# the order does not depend on the filesystem. protobuf is there twice (full
# and lite); the runtime uses lite.
merge() {
  local target="$1" build="$2" lib="$3" list="$2/archives.txt" cache="$2/CMakeCache.txt"
  find "$build" \( -name '*.a' -o -name '*.lib' \) -type f \
    ! -name 'libprotobuf.a' ! -name 'libprotobuf.lib' ! -name 'protobuf.lib' \
    ! -name '*protoc*' ! -name '*gtest*' ! -name '*gmock*' ! -name '*benchmark*' \
    | LC_ALL=C sort > "$list"
  grep -q onnxruntime_session "$list" || die "no onnxruntime_session library in $build"

  local ar; ar="$(sed -n 's/^CMAKE_AR:[A-Z]*=//p' "$cache" | head -n1)"
  case "$target" in
    *-apple-darwin)
      xcrun libtool -static -no_warning_for_no_symbols -o "$lib" -filelist "$list" ;;
    *-pc-windows-msvc)
      [ -n "$ar" ] || die "CMake recorded no lib.exe"
      { echo "-NOLOGO"; echo "-IGNORE:4006,4221"; echo "-OUT:\"$lib\""; sed 's/.*/"&"/' "$list"; } > "$build/lib.rsp"
      "$(cygpath -u "$ar")" "@$build/lib.rsp" ;;
    *)
      { echo "CREATE $lib"; sed 's/^/ADDLIB /' "$list"; echo SAVE; echo END; } > "$build/merge.mri"
      "${ar:-ar}" -M < "$build/merge.mri" ;;
  esac
}

# Link a program against the library, so that anything missing fails here. An
# Android .so links happily with undefined symbols and then crashes the app as
# it starts. (On Windows the app's own link reports them, as an .exe must.)
check() {
  local target="$1" build="$2" lib="$3" cc=()
  case "$target" in
    *-pc-windows-msvc) return ;;
    *-apple-darwin)
      local arch=arm64
      [ "${target%%-*}" = x86_64 ] && arch=x86_64
      cc=(xcrun clang -arch "$arch" -mmacosx-version-min="$MACOS_MIN")
      set -- -lc++ -framework Foundation ;;
    *-linux-android*)
      cc=("${NDK_HOME:-$ANDROID_NDK_HOME}"/toolchains/llvm/prebuilt/*/bin/clang)
      cc=("${cc[0]}" "--target=${target/armv7-/armv7a-}$ANDROID_API")
      set -- -lc++_static -lc++abi -llog -lm ;;
    *)
      cc=("${CC:-cc}")
      set -- -lstdc++ -lm -lpthread -ldl ;;
  esac
  echo 'extern const void *OrtGetApiBase(void); int main(void) { return !OrtGetApiBase(); }' > "$build/check.c"
  "${cc[@]}" "$build/check.c" "$lib" "$@" -o "$build/check" \
    || die "$lib is incomplete, see the undefined symbols above"
}

# Rewritten whole each time from the libraries that exist. `built-from` is
# there for cargo's sake: it does not watch the library, and would go on
# linking its copy of an old one until something in this file changes.
write_config() {
  mkdir -p "$(dirname "$config")"
  {
    echo "# Generated by scripts/build-onnxruntime.sh. Do not edit or commit."
    echo "# Delete this file to go back to ort's prebuilt ONNX Runtime."
    local dir target libs
    for dir in "$work"/lib/*/; do
      [ -f "$dir/stamp" ] || continue
      target="$(basename "$dir")"
      case "$target" in
        *-apple-darwin) libs='"static=onnxruntime", "c++", "framework=Foundation"' ;;
        *-linux-android*) libs='"static=onnxruntime", "c++_static", "c++abi", "log"' ;;
        *-windows-*) libs='"static=onnxruntime", "shell32", "advapi32"' ;;
        *) libs='"static=onnxruntime", "stdc++"' ;;
      esac
      printf '\n[target.%s.onnxruntime]\nrustc-link-search = ["native=%s"]\nrustc-link-lib = [%s]\nbuilt-from = "%s"\n' \
        "$target" "$work/lib/$target" "$libs" "$(cat "$dir/stamp")"
    done
  } > "$config"
}

[ $# -gt 0 ] || set -- "$(rustc -vV | sed -n 's/^host: //p')"
for t in "$@"; do build_target "$t"; done
write_config
