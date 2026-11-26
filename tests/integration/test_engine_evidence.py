"""Exercise stale-input and damaged-capture rejection without altering the real vendor checkout."""
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"tools"))
from engine_evidence import git, live_patch, patch_identity, receipt_valid, source_identity
from installation import digest
from storage import ROOT, STATE


class EngineEvidence(unittest.TestCase):
    def test_retained_bytes_and_consumer_identity(self):
        with tempfile.TemporaryDirectory() as location:
            root=Path(location).resolve()
            capture=root/"frame.png"
            capture.write_bytes(b"fixture capture")
            observation=root/"observations.json"
            observation.write_text("{}")
            context={"candidate":"candidate-a"}
            receipt=dict(context=context,nonce="run-a",files={p.name:digest(p) for p in (capture,observation)})
            self.assertTrue(receipt_valid(receipt,context,root))
            self.assertFalse(receipt_valid(receipt,{"candidate":"candidate-b"},root))
            capture.write_bytes(b"changed capture")
            self.assertFalse(receipt_valid(receipt,context,root))
            capture.unlink()
            self.assertFalse(receipt_valid(receipt,context,root))

    def test_fresh_patch_includes_new_engine_sources(self):
        patch = ROOT / "tools/patches/studio-diagnostics.patch"
        with tempfile.TemporaryDirectory() as location:
            checkout = Path(location) / "engine"
            git(location, "clone", "--quiet", "--shared", "--config", "core.autocrlf=false", ROOT / "engine/revc", checkout)
            git(checkout, "config", "core.abbrev", "12")
            git(checkout, "apply", "--ignore-space-change", patch)
            self.assertEqual(hashlib.sha256(live_patch(checkout, patch)).hexdigest(), digest(patch))
            initial = patch_identity(checkout, patch)
            self.assertEqual(initial["patch"], digest(patch))
            self.assertEqual(patch_identity(checkout, patch, legacy=True), {"patch": digest(patch)})
            git(checkout, "add", "--intent-to-add", "--", "src/studio", "studio-design")
            self.assertEqual(patch_identity(checkout, patch), initial)
            (checkout / "unexpected.cpp").touch()
            with self.assertRaisesRegex(ValueError, "outside the retained patch"):
                live_patch(checkout, patch)

    def test_crlf_checkout_binds_real_source_bytes_and_rejects_an_extra_edit(self):
        patch = ROOT / "tools/patches/studio-diagnostics.patch"
        with tempfile.TemporaryDirectory() as location:
            checkout = Path(location) / "engine"
            git(location, "clone", "--quiet", "--shared", "--config", "core.autocrlf=true", ROOT / "engine/revc", checkout)
            # Forcing binary comparison here marks an unmodified CRLF checkout
            # dirty as soon as a timestamp changes and Git rechecks the bytes.
            source = checkout / "CMakeLists.txt"
            stamp = source.stat()
            os.utime(source, (stamp.st_atime, stamp.st_mtime + 12))
            self.assertEqual(git(checkout, "status", "--porcelain"), b"")
            git(checkout, "-c", "core.autocrlf=true", "apply", "--ignore-space-change", patch)
            source = checkout / "src/studio/MenuText.h"
            content = source.read_bytes()
            self.assertIn(b"\r\n", content)
            initial = patch_identity(checkout, patch)
            self.assertEqual(initial["patch"], digest(patch))
            source.write_bytes(content.replace(b"\r\n", b"\n"))
            changed = patch_identity(checkout, patch)
            self.assertEqual(changed["patch"], initial["patch"])
            self.assertNotEqual(changed["workingSources"], initial["workingSources"])
            source.write_bytes(content + b"// unrecorded implementation change\r\n")
            with self.assertRaisesRegex(ValueError, "differs from the retained patch"):
                patch_identity(checkout, patch)

    def test_build_claim_must_match_working_source(self):
        built=json.loads((STATE/"engine-build.json").read_text())
        self.assertEqual(source_identity(built)["patch"],built["patch"])
        with self.assertRaisesRegex(ValueError,"live reVC checkout"):
            source_identity({**built,"patch":"0"*64})


if __name__=="__main__":
    unittest.main()
