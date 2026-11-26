"""Installation-owned PNG sources and immutable, straight-alpha RGBA8 rasters."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import struct
import sys
import tempfile
import uuid
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
from storage import linked, windows_io_path

IMAGE_ID = re.compile(r"image/[a-f0-9]{32}")
HASH = re.compile(r"[a-f0-9]{64}")
MAX_BYTES = 16 * 1024 * 1024
MAX_PIXELS = 2048 * 2048
PNG = b"\x89PNG\r\n\x1a\n"


def decode(data):
    if len(data) > MAX_BYTES:
        raise ValueError("Choose a PNG of 16 MiB or less.")
    if not data.startswith(PNG):
        raise ValueError("Choose an 8-bit RGB or RGBA PNG image.")
    pos = len(PNG)
    compressed = bytearray()
    width = height = channels = 0
    seen_palette = False
    seen_pixels = False
    previous_chunk = None
    ended = False
    while pos + 12 <= len(data):
        length, kind = struct.unpack_from(">I4s", data, pos)
        end = pos + 8 + length
        if end + 4 > len(data) or zlib.crc32(data[pos+4:end]) != struct.unpack_from(">I", data, end)[0]:
            raise ValueError("The PNG is damaged. Choose an intact copy.")
        if not kind.isalpha():
            raise ValueError("The PNG contains an invalid chunk type.")
        block = data[pos+8:end]
        if kind == b"IHDR":
            if pos != len(PNG) or length != 13:
                raise ValueError("Invalid PNG header.")
            width, height, depth, colour, method, filtering, interlace = struct.unpack(">IIBBBBB", block)
            if not width or not height or max(width,height)>4096 or width * height > MAX_PIXELS:
                raise ValueError("Choose an image within 4096 texels per side and 4194304 pixels.")
            if depth != 8 or colour not in (2,6) or method or filtering or interlace:
                raise ValueError("Choose a non-interlaced, 8-bit RGB or RGBA PNG.")
            channels = 3 if colour == 2 else 4
        elif not channels:
            raise ValueError("Missing PNG header.")
        elif kind == b"PLTE":
            if seen_palette or seen_pixels or not 3 <= length <= 768 or length % 3:
                raise ValueError("The PNG contains an invalid or misplaced palette.")
            seen_palette = True
        elif kind == b"IDAT":
            if seen_pixels and previous_chunk != b"IDAT":
                raise ValueError("The PNG pixel data must be stored in consecutive chunks.")
            seen_pixels = True
            compressed.extend(block)
        elif kind == b"IEND":
            ended = not length and end + 4 == len(data)
            break
        elif kind in (b"tRNS", b"acTL", b"fcTL", b"fdAT") or not kind[0] & 32:
            raise ValueError("Convert this image to a single RGB or RGBA frame with an explicit alpha channel.")
        previous_chunk = kind
        pos = end + 4
    stride = width * channels
    expected = (stride + 1) * height
    stream = zlib.decompressobj()
    try:
        rows = stream.decompress(compressed, expected + 1)
    except zlib.error as error:
        raise ValueError("The compressed PNG pixels are damaged.") from error
    if not ended or not stream.eof or stream.unused_data or len(rows) != expected:
        raise ValueError("The PNG pixel data is incomplete or exceeds its dimensions.")
    pixels = bytearray()
    previous = bytes(stride)
    for start in range(0, expected, stride + 1):
        mode = rows[start]
        if mode > 4:
            raise ValueError("Unsupported PNG row filter.")
        row = bytearray(rows[start+1:start+1+stride])
        if mode:
            for i in range(stride):
                left = row[i-channels] if i >= channels else 0
                above = previous[i]
                if mode == 4:
                    corner = previous[i-channels] if i >= channels else 0
                    p = left + above - corner
                    a, b, c = abs(p-left), abs(p-above), abs(p-corner)
                    predictor = left if a <= b and a <= c else above if b <= c else corner
                else:
                    predictor = left if mode == 1 else above if mode == 2 else (left+above)//2
                row[i] = (row[i] + predictor) & 255
        if channels == 4:
            pixels.extend(row)
        else:
            rgba = bytearray(b"\xff") * (width * 4)
            for channel in range(3):
                rgba[channel::4] = row[channel::3]
            pixels.extend(rgba)
        previous = row
    return width, height, pixels


def validate_asset(key, item, stock):
    if not isinstance(key, str) or not (IMAGE_ID.fullmatch(key) or key in stock) or not isinstance(item, dict):
        raise ValueError("Invalid imported image identity.")
    if not item:
        return
    if (set(item) != {"label","source","raster","width","height","alpha","repeatable","size"}
            or any(not isinstance(item[k], str) or not HASH.fullmatch(item[k]) for k in ("source","raster"))
            or not isinstance(item["label"],str) or not item["label"] or len(item["label"])>255
            or any(type(item[k]) is not int or not 0 < item[k] <= 4096 for k in ("width","height"))
            or item["width"] * item["height"] > MAX_PIXELS
            or type(item["size"]) is not int or not 0 < item["size"] <= MAX_BYTES
            or type(item["alpha"]) is not bool or item["repeatable"] is not True):
        raise ValueError("Invalid imported image metadata.")


def publish(folder, data, suffix):
    checksum = hashlib.sha256(data).hexdigest()
    target = folder / (checksum + suffix)
    if target.exists():
        if linked(target.lstat()) or not target.is_file() or target.stat().st_nlink != 1:
            raise ValueError("Unsafe imported image path.")
        if target.stat().st_size == len(data) and target.read_bytes() == data:
            return checksum
        # Preserve externally modified bytes before an explicit repair.
        shutil.copyfile(target, folder / ("conflict-" + uuid.uuid4().hex + suffix))
    descriptor,name = tempfile.mkstemp(dir=folder)
    staging = Path(name)
    try:
        with os.fdopen(descriptor,"wb") as out:
            out.write(data)
            out.flush()
            os.fsync(out.fileno())
        staging.replace(target)
    finally:
        staging.unlink(missing_ok=True)
    return checksum


def stage(selected):
    path = Path(selected)
    with windows_io_path(path).open("rb") as file:
        data = file.read(MAX_BYTES + 1)
    width, height, pixels = decode(data)
    metadata = dict(label=path.name,width=width,height=height,alpha=min(pixels[3::4])<255,
                    size=len(data),repeatable=True,source=hashlib.sha256(data).hexdigest(),
                    raster=hashlib.sha256(pixels).hexdigest())
    return metadata, (data,pixels)


def publish_image(folder, payload):
    source,pixels = payload
    assets = windows_io_path(folder / "assets")
    assets.mkdir(exist_ok=True)
    if linked(assets.lstat()) or not assets.is_dir():
        raise ValueError("Unsafe Studio assets directory.")
    publish(assets,source,".png")
    publish(assets,pixels,".rgba")


def new_id():
    return "image/" + uuid.uuid4().hex


if __name__ == "__main__":
    # Reconstruct an unreadable conversion from its verified original on reconnect.
    try:
        request = json.load(sys.stdin)
        width, height, pixels = decode(base64.b64decode(request["source"],validate=True))
        if hashlib.sha256(pixels).hexdigest() != request["raster"]:
            raise ValueError("The preserved source differs from this image revision.")
        print(json.dumps(base64.b64encode(pixels).decode("ascii")))
    except (OSError, ValueError, KeyError) as error:
        sys.exit(str(error))
