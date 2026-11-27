"""Check screen projections, outstanding obligations and focused editor planning."""
from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "tools"), str(ROOT / "scripts")]

import screen_inventory
import studio
import verify_editor_batch
from editor_areas import EDITOR_AREAS, SCREEN_AREA_GROUPS, screen_editor_areas
from screen_progress import read_defects, screen_record, test_metrics


class ScreenDevelopment(unittest.TestCase):
    def test_authoritative_screens_requirements_families_and_area_associations(self):
        rows = studio.discover((ROOT / "Prompt.md").read_text(encoding="utf-8-sig").splitlines())
        coverage = json.loads((ROOT / "docs/coverage.json").read_bytes())["requirements"]
        self.assertLessEqual(rows.keys(), coverage.keys())
        with patch.object(screen_inventory, "latest_editor_checks", return_value={}):
            report = screen_inventory.inventory()
        catalogue = json.loads((ROOT / "resources/catalogue/wasm-menus.json").read_bytes())
        expected = {screen["id"] for screen in catalogue["screens"]} | {"HUD"}
        self.assertLessEqual(expected, report["screens"].keys())
        self.assertEqual(len(report["families"]), 24)
        self.assertLessEqual(SCREEN_AREA_GROUPS.keys(), report["screens"].keys())
        self.assertLessEqual({area for names in SCREEN_AREA_GROUPS.values() for area in names}, EDITOR_AREAS.keys())
        for screen in report["screens"].values():
            self.assertTrue(screen["applicability"] != "Not Applicable" or screen["applicationReason"])
        defects = read_defects(ROOT, rows, EDITOR_AREAS)
        self.assertIn("MAIN-MENU-CAPTION-001", {defect["id"] for defect in defects})

    def test_main_menu_stock_caption_bindings_record_modes_domains_and_prepared_case(self):
        with patch.object(screen_inventory, "latest_editor_checks", return_value={}):
            report = screen_inventory.inventory("MENUPAGE_START_MENU")
        captions = [binding for binding in report["bindings"]
                    if binding["scope"] == "instance" and binding["field"] in screen_inventory.CAPTION_FIELDS]
        self.assertEqual(len(captions), 20)
        for binding in captions:
            contract = binding["contract"]
            self.assertEqual(contract["sourceKey"], screen_inventory.authoring.CAPTION_KEYS[binding["owner"]])
            self.assertEqual(binding["editorJourney"]["testCases"], ["editor/main-menu-text"])
            self.assertEqual(binding["editorJourney"]["outcome"], "Pending")
            if binding["field"] == "text.mode":
                self.assertEqual(set(contract["options"]), {"gxt", "literal", "formatted"})
            if binding["field"] == "text.formatted":
                self.assertEqual(contract["maxUtf8Bytes"], 4096)

    def test_main_menu_stock_inspector_bindings_keep_project_and_view_owners(self):
        screen = screen_inventory.inventory("MENUPAGE_START_MENU", accepted_editor={})
        fields = {"game.language", "behavior.kind", "inspection.appearanceState"}
        bindings = [binding for binding in screen["bindings"] if binding["field"] in fields]
        language, = [binding for binding in bindings if binding["field"] == "game.language"]
        self.assertEqual((language["owner"], language["scope"], language["access"]), ("game", "project", "edit"))
        self.assertEqual(set(language["contract"]["presentedOn"]), {owner["id"] for owner in screen["owners"]})
        kinds = [binding for binding in bindings if binding["field"] == "behavior.kind"]
        self.assertEqual(sorted(binding["contract"]["default"] for binding in kinds), ["Navigation"] * 3 + ["Unassigned"] * 2)
        self.assertTrue(all(binding["scope"] == "instance" and binding["access"] == "read" for binding in kinds))
        self.assertEqual({binding["requirement"] for binding in kinds}, {"A/case/PROP-UX-07"})
        views = [binding for binding in bindings if binding["field"] == "inspection.appearanceState"]
        self.assertEqual(len(views), 3)
        for binding in views:
            self.assertEqual((binding["state"], binding["scope"], binding["access"]), ("normal", "instance", "editor"))
            self.assertIsNone(binding["contract"]["transaction"])
            self.assertEqual(len(binding["editorJourney"]["optionsPending"]), 6)
        self.assertTrue(all(binding["editorVerification"] == "Pending" for binding in bindings))

    def test_screen_plan_only_dispatches_focused_areas_and_preserves_mode(self):
        main = screen_editor_areas("MENUPAGE_START_MENU")
        self.assertIn("main-menu-text", main)
        self.assertIn("persistence-recovery", main)
        self.assertNotIn("game-map", main)
        self.assertNotIn("document-insertion", main)
        for mode, acceptance in (("--feedback", False), ("--acceptance", True)):
            with self.subTest(mode=mode), patch.object(sys, "argv", ["verify_editor_batch.py", "--screen",
                    "MENUPAGE_MAP", "--plan", mode]), patch.object(studio, "verify_editor", return_value=0) as verify:
                self.assertEqual(verify_editor_batch.main(), 0)
                verify.assert_called_once_with("game-map", resume=True, plan=True, acceptance=acceptance,
                                               screen="MENUPAGE_MAP")

    def test_prepared_stale_simulated_and_invalidated_are_not_passes(self):
        tests = [dict(preparation="PREPARED", execution=outcome) for outcome in
                 ("PASS", "FAIL", "NOT RUN", "STALE", "SIMULATED", "INVALIDATED", "BLOCKED")]
        metrics = test_metrics(tests)
        self.assertEqual(metrics["preparation"]["count"], 7)
        self.assertEqual(metrics["execution"]["count"], 2)
        self.assertEqual(metrics["passRate"]["percent"], 50)
        self.assertEqual(metrics["mandatorySuccess"]["total"], 7)
        self.assertEqual(metrics["mandatorySuccess"]["count"], 1)

    def test_incomplete_owner_prevents_formal_screen_status_and_duplicate_ids_fail(self):
        identity = "MENUPAGE_MAP"
        areas = {"game-map": ("tests/e2e/game-map.mjs", ("field/a",))}
        test_receipt = {"candidate": "exact", "evidence": "proof.json", "sha256": "proof"}
        snapshot = dict(root=ROOT, candidate="exact", rows={"A/field/a": {}},
                        exact={"game-map": test_receipt}, outcomes={"game-map": "PASS"}, latest={}, pendingRequirements=set())
        binding = dict(owner=identity, field="a", state="normal", scope="instance",
                       editorImplementation="Implemented", editorVerification="Passed", validatedDevelopmentEvidence=True,
                       editorJourney=dict(verified=["control"], pending=["reopen"],
                                          receipts=[dict(path="proof.json", candidate="exact", sha256="proof")]))
        screen = dict(id=identity, name="Map", inventoryComplete=True, bindings=[binding], owners=[dict(id=identity)])
        self.assertEqual(screen_record(screen, areas, snapshot, [])["editorVerification"], "PARTIALLY VERIFIED")
        binding["editorJourney"]["pending"] = []
        self.assertEqual(screen_record(screen, areas, snapshot, [])["editorVerification"], "EDITOR VERIFIED")
        snapshot["exact"] = {}
        self.assertEqual(screen_record(screen, areas, snapshot, [])["editorVerification"], "PARTIALLY VERIFIED")
        screen["bindings"].append(binding)
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            screen_record(screen, areas, snapshot, [])

    def test_open_defects_follow_scoped_formal_proof_in_status_and_reconciliation(self):
        identity = "MENUPAGE_MAP"
        scoped_area = "game-map"
        other_area = "main-menu-source"
        areas = {scoped_area: ("map.mjs", ()), other_area: ("main.mjs", ())}
        receipt = {"candidate": "exact", "evidence": "proof.json", "sha256": "proof"}
        snapshot = dict(root=ROOT, rows={}, exact={scoped_area: receipt, other_area: receipt},
                        outcomes={scoped_area: "PASS", other_area: "PASS"}, latest={},
                        pendingRequirements=set(), requirements={})
        screen = dict(id=identity, name="Map", applicability="Applicable", inventoryComplete=True)
        defect = dict(id="TEST-DEFECT", screen=identity, regressionArea=scoped_area,
                      implementation="COMPLETE", verification="PARTIALLY VERIFIED")
        projection = dict(screens={identity: screen}, surfaces={})
        with patch.object(studio, "EDITOR_AREAS", areas), \
                patch.object(screen_inventory, "inventory", return_value=projection), \
                patch("screen_progress.read_defects", return_value=[defect]):
            status = screen_record(screen, areas, snapshot, [defect], detailed=True)
            self.assertEqual(status["defects"], [])
            self.assertEqual(studio.editor_completion_blockers({}, snapshot["exact"], {"requirements": {}}), [])

            for open_area in (scoped_area, other_area):
                defect.update(regressionArea=open_area, verification="VERIFIED")
                snapshot["exact"].pop(scoped_area, None)
                status = screen_record(screen, areas, snapshot, [defect], detailed=True)
                self.assertEqual(status["defects"], [defect["id"]])
                self.assertEqual(status["defectDetails"][0]["verification"], "PARTIALLY VERIFIED")
                self.assertEqual(studio.editor_completion_blockers({}, snapshot["exact"], {"requirements": {}}),
                                 [f"defect/{defect['id']}"])

    def test_read_only_plan_reports_areas_even_before_build(self):
        with patch.object(studio, "current", return_value=False), \
                patch.object(studio, "latest_editor_report", return_value={}), \
                patch.object(studio, "latest_editor_feedback_report", return_value={}), \
                patch.object(studio, "editor_dependencies", side_effect=AssertionError("Host unnecessary")), \
                redirect_stdout(io.StringIO()) as output:
            self.assertEqual(studio.verify_editor("game-map", resume=True, plan=True), 0)
        self.assertIn("Scheduled ['game-map']", output.getvalue())
        self.assertIn("Build the current renderer before running", output.getvalue())


if __name__ == "__main__":
    unittest.main()
