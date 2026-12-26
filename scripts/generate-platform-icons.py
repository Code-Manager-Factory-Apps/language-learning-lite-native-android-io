#!/usr/bin/env python3
"""Regenerate the original phrase-card icon family using Pillow."""
from pathlib import Path
import platform
import subprocess
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
output = root / "src-tauri" / "icons"
image = Image.new("RGBA", (1024, 1024), (23, 110, 97, 255))
draw = ImageDraw.Draw(image)
draw.rounded_rectangle((183, 162, 841, 657), radius=72, fill=(255, 250, 240, 255))
draw.line((296, 290, 727, 290), fill=(23, 110, 97, 255), width=42)
draw.line((296, 398, 614, 398), fill=(23, 110, 97, 255), width=42)
draw.ellipse((577, 566, 823, 812), fill=(230, 168, 75, 255), outline=(255, 250, 240, 255), width=22)
draw.line((700, 628, 700, 700, 748, 728), fill=(38, 59, 54, 255), width=25)
for size in (32, 64, 128, 256, 512, 1024):
    image.resize((size, size), Image.Resampling.LANCZOS).save(output / f"{size}x{size}.png", optimize=True)
image.resize((256, 256), Image.Resampling.LANCZOS).save(output / "icon.png", optimize=True)
image.resize((256, 256), Image.Resampling.LANCZOS).save(output / "icon.ico")
for size in (192, 512):
    image.resize((size, size), Image.Resampling.LANCZOS).save(root / "public" / "brand" / f"icon-{size}.png", optimize=True)
if platform.system() == "Darwin":
    iconset = output / "icon.iconset"
    iconset.mkdir(exist_ok=True)
    for size in (16, 32, 128, 256, 512):
        image.resize((size, size), Image.Resampling.LANCZOS).save(iconset / f"icon_{size}x{size}.png")
        image.resize((size * 2, size * 2), Image.Resampling.LANCZOS).save(iconset / f"icon_{size}x{size}@2x.png")
    subprocess.run(["iconutil", "-c", "icns", str(iconset), "-o", str(output / "icon.icns")], check=True)
print("Generated PNG, ICO and PWA icon family; ICNS on macOS")
