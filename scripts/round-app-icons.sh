#!/usr/bin/env bash
#
# Rebuild the app icons that are shown exactly as they are drawn: Linux and
# Windows, and Android before 8. `tauri icon` fills the whole square, so docks
# and taskbars there showed a hard-edged tile.
#
# The others are left alone: macOS has its own rounded artwork in icon.icns, iOS
# needs a full square because it rounds the icon itself, and Android 8 and up
# masks the adaptive icon (see android-launcher-icon.sh).
#
# Requires ImageMagick 7 and Python 3.

set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
src="$root/src-tauri/icons/source/app-icon-light.png"
icons="$root/src-tauri/icons"
res="$root/src-tauri/gen/android/app/src/main/res"

# Corner radius as a share of the tile, the same as Android's launch screen icon.
radius=0.224

command -v magick >/dev/null 2>&1 || {
  echo "error: ImageMagick 7 (magick) not found" >&2
  exit 1
}

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

side="$(magick identify -format '%w' "$src")"
r="$(awk -v s="$side" -v f="$radius" 'BEGIN { printf "%d", s * f + 0.5 }')"
magick "$src" -alpha off \
  \( -size "${side}x${side}" xc:black -fill white \
     -draw "roundrectangle 0,0 $((side - 1)),$((side - 1)) $r,$r" \
     -alpha off \) \
  -compose CopyOpacity -composite "$work/tile.png"

# tile <canvas px> <tile px> <file>. -strip and the excluded chunks keep the
# output the same between runs.
tile() {
  magick "$work/tile.png" -resize "$2x$2" \
    -background none -gravity center -extent "$1x$1" \
    -strip -define png:exclude-chunk=date,time "PNG32:$3"
}

for s in 32 64 128; do tile "$s" "$s" "$icons/${s}x${s}.png"; done
tile 256 256 "$icons/128x128@2x.png"
tile 512 512 "$icons/icon.png"
tile 50 50 "$icons/StoreLogo.png"
for s in 30 44 71 89 107 142 150 284 310; do
  tile "$s" "$s" "$icons/Square${s}x${s}Logo.png"
done

# 32px first: Tauri takes the first layer as the window's icon.
layers=()
for s in 32 16 24 48 64 256; do
  tile "$s" "$s" "$work/$s.png"
  layers+=("$work/$s.png")
done
# Packed by hand to keep every layer a PNG; magick writes bitmaps, three times
# the size.
python3 - "$icons/icon.ico" "${layers[@]}" <<'PY'
import struct, sys
out, *files = sys.argv[1:]
data = [open(f, "rb").read() for f in files]
offset = 6 + 16 * len(data)
head = struct.pack("<HHH", 0, 1, len(data))
for png in data:
    side = struct.unpack(">I", png[16:20])[0] % 256  # 0 stands for 256
    head += struct.pack("<BBBBHHII", side, side, 0, 0, 1, 32, len(png), offset)
    offset += len(png)
open(out, "wb").write(head + b"".join(data))
PY

# Android before 8: a 160/192 tile, the size `tauri icon` gives it.
for density in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do
  canvas="${density##*:}"
  tile "$canvas" "$((canvas * 5 / 6))" "$res/mipmap-${density%%:*}/ic_launcher.png"
done

echo "Rounded icons written."
