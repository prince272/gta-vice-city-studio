"""Offline triage of deterministic stopped-editor failures and damaged evidence."""
import contextlib
import hashlib
import io
import json
import os
import sys
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import editor_triage
import studio
from editor_evidence import retained


class EditorTriageTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.directory = self.root / "out/test-runs/editor-only/fixture"
        self.area = "main-menu-layout"
        self.path = self.directory / self.area / (self.area + ".json")
        self.path.parent.mkdir(parents=True)
        self.observation = dict(outcome="Failed", gameplaySessionsStarted=0,
                                checks=[{"fields": ["menu.xMargin", "private-secret"]}],
                                error="locator.waitFor: Timeout 30000ms exceeded.\n"
                                      "Private prompt and access token\n"
                                      "    at C:\\Users\\private\\repo\\tests\\e2e\\main-menu-layout.mjs:278:54",
                                cleanupError="private cleanup detail")
        self.receipt = dict(outcome="Failed", candidate="a" * 64, exitCode=1,
                            script="tests/e2e/main-menu-layout.mjs", dependencies="b" * 64,
                            evidence=self.path.relative_to(self.root).as_posix(), captures={},
                            playerBefore={"sha256": "player"}, playerAfter={"sha256": "player"},
                            gameplaySessionsStarted=0)
        self.write()

    def write(self):
        self.path.write_text(json.dumps(self.observation), encoding="utf8")
        self.receipt["sha256"] = hashlib.sha256(self.path.read_bytes()).hexdigest()
        self.path.with_suffix(".receipt.json").write_text(json.dumps(self.receipt), encoding="utf8")
        self.report = self.directory / "report.json"
        self.report.write_text(json.dumps({"checks": {self.area: self.receipt}}), encoding="utf8")

    def inspect(self, area="layout"):
        stream = io.StringIO()
        with contextlib.redirect_stdout(stream):
            code = editor_triage.run(self.root, self.directory, area, json_output=True)
        return code, json.loads(stream.getvalue())

    def test_first_error_and_cleanup_are_distinct_and_private(self):
        code, report = self.inspect()
        self.assertEqual((code, report["status"]), (1, "FAIL"))
        first, secondary = report["findings"]
        self.assertEqual(first["id"], "EDITOR.WAIT_TIMEOUT")
        self.assertEqual(first["location"], {"file": self.receipt["script"], "line": 278, "column": 54})
        self.assertEqual(secondary["id"], "EDITOR.CLEANUP")
        self.assertEqual(report["lastMappedFields"], ["menu.xMargin"])
        self.assertIn("30000", first["actual"])
        self.assertNotIn("private", json.dumps(report).lower())
        self.assertIn("--feedback", report["reproduce"])

    def test_assertion_and_unknown_do_not_guess_product_root_cause(self):
        for error, code in [("AssertionError [ERR_ASSERTION]: private", "EDITOR.ASSERTION"),
                            ("Error: private", "EDITOR.JOURNEY_ERROR")]:
            with self.subTest(error=error):
                self.observation["failure"] = error
                self.observation.pop("error", None)
                self.write()
                self.assertEqual(self.inspect()[1]["findings"][0]["id"], code)

    def test_requirement_status_uses_the_matching_original_failed_or_running_attempt(self):
        self.receipt["specification"] = "current spec"
        self.receipt["baseline"] = studio.BASELINE
        self.receipt["verificationMode"] = "feedback"
        self.write()
        checks = {self.area: self.receipt}
        inputs = {self.area: self.receipt["dependencies"]}
        with patch.object(studio, "ROOT", self.root):
            def problems():
                return studio.current_editor_problems(checks, "current spec", inputs)
            self.assertEqual(problems(), {self.area: "Failed"})
            self.assertEqual(studio.current_editor_problems(checks, "another spec", inputs), {})
            self.assertEqual(studio.current_editor_problems(checks, "current spec", {self.area: "changed"}), {})
            self.path.unlink()
            self.assertEqual(problems(), {})
            self.receipt["outcome"] = "Running"
            self.assertEqual(problems(), {})
            self.report.write_text(json.dumps({"checks": checks}), encoding="utf8")
            self.assertEqual(problems(), {self.area: "Running"})
            self.report.unlink()
            self.assertEqual(problems(), {})

    def test_integrity_blocks_false_success_and_unbound_diagnoses(self):
        self.path.write_text('{"error":"AssertionError"}', encoding="utf8")
        self.assertEqual(self.inspect()[0], 2)
        self.path.unlink()
        self.assertEqual(self.inspect()[0], 2)
        self.receipt["evidence"] = "../outside.json"
        self.write()
        self.assertEqual(self.inspect()[0], 2)

    def test_recorded_runner_failure_survives_missing_child_output(self):
        for identifier in ("EDITOR_LAUNCH_FAILED", "EDITOR_OBSERVATION_UNAVAILABLE",
                           "EDITOR_OBSERVATION_INVALID", "EDITOR_ARTIFACT_UNAVAILABLE"):
            with self.subTest(identifier=identifier):
                self.receipt["runnerError"] = identifier
                self.write()
                self.path.unlink()
                code, report = self.inspect()
                self.assertEqual(code, 1)
                self.assertEqual(report["findings"][0]["evidenceField"], "runnerError")
                self.assertEqual(report["findings"][0]["id"], identifier)

    def test_truncated_observation_and_bad_report_are_machine_readable(self):
        self.path.write_bytes(b"{")
        self.receipt["sha256"] = hashlib.sha256(b"{").hexdigest()
        self.path.with_suffix(".receipt.json").write_text(json.dumps(self.receipt), encoding="utf8")
        self.report.write_text(json.dumps({"checks": {self.area: self.receipt}}), encoding="utf8")
        self.assertEqual(self.inspect()[0], 2)
        self.report.write_text("[]", encoding="utf8")
        self.assertEqual(self.inspect()[0], 2)

    def test_array_observation_cannot_crash_the_existing_receipt_planner(self):
        self.receipt.update(outcome="Passed", exitCode=0)
        self.observation = []
        self.write()
        self.assertFalse(retained(self.root, self.area, self.receipt))

    def test_planner_and_triage_reject_reported_errors_in_a_nominal_pass(self):
        self.receipt.update(outcome="Passed", exitCode=0)
        for key in ("error", "failure", "fixtureError", "cleanupError", "leaseError", "closeError",
                    "recoveryError", "clipboardError"):
            with self.subTest(key=key):
                self.observation = {"outcome": "Passed", "gameplaySessionsStarted": 0, key: "unexpected"}
                self.write()
                self.assertFalse(retained(self.root, self.area, self.receipt))
                self.assertEqual(self.inspect()[0], 2)

    def test_missing_area_in_this_run_and_in_progress_are_blocked(self):
        self.report.write_text(json.dumps({"checks": {}, "focusedChecks": {self.area: self.receipt}}), encoding="utf8")
        self.assertEqual(self.inspect()[0], 2)
        self.receipt["outcome"] = "Running"
        self.write()
        self.path.unlink()
        self.assertEqual(self.inspect()[1]["findings"][0]["id"], "EDITOR.UNFINISHED")
        self.assertEqual(self.inspect("../outside")[0], 2)

    def test_pass_requires_consistent_player_gameplay_and_captures(self):
        self.receipt.update(outcome="Passed", exitCode=0)
        self.observation = {"outcome": "Passed", "gameplaySessionsStarted": 0}
        self.write()
        self.assertEqual(self.inspect()[0], 0)
        self.receipt["captures"]["missing.png"] = "d" * 64
        self.write()
        self.assertEqual(self.inspect()[0], 2)
        self.receipt.update(outcome="Failed", captures={}, playerAfter={"sha256": "changed"})
        self.observation["gameplaySessionsStarted"] = 1
        self.receipt["gameplaySessionsStarted"] = 1
        self.write()
        code, report = self.inspect()
        self.assertEqual(code, 1)
        self.assertEqual({item["id"] for item in report["findings"]},
                         {"EDITOR.PROTECTED_PLAYER", "EDITOR.GAMEPLAY_STARTED"})

    def test_invalidation_and_missing_archive_are_blocked(self):
        self.receipt["outcome"] = "Invalidated"
        self.write()
        self.assertEqual(self.inspect()[1]["findings"][0]["id"], "EDITOR.INVALIDATED")
        self.receipt["outcome"] = "Failed"
        self.write()
        self.path.with_suffix(".receipt.json").unlink()
        self.assertEqual(self.inspect()[0], 2)

    def test_oversized_input_is_rejected_before_hashing_or_parsing(self):
        with self.path.open("wb") as stream:
            stream.truncate(16 * 1024 * 1024 + 1)
        code, report = self.inspect()
        self.assertEqual(code, 2)
        self.assertIn("16 MiB", report["findings"][0]["actual"])

    def test_redirected_run_directory_is_refused(self):
        link = self.directory.parent / "redirect"
        if os.name == "nt":
            # CPython's junction helper works without the Windows symlink privilege.
            import _winapi
            _winapi.CreateJunction(str(self.directory), str(link))
        else:
            link.symlink_to(self.directory, target_is_directory=True)
        self.directory = link
        code, report = self.inspect()
        self.assertEqual(code, 2)
        self.assertEqual(report["findings"][0]["id"], "EDITOR.EVIDENCE_UNAVAILABLE")


if __name__ == "__main__":
    unittest.main()
