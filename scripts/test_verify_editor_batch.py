"""Impact boundaries use repository files and the actual fingerprint functions."""
import tempfile
import json
import io
import shutil
import sys
import unittest
from contextlib import ExitStack, nullcontext, redirect_stdout
from pathlib import Path
from unittest.mock import patch

import verify_editor_batch as workflow
import candidate
import editor_evidence
import screen_inventory
from development_evidence import BASELINE, evidence_path


class DependencyTests(unittest.TestCase):
    def test_empty_evidence_inventory_and_status_work_before_and_after_renderer_build(self):
        with tempfile.TemporaryDirectory() as location, ExitStack() as stack:
            root = Path(location)
            state = root / "docs/local-state"
            state.mkdir(parents=True)
            for name in ("Prompt.md", "docs/coverage.json"):
                shutil.copyfile(workflow.studio.ROOT / name, root / name)
            for module in (workflow.studio, screen_inventory):
                stack.enter_context(patch.object(module, "ROOT", root))
                stack.enter_context(patch.object(module, "STATE", state))
                stack.enter_context(patch.object(module, "editor_dependencies",
                                                 side_effect=AssertionError("No receipt requires a host")))
            stack.enter_context(patch.object(workflow.studio, "verification_identity", return_value="candidate"))
            for built in (False, True):
                if built:
                    (state / "studio-build.json").write_text('{"renderer":{}}', encoding="utf8")
                with self.subTest(built=built), patch.object(screen_inventory, "current", return_value=built):
                    inventory = screen_inventory.inventory(screen_inventory.MAIN_MENU)
                    self.assertGreater(inventory["counts"]["bindings"], 0)
                    self.assertEqual(inventory["counts"]["observedWithValidEvidence"], 0)
                    self.assertEqual(inventory["readoutEvidence"], {"current": False, "receipts": []})
                    self.assertFalse(inventory["numericEvidence"]["currentStudioBuild"])
                output = io.StringIO()
                with patch.object(workflow.studio, "current", return_value=built), redirect_stdout(output):
                    workflow.studio.editor_status("A/section/start-menu")
                self.assertEqual(json.loads(output.getvalue())["editorVerification"], "Unverified")

    def test_identity_readouts_cite_each_observing_area_and_its_original_candidate(self):
        with tempfile.TemporaryDirectory() as location, ExitStack() as stack:
            root = Path(location)
            state = root / "docs/local-state"
            state.mkdir(parents=True)
            for name in ("Prompt.md", "docs/coverage.json"):
                shutil.copyfile(workflow.studio.ROOT / name, root / name)
            (state / "studio-build.json").write_text('{"renderer":{}}', encoding="utf8")
            main = screen_inventory.MAIN_MENU
            accepted = {}
            expected = []
            for area, candidate_id, owner in (("main-menu-source", "first", main),
                                             ("main-menu-screen-journey", "second", main + "/entry/1")):
                path = area + ".json"
                observation = {"checks": [{"id": "main-menu-owners", "owners": [{"id": owner}]}]}
                (root / path).write_text(json.dumps(observation), encoding="utf8")
                sha = workflow.studio.digest(root / path)
                accepted[area] = {"candidate": candidate_id, "evidence": path, "sha256": sha}
                expected.append({"candidate": candidate_id, "path": path, "sha256": sha, "current": True, "owners": [owner]})
            for key, value in (("ROOT", root), ("STATE", state), ("current", lambda *_: True),
                               ("latest_editor_checks", lambda **_: accepted), ("editor_dependencies", lambda: {}),
                               ("accepted_editor_checks", lambda *_: accepted)):
                stack.enter_context(patch.object(screen_inventory, key, value))
            report = screen_inventory.inventory(screen_inventory.MAIN_MENU)
            self.assertEqual(report["readoutEvidence"], {"current": True, "receipts": expected})
            proven = {row["owner"] for row in report["bindings"] if row["field"] == "core.id" and row["readoutProven"]}
            self.assertEqual(proven, {main, main + "/entry/1"})

    def test_owner_metadata_uses_only_matching_native_observations(self):
        with tempfile.TemporaryDirectory() as location, ExitStack() as stack:
            root = Path(location)
            state = root / "docs/local-state"
            state.mkdir(parents=True)
            for name in ("Prompt.md", "docs/coverage.json"):
                shutil.copyfile(workflow.studio.ROOT / name, root / name)
            (state / "studio-build.json").write_text('{"renderer":{}}', encoding="utf8")
            main = screen_inventory.MAIN_MENU
            entry = main + "/entry/0"
            created = main + "/instance/example"
            engine = root / "out/test-runs/embedded-engine"
            engine.mkdir(parents=True)
            (engine / "observations.json").write_text(json.dumps({
                "outcome": "Passed", "checks": [{"id": "embedded-logo"}],
            }), encoding="utf8")
            accepted = {}
            for area, field, event, candidate_id in (
                ("main-menu-editor-names", "core.name", "owner-name-recovery", "name-build"),
                ("main-menu-editor-locks", "editor.lock", "owner-lock-recovery", "lock-build"),
                ("main-menu-editor-visibility", "editor.visible", "owner-visibility-recovery", "visibility-build"),
                ("main-menu-inherited-locks", "editor.lock", "inherited-lock", "ancestor-build"),
            ):
                check = dict(id=event, field=field, state="normal", scope="editor", verified=["reconnect"])
                proof = root / (area + ".json")
                proof.write_text(json.dumps({"checks": [dict(check, owner=entry),
                    dict(check, owner=created, preset="text"), dict(check, owner=main, scope="instance")]}), encoding="utf8")
                accepted[area] = dict(candidate=candidate_id, evidence=proof.name, sha256=workflow.studio.digest(proof))
            for key, value in (("ROOT", root), ("STATE", state), ("current", lambda *_: True),
                               ("latest_editor_checks", lambda **_: accepted), ("editor_dependencies", lambda: {}),
                               ("accepted_editor_checks", lambda *_: accepted)):
                stack.enter_context(patch.object(screen_inventory, key, value))
            report = screen_inventory.inventory(screen_inventory.MAIN_MENU)
            by_owner = {(row["field"], row["owner"]): row for row in report["bindings"] if row["scope"] == "editor"}
            logo_x = next(row for row in report["bindings"] if row["owner"] == main + "/image/vc_logo"
                         and row["scope"] == "instance" and row["field"] == "layout.x")
            self.assertEqual(logo_x["observedEdit"], "embedded-logo")
            self.assertEqual(logo_x["runtimeVerification"], "Pending")
            name = by_owner["core.name", entry]
            self.assertEqual((name["contract"]["default"], name["editorVerification"]), ("Start Game", "Passed"))
            self.assertEqual(name["editorJourney"]["receipts"][0]["candidate"], "name-build")
            lock = by_owner["editor.lock", entry]
            self.assertEqual(lock["editorVerification"], "Partial")
            self.assertEqual([r["candidate"] for r in lock["editorJourney"]["receipts"]], ["lock-build", "ancestor-build"])
            eye = by_owner["editor.visible", entry]
            self.assertEqual(eye["editorVerification"], "Partial")
            self.assertEqual(eye["editorJourney"]["receipts"][0]["candidate"], "visibility-build")
            self.assertEqual(by_owner["core.name", main]["editorVerification"], "Pending")
            observed = report["editorMetadataEvidence"]["createdOwners"]
            self.assertEqual({(row["owner"], row["receipt"]["candidate"]) for row in observed},
                             {(created, "name-build"), (created, "lock-build"), (created, "visibility-build")})

    def test_status_does_not_count_feedback_as_formal_candidate_acceptance(self):
        with tempfile.TemporaryDirectory() as location:
            root = Path(location)
            state = root / "docs/local-state"
            state.mkdir(parents=True)
            (root / "Prompt.md").write_text("# Status test\n", encoding="utf8")
            (root / "docs/coverage.json").write_text('{"requirements":{}}', encoding="utf8")
            receipt = {"outcome": "Passed", "baseline": BASELINE, "attempt": 1,
                       "candidate": "candidate", "specification": "spec",
                       "dependencies": "dep", "script": "check.mjs"}
            workflow.studio.save(evidence_path(state, "editor-acceptance.json"),
                                 {"baseline": BASELINE, "focusedChecks": {}})
            workflow.studio.save(evidence_path(state, "editor-feedback.json"),
                                 {"baseline": BASELINE, "focusedChecks": {"area": receipt}})

            output = io.StringIO()
            with ExitStack() as stack:
                for target, name, value in (
                    (workflow.studio, "ROOT", root), (workflow.studio, "STATE", state),
                    (workflow.studio, "EDITOR_AREAS", {"area": ("check.mjs", ())}),
                    (workflow.studio, "discover", lambda *_: {}),
                    (workflow.studio, "digest", lambda *_: "spec"),
                    (workflow.studio, "editor_dependencies", lambda: {"area": "dep"}),
                    (workflow.studio, "current", lambda *_: True),
                    (workflow.studio, "verification_identity", lambda: "candidate"),
                    (workflow.studio, "retained", lambda *args: True),
                ):
                    stack.enter_context(patch.object(target, name, value))
                with redirect_stdout(output):
                    workflow.studio.editor_status()

            status = json.loads(output.getvalue())
            self.assertEqual(status["reusableAreas"], 1)
            self.assertEqual(status["exactAreas"], 0)

    def test_screen_scoped_areas_have_neutral_aliases_and_keep_receipt_keys(self):
        self.assertEqual(workflow.studio.resolve_editor_area("appearance", workflow.studio.EDITOR_AREAS),
                         "main-menu-appearance")
        self.assertEqual(workflow.studio.resolve_editor_area("main-menu-appearance", workflow.studio.EDITOR_AREAS),
                         "main-menu-appearance")

    def test_runner_uses_generic_area_selector_for_registered_tests(self):
        with patch.object(workflow.studio, "EDITOR_AREAS", {"main-menu-feature-area": ("check.mjs", ())}):
            for flag, acceptance in (("--feedback", False), ("--acceptance", True)):
                with patch.object(sys, "argv", ["verify_editor_batch.py", "--areas", "feature-area", "--plan", flag]), \
                        patch.object(workflow.studio, "verify_editor", return_value=0) as verify:
                    self.assertEqual(workflow.main(), 0)
                    verify.assert_called_once_with("main-menu-feature-area", resume=True, plan=True, acceptance=acceptance)

    def test_cli_feedback_and_acceptance_modes_dispatch_correctly(self):
        with patch.object(workflow.studio, "desktop_owner", return_value=nullcontext()), \
                patch.object(workflow.studio, "verify_editor", return_value=0) as verify:
            with patch("sys.argv", ["verify_editor_batch.py", "--areas", "game-language", "--feedback"]):
                self.assertEqual(workflow.main(), 0)
            verify.assert_called_with("game-language", resume=True, acceptance=False)

            with patch("sys.argv", ["verify_editor_batch.py", "--areas", "game-language", "--acceptance"]):
                self.assertEqual(workflow.main(), 0)
            verify.assert_called_with("game-language", resume=True, acceptance=True)

    def test_feedback_checks_include_formal_and_feedback_stores_without_writing_formal(self):
        with tempfile.TemporaryDirectory() as location, patch.object(workflow.studio, "STATE", Path(location)):
            state = Path(location)
            formal = {"formal-area": {"candidate": "exact-candidate"}}
            feedback = {"feedback-area": {"candidate": "working-candidate"}}
            formal_path = evidence_path(state, "editor-acceptance.json")
            workflow.studio.save(formal_path, {"baseline": BASELINE, "focusedChecks": formal})
            workflow.studio.save(evidence_path(state, "editor-feedback.json"),
                                 {"baseline": BASELINE, "focusedChecks": feedback})

            self.assertEqual(workflow.studio.latest_editor_checks(False), formal)
            self.assertEqual(workflow.studio.latest_editor_checks(True), {**formal, **feedback})
            self.assertEqual(json.loads(formal_path.read_text())["focusedChecks"], formal)

    def test_plan_samples_host_only_for_eligible_selected_receipts(self):
        studio = workflow.studio
        areas = {"first": ("first.mjs", ()), "second": ("second.mjs", ())}
        base = dict(outcome="Passed", baseline=BASELINE, verificationMode="acceptance", attempt=1,
                    specification="spec", candidate="current", dependencies="inputs")
        first = dict(base, script="first.mjs")
        second = dict(base, script="second.mjs")
        with ExitStack() as stack:
            stack.enter_context(patch.object(studio, "EDITOR_AREAS", areas))
            stack.enter_context(patch.object(studio, "current", return_value=True))
            stack.enter_context(patch.object(studio, "verification_identity", return_value="current"))
            stack.enter_context(patch.object(studio, "digest", return_value="spec"))
            latest = {"first": first, "second": second}
            stack.enter_context(patch.object(studio, "latest_editor_report", return_value={"focusedChecks": latest}))
            stack.enter_context(patch.object(studio, "latest_editor_feedback_report", return_value={}))
            sample = stack.enter_context(patch.object(studio, "editor_dependencies", return_value={"second": "inputs"}))
            retained = stack.enter_context(patch.object(studio, "retained", return_value=True))
            for override in ({"outcome": "Failed"}, {"outcome": "Invalidated"}, {"outcome": "Running"},
                             {"dependencies": None}, {"specification": "old"}, {"script": "old.mjs"},
                             {"candidate": "old"}):
                latest["first"] = {**first, **override}
                with self.subTest(override=override), redirect_stdout(io.StringIO()) as output:
                    self.assertEqual(studio.verify_editor("first", plan=True, resume=True, acceptance=True), 0)
                    self.assertIn("Scheduled ['first']", output.getvalue())
                    sample.assert_not_called()
                    retained.assert_not_called()
            latest["first"] = {**first, "outcome": "Failed"}
            with redirect_stdout(io.StringIO()) as output:
                self.assertEqual(studio.verify_editor(*areas, plan=True, resume=True, acceptance=True), 0)
                self.assertIn("Scheduled ['first']", output.getvalue())
                sample.assert_called_once()
                retained.assert_called_once_with(studio.ROOT, "second", second)
            retained.return_value = False
            with redirect_stdout(io.StringIO()) as output:
                self.assertEqual(studio.verify_editor(*areas, plan=True, resume=True, acceptance=True), 0)
                self.assertIn("Scheduled ['first', 'second']", output.getvalue())
            retained.return_value = True
            latest["second"] = {**second, "candidate": "previous"}
            with redirect_stdout(io.StringIO()) as output:
                self.assertEqual(studio.verify_editor("second", plan=True, resume=True), 0)
                self.assertIn("Scheduled []", output.getvalue())
                retained.assert_called_with(studio.ROOT, "second", latest["second"])

    def test_failed_feedback_can_be_fixed_and_rerun_before_formal_acceptance(self):
        with tempfile.TemporaryDirectory() as location:
            root = Path(location)
            state = root / "docs/local-state"
            state.mkdir(parents=True)
            (root / "Prompt.md").write_text("# Isolated test\n", encoding="utf8")
            (root / "docs/coverage.json").write_text('{"requirements":{}}', encoding="utf8")
            (state / "studio-build.json").write_text('{"compiled":"fixture"}', encoding="utf8")
            formal_path = evidence_path(state, "editor-acceptance.json")
            workflow.studio.save(formal_path, {"baseline": BASELINE, "focusedChecks": {"sentinel": {"outcome": "Preserve"}}})
            formal_original = formal_path.read_bytes()
            run_state = {"outcome": "Failed", "candidate": "buggy-candidate"}

            def run_area(command, cwd):
                Path(command[-1]).write_text(json.dumps({
                    "outcome": run_state["outcome"], "gameplaySessionsStarted": 0}), encoding="utf8")
                return 0

            with ExitStack() as stack:
                for target, name, value in (
                    (workflow.studio, "ROOT", root),
                    (workflow.studio, "STATE", state),
                    (workflow.studio, "EDITOR_AREAS", {"area": ("tests/e2e/area.mjs", ())}),
                    (workflow.studio, "current", lambda *_: True),
                    (workflow.studio, "verification_identity", lambda: run_state["candidate"]),
                    (workflow.studio, "editor_dependencies", lambda: {"area": run_state["candidate"]}),
                    (workflow.studio, "editor_completion_blockers", lambda *_: []),
                    (workflow.studio, "player_state", lambda: {"player": "stable"}),
                    (workflow.studio, "retained", lambda root, name, receipt: receipt.get("outcome") == "Passed"),
                    (workflow.studio.subprocess, "call", run_area),
                ):
                    stack.enter_context(patch.object(target, name, value))

                self.assertEqual(workflow.studio.verify_editor("area", resume=True), 1)
                feedback = json.loads(evidence_path(state, "editor-feedback.json").read_bytes())
                self.assertEqual(formal_path.read_bytes(), formal_original)
                self.assertEqual(feedback["scope"], "focused-feedback")
                self.assertEqual(feedback["editorAcceptance"], "Not evaluated")
                self.assertEqual(feedback["focusedChecks"]["area"]["outcome"], "Failed")
                receipt = feedback["focusedChecks"]["area"]
                self.assertAlmostEqual(receipt["journeySeconds"] + receipt["evidenceSeconds"], receipt["seconds"],
                                       delta=0.0011)

                run_state.update(outcome="Passed", candidate="fixed-candidate")
                self.assertEqual(workflow.studio.verify_editor("area", resume=True), 0)
                feedback = json.loads(evidence_path(state, "editor-feedback.json").read_bytes())
                self.assertEqual(feedback["focusedChecks"]["area"]["candidate"], "fixed-candidate")
                self.assertEqual(feedback["focusedChecks"]["area"]["outcome"], "Passed")
                self.assertEqual(formal_path.read_bytes(), formal_original)

                self.assertEqual(workflow.studio.verify_editor("area", resume=True, acceptance=True), 0)
                formal = json.loads(formal_path.read_text(encoding="utf8"))
                self.assertEqual(formal["scope"], "area")
                self.assertEqual(formal["focusedChecks"]["area"]["outcome"], "Passed")

    def test_leased_journey_depends_on_qa_journal_and_both_share_host(self):
        with tempfile.TemporaryDirectory() as location:
            root = Path(location)
            qa = root / "out/qa-installation/.vice-city-studio/installation.json"
            retail = root / "game-data/.vice-city-studio/installation.json"
            for path in (qa, retail):
                path.parent.mkdir(parents=True)
                path.write_text("original")
            names = ("shared-image-design", "unreviewed-check")
            areas = {name: (f"tests/e2e/{name}.mjs", ("field/a",)) for name in names}
            for script, _ in areas.values():
                path = root / script
                path.parent.mkdir(parents=True, exist_ok=True)
                path.touch()
            with patch.object(editor_evidence, "ROOT", root), patch.object(candidate, "ROOT", root):
                def keys(host="Windows"):
                    return editor_evidence.area_identities(areas, editor_evidence.journal_environments(host))
                original = keys()
                retail.write_text("concurrent retail authoring")
                changed = keys()
                self.assertEqual(original[names[0]], changed[names[0]])
                self.assertNotEqual(original[names[1]], changed[names[1]])
                qa.write_text("changed QA input")
                for name in names:
                    self.assertNotEqual(changed[name], keys()[name])
                    self.assertNotEqual(keys()[name], keys("changed host")[name])

    def test_stopped_area_inputs_and_unknown_helpers(self):
        with tempfile.TemporaryDirectory() as location:
            root = Path(location)
            def write(name, value):
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(value, encoding="utf8")

            first = "tests/e2e/first.mjs"
            second = "tests/e2e/second.mjs"
            areas = {"first": (first, ("field/a",)), "second": (second, ("field/b",))}
            write(first, "import './shared.mjs'")
            write(second, "import './shared.mjs'")
            with patch.object(editor_evidence, "ROOT", root), patch.object(candidate, "ROOT", root):
                def keys(environment="host"):
                    return editor_evidence.area_identities(areas, {"full": environment, "lease": environment})
                before = keys()
                write("src/studio/runtime-host/guest/boot.ts", "// gameplay feature")
                self.assertEqual(before, keys())
                write("tests/e2e/embedded-engine.mjs", "// product-only test")
                self.assertEqual(before, keys())
                write(first, "import './shared.mjs'\n// changed assertion")
                changed = keys()
                self.assertNotEqual(before["first"], changed["first"])
                self.assertEqual(before["second"], changed["second"])
                write("tests/e2e/shared.mjs", "// changed fixture")
                shared = keys()
                for name in areas:
                    self.assertNotEqual(shared[name], changed[name])
                    self.assertNotEqual(shared[name], keys("different host")[name])
                write(second, "import './first.mjs'")
                linked = keys()
                write(first, "// changed imported check")
                self.assertNotEqual(linked["second"], keys()["second"])
                write("src/studio/renderer/design-canvas.tsx", "// shared renderer")
                self.assertTrue(all(keys()[name] != shared[name] for name in areas))


if __name__ == "__main__":
    unittest.main()
