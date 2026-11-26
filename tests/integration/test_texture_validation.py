"""Exercise the connected PC raster reader and an isolated authoring transaction."""
import hashlib
import os
from pathlib import Path
import struct
import sys
import tempfile
import unittest
import zlib

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src/services"))
from authoring import OUTRO_ART, OUTRO_IMAGE, apply, open_record
from installation import textures
from imported_images import PNG, decode
from storage import windows_io_path


def chunk(kind, data):
    return struct.pack("<III", kind, len(data), 0) + data


def png_chunk(kind, payload):
    return struct.pack(">I", len(payload)) + kind + payload + struct.pack(">I", zlib.crc32(kind + payload))


def mip(size, data):
    return struct.pack("<I", size) + data


def dictionary(payload, *, compression=1, width=4, height=4, levels=1):
    header = bytearray(88)
    struct.pack_into("<I", header, 0, 8)
    header[8:15] = b"splash1"
    raster_format, depth = (0x100, 16) if compression else (0x2600, 8)
    struct.pack_into("<IIHHBBBB", header, 72, raster_format, 0, width, height, depth, levels, 4, compression)
    return chunk(22, chunk(21, chunk(1, header + payload)))


class TextureValidation(unittest.TestCase):
    def test_png_import_requires_consecutive_pixels_and_a_valid_optional_palette(self):
        pixels = bytes([19, 0, 237, 128])
        header = PNG + png_chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 6, 0, 0, 0))
        compressed = zlib.compress(b"\0" + pixels)
        start = png_chunk(b"IDAT", compressed[:3])
        finish = png_chunk(b"IDAT", compressed[3:])
        end = png_chunk(b"IEND", b"")
        palette = png_chunk(b"PLTE", bytes(3))
        comment = png_chunk(b"tEXt", b"Title\0Icon")
        invalid = {
            "interrupted pixels": start + comment + finish,
            "late palette": start + finish + palette,
            "repeated palette": palette + palette + start + finish,
            "partial palette entry": png_chunk(b"PLTE", bytes(2)) + start + finish,
            "empty palette": png_chunk(b"PLTE", b"") + start + finish,
            "large palette": png_chunk(b"PLTE", bytes(257 * 3)) + start + finish,
            "invalid chunk type": png_chunk(b"t1Xt", b"") + start + finish,
            "animation control": png_chunk(b"fcTL", bytes(26)) + start + finish,
        }
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            open_record(folder, "png-fixture")
            journal = folder / "installation.json"
            before = journal.read_bytes()
            source = root / "icon.png"
            request = dict(identity="png-fixture", revision=0, command="image-import", selected=str(source))
            for case, chunks in invalid.items():
                with self.subTest(case), self.assertRaises(ValueError):
                    decode(header + chunks + end)
            source.write_bytes(header + invalid["interrupted pixels"] + end)
            with self.assertRaises(ValueError):
                apply(root, request)
            self.assertEqual(journal.read_bytes(), before)
            self.assertFalse((folder / "assets").exists())
            source.write_bytes(header + palette + comment + start + png_chunk(b"IDAT", b"") + finish + end)
            saved = apply(root, request)
            asset, = saved["imageAssets"].values()
            self.assertEqual(saved["revision"], 1)
            self.assertEqual((folder / "assets" / (asset["raster"] + ".rgba")).read_bytes(), pixels)
            self.assertEqual(open_record(folder, "png-fixture")["cursor"], 1)

    @unittest.skipUnless(os.name == "nt", "Windows image path lengths")
    def test_png_import_and_assignment_under_long_paths(self):
        temp = Path(tempfile.gettempdir()).resolve()
        with tempfile.TemporaryDirectory(dir=windows_io_path(temp)) as directory:
            plain = temp / Path(directory).name
            root = plain / ("Studio project " + "x" * max(0, 160 - len(str(plain))))
            folder = root / ".vice-city-studio"
            windows_io_path(folder).mkdir(parents=True)
            selected = root / ("image sources " + "x" * 40) / ("picked " + "x" * 40 + ".png")
            windows_io_path(selected.parent).mkdir()
            pixels = bytes([1, 2, 3, 128])
            png = (PNG + png_chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 6, 0, 0, 0))
                   + png_chunk(b"IDAT", zlib.compress(b"\0" + pixels)) + png_chunk(b"IEND", b""))
            windows_io_path(selected).write_bytes(png)
            self.assertGreaterEqual(len(str(selected)), 260)
            saved = apply(root, dict(identity="long-image", revision=0, command="image-import", selected=str(selected)))
            (asset, metadata), = saved["imageAssets"].items()
            for name, suffix, expected in (("source", ".png", png), ("raster", ".rgba", pixels)):
                target = folder / "assets" / (metadata[name] + suffix)
                self.assertGreaterEqual(len(str(target)), 260)
                self.assertEqual(windows_io_path(target).read_bytes(), expected)
            assigned = apply(root, dict(identity="long-image", revision=1, command="set",
                element=OUTRO_ART, field=OUTRO_IMAGE, value=asset))
            self.assertEqual(assigned["outroImage"], asset)
            self.assertEqual(open_record(folder, "long-image")["revision"], 2)

    def test_supported_rasters_and_multiple_levels(self):
        for data, width, levels in (
            (dictionary(mip(16, bytes(16)), width=5), 5, 1),
            (dictionary(mip(16, bytes(16)), compression=3), 4, 1),
            (dictionary(mip(8, bytes(8)) * 2, levels=2), 4, 2),
            (dictionary(bytes(1024) + mip(16, bytes(16)), compression=0), 4, 1),
        ):
            entry, = textures(data)
            self.assertEqual((entry["name"], entry["width"], entry["mips"]), ("splash1", width, levels))

    def test_rejects_incomplete_or_inconsistent_native_payloads(self):
        cases = {
            "empty file": (b"", "dictionary"),
            "missing native struct": (chunk(22, chunk(21, b"")), "native texture"),
            "missing size": (dictionary(b""), "level 0"),
            "payload ends early": (dictionary(mip(8, bytes(7))), "level 0"),
            "wrong DXT length": (dictionary(mip(7, bytes(7))), "level 0"),
            "missing second level": (dictionary(mip(8, bytes(8)), levels=2), "level 1"),
            "missing palette": (dictionary(bytes(1023), compression=0), "palette"),
            "wrong indexed length": (dictionary(bytes(1024) + mip(15, bytes(15)), compression=0), "level 0"),
            "zero width": (dictionary(mip(8, bytes(8)), width=0), "dimensions"),
            "zero levels": (dictionary(b"", levels=0), "level"),
        }
        for description, (data, diagnostic) in cases.items():
            with self.subTest(description), self.assertRaisesRegex(ValueError, diagnostic):
                textures(data)

    def test_corrupt_stage_assignment_preserves_journal_then_valid_retry_succeeds(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            (root / "txd").mkdir()
            source = root / "txd/splash1.txd"
            journal = folder / "installation.json"

            def assign(data):
                source.write_bytes(data)
                return apply(root, dict(identity="stage-fixture", revision=0, command="set",
                    element=OUTRO_ART, field=OUTRO_IMAGE, value="splash:splash1",
                    stageSources=[dict(path="txd/splash1.txd", sha256=hashlib.sha256(data).hexdigest())]))

            open_record(folder, "stage-fixture")
            before = journal.read_bytes()
            with self.assertRaisesRegex(ValueError, "level 0"):
                assign(dictionary(bytes(1024) + mip(16, b""), compression=0))
            self.assertEqual(journal.read_bytes(), before)
            saved = assign(dictionary(bytes(1024) + mip(16, bytes(16)), compression=0))
            self.assertEqual((saved["outroImage"], saved["revision"]), ("splash:splash1", 1))


if __name__ == "__main__":
    unittest.main()
