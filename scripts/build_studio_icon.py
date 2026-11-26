"""Render the editable Studio mark into a Win32 icon and local review sheets."""
import argparse
import json
import xml.etree.ElementTree as ET
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import struct

from PIL import Image, ImageDraw
import resvg_py

ROOT = Path(__file__).resolve().parents[1]
MASTER = ROOT / "src/studio/renderer/brand/studio.svg"
ICON = ROOT / "build/icon.ico"
SIZES = (16, 20, 24, 32, 40, 48, 64, 96, 256)
SVG = "{http://www.w3.org/2000/svg}"
ET.register_namespace("", SVG[1:-1])


def png(size):
    return resvg_py.svg_to_bytes(svg_path=str(MASTER), width=size, height=size,
                                 skip_system_fonts=True)


def dib(image):
    """Bottom-up 32-bit XOR bitmap plus a DWORD-aligned 1-bit AND mask."""
    size = image.width
    pixels = image.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    stride = 4 * ((size + 31) // 32)
    mask = bytearray(stride * size)
    for y in range(size):
        for x in range(size):
            if pixels.getpixel((x, y))[3] == 0:
                mask[y * stride + x // 8] |= 128 >> (x % 8)
    header = struct.pack("<IiiHHIIiiII", 40, size, 2 * size, 1, 32, 0,
                         size * size * 4, 0, 0, 0, 0)
    return header + pixels.tobytes("raw", "BGRA") + mask


def render():
    entries, frames = [], []
    offset = 6 + 16 * len(SIZES)
    for size in SIZES:
        data = png(size)
        frame = Image.open(BytesIO(data)).convert("RGBA")
        if size < 256:
            data = dib(frame)
        entries.append(struct.pack("<BBBBHHII", size % 256, size % 256, 0, 0,
                                   1, 32, len(data), offset))
        frames.append(data)
        offset += len(data)
    return struct.pack("<HHH", 0, 1, len(entries)) + b"".join(entries + frames)


def verify(data):
    icon = Image.open(BytesIO(data))
    if icon.format != "ICO" or icon.ico.sizes() != {(s, s) for s in SIZES}:
        raise ValueError("Unexpected ICO format or frame set")
    for size in SIZES:
        expected = Image.open(BytesIO(png(size))).convert("RGBA")
        frame = icon.ico.getimage((size, size)).convert("RGBA")
        if frame.tobytes() != expected.tobytes() or frame.getpixel((0, 0))[3]:
            raise ValueError(f"Incorrect raster or transparency at {size}px")
        pixels = set(frame.get_flattened_data())
        rose = any(a == 255 and r > 230 and 55 < g < 165 and 106 < b < 210 for r,g,b,a in pixels)
        if not (rose and (0,0,0,255) in pixels):
            raise ValueError(f"Missing rose face or black surface at {size}px")


def review(folder):
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "studio-1024.png").write_bytes(png(1024))
    colours = list(dict.fromkeys(stop.attrib["stop-color"] for stop in ET.parse(MASTER).iter(SVG+"stop")))
    colours.extend(["#6E2232", "#000000"])
    swatches = Image.new("RGB", (90*len(colours), 78), "#eeeeee")
    draw = ImageDraw.Draw(swatches)
    for i, colour in enumerate(colours):
        x = i * 90
        draw.rectangle((x, 0, x + 89, 50), fill=colour)
        draw.text((x + 8, 56), colour, fill="black")
    swatches.save(folder / "swatches.png")
    width = sum(max(size, 42) + 12 for size in SIZES) + 12
    sheet = Image.new("RGB", (width, 580))
    draw = ImageDraw.Draw(sheet)
    for row, (bg, label) in enumerate((("#ffffff", "black"), ("#202020", "white"))):
        y = row * 290
        draw.rectangle((0, y, width, y + 289), fill=bg)
        x = 12
        for size in SIZES:
            w = max(size, 42)
            frame = Image.open(BytesIO(png(size))).convert("RGBA")
            sheet.paste(frame, (x + (w-size)//2, y + (264-size)//2), frame)
            draw.text((x + w//2, y + 276), f"{size} px", fill=label, anchor="mm")
            x += w + 12
    sheet.save(folder / "contact.png")


def platform_exports(folder):
    """Optional design handoff for other platforms, independent of Studio packaging."""
    source = ET.parse(MASTER).getroot()
    paths = source.findall(".//"+SVG+"path")

    def write(name, content):
        target = folder / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content if isinstance(content, bytes) else content.encode("utf-8"))

    mono = ET.Element(SVG+"svg", {"viewBox":"0 0 128 128", "fill":"currentColor"})
    for p in paths:
        ET.SubElement(mono, SVG+"path", {"d":p.attrib["d"]})
    write("studio-monochrome.svg", ET.tostring(mono, encoding="unicode"))

    def launcher(size, scale, opaque):
        doc = ET.Element(SVG+"svg", {"viewBox":"0 0 128 128"})
        doc.append(source.find(SVG+"defs"))
        if opaque:
            ET.SubElement(doc, SVG+"rect", {"width":"128","height":"128","fill":"#000000"})
        group = ET.SubElement(doc, SVG+"g", {"transform":f"translate(64 64) scale({scale}) translate(-64 -64)"})
        group.extend(source.findall(SVG+"use"))
        return resvg_py.svg_to_bytes(svg_string=ET.tostring(doc, encoding="unicode"),
                                     width=size, height=size, skip_system_fonts=True)

    for size in (192, 512):
        write(f"web/maskable-{size}.png", launcher(size, .72, True))
    write("web/icons.json", json.dumps({"icons": [
        {"src": f"maskable-{s}.png", "sizes": f"{s}x{s}", "type": "image/png", "purpose": "maskable"}
        for s in (192, 512)]}, indent=2))
    # Xcode receives a square opaque source and applies its own corner mask.
    ios = Image.new("RGB", (1024, 1024), "black")
    front = Image.open(BytesIO(png(1024))).convert("RGBA")
    ios.paste(front, mask=front.getchannel("A"))
    name = "ios/AppIcon.appiconset/"
    stream = BytesIO()
    ios.save(stream, format="PNG", optimize=True)
    write(name + "studio.png", stream.getvalue())
    write(name + "Contents.json", json.dumps({"images": [
        {"filename": "studio.png", "idiom": "universal", "platform": "ios", "size": "1024x1024"}],
        "info": {"author": "xcode", "version": 1}}, indent=2))

    ns = "http://schemas.android.com/apk/res/android"
    ET.register_namespace("android", ns)
    android = "{" + ns + "}"
    base = "android/res/"
    # 432px at xxxhdpi provides the 108dp foreground. Other densities scale
    # the same frame. Both layers reserve the central 66dp diameter safe area.
    write(base + "drawable-xxxhdpi/studio_foreground.png", launcher(432, .56, False))
    vector = ET.Element("vector", {android+"width":"108dp", android+"height":"108dp",
                                  android+"viewportWidth":"128", android+"viewportHeight":"128"})
    group = ET.SubElement(vector, "group", {android+"pivotX":"64", android+"pivotY":"64",
                                           android+"scaleX":".56", android+"scaleY":".56"})
    for p in paths:
        ET.SubElement(group, "path", {android+"pathData":p.attrib["d"], android+"fillColor":"#000000"})
    write(base + "drawable/studio_monochrome.xml", ET.tostring(vector, encoding="unicode"))
    adaptive = ET.Element("adaptive-icon")
    ET.SubElement(adaptive, "background", {android+"drawable": "@android:color/black"})
    ET.SubElement(adaptive, "foreground", {android+"drawable": "@drawable/studio_foreground"})
    write(base + "mipmap-anydpi-v26/studio.xml", ET.tostring(adaptive, encoding="unicode"))
    ET.SubElement(adaptive, "monochrome", {android+"drawable": "@drawable/studio_monochrome"})
    write(base + "mipmap-anydpi-v33/studio.xml", ET.tostring(adaptive, encoding="unicode"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="compare with the committed ICO")
    parser.add_argument("--review", type=Path, help="write a 1024px PNG, contact sheet and swatches")
    parser.add_argument("--platforms", type=Path, help="write monochrome, iOS, Android and web design assets")
    args = parser.parse_args()
    data = render()
    verify(data)
    if args.check:
        if ICON.read_bytes() != data:
            raise SystemExit("The committed ICO differs from the SVG render")
    else:
        ICON.parent.mkdir(parents=True, exist_ok=True)
        ICON.write_bytes(data)
    if args.review:
        review(args.review)
    if args.platforms:
        platform_exports(args.platforms)
    print(f"{len(SIZES)} verified frames, {len(data)} bytes, SHA-256 {sha256(data).hexdigest()}")
