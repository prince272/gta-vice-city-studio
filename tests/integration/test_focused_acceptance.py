"""Exercise scheduling and gate transitions with isolated reports and observation files."""
import json
import io
from contextlib import redirect_stdout
from pathlib import Path
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import studio
import product_gate
from development_evidence import evidence_path
from delivery_receipts import Decisions, file_proof, fingerprint
from delivery_scope import Delivery, MAIN_MENU, dependency_order, obligation_id
from browser_evidence import artifact_identity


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
        self.enterContext(patch.object(studio, "verification_identity", side_effect=lambda *_: self.candidate))
        self.enterContext(patch.object(studio, "editor_dependencies", side_effect=lambda: self.keys.copy()))
        self.screen_blockers = self.enterContext(patch.object(studio, "editor_completion_blockers", return_value=[]))
        self.enterContext(patch.object(studio, "player_state", return_value={"sha256": "player"}))
        self.enterContext(patch.object(studio.subprocess, "call", side_effect=self.run_area))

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
        self.interrupt = None
        self.candidate = "candidate-two"
        self.assertEqual(studio.verify_editor("first", "second", "first", resume=True), 0)
        self.assertEqual(self.runs, ["first", "second", "second"])
        self.assertEqual(studio.latest_editor_feedback_report()["focusedChecks"]["first"], latest["first"])
        self.assertEqual(studio.verify_editor("second", "first", resume=True, acceptance=True), 0)
        self.assertEqual(self.runs, ["first", "second", "second", "second", "first"])
        formal = studio.latest_editor_report()["focusedChecks"]
        self.assertTrue(all(item["candidate"] == self.candidate for item in formal.values()))

    def test_mismatched_failed_missing_and_damaged_receipts(self):
        self.assertEqual(studio.verify_editor("first", "second", acceptance=True), 0)
        self.failed = "first"
        self.assertEqual(studio.verify_editor("first", acceptance=True), 1)
        self.failed = None
        self.assertEqual(studio.verify_editor("first", acceptance=True), 0)
        latest = studio.latest_editor_report()["focusedChecks"]
        path = self.root / latest["second"]["evidence"]
        (path.parent / "frame.png").unlink()
        self.assertEqual(studio.verify_editor("second", acceptance=True), 0)
        path = self.root / studio.latest_editor_report()["focusedChecks"]["second"]["evidence"]
        path.write_text("changed")
        path.unlink()

    def test_plan_and_stale_build(self):
        self.assertEqual(studio.verify_editor("first", plan=True), 0)
        self.assertFalse(evidence_path(self.state, "editor-acceptance.json").exists())
        self.assertFalse(evidence_path(self.state, "editor-feedback.json").exists())
        self.built.return_value = False
        self.assertEqual(studio.verify_editor("first"), 1)
        self.assertEqual(self.runs, [])

    def test_formal_stopped_acceptance_keeps_its_own_identity_across_play_changes(self):
        identities = {"editor": "stopped inputs", "A": "combined inputs"}
        with patch.object(studio, "verification_identity", side_effect=lambda gate="A": identities[gate]):
            self.assertEqual(studio.verify_editor("first", acceptance=True), 0)
            receipt = studio.latest_editor_report()["focusedChecks"]["first"]
            self.assertEqual(receipt["candidate"], identities["editor"])
            identities["A"] = "changed combined inputs"
            self.assertEqual(studio.verify_editor("first", resume=True, acceptance=True), 0)
            self.assertEqual(self.runs, ["first"])
            self.assertEqual(studio.editor_snapshot()["exact"]["first"], receipt)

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
        self.failed = None
        self.assertEqual(studio.verify_editor("first", "second", resume=True, acceptance=True), 0)
        self.assertEqual(self.runs, ["first", "second", "first", "first"])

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
        self.assertEqual(studio.verify_editor("first", "second", resume=True, acceptance=True), 0)
        self.assertEqual(historical.read_bytes(), original)
        self.assertEqual(self.runs, ["first", "second", "first", "second"])

    def test_feedback_index_copy_cannot_supply_formal_acceptance(self):
        self.assertEqual(studio.verify_editor("first", "second"), 0)
        formal = evidence_path(self.state, "editor-acceptance.json")
        formal.write_bytes(evidence_path(self.state, "editor-feedback.json").read_bytes())
        self.assertEqual(studio.verify_editor("first", "second", resume=True, acceptance=True), 0)
        self.assertEqual(self.runs, ["first", "second", "first", "second"])

    def test_complete_area_receipts_cannot_bypass_screen_blockers(self):
        self.screen_blockers.return_value = ["MENUPAGE_START_MENU", "studio/design"]
        with patch.object(studio, "delivery_state", return_value=(SimpleNamespace(active=None, editors={}), None, None)):
            self.assertEqual(studio.verify_editor(), 1)
        self.assertEqual(studio.latest_editor_report()["pendingScreenObligations"], self.screen_blockers.return_value)

    def test_whole_editor_reconciliation_preserves_existing_screen_area_receipts(self):
        self.assertEqual(studio.verify_editor("first", acceptance=True), 0)
        first = studio.latest_editor_report()["focusedChecks"]["first"]
        with patch.object(studio, "delivery_state", return_value=(SimpleNamespace(active=None, editors={}), None, None)):
            self.assertEqual(studio.verify_editor(), 0)
            self.assertEqual(studio.verify_editor(), 0)
        self.assertEqual(self.runs, ["first", "second"])
        self.assertEqual(studio.latest_editor_report()["focusedChecks"]["first"], first)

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
            identity.side_effect = lambda *_: self.candidate if identity.call_count == 1 else remove_evidence()
            self.assertEqual(studio.verify_editor("first", resume=True), 1)
        self.assertEqual(self.runs, ["first"])

    def test_final_rows_require_actual_evidence(self):
        path = self.root / "observed.json"
        path.write_text("observation")
        row = dict(gate="B", result="Passed", tests=["hosted journey"], implementation=["new"],
                   evidence=[dict(path=path.name, sha256=studio.digest(path))])
        rows = {"B/test": row}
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


