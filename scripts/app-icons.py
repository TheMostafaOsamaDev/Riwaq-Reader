#!/usr/bin/env python3
"""Draw every app icon from src-tauri/icons/source/phoenix.svg.

Run this instead of `tauri icon`, which gets the shape wrong on most platforms:
Linux, Windows and old Android show the file exactly as drawn, so they need a
rounded tile; Android 8 and up crops a 108dp canvas and only guarantees the
middle 66dp, so the bird needs its own padding; macOS wants a margin round the
tile; iOS and the stores want a full square, because they round it themselves.

Needs rsvg-convert (librsvg) and Pillow.
"""
import io
import re
import struct
import subprocess
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "src-tauri/icons"
RES = ROOT / "src-tauri/gen/android/app/src/main/res"
SVG = (ICONS / "source/phoenix.svg").read_text()
BODY, GOLD = (
    re.search(rf'id="{part}"[^>]* d="([^"]+)"', SVG)[1] for part in ("body", "gold")
)

# Keep in step with MARK_COLORS in src/components/BrandMark.tsx and with
# ic_launcher_background.xml.
LIGHT = {"tile": "#f7efd7", "body": "#3d2115", "gold": "#c78629"}
DARK = {"tile": "#2b1d14", "body": "#f1e3c2", "gold": "#e3ae4e"}
WHITE = {"body": "#fff", "gold": "#fff"}

SIDE = 1024  # the drawing's own size
ROUNDED = 0.224  # corner radius, as a share of the tile


def drawing(colors=LIGHT, *, tile=1.0, corner=0.0, art=None):
    """An icon as SVG. `tile` is the tile's share of the canvas and `corner` its
    radius; `art` scales the drawing on its own when there is no tile."""
    size = SIDE * tile
    edge = (SIDE - size) / 2
    scale = art if art is not None else tile
    shift = SIDE * (1 - scale) / 2
    back = (
        f'<rect x="{edge}" y="{edge}" width="{size}" height="{size}" '
        f'rx="{size * corner}" fill="{colors["tile"]}"/>'
        if art is None
        else ""
    )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIDE} {SIDE}">{back}'
        f'<g transform="translate({shift} {shift}) scale({scale})">'
        f'<path fill="{colors["body"]}" d="{BODY}"/>'
        f'<path fill="{colors["gold"]}" d="{GOLD}"/></g></svg>'
    )


def draw(px, colors=LIGHT, **shape):
    """A px-wide icon; `shape` as for `drawing`."""
    svg = drawing(colors, **shape)
    png = subprocess.run(
        ["rsvg-convert", "-w", str(px), "-h", str(px)],
        input=svg.encode(), capture_output=True, check=True,
    ).stdout
    return Image.open(io.BytesIO(png)).convert("RGBA")


def png_bytes(image):
    out = io.BytesIO()
    image.save(out, "PNG", optimize=True)
    return out.getvalue()


def save(image, path):
    if path.suffix == ".webp":
        image.save(path, lossless=True, method=6)
    else:
        path.write_bytes(png_bytes(image))


def tile(px, colors=LIGHT):
    return draw(px, colors, corner=ROUNDED)


def desktop():
    for px in (32, 64, 128):
        save(tile(px), ICONS / f"{px}x{px}.png")
    save(tile(256), ICONS / "128x128@2x.png")
    save(tile(512), ICONS / "icon.png")
    # Linux menus and task bars ask for sizes between these, and at fractional
    # scales; the packages carry the drawing itself for them.
    (ROOT / "src-tauri/linux/riwaq.svg").write_text(drawing(corner=ROUNDED) + "\n")
    save(tile(50), ICONS / "StoreLogo.png")
    for px in (30, 44, 71, 89, 107, 142, 150, 284, 310):
        save(tile(px), ICONS / f"Square{px}x{px}Logo.png")

    # Windows. 32px first: Tauri takes the first layer as the window's icon.
    # Packed by hand because Pillow sorts the layers.
    sizes = (32, 16, 24, 48, 64, 256)
    layers = [png_bytes(tile(px)) for px in sizes]
    offset = 6 + 16 * len(layers)
    head = struct.pack("<HHH", 0, 1, len(layers))
    for px, data in zip(sizes, layers):
        side = px % 256  # 0 stands for 256
        head += struct.pack("<BBBBHHII", side, side, 0, 0, 1, 32, len(data), offset)
        offset += len(data)
    (ICONS / "icon.ico").write_bytes(head + b"".join(layers))

    # macOS: Apple's grid puts an 824px tile on a 1024px canvas.
    mac = {px: draw(px, tile=824 / 1024, corner=ROUNDED) for px in (16, 32, 64, 128, 256, 512, 1024)}
    mac[1024].save(
        ICONS / "icon.icns",
        append_images=[image for px, image in mac.items() if px < 1024],
    )


def ios():
    for path in sorted((ICONS / "ios").glob("AppIcon-*.png")):
        points, times = re.match(r"AppIcon-([\d.]+)(?:x[\d.]+)?@(\d)x", path.name).groups()
        # No alpha channel: the App Store refuses one.
        save(draw(round(float(points) * int(times))).convert("RGB"), path)


def android():
    for name, scale in (("mdpi", 1), ("hdpi", 1.5), ("xhdpi", 2), ("xxhdpi", 3), ("xxxhdpi", 4)):
        mipmap = RES / f"mipmap-{name}"
        # The wing tips end up inside the 66dp circle no launcher crops.
        save(draw(round(108 * scale), art=0.6), mipmap / "ic_launcher_foreground.png")
        # Before Android 8.
        save(draw(round(48 * scale), tile=5 / 6, corner=ROUNDED), mipmap / "ic_launcher.png")
        round_icon = draw(round(48 * scale), tile=11 / 12, corner=0.5)
        save(round_icon, mipmap / "ic_launcher_round.png")
        # Status bar: Android uses only the shape and colours it itself.
        save(draw(round(24 * scale), WHITE, art=1.12), RES / f"drawable-{name}/ic_stat_riwaq.png")
    save(tile(448), RES / "drawable-nodpi/boot_icon.webp")


def pages():
    save(tile(256), ROOT / "docs/assets/app-icon.webp")
    save(tile(256, DARK), ROOT / "docs/assets/app-icon-dark.webp")
    for locale in ("en-US", "ar"):
        store = ROOT / f"fastlane/metadata/android/{locale}/images/icon.png"
        save(draw(512).convert("RGB"), store)


def in_app():
    (ROOT / "src/components/phoenixPaths.ts").write_text(
        "// The phoenix, as two paths so each part can take its own colour. Drawn by\n"
        "// Phoenix in BrandMark.tsx. Written by scripts/app-icons.py from\n"
        "// src-tauri/icons/source/phoenix.svg; do not edit it here.\n\n"
        "/** The bird without the empty edge of its tile. */\n"
        'export const PHOENIX_VIEWBOX = "92 92 840 840";\n\n'
        "/** Head, wings and tail. */\n"
        f'export const PHOENIX_BODY =\n  "{BODY}";\n\n'
        "/** Star, lower crest, one feather a side and one tail plume. */\n"
        f'export const PHOENIX_GOLD =\n  "{GOLD}";\n'
    )


if __name__ == "__main__":
    for step in (desktop, ios, android, pages, in_app):
        step()
        print(f"{step.__name__}: done")
