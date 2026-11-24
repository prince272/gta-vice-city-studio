"""Regression checks for exact-candidate batch scheduling."""
import tempfile
import unittest
import json
from pathlib import Path
from unittest.mock import patch

import verify_editor_batch as workflow


class BatchTests(unittest.TestCase):
    def setUp(self):
        self.studio = workflow.studio
        self.current = self.enterContext(patch.object(self.studio, "current", return_value=True))
        self.identity = self.enterContext(patch.object(self.studio, "verification_identity", return_value="build"))
        self.receipts = self.enterContext(patch.object(workflow, "matching_areas", return_value={}))
        self.run = self.enterContext(patch.object(workflow, "run_checks", return_value=0))

    def test_resume_in_requested_order_and_group_remaining(self):
        self.receipts.side_effect = [{"a": {}}, dict.fromkeys("abcd")]
        self.assertEqual(workflow.batch(["b", "a", "c", "b", "d"]), 0)
        self.run.assert_called_once_with(["b", "c", "d"])

    def test_failed_group_returns_failure(self):
        self.run.return_value = 1
        self.assertEqual(workflow.batch(["b", "a"]), 1)
        self.run.assert_called_once_with(["b", "a"])

    def test_build_change_before_launch_stops_group(self):
        self.identity.side_effect = ["build", "changed"]
        self.assertEqual(workflow.batch(["a", "b"]), 1)
        self.run.assert_not_called()

    def test_build_change_during_group_blocks_success(self):
        self.receipts.side_effect = [{}, dict.fromkeys(["a", "b"])]
        self.identity.side_effect = ["build", "build", "changed"]
        self.assertEqual(workflow.batch(["a", "b"]), 1)
        self.run.assert_called_once_with(["a", "b"])

    def test_invalidated_reused_evidence_blocks_success(self):
        self.receipts.side_effect = [{"a": {}}, {}]
        self.assertEqual(workflow.batch(["a"]), 1)
        self.run.assert_not_called()

    def test_plan_leaves_evidence_alone(self):
        self.assertEqual(workflow.batch(["a"], plan=True), 0)
        self.run.assert_not_called()

    def test_stale_renderer(self):
        self.current.return_value = False
        self.assertEqual(workflow.batch(["a"]), 1)
        self.run.assert_not_called()


class ReceiptTests(unittest.TestCase):
    def test_only_real_matching_receipt_is_reused(self):
        studio = workflow.studio
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with patch.object(studio, "ROOT", root), patch.object(studio, "STATE", root):
                spec = root / "Prompt.md"
                spec.write_text("test specification")
                name, (script, _) = next(iter(studio.EDITOR_AREAS.items()))
                evidence = root / "out/test-runs/editor-only/example" / (name + ".json")
                evidence.parent.mkdir(parents=True)
                evidence.write_text('{"outcome":"Passed"}')
                player = {"sha256": "example"}
                receipt = dict(outcome="Passed", candidate="build", specification=studio.digest(spec),
                               script=script, gameplaySessionsStarted=0, playerBefore=player,
                               playerAfter=player, evidence=str(evidence.relative_to(root)), sha256=studio.digest(evidence))
                (root / "editor-acceptance.json").write_text(json.dumps({"focusedChecks": {name: receipt}}))
                self.assertIn(name, workflow.matching_areas("build"))
                self.assertEqual(workflow.matching_areas("other build"), {})
                evidence.write_text("changed")
                self.assertEqual(workflow.matching_areas("build"), {})


if __name__ == "__main__":
    unittest.main()
