"""Exercise scheduling and gate transitions with isolated reports and observation files."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import studio
import product_gate
from development_evidence import evidence_path


class FocusedAcceptance(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.state = self.root / "docs/local-state"
        spec = self.root / "Prompt.md"
        spec.write_text("## First\n## Second\n", encoding="utf8")
        self.spec = studio.digest(spec)
        self.areas = {name: (name+".mjs", ("section/"+name,)) for name in ("first", "second")}
        self.rows = studio.discover(spec.read_text().splitlines())
        for name in self.areas:
            self.rows["A/section/"+name]["editorAcceptance"] = dict(
                mapping="Complete", assertions=self.spec, requiredAreas=[name])
        self.coverage = dict(specification=self.spec, requirements=self.rows)
        studio.save(self.root / "docs/coverage.json", self.coverage)
        studio.save(self.state / "studio-build.json", {"compiled": "build"})
        self.candidate = "candidate-one"
        self.failed = self.interrupt = self.drift = None
        self.keys = {"first": "first inputs", "second": "second inputs"}
        self.runs = []
        self.enterContext(patch.multiple(studio, ROOT=self.root, STATE=self.state, EDITOR_AREAS=self.areas))
        self.built = self.enterContext(patch.object(studio, "current", return_value=True))
        self.enterContext(patch.object(studio, "verification_identity", side_effect=lambda: self.candidate))
        self.enterContext(patch.object(studio, "editor_dependencies", side_effect=lambda: self.keys.copy()))
        self.screen_blockers = self.enterContext(patch.object(studio, "editor_completion_blockers", return_value=[]))
        self.enterContext(patch.object(studio, "player_state", return_value={"sha256": "player"}))
        self.enterContext(patch.object(studio.subprocess, "call", side_effect=self.run_area))
        self.inventory = self.enterContext(patch.object(product_gate, "verify_ready", side_effect=RuntimeError("product stage")))

    def run_area(self, command, **kwargs):
        output = Path(command[-1])
        name = output.stem
        self.runs.append(name)
        if name == self.interrupt:
            raise KeyboardInterrupt
        if name == self.drift:
            self.candidate = "drifted"
        passed = name != self.failed
        (output.parent / "frame.png").write_bytes(b"retained raster")
        studio.save(output, dict(outcome="Passed" if passed else "Failed", gameplaySessionsStarted=0))
        return 0 if passed else 1

    def test_resume_in_order_and_keep_original_candidate(self):
        self.interrupt = "second"
        with self.assertRaises(KeyboardInterrupt):
            studio.verify_editor("first", "second", resume=True)
        latest = studio.latest_editor_feedback_report()["focusedChecks"]
        self.assertEqual(latest["first"]["outcome"], "Passed")
        self.assertEqual(latest["second"]["outcome"], "Running")
        self.assertEqual(studio.verify("final"), 1)
        self.assertEqual(json.loads(evidence_path(self.state, "completion.json").read_bytes())["embeddedSuite"], "Not Run")
        self.interrupt = None
        self.candidate = "candidate-two"
        self.assertEqual(studio.verify_editor("first", "second", "first", resume=True), 0)
        self.assertEqual(self.runs, ["first", "second", "second"])
        self.assertEqual(studio.latest_editor_feedback_report()["focusedChecks"]["first"], latest["first"])
        self.assertEqual(studio.verify("A"), 1)
        self.inventory.assert_not_called()
        self.assertEqual(studio.verify_editor("second", "first", resume=True, acceptance=True), 0)
        self.assertEqual(self.runs, ["first", "second", "second", "second", "first"])
        formal = studio.latest_editor_report()["focusedChecks"]
        self.assertTrue(all(item["candidate"] == self.candidate for item in formal.values()))
        with self.assertRaisesRegex(RuntimeError, "product stage"):
            studio.verify("A")

    def test_mismatched_failed_missing_and_damaged_receipts(self):
        self.assertEqual(studio.verify_editor("first", "second", acceptance=True), 0)
        self.failed = "first"
        self.assertEqual(studio.verify_editor("first", acceptance=True), 1)
        self.assertEqual(studio.verify("A"), 1)
        self.failed = None
        self.assertEqual(studio.verify_editor("first", acceptance=True), 0)
        latest = studio.latest_editor_report()["focusedChecks"]
        path = self.root / latest["second"]["evidence"]
        (path.parent / "frame.png").unlink()
        self.assertEqual(studio.verify("A"), 1)
        self.assertEqual(studio.verify_editor("second", acceptance=True), 0)
        path = self.root / studio.latest_editor_report()["focusedChecks"]["second"]["evidence"]
        path.write_text("changed")
        self.assertEqual(studio.verify("A"), 1)
        path.unlink()
        self.assertEqual(studio.verify("A"), 1)
        self.inventory.assert_not_called()

    def test_plan_and_stale_build(self):
        self.assertEqual(studio.verify_editor("first", plan=True), 0)
        self.assertFalse(evidence_path(self.state, "editor-acceptance.json").exists())
        self.assertFalse(evidence_path(self.state, "editor-feedback.json").exists())
        self.built.return_value = False
        self.assertEqual(studio.verify_editor("first"), 1)
        self.assertEqual(self.runs, [])

    def test_child_failures_checkpoint_and_repair_on_retry(self):
        def malformed(command, **kwargs):
            studio.save(Path(command[-1]), [])
            return 0

        for failure, reason in ((malformed, "EDITOR_OBSERVATION_INVALID"),
                                (lambda *a, **kw: 0, "EDITOR_OBSERVATION_UNAVAILABLE"),
                                (FileNotFoundError("node"), "EDITOR_LAUNCH_FAILED")):
            with self.subTest(reason=reason):
                with patch.object(studio.subprocess, "call", side_effect=failure):
                    self.assertEqual(studio.verify_editor("first"), 1)
                report = studio.latest_editor_feedback_report()
                receipt = report["checks"]["first"]
                self.assertFalse(report["gameplayStayedStopped"])
                self.assertEqual((receipt["outcome"], receipt["runnerError"]), ("Failed", reason))
                archive = (self.root / receipt["evidence"]).with_suffix(".receipt.json")
                self.assertEqual(json.loads(archive.read_bytes()), receipt)
                self.assertEqual(studio.verify_editor("first", resume=True), 0)
                self.assertEqual(studio.latest_editor_feedback_report()["checks"]["first"]["outcome"], "Passed")

    def test_invalid_mapping_in_later_area_is_rejected_before_plan_or_execution(self):
        self.areas["second"]=("second.mjs",("field/absent",))
        for plan in (True,False):
            with self.assertRaisesRegex(ValueError,"A/field/absent"):
                studio.verify_editor("first","second",plan=plan)
        self.assertEqual(self.runs,[])

    def test_feedback_reuses_formal_evidence_and_keeps_the_formal_index_intact(self):
        self.assertEqual(studio.verify_editor("first", "second", acceptance=True), 0)
        formal = evidence_path(self.state, "editor-acceptance.json").read_bytes()
        self.candidate = "candidate-two"
        self.assertEqual(studio.verify_editor("first", "second", resume=True), 0)
        self.assertEqual(self.runs, ["first", "second"])
        self.failed = "first"
        self.assertEqual(studio.verify_editor("first"), 1)
        self.assertEqual(studio.latest_editor_feedback_report()["checks"]["first"]["outcome"], "Failed")
        self.failed = None
        self.assertEqual(studio.verify_editor("first", "second", resume=True), 0)
        self.assertEqual(self.runs, ["first", "second", "first", "first"])
        feedback = studio.latest_editor_feedback_report()["focusedChecks"]
        self.assertEqual(feedback["first"]["candidate"], "candidate-two")
        self.assertEqual(feedback["second"]["candidate"], "candidate-one")
        self.assertEqual(evidence_path(self.state, "editor-acceptance.json").read_bytes(), formal)

    def test_feedback_reuses_newer_formal_pass_after_feedback_failure(self):
        self.failed = "first"
        self.assertEqual(studio.verify_editor("first"), 1)
        feedback_path = evidence_path(self.state, "editor-feedback.json")
        old_feedback = feedback_path.read_bytes()
        self.failed = None
        self.assertEqual(studio.verify_editor("first", acceptance=True), 0)
        newer = studio.latest_editor_report()["checks"]["first"]
        # Copying an older index does not create a new attempt.
        feedback_path.write_bytes(old_feedback)
        self.candidate = "next-candidate-with-matching-area-inputs"
        self.assertEqual(studio.verify_editor("first", resume=True), 0)
        self.assertEqual(self.runs, ["first", "first"])
        self.assertEqual(studio.latest_editor_checks(True)["first"], newer)

    def test_later_formal_failure_supersedes_matching_feedback_pass(self):
        self.assertEqual(studio.verify_editor("first"), 0)
        self.failed = "first"
        self.assertEqual(studio.verify_editor("first", acceptance=True), 1)
        self.assertEqual(studio.verify_editor("first", resume=True), 1)
        self.assertEqual(self.runs, ["first"] * 3)

    @patch.object(studio, "inspect_attempt", return_value={"status": "FAIL", "findings": []})
    def test_current_feedback_failure_requires_fresh_formal_acceptance(self, _inspect):
        self.assertEqual(studio.verify_editor("first", "second", acceptance=True), 0)
        self.failed = "first"
        self.assertEqual(studio.verify_editor("first"), 1)
        self.assertEqual(studio.verify("A"), 1)
        self.inventory.assert_not_called()
        self.failed = None
        self.assertEqual(studio.verify_editor("first", "second", resume=True, acceptance=True), 0)
        self.assertEqual(self.runs, ["first", "second", "first", "first"])
        with self.assertRaisesRegex(RuntimeError, "product stage"):
            studio.verify("A")

    def test_interrupted_formal_attempt_supersedes_matching_feedback_pass(self):
        self.assertEqual(studio.verify_editor("first", "second"), 0)
        self.interrupt = "first"
        with self.assertRaises(KeyboardInterrupt):
            studio.verify_editor("first", acceptance=True)
        self.interrupt = None
        self.assertEqual(studio.verify_editor("first", "second", resume=True), 0)
        self.assertEqual(self.runs, ["first", "second", "first", "first"])

    def remove_attempt_numbers(self):
        # Simulate an invalid current index lacking authoritative attempt numbers.
        for store in ["editor-acceptance.json", "editor-feedback.json"]:
            index = evidence_path(self.state, store)
            report = json.loads(index.read_bytes())
            for section in ["focusedChecks", "checks"]:
                report[section]["first"].pop("attempt", None)
            original = report["checks"]["first"]
            archive = (self.root/original["evidence"]).with_suffix(".receipt.json")
            if archive.is_file():
                studio.save(archive, original)
            studio.save(index, report)

    def test_malformed_current_attempts_are_rescheduled(self):
        self.failed = "first"
        self.assertEqual(studio.verify_editor("first"), 1)
        self.failed = None
        self.assertEqual(studio.verify_editor("first", acceptance=True), 0)
        self.remove_attempt_numbers()
        self.assertEqual(studio.verify_editor("first", resume=True), 0)
        self.assertEqual(self.runs, ["first", "first", "first"])
        self.assertEqual(studio.latest_editor_checks(True)["first"], studio.latest_editor_feedback_report()["checks"]["first"])

    def test_historical_index_is_preserved_and_cannot_satisfy_the_new_baseline(self):
        self.assertEqual(studio.verify_editor("first", "second", acceptance=True), 0)
        formal = evidence_path(self.state, "editor-acceptance.json")
        historical = self.state / "editor-acceptance.json"
        original = formal.read_bytes()
        formal.rename(historical)
        self.assertEqual(studio.latest_editor_report(), {})
        self.assertEqual(studio.verify("A"), 1)
        self.inventory.assert_not_called()
        self.assertEqual(studio.verify_editor("first", "second", resume=True, acceptance=True), 0)
        self.assertEqual(historical.read_bytes(), original)
        self.assertEqual(self.runs, ["first", "second", "first", "second"])

    def test_feedback_index_copy_cannot_supply_formal_acceptance(self):
        self.assertEqual(studio.verify_editor("first", "second"), 0)
        formal = evidence_path(self.state, "editor-acceptance.json")
        formal.write_bytes(evidence_path(self.state, "editor-feedback.json").read_bytes())
        self.assertEqual(studio.verify("A"), 1)
        self.inventory.assert_not_called()
        self.assertEqual(studio.verify_editor("first", "second", resume=True, acceptance=True), 0)
        self.assertEqual(self.runs, ["first", "second", "first", "second"])

    def test_complete_area_receipts_cannot_bypass_screen_blockers(self):
        self.screen_blockers.return_value = ["MENUPAGE_START_MENU", "studio/design"]
        self.assertEqual(studio.verify_editor(), 1)
        self.assertEqual(studio.latest_editor_report()["pendingScreenObligations"], self.screen_blockers.return_value)
        self.assertEqual(studio.verify("A"), 1)
        self.inventory.assert_not_called()

    def test_missing_legacy_attempt_cannot_resurrect_an_earlier_pass(self):
        self.assertEqual(studio.verify_editor("first", acceptance=True), 0)
        self.interrupt = "first"
        with self.assertRaises(KeyboardInterrupt):
            studio.verify_editor("first")
        self.remove_attempt_numbers()
        running = studio.latest_editor_feedback_report()["checks"]["first"]
        area = (self.root/running["evidence"]).parent
        area.rename(area.with_name("unavailable"))
        self.interrupt = None
        self.assertEqual(studio.verify_editor("second"), 0)
        self.assertEqual(studio.verify_editor("first", resume=True), 0)
        self.assertEqual(self.runs, ["first", "first", "second", "first"])

    def test_unrelated_edit_during_area_keeps_development_receipt(self):
        self.drift = "first"
        self.assertEqual(studio.verify_editor("first", "second", resume=True), 0)
        self.assertEqual(self.runs, ["first", "second"])
        report = studio.latest_editor_feedback_report()
        self.assertEqual(report["changedAreaDependencies"], [])
        self.assertEqual(report["checks"]["first"]["candidate"], "candidate-one")
        self.assertEqual(report["checks"]["second"]["candidate"], "drifted")
        self.assertEqual(studio.verify("A"), 1)
        self.inventory.assert_not_called()
        self.assertEqual(studio.verify_editor("first", "second", resume=True, acceptance=True), 0)
        self.assertEqual(self.runs, ["first", "second", "first", "second"])

    def test_direct_area_run_accepts_unrelated_edits(self):
        self.drift = "first"
        self.assertEqual(studio.verify_editor("first"), 0)
        receipt = studio.latest_editor_feedback_report()["checks"]["first"]
        self.assertEqual(receipt["candidate"], "candidate-one")
        self.assertEqual(receipt["outcome"], "Passed")

    def test_edited_area_is_retried_without_repeating_its_peer(self):
        def edit_first(command, **kwargs):
            if Path(command[-1]).stem == "first":
                self.keys["first"] = "edited during execution"
                self.candidate = "new candidate"
            return self.run_area(command, **kwargs)

        with patch.object(studio.subprocess, "call", side_effect=edit_first):
            self.assertEqual(studio.verify_editor("first", "second", resume=True), 1)
        report = studio.latest_editor_feedback_report()
        self.assertEqual(report["changedAreaDependencies"], ["first"])
        self.assertEqual(report["checks"]["first"]["outcome"], "Invalidated")
        self.assertEqual(report["checks"]["second"]["outcome"], "Passed")
        self.assertEqual(studio.verify_editor("first", "second", resume=True), 0)
        self.assertEqual(self.runs, ["first", "second", "first"])

    def test_skipped_batch_rechecks_retained_artifacts(self):
        self.assertEqual(studio.verify_editor("first"), 0)
        latest = studio.latest_editor_feedback_report()["focusedChecks"]
        observation = self.root / latest["first"]["evidence"]
        def remove_evidence():
            observation.unlink(missing_ok=True)
            return self.candidate
        with patch.object(studio, "verification_identity") as identity:
            # Remove the observation after planning has found the existing pass.
            identity.side_effect = lambda: self.candidate if identity.call_count == 1 else remove_evidence()
            self.assertEqual(studio.verify_editor("first", resume=True), 1)
        self.assertEqual(self.runs, ["first"])

    def test_runtime_witness_does_not_reopen_editor_milestone(self):
        self.assertEqual(studio.verify_editor("first", "second", acceptance=True), 0)
        def add_runtime_witness(gate, fresh, rows, previous, candidate, spec, validate, services):
            rows["A/increment/embedded-navigation"] = {"gate":"A"}
            self.assertEqual(set(validate(candidate)), set(self.areas))
            return 1
        self.inventory.side_effect = add_runtime_witness
        self.assertEqual(studio.verify("A"), 1)
        self.inventory.assert_called_once()

    def test_final_rows_require_actual_evidence_and_preserve_implementation(self):
        path = self.root / "observed.json"
        path.write_text("observation")
        row = dict(gate="B", result="Passed", tests=["hosted journey"], implementation=["new"],
                   evidence=[dict(path=path.name, sha256=studio.digest(path))])
        rows = {"B/test": row}
        product_gate.preserve_implementation(row, dict(implementation=["prior", "new"], implementationStatus="Partial",
                                                      tests=["old test"], evidence=["stale"], result="Failed"))
        self.assertEqual(row["implementation"], ["new", "prior"])
        self.assertTrue(product_gate.verified_rows(rows, "B", self.root))
        self.assertFalse(product_gate.verified_rows(rows, "A", self.root))
        path.write_text("changed")
        self.assertFalse(product_gate.verified_rows(rows, "B", self.root))
        path.unlink()
        self.assertFalse(product_gate.verified_rows(rows, "B", self.root))
        row["evidence"] = []
        self.assertFalse(product_gate.verified_rows(rows, "B", self.root))

    def test_mapping_and_stage_are_independent_of_execution(self):
        self.assertEqual(studio.verify_editor("first", acceptance=True), 0)
        self.keys["first"] = "new inputs"
        self.assertEqual(studio.verify("A"), 1)
        rows = {**self.rows, "A/case/HOST-03": {"gate": "A"}, "A/case/LOAD-UX-12": {"gate": "B"},
                "A/case/HOST-05": {"gate": "A"}}
        pending = studio.pending_editor_requirements(rows, self.coverage, {})
        self.assertIn("A/case/HOST-05", pending)
        self.assertNotIn("A/case/HOST-03", pending)
        self.assertNotIn("A/case/LOAD-UX-12", pending)
        self.assertEqual(studio.targets("A/case/LOAD-UX-12", rows["A/case/LOAD-UX-12"]), ("webZip",))
        self.rows["A/section/first"]["implementationStatus"] = "Implemented"
        progress = studio.requirement_progress(rows, self.coverage, studio.latest_editor_report()["focusedChecks"], {}, {}, {})
        self.assertEqual(progress["A/section/first"]["implementation"], "Implemented")
        self.assertIn("Stale", progress["A/section/first"]["editorVerification"])


if __name__ == "__main__":
    unittest.main()
