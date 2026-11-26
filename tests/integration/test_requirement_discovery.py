from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import studio
from inspector_presentation import audit
from control_contracts import command_contracts


class RequirementDiscovery(unittest.TestCase):
    def test_native_and_authoring_commands_have_control_contracts(self):
        command_contracts()

    def test_inspector_decisions_match_fields_states_families_and_registered_controls(self):
        rows = studio.discover((studio.ROOT / "Prompt.md").read_text(encoding="utf-8-sig").splitlines())
        report = audit(rows)
        print("Inspector presentation registry", report)

    def test_container_keeps_both_original_family_obligations_in_every_catalogue(self):
        lines = (studio.ROOT / "Prompt.md").read_text(encoding="utf-8-sig").splitlines()
        rows = studio.discover(lines)
        for gate in ("A", "B"):
            families = {key: row for key, row in rows.items() if key.startswith(f"{gate}/family/")}
            self.assertEqual(len(families), 24)
            for original in ("panel", "container-group-presets"):
                references = families[f"{gate}/family/{original}"]["source"]
                self.assertEqual(len(references), 4)
                self.assertTrue(all(lines[line - 1].startswith("| Container") for line in references))

    def test_delivery_table_can_move_below_the_first_hundred_lines(self):
        spec = (studio.ROOT / "Prompt.md").read_text(encoding="utf-8-sig").splitlines()
        rows = studio.discover(spec)
        moved = studio.discover(["intro"] * 111 + spec)
        self.assertEqual(rows.keys(), moved.keys())
        phases = [r for k, r in moved.items() if "/phase/" in k]
        self.assertEqual(len(phases), 12)
        self.assertEqual([r["gate"] for r in phases], ["A"] * 11 + ["B"])
        for key, row in rows.items():
            self.assertEqual(moved[key]["source"], [n + 111 for n in row["source"]])

    def test_changed_live_only_case_requires_review(self):
        lines = (studio.ROOT / "Prompt.md").read_text(encoding="utf-8-sig").splitlines()
        original = studio.discover(lines)
        line = original["A/case/HOST-03"]["source"][0] - 1
        lines[line] += " Also verify a stopped editor assertion."
        changed = studio.discover(lines)
        self.assertTrue(changed["A/case/HOST-03"]["stageReviewRequired"])
        self.assertIn("editor", changed["A/case/HOST-03"]["targets"])
        self.assertNotIn("editor", changed["A/case/HOST-04"]["targets"])

    def test_original_export_ids_keep_an_executable_gate_b_obligation(self):
        rows = studio.discover((studio.ROOT / "Prompt.md").read_text(encoding="utf-8-sig").splitlines())
        for key in ("A/case/LOAD-UX-12", "A/case/MENU-09", "A/case/FONT-08",
                    "A/regression/open-full-export-with-source-game-unavailable"):
            self.assertEqual(rows[key]["gate"], "B")
            self.assertEqual(rows[key]["targets"], ("webZip",))
        self.assertIn("editor", rows["A/case/HOST-05"]["targets"])
        self.assertEqual(rows["B/case/HOST-08"]["targets"], ("webZip",))
        self.assertIn("embeddedGame", rows["A/case/HOST-03"]["targets"])


if __name__ == "__main__":
    unittest.main()