class DeliveryWorkflowSimulation(unittest.TestCase):
    """Exercise actual gate dispatch and decisions using disposable host substitutes."""
    later = "MENUPAGE_OPTIONS"

    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.state = self.root / "docs/local-state"
        self.decisions = Decisions(self.root, self.state)
        self.projection = dict(inventoryComplete=True, screens={
            MAIN_MENU: dict(order=0), self.later: dict(order=1)})
        self.editor = {name: dict(status="Incomplete", blockers=["Formal Windows receipt required."],
                                  requirements={}) for name in self.projection["screens"]}
        self.registrations_by_scope = {}
        self.rows, self.mappings = {}, {}
        self.host_calls = []
        self.failures = set()
        self.packages = {}
        self.package = {"zip": "single coherent package"}
        self.runtime = "embedded renderer"
        self.assets = "effective resources"
        self.disrupt = False
        self.interrupt = False
        self.missing_tests = ()
        self.snapshot = dict(root=self.root, rows=self.rows, coverage=dict(specification="spec", requirements=self.mappings),
                             candidate="gate-a inputs", browserCandidate="browser inputs", specification="spec",
                             sharedEditor=dict(blockers=[], identity="shared-editor"))
        for gate, host in (("A", "embeddedGame"), ("B", "webZip")):
            for screen in (*self.projection["screens"], None):
                self.add_obligation(gate, host, screen)
        self.enterContext(patch.multiple(studio, ROOT=self.root, STATE=self.state, delivery_state=self.state_for_cli))
        self.enterContext(redirect_stdout(io.StringIO()))

    def add_obligation(self, gate, host, screen, *, registered=True):
        key = f"{gate}/case/{screen or 'SHARED'}"
        self.rows[key] = dict(gate=gate, targets=(host,), assertionHash="review")
        scope = dict(scope="screen" if screen else "product", assertions="review", review="Reviewed host and consumer.")
        if screen:
            scope["screens"] = [screen]
        self.mappings[key] = dict(delivery={host: scope})
        if registered:
            stage = "play" if gate == "A" and screen else gate
            self.registrations_by_scope[stage, screen] = {obligation_id(stage, screen, host, key): "fixture"}
        return key

    def formal_editor(self, screen):
        self.editor[screen].update(status="Verified", identity="formal-" + screen, blockers=[], authored=dict(
            restored=dict(sha256="release-journal", revision=1, runtimeRevision=1, base="base"),
            resources={"assets": "stock"}))

    def state_for_cli(self):
        handler = SimpleNamespace(mandatory=self.mandatory, registrations=self.registrations, readiness=self.readiness,
                                  run=self.run_host, validate=self.validate, package=lambda root, product_a: self.package)
        return (Delivery(self.projection, self.snapshot, self.editor, self.decisions, handler, True, self.missing_tests),
                self.projection, [])

    def state_of(self, gate, screen=None):
        return self.state_for_cli()[0].get(gate, screen)["status"]

    def mandatory(self, gate, screen):
        return {}

    def registrations(self, gate, screen):
        return self.registrations_by_scope.get((gate, screen), {})

    def readiness(self, gate, screen, delivery):
        return None

    def run_host(self, gate, screen, attempt, delivery):
        self.host_calls.append((gate, screen))
        self.assertEqual(studio.authorize_gate(gate, screen, attempt), 0)
        if self.interrupt:
            raise KeyboardInterrupt
        if (gate, screen) in self.failures:
            return dict(status="Failed", error="Observed fixture failure.")
        path = self.root / (attempt + ".observation")
        path.write_text("isolated test observation", encoding="utf8")
        return dict(status="Verified", attempt=attempt, simulated=self.disrupt, evidence=[file_proof(self.root, path)],
                    observations=list(self.registrations(gate, screen)),
                    identity=dict(release={"runtime": self.runtime, "resources": self.assets}, host="host"),
                    package=self.packages.get(screen, self.package))

    def validate(self, gate, screen, result, delivery):
        return bool(result["evidence"])

    def complete_embedded_play(self):
        for screen in (MAIN_MENU, self.later):
            self.formal_editor(screen)
            self.assertEqual(studio.verify("play", screen=screen), 0)

    def product_a(self):
        self.complete_embedded_play()
        self.assertEqual(studio.verify("A"), 0)

    def product_b(self):
        self.product_a()
        for screen in (MAIN_MENU, self.later):
            self.assertEqual(studio.verify("B", screen=screen), 0)
        self.assertEqual(studio.verify("B"), 0)

    def test_editor_feedback_and_direct_runtime_runner_cannot_launch(self):
        for status in ("Incomplete", "Ready", "Failed", "Stale"):
            with self.subTest(status=status):
                self.editor[MAIN_MENU]["status"] = status
                self.assertEqual(studio.verify("play", fresh=True, screen=MAIN_MENU), 1)
                self.assertEqual(studio.authorize_gate("play", MAIN_MENU, "1" * 32), 1)
        self.assertEqual(self.host_calls, [])
        self.assertEqual(self.state_of("B", MAIN_MENU), "Deferred")

    def test_screen_completion_advances_only_after_runtime(self):
        self.formal_editor(MAIN_MENU)
        self.assertEqual(self.state_of("play", MAIN_MENU), "Ready")
        self.failures.add(("play", MAIN_MENU))
        self.assertEqual(studio.verify("play", screen=MAIN_MENU), 1)
        self.assertEqual(self.state_for_cli()[0].active, MAIN_MENU)
        self.assertEqual(self.state_of("play", MAIN_MENU), "Failed")
        self.failures.clear()
        self.assertEqual(studio.verify("play", screen=MAIN_MENU), 0)
        self.assertEqual(self.state_for_cli()[0].active, self.later)
        self.assertEqual(studio.authorize_gate("B", None, None), 1)
        self.formal_editor(self.later)
        self.failures.add(("play", self.later))
        self.assertEqual(studio.verify("play", screen=self.later), 1)
        self.assertEqual(self.state_for_cli()[0].active, self.later)
        self.assertEqual(studio.verify("B", fresh=True, screen=self.later), 1)
        self.assertNotIn(("B", self.later), self.host_calls)

    def test_shared_gate_a_precedes_every_browser_path(self):
        self.complete_embedded_play()
        self.snapshot["sharedEditor"]["blockers"] = ["Shared editor proof missing."]
        self.assertEqual(studio.verify("A"), 1)
        self.assertEqual(studio.verify("B", screen=MAIN_MENU), 1)
        self.assertEqual(studio.verify("final"), 1)
        self.assertNotIn(("A", None), self.host_calls)
        self.snapshot["sharedEditor"]["blockers"] = []
        self.assertEqual(studio.verify("A"), 0)
        self.assertEqual(studio.authorize_gate("B", None, None), 0)
        self.assertEqual(self.state_of("B", MAIN_MENU), "Ready")
        self.assertEqual(studio.authorize_gate("B", MAIN_MENU, "0" * 32), 1)

    def test_every_browser_screen_and_same_final_package(self):
        self.product_a()
        self.assertEqual(studio.verify("B", screen=MAIN_MENU), 0)
        self.failures.add(("B", self.later))
        self.assertEqual(studio.verify("B", screen=self.later), 1)
        self.assertEqual(studio.verify("B"), 1)
        self.assertEqual(studio.verify("final"), 1)
        self.failures.clear()
        self.packages[self.later] = {"zip": "different package"}
        self.assertEqual(studio.verify("B", screen=self.later), 0)
        self.assertEqual(studio.verify("B"), 1)
        self.packages.clear()
        self.assertEqual(studio.verify("B", fresh=True, screen=self.later), 0)
        self.assertEqual(studio.verify("B"), 0)
        self.assertEqual(studio.verify("final"), 0)

    def test_input_changes_invalidate_only_dependent_evidence(self):
        self.product_b()
        self.assertEqual(studio.verify("final"), 0)
        self.snapshot["browserCandidate"] = "export-only change"
        self.assertEqual(self.state_of("A"), "Verified")
        self.assertEqual(self.state_of("B", MAIN_MENU), "Stale")
        self.assertEqual(self.state_for_cli()[0].final["status"], "Stale")
        self.snapshot["candidate"] = "shared runtime input change"
        self.assertEqual(self.state_of("play", MAIN_MENU), "Stale")
        self.assertEqual(self.state_of("A"), "Stale")
        self.assertEqual(self.state_of("B", MAIN_MENU), "Deferred")

    def test_selecting_another_zip_invalidates_existing_browser_acceptance(self):
        self.product_b()
        self.assertEqual(studio.verify("final"), 0)
        self.package = {"zip": "replacement package"}
        self.assertEqual(self.state_of("A"), "Verified")
        self.assertEqual(self.state_of("B", MAIN_MENU), "Stale")
        self.assertEqual(self.state_of("B"), "Stale")
        self.assertEqual(self.state_for_cli()[0].final["status"], "Stale")

    def test_damaged_receipt_and_interrupted_retry_preserve_historical_attempt(self):
        self.formal_editor(MAIN_MENU)
        self.assertEqual(studio.verify("play", screen=MAIN_MENU), 0)
        old = self.decisions.read("play", MAIN_MENU)
        old_path = self.decisions.attempt_path(old["attempt"])
        original = old_path.read_bytes()
        self.interrupt = True
        with self.assertRaises(KeyboardInterrupt):
            studio.verify("play", fresh=True, screen=MAIN_MENU)
        self.assertEqual(self.state_of("play", MAIN_MENU), "In Progress")
        self.assertEqual(old_path.read_bytes(), original)
        self.interrupt = False
        self.assertEqual(studio.verify("play", screen=MAIN_MENU), 0)
        latest = self.decisions.read("play", MAIN_MENU)
        (self.root / latest["result"]["evidence"][0]["path"]).write_text("corruption", encoding="utf8")
        self.assertEqual(self.state_of("play", MAIN_MENU), "Stale")
        self.decisions.attempt_path(latest["attempt"]).unlink()
        self.assertEqual(self.state_of("play", MAIN_MENU), "Stale")

    def test_unreviewed_or_unmapped_mandatory_obligation_blocks_aggregation(self):
        self.complete_embedded_play()
        self.registrations_by_scope["A", None].clear()
        self.assertEqual(studio.verify("A"), 1)
        self.assertEqual(studio.verify("final"), 1)
        self.assertEqual(self.state_of("B"), "Deferred")
        self.mappings["A/case/SHARED"]["delivery"]["embeddedGame"]["assertions"] = "old assertion"
        decision = self.state_for_cli()[0].get("A")
        self.assertIn("A/case/SHARED (embeddedGame)", decision["unreviewed"])

    def test_empty_scope_and_simulated_witness_cannot_pass(self):
        self.formal_editor(MAIN_MENU)
        self.disrupt = True
        self.assertEqual(studio.verify("play", screen=MAIN_MENU), 1)
        self.assertEqual(self.state_of("play", MAIN_MENU), "Failed")
        self.disrupt = False
        del self.rows[f"A/case/{MAIN_MENU}"]
        self.assertEqual(studio.verify("play", screen=MAIN_MENU), 1)
        self.assertEqual(self.state_of("play", MAIN_MENU), "Incomplete")

    def test_incompatible_authored_release_cannot_aggregate(self):
        self.complete_embedded_play()
        self.editor[self.later]["authored"]["restored"]["sha256"] = "unrelated authored revision"
        self.editor[self.later]["identity"] = "new editor receipt"
        self.assertEqual(studio.verify("play", screen=self.later), 0)
        self.assertEqual(studio.verify("A"), 1)
        self.assertEqual(self.state_of("B"), "Deferred")

    def test_invalid_scope_dependency_cycle_and_unknown_tests_do_not_launch(self):
        self.formal_editor(MAIN_MENU)
        with self.assertRaisesRegex(ValueError, "Unknown source screen"):
            studio.verify("play", screen="OTHER")
        with self.assertRaisesRegex(ValueError, "valid gate and scope"):
            studio.verify("final", screen=MAIN_MENU)
        with self.assertRaisesRegex(ValueError, "cycle"):
            dependency_order({MAIN_MENU: {"deliveryDependencies": [self.later]}, self.later: {}})
        with self.assertRaisesRegex(ValueError, "Invalid delivery dependencies"):
            dependency_order({MAIN_MENU: {}, self.later: {"deliveryDependencies": [MAIN_MENU, MAIN_MENU]}})
        self.missing_tests = ("unregistered-test.py",)
        self.assertEqual(studio.verify("play", screen=MAIN_MENU), 1)
        self.assertEqual(self.host_calls, [])

    def test_cli_keeps_gate_a_unscoped_and_requires_screen_for_play(self):
        script = Path(studio.__file__).resolve()
        for arguments, expected in ((["--gate", "A", "--screen", MAIN_MENU], "requires --embedded-play"),
                                    (["--embedded-play"], "requires --screen"),
                                    (["--gate", "final", "--screen", MAIN_MENU], "requires --embedded-play")):
            with self.subTest(arguments=arguments):
                result = subprocess.run([sys.executable, script, "verify", *arguments],
                                        capture_output=True, text=True, timeout=10, check=False)
                self.assertEqual(result.returncode, 2)
                self.assertIn(expected, result.stderr)

    def test_real_zip_bytes_must_match_reconciled_release_and_extraction(self):
        extracted = self.root / "out" / "independent"
        extracted.mkdir(parents=True)
        zipped = self.root / "studio.zip"
        release = {"authored": {"revision": 1}, "runtime": {"engine": "accepted"}}
        manifest = extracted / "manifest.json"
        manifest.write_text(json.dumps({"schema": 1, "release": release}), encoding="utf8")
        with zipfile.ZipFile(zipped, "w") as package_file:
            package_file.write(manifest, manifest.name)
        package = dict(zip=file_proof(self.root, zipped), extraction="out/independent",
                       manifest=file_proof(extracted, manifest),
                       extractedSha256=fingerprint({manifest.name: studio.digest(manifest)}))
        self.assertEqual(artifact_identity(self.root, package, release), package)
        self.assertIsNone(artifact_identity(self.root, package, {**release, "authored": {"revision": 2}}))
        (extracted.parent / "other.json").write_bytes(manifest.read_bytes())
        escaped = dict(package, manifest={"path": "../other.json", "sha256": None})
        self.assertIsNone(artifact_identity(self.root, escaped, release))
        (extracted / "unexpected.js").write_text("extra bytes", encoding="utf8")
        self.assertIsNone(artifact_identity(self.root, package, release))


if __name__ == "__main__":
    unittest.main()
