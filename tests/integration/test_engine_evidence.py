"""Exercise stale-input and damaged-capture rejection without altering the real vendor checkout."""
import hashlib
import json
import os
from pathlib import Path
import stat
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"tools"))
from engine_evidence import (MAIN_MENU, accepted_checkpoints, git, live_patch, patch_identity,
                             screen_observations, screen_registrations, source_identity)
from asset_base import prepare
from delivery_receipts import Decisions, fingerprint
from installation import digest
from storage import ROOT, STATE


class EngineEvidence(unittest.TestCase):
    def test_simulated_runtime_base_accepts_only_the_current_connected_fixture_alias(self):
        with tempfile.TemporaryDirectory() as location, patch("asset_base.ROOT", Path(location).resolve()):
            root = Path(location).resolve()
            decisions = Decisions(root, root / "docs/local-state")
            attempt = decisions.begin("play", MAIN_MENU)
            name = "models/fronten1.txd"
            installation = "a" * 64
            base = root / "out/asset-bases" / installation / name
            base.parent.mkdir(parents=True)
            base.write_bytes(b"disposable test texture bytes")
            base.chmod(stat.S_IREAD)
            qa = root / "out/qa-installation" / name
            collateral = root / "out/test-runs/embedded-play" / MAIN_MENU / attempt["attempt"] / "embedded-screen-test"
            fixture = collateral / name
            retail = root / "game-data"
            for target in (qa, fixture, retail / name):
                target.parent.mkdir(parents=True)
            os.link(base, qa)
            os.link(qa, fixture)
            (retail / name).write_bytes(base.read_bytes())
            manifest = dict(sha256=installation, entries=[dict(path=name, sha256=digest(base), size=base.stat().st_size)])
            try:
                self.assertEqual(prepare(collateral, manifest)["reused"], base.stat().st_size)
                with self.assertRaisesRegex(ValueError, "Unexpected alias"):
                    prepare(retail, manifest)
                decisions.write(dict(attempt, status="Failed"))
                with self.assertRaisesRegex(ValueError, "Unexpected alias"):
                    prepare(collateral, manifest)
            finally:
                base.chmod(stat.S_IWRITE)

    def test_simulated_observation_requires_screen_revision_real_routes_and_retained_bytes(self):
        # Pure validator regression. These fixtures are never saved as acceptance.
        with tempfile.TemporaryDirectory() as location, patch("engine_evidence.ROOT", Path(location).resolve()):
            root = Path(location).resolve()
            attempt = "0" * 32
            authored = {name: dict(sha256=f"journal-{name}", runtimeRevision=revision)
                        for name, revision in (("edited", 3), ("restored", 6))}
            checks = [dict(id="startup", windows=1, gameViews=0, playDisabled=True),
                      dict(id="invalid-connection", dialogRetained=True, gameViews=0)]
            for name, slot, target, variant in (("options-pointer", 1, 27, "edited"),
                                                 ("start-pointer", 0, 1, "restored"),
                                                 ("quit-confirmation", 2, 28, "restored")):
                checks.append(dict(id=name, owner=f"{MAIN_MENU}/entry/{slot}", source=29, target=target, back=29,
                                   revision=authored[variant]["runtimeRevision"], actionDelta=1, choice="No",
                                   input="native-pointer" if slot == 2 else "native-pointer-and-escape"))
            revisions = dict(id="accepted-revisions", returnsToDesign=2, cleanStop=True)
            for variant, checkpoint in authored.items():
                captures = {}
                for host, key in (("design", "designCapture"), ("play", "frame")):
                    capture = root / f"{variant}-{host}.png"
                    capture.write_bytes(b"unit test bytes")
                    captures[key] = digest(capture)
                revision = checkpoint["runtimeRevision"]
                revisions[variant] = dict(journal=checkpoint["sha256"], **captures, initial=dict(screen=29,
                    firstRevision=revision, revision=revision, isolated=True, active=True, fade=255,
                    width=800, height=600, revisionRaster=1, raster=5, glyphs=2))
            boxes = {variant: {host: dict(count=60, left=100, top=100, width=width, height=10)
                               for host in ("design", "play")} for variant, width in (("edited", 30), ("restored", 20))}
            checks.extend([revisions, dict(id="options-geometry", tolerance=5, boxes=boxes,
                                           viewports=dict(design=[800, 600], play=[800, 600]))])
            observed = dict(platform="win32", host="Windows Electron Studio", scope="screen", screen=MAIN_MENU,
                            run=attempt, editorAuthored=authored, outcome="Passed", checks=checks)

            def validate(value=observed):
                return screen_observations(MAIN_MENU, attempt, authored, value, root)[0]

            self.assertEqual(validate(), screen_registrations(MAIN_MENU))
            self.assertEqual(validate(dict(observed, screen="MENUPAGE_OPTIONS")), {})
            self.assertEqual(validate(dict(observed, outcome="Failed")), {})
            self.assertEqual(validate(dict(observed, checks=[*checks, checks[2]])), {})
            checks[2]["input"] = "debug-dispatch"
            self.assertEqual(validate(), {})
            checks[2]["input"] = "native-pointer-and-escape"
            revisions["edited"]["initial"]["firstRevision"] += 1
            self.assertEqual(validate(), {})
            revisions["edited"]["initial"]["firstRevision"] -= 1
            boxes["edited"]["play"]["width"] = 20
            self.assertEqual(validate(), {})
            boxes["edited"]["play"]["width"] = 30
            capture.write_bytes(b"changed capture")
            self.assertEqual(validate(), {})
            capture.unlink()
            self.assertEqual(validate(), {})

    def test_authorized_editor_checkpoints_require_their_exact_retained_journals(self):
        with tempfile.TemporaryDirectory() as location, patch("engine_evidence.ROOT", Path(location).resolve()):
            root = Path(location).resolve()
            folder = root / "out/test-runs/editor-only/attempt"
            folder.mkdir(parents=True)
            authored = dict(resources=dict(assets=fingerprint([]), installation="verified-retail"))
            for name, revision in (("edited", 3), ("restored", 6)):
                journal = dict(revision=revision, runtimeRevision=revision-1, base="base-a")
                path = folder / f"authored-{name}.json"
                path.write_text(json.dumps(journal))
                authored[name] = dict(journal, path=path.relative_to(root).as_posix(), sha256=digest(path))
            self.assertEqual(accepted_checkpoints(dict(authored=authored)), authored)
            authored["restored"]["runtimeRevision"] += 1
            with self.assertRaisesRegex(ValueError, "longer matches formal editor runtimeRevision"):
                accepted_checkpoints(dict(authored=authored))
            path.write_text("{}")
            with self.assertRaisesRegex(ValueError, "is missing or differs"):
                accepted_checkpoints(dict(authored=authored))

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
