"""Exercise the connected PC raster reader and an isolated authoring transaction."""
import hashlib
from pathlib import Path
import struct
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src/services"))
from authoring import OUTRO_ART, OUTRO_IMAGE, apply, open_record
from installation import textures


def chunk(kind, data):
    return struct.pack("<III", kind, len(data), 0) + data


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
