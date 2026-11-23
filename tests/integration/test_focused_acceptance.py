"""Verify that Gate A uses matching evidence from separate editor runs."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import studio


class FocusedAcceptance(unittest.TestCase):
    def test_gate_combines_focused_runs_and_rejects_invalidated_proof(self):
        with tempfile.TemporaryDirectory() as location:
            root = Path(location)
            state = root / "docs/local-state"
            spec = root / "Prompt.md"
            spec.write_text("## First\n## Second\n", encoding="utf-8")
            areas = {
                "first": ("first.mjs", ("section/first",)),
                "second": ("second.mjs", ("section/second",)),
            }
            rows = studio.discover(spec.read_text(encoding="utf-8").splitlines())
            for name in areas:
                rows[f"A/section/{name}"]["editorAcceptance"] = {
                    "outcome": "Passed", "requiredAreas": [name],
                }
            studio.save(root / "docs/coverage.json", {"requirements": rows})
            studio.save(state / "studio-build.json", {"compiled": "build"})

            def run_editor(command, **_):
                output = Path(command[-1])
                passed = output.stem != failed_area
                studio.save(output, {"outcome": "Passed" if passed else "Failed", "gameplaySessionsStarted": 0})
                return 0 if passed else 1

            failed_area = None
            candidate = "candidate-one"
            with (
                patch.multiple(studio, ROOT=root, STATE=state, EDITOR_AREAS=areas),
                patch.object(studio, "current", return_value=True),
                patch.object(studio, "verification_identity", side_effect=lambda: candidate),
                patch.object(studio, "player_state", return_value={"sha256": "player"}),
                patch.object(studio.subprocess, "call", side_effect=run_editor),
                patch.object(studio, "inventory", side_effect=RuntimeError("reached product stage")) as inventory,
            ):
                self.assertEqual(studio.verify_editor("first"), 0)
                self.assertEqual(studio.verify("A"), 1)
                inventory.assert_not_called()

                self.assertEqual(studio.verify_editor("second"), 0)
                report = json.loads((state / "editor-acceptance.json").read_text(encoding="utf-8"))
                self.assertEqual(report["scope"], "second")
                self.assertEqual(report["editorAcceptance"], "Passed")
                with self.assertRaisesRegex(RuntimeError, "reached product stage"):
                    studio.verify("A")
                inventory.reset_mock()

                failed_area = "first"
                self.assertEqual(studio.verify_editor("first"), 1)
                self.assertEqual(studio.verify("A"), 1)
                inventory.assert_not_called()

                failed_area = None
                self.assertEqual(studio.verify_editor("first"), 0)
                second_evidence = root / report["focusedChecks"]["second"]["evidence"]
                second_evidence.write_text("{}", encoding="utf-8")
                self.assertEqual(studio.verify("A"), 1)
                inventory.assert_not_called()

                self.assertEqual(studio.verify_editor("second"), 0)
                candidate = "candidate-two"
                self.assertEqual(studio.verify("A"), 1)
                inventory.assert_not_called()
