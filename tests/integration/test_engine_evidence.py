"""Exercise stale-input and damaged-capture rejection without altering the real vendor checkout."""
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"tools"))
from engine_evidence import git, live_patch, receipt_valid, source_identity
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
            git(location, "clone", "--quiet", "--shared", ROOT / "engine/revc", checkout)
            git(checkout, "apply", "--ignore-space-change", patch)
            self.assertEqual(hashlib.sha256(live_patch(checkout, patch)).hexdigest(), digest(patch))
            (checkout / "unexpected.cpp").touch()
            with self.assertRaisesRegex(ValueError, "outside the retained patch"):
                live_patch(checkout, patch)

    def test_build_claim_must_match_working_source(self):
        built=json.loads((STATE/"engine-build.json").read_text())
        self.assertEqual(source_identity(built)["patch"],built["patch"])
        with self.assertRaisesRegex(ValueError,"live reVC checkout"):
            source_identity({**built,"patch":"0"*64})


if __name__=="__main__":
    unittest.main()
