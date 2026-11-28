"""Exercise disk revision conflicts and interrupted authoring records in a disposable fixture."""
import hashlib
import json
import math
import os
import shutil
import struct
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"src/services"))
from authoring import (AUTOMATIC, CONTENT, ELEMENT_BOUNDS, EXPLICIT, FIXED,
                       FRAME_AXES, FRAME_OWNERS, FRAME_UVS, HIGHLIGHT_OWNER,
                       HEIGHT, HIT_AREA, MENU_SCREENS, INSET_BOTTOM, INSET_HIT, INSET_LEFT, INSET_RIGHT,
                       INSET_TOP, MAIN, PAD_BOTTOM, PAD_LEFT, PAD_RIGHT, PAD_TOP, PADDING,
                       PLACEMENT, ROW_IDS, SIZING, SOURCE_HIT, SOURCE_LAYOUT, WIDTH, X, Y,
                       apply, geometry, hierarchy_projection, open_record, source_originals, state_for_ui, transaction, verify_record)
from upgrade_saved_project import upgrade_records
from gxt import authored_main


class AuthoringTransactions(unittest.TestCase):
    def journal_fixture(self, identity):
        root = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        folder = root / ".vice-city-studio"
        folder.mkdir()
        (root / "TEXT").mkdir()
        (root / "TEXT" / "american.gxt").write_bytes(authored_main({"FEP_STG": "Start Game", "FEP_OPT": "Options"}))
        revision = 0

        def edit(command, **fields):
            nonlocal revision
            if "elements" in fields:
                fields["expectedRevision"] = revision
            result = apply(root, dict(identity=identity, revision=revision, command=command, **fields))
            revision = result["revision"]
            return result

        return folder, edit

    def test_direct_stock_row_moves_preserve_automatic_successors(self):
        folder, edit = self.journal_fixture("isolated-row-positions")
        start, options, quit_row = ROW_IDS

        def positions(state):
            return [geometry(row, state["overrides"], state["originals"])[1:] for row in ROW_IDS]

        edited = edit("set", element=start, field=X, value=345)
        self.assertEqual(positions(edited), [(345, 170), (345, 199), (345, 228)])
        moved = edit("move", element=start, position={"x": 360, "y": 195}, preserveRowFlow=True)
        self.assertEqual(positions(moved), [(360, 195), (345, 199), (345, 228)])
        self.assertEqual(moved["history"][-1]["owners"], [start])
        self.assertEqual(positions(edit("undo")), positions(edited))
        self.assertEqual(positions(edit("redo")), positions(moved))

        moved_again = edit("move", element=start, position={"x": 380, "y": 210}, preserveRowFlow=True)
        self.assertEqual(positions(moved_again), [(380, 210), (345, 199), (345, 228)])
        both_explicit = edit("move", element=options, position={"x": 345, "y": 300}, preserveRowFlow=True)
        self.assertEqual(positions(both_explicit), [(380, 210), (345, 300), (345, 228)])
        self.assertNotIn(quit_row, both_explicit["overrides"])
        numeric = edit("set", element=start, field=X, value=350)
        self.assertEqual(positions(numeric), [(350, 210), (345, 300), (350, 228)])
        spacing = edit("set", element=MAIN, field="menu.lineHeight", value=35)
        self.assertEqual(positions(spacing), [(350, 210), (345, 300), (350, 240)])
        self.assertEqual(positions(open_record(folder, "isolated-row-positions")), positions(spacing))
        reset = edit("reset", element=options, field=PLACEMENT)
        self.assertEqual(positions(reset), [(350, 210), (350, 205), (350, 240)])
        moves = {start: {"position": {"x": 360, "y": 230}}, options: {"position": {"x": 360, "y": 225}}}
        pair = edit("move", elements=[start, options], moves=moves, preserveRowFlow=True)
        self.assertEqual(positions(pair), [(360, 230), (360, 225), (350, 240)])
        self.assertEqual(pair["history"][-1]["owners"], [start, options])
        self.assertNotIn(quit_row, pair["overrides"])
        noop = edit("move", element=start, position=moves[start]["position"], preserveRowFlow=True)
        self.assertEqual(noop["revision"], pair["revision"])

    def test_named_checkpoint_retains_branch_and_editor_only_rollback(self):
        folder, edit = self.journal_fixture("checkpoints")
        owner = ROW_IDS[0]
        edit("rename", element=owner, value="First")
        point = edit("checkpoint-create", name="Original label")
        self.assertEqual(point["runtimeRevision"], 0)
        self.assertEqual(point["checkpoints"][0]["changes"], [])
        with self.assertRaises(ValueError):
            edit("checkpoint-create", name="original label")
        edit("undo")
        changed = edit("rename", element=owner, value="Second")
        delta, = changed["checkpoints"][0]["changes"]
        self.assertEqual((delta["owner"], delta["scope"]), (owner, "editor"))
        self.assertEqual(delta["fields"][0]["checkpoint"], "First")
        with self.assertRaises(ValueError):
            edit("checkpoint-rollback", name="Original label", expectedRevision=point["revision"])
        restored = edit("checkpoint-rollback", name="Original label")
        self.assertEqual(restored["editor"][owner]["core.name"], "First")
        self.assertEqual(restored["runtimeRevision"], 0)
        edit("checkpoint-remove", name="Original label")
        self.assertEqual(edit("undo")["editor"][owner]["core.name"], "Second")
        self.assertEqual(edit("redo")["editor"][owner]["core.name"], "First")
        saved = open_record(folder, "checkpoints")
        self.assertEqual(saved["history"][-1]["command"], "checkpoint-rollback")
        self.assertEqual(len(saved["design-snapshots"]), 2)

    def test_source_navigation_targets_remain_scoped_to_the_declaring_page(self):
        folder, edit = self.journal_fixture("screen-bindings")
        screen = "MENUPAGE_OPTIONS"
        entry = next(row for page in MENU_SCREENS if page["id"] == screen
                     for row in page["entries"] if row["action"] == "MENUACTION_CHANGEMENU")
        owner = entry["id"]
        cleared = edit("behavior", element=owner, target=None)
        self.assertEqual(cleared["bindings"][owner], {"behavior.action":None})
        with self.assertRaisesRegex(ValueError, "supported by this source screen"):
            edit("behavior", element=owner, target="MENUPAGE_EXIT")
        state = edit("behavior", element=owner, action="MENUACTION_LEGENDS")
        self.assertNotIn(owner, state["focusOrder"])
        self.assertEqual(open_record(folder, "screen-bindings")["overrides"][owner]["behavior.action"], "MENUACTION_LEGENDS")
        restored = edit("reset", element=owner, field="behavior.action")
        self.assertNotIn(owner, restored["bindings"])
        self.assertEqual(edit("undo")["bindings"][owner], state["bindings"][owner])

    def test_compiled_screen_origin_spacing_and_explicit_slot_survive_reopen(self):
        folder, edit = self.journal_fixture("standard-layout")
        screen = "MENUPAGE_GRAPHICS_SETTINGS"
        row = screen + "/entry/9"
        edit("set", element=screen, field="menu.startY", value=200)
        result = edit("set", element=screen, field="menu.lineHeight", value=31)
        self.assertEqual(geometry(row, result["overrides"], result["originals"]), (AUTOMATIC, 40, 479))
        edit("set", element=row, field=PLACEMENT, value=EXPLICIT)
        edit("reset", element=screen, field="menu.lineHeight")
        state = open_record(folder, "standard-layout")
        self.assertEqual(geometry(row, state["overrides"], state["originals"]), (EXPLICIT, 40, 479))
        before = (folder / "installation.json").read_bytes()
        with self.assertRaisesRegex(ValueError, "automatic row Y"):
            edit("set", element=screen, field="menu.startY", value=65535)
        self.assertEqual((folder / "installation.json").read_bytes(), before)
        slots = "MENUPAGE_CHOOSE_LOAD_SLOT"
        result = edit("set", element=slots, field="menu.lineHeight", value=32)
        self.assertEqual(geometry(slots+"/entry/7", result["overrides"], result["originals"]), (AUTOMATIC, 40, 314))
        with self.assertRaises(ValueError):
            edit("set", element=slots, field="menu.borderPolicy", value=0)
        edit("undo")
        self.assertNotIn(slots, open_record(folder, "standard-layout")["overrides"])

    def test_briefs_layout_reset_checkpoint_and_reopen(self):
        folder, edit = self.journal_fixture("briefs")
        owner = "MENUPAGE_BRIEFS/previous-messages"
        def change(field, value):
            return edit("set", element=owner, field="sp.briefs."+field, value=value)

        change("top", 144.75)
        edit("checkpoint-create", name="Brief layout")
        for field, value in [("bottom", 144.75), ("wrapRight", 540), ("lineHeight", 0)]:
            with self.assertRaises(ValueError):
                change(field, value)
        change("gap", 6.25)
        restored = edit("checkpoint-rollback", name="Brief layout")
        self.assertEqual(restored["overrides"][owner], {"sp.briefs.top":144.75})
        self.assertEqual(edit("undo")["overrides"][owner]["sp.briefs.gap"], 6.25)
        edit("redo")
        edit("reset", element=owner, field="sp.briefs.top")
        self.assertNotIn(owner, open_record(folder, "briefs")["overrides"])

    def test_statistic_fade_and_columns_keep_a_valid_layout_after_reset(self):
        folder, edit = self.journal_fixture("stats")
        owner = "MENUPAGE_STATS/statistics"
        def change(field, value):
            return edit("set", element=owner, field="sp.stats."+field, value=value)

        change("fadeLength", 20)
        change("fadeBottom", 185)
        with self.assertRaises(ValueError):
            edit("reset", element=owner, field="sp.stats.fadeLength")
        with self.assertRaises(ValueError):
            change("right", 530)
        change("elapsed", 41)
        with self.assertRaises(ValueError):
            change("elapsed", 40.5)
        edit("undo")
        self.assertEqual(open_record(folder,"stats")["overrides"][owner],{"sp.stats.fadeLength":20,"sp.stats.fadeBottom":185})

    def test_typed_setting_bindings_reject_incompatible_controls_and_replay_each_owner(self):
        folder, edit = self.journal_fixture("setting-bindings")
        mouse = "MENUPAGE_MOUSE_CONTROLS/entry/"
        display = "MENUPAGE_DISPLAY_SETTINGS/entry/"
        field = "behavior.setting"
        for owner, value in [(mouse+"0", "setting.subtitles"), (mouse+"1", "setting.radarMode"),
                             (display+"7", "setting.absent"), (mouse+"1/value", "setting.hudVisible")]:
            with self.assertRaises(ValueError):
                edit("set", element=owner, field=field, value=value)
        both = [mouse+"1", mouse+"2"]
        linked = edit("set", elements=both, field=field, value="setting.hudVisible")
        self.assertEqual(linked["settingBindings"], {owner:"setting.hudVisible" for owner in both})
        edit("set", element=mouse+"0", field=field, value="setting.musicVolume")
        edit("checkpoint-create", name="Authored settings")
        for bad in [[mouse+"0",mouse+"1"],[mouse+"1",display+"4"]]:
            with self.assertRaises(ValueError):
                edit("set", elements=bad, field=field, value="setting.subtitles")
        cleared = edit("reset", elements=both, field=field)
        self.assertEqual(cleared["settingBindings"], {mouse+"0":"setting.musicVolume"})
        edit("undo")
        self.assertEqual(open_record(folder, "setting-bindings")["overrides"][mouse+"1"][field], "setting.hudVisible")
        edit("redo")
        restored = edit("checkpoint-rollback", name="Authored settings")
        self.assertEqual(restored["settingBindings"], {**linked["settingBindings"], mouse+"0":"setting.musicVolume"})
        # Reassigning exactly the compiled setting uses the sparse source baseline.
        self.assertNotIn(mouse+"0", edit("set", element=mouse+"0", field=field, value="setting.mouseSensitivity")["settingBindings"])

    def test_mouse_meter_originals_pitch_dependencies_history_and_recovery(self):
        folder, edit = self.journal_fixture("mouse-bars")
        owner = "MENUPAGE_MOUSE_CONTROLS/entry/0/bars"
        def change(key, value):
            return edit("set", element=owner, field="sp.bars." + key, value=value)

        for key,value in (("startX",460.25), ("width",123.5), ("smallHeight",3.75), ("bigHeight",21),
                          ("barWidth",4.25), ("shadowOffset",-0.75), ("count",10),
                          ("fill",[97,255,160,0]), ("empty",[127,17,35,120]), ("shadow",[50,45,8,255])):
            with self.subTest(key=key):
                change(key,value)
                self.assertEqual(open_record(folder,"mouse-bars")["overrides"][owner]["sp.bars."+key],value)
                edit("reset",element=owner,field="sp.bars."+key)
        change("count", 8)
        change("barWidth", 12.5)
        for key, value in (("count", 8.5), ("count", 0), ("count", 257), ("width", 99.99),
                           ("smallHeight", 0), ("bigHeight", 0), ("startX", -1), ("shadowOffset", -16385)):
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                change(key, value)
        with self.assertRaises(ValueError):
            edit("reset", element=owner, field="sp.bars.count")
        change("fill", [0, 128, 255, 111])
        edit("checkpoint-create", name="Eight wide segments")
        change("shadowOffset", -2.75)
        edit("checkpoint-rollback", name="Eight wide segments")
        snapshot = open_record(folder, "mouse-bars")
        self.assertEqual(snapshot["overrides"][owner],
                         {"sp.bars.count": 8, "sp.bars.barWidth": 12.5, "sp.bars.fill": [0, 128, 255, 111]})
        edit("undo")
        self.assertEqual(open_record(folder, "mouse-bars")["overrides"][owner]["sp.bars.shadowOffset"], -2.75)
        edit("redo")
        for key in ("barWidth", "count", "fill"):
            edit("reset", element=owner, field="sp.bars." + key)
        self.assertFalse(open_record(folder, "mouse-bars")["overrides"].get(owner))

    def test_shared_slider_updates_preserve_other_bindings_and_validate_local_overrides(self):
        folder, edit = self.journal_fixture("shared-meters")
        first = "MENUPAGE_MOUSE_CONTROLS/entry/0/bars"
        second = "MENUPAGE_DISPLAY_SETTINGS/entry/0/bars"
        design = edit("shared-create",element=first,value="Meter treatment")["history"][-1]["element"]
        edit("shared-apply",element=first,design=design)
        edit("shared-apply",element=second,design=design)
        edit("shared-set",design=design,field="sp.bars.count",value=10)
        edit("set",element=second,field="sp.bars.barWidth",value=9)
        revision = (folder/"installation.json").read_bytes()
        with self.assertRaises(ValueError):
            edit("shared-set",design=design,field="sp.bars.count",value=20)
        self.assertEqual((folder/"installation.json").read_bytes(),revision)
        edit("shared-set",design=design,field="sp.bars.width",value=100)
        state = edit("shared-set",design=design,field="meter.gap",value=2.25)
        self.assertEqual(state["sharedInherited"][second]["meter.gap"],2.25)
        journal = open_record(folder,"shared-meters")
        self.assertNotIn("sp.bars.width",journal["sharedDesigns"][design]["fields"])
        invalid = json.loads(json.dumps(journal))
        invalid["history"][-1]["after"]["fields"]["sp.bars.startX"] = 123
        with self.assertRaisesRegex(ValueError,"unrelated property"):
            verify_record(invalid,"shared-meters")
        self.assertEqual(edit("undo")["sharedDesigns"][design]["fields"]["sp.bars.width"],100)
        self.assertEqual(edit("redo")["sharedDesigns"][design]["fields"]["meter.gap"],2.25)
        state = edit("set",element=second,field="sp.bars.width",value=95)
        self.assertNotIn("meter.gap",state["sharedInherited"].get(second,{}))
        self.assertEqual(state["sharedInherited"][first]["meter.gap"],2.25)
        state = edit("reset",element=second,field="sp.bars.width",resetTarget="shared")
        self.assertEqual(state["sharedInherited"][second]["meter.gap"],2.25)
        edit("shared-set",design=design,field="meter.presentation",value=1)
        with self.assertRaises(ValueError):
            edit("set",element=first,field="sp.bars.count",value=9)
        edit("shared-set",design=design,field="meter.orientation",value=1)
        edit("shared-set",design=design,field="meter.direction",value=1)
        restored = open_record(folder,"shared-meters")
        self.assertEqual(restored["sharedDesigns"][design]["fields"]["meter.direction"],1)
        self.assertEqual(restored["overrides"][second]["sp.bars.barWidth"],9)

    def test_every_registered_numeric_owner_and_preset_domain(self):
        from authoring import FIELDS, PRESETS, numeric_fields, validate_number

        instance = MAIN + "/instance/" + "0" * 32
        owners = [(owner, None) for owner in FIELDS] + [(instance, preset) for preset in PRESETS]
        for owner, preset in owners:
            for field, spec in numeric_fields(owner, preset).items():
                with self.subTest(owner=preset or owner, field=field):
                    valid = [spec["original"]] if "original" in spec else []
                    invalid = [None, "", "-", "0", True, False, math.nan, math.inf, -math.inf]
                    if "choices" in spec:
                        choices = spec["choices"]
                        valid.extend(choices)
                        invalid.extend((min(choices) - 1, max(choices) + 1, float(choices[0])))
                        invalid.extend(set(range(min(choices), max(choices) + 1)) - set(choices))
                    else:
                        low, high = spec["min"], spec["max"]
                        valid.extend((low, high))
                        invalid.extend((math.nextafter(low, -math.inf), math.nextafter(high, math.inf)))
                        if low <= 0 <= high:
                            valid.append(0)
                        if "uniform" in spec:
                            valid.append(spec["uniform"])
                            invalid.append(float(spec["uniform"]))
                        fraction = min(low + 0.5, (low + high) / 2)
                        (invalid if spec.get("integer") else valid).append(fraction)
                    for value in valid:
                        validate_number(owner, field, value, preset)
                    for value in invalid:
                        with self.assertRaises(ValueError, msg=f"accepted {value!r}"):
                            validate_number(owner, field, value, preset)

    def test_every_registered_rgba_owner_state_and_shared_domain(self):
        import authoring as model
        from control_inventory import colour_domains

        domains = colour_domains()
        state = dict(base="colours", revision=0, overrides={}, originals=source_originals())
        owners = {key: (key, {}, values) for key, values in state["originals"].items()}
        language = {"languages": [dict(id="american", normalizedId="american", strings={})]}
        operations = [("preset/" + preset, dict(command="insert", parent=MAIN, preset=preset)) for preset in model.PRESETS]
        operations.extend(("copy/" + key, dict(command="duplicate", element=key))
                          for key in (model.HEADING, model.LOGO, *ROW_IDS))
        for label, operation in operations:
            owner, values = model.create_instance(operation, state, language, set())
            owners[label] = owner, values, model.creation_defaults(values[model.INSTANCE])

        sample = [0, 1, 254, 255]
        invalid = [None, "#ff00ff", {}, [], [0, 0, 0], [0, 0, 0, 0, 0]]
        for channel in range(4):
            for wrong in (-1, 256, 0.5, True, "1", None, math.inf, -math.inf, math.nan):
                candidate = sample.copy()
                candidate[channel] = wrong
                invalid.append(candidate)
        for key, (owner, values, baseline) in owners.items():
            instance = values.get(model.INSTANCE, {})
            preset = instance.get("preset")
            eligible = model.APPEARANCE_FIELDS.intersection(baseline)
            if model.menu_button(preset, owner):
                eligible.update(model.STATE_COLOURS)
            elif kind := model.visual_state_kind(owner, preset):
                eligible.update(field for field, base in model.BUTTON_STATE_BASE.items()
                                if field in model.STATE_COLOURS and base in baseline
                                and base in model.APPEARANCE["interactiveVisualFields"][kind])
            self.assertEqual(eligible, set(domains.get(key, {})), key)
            for field in eligible:
                with self.subTest(owner=key, field=field):
                    rule = domains[key][field]
                    # Copies of the Heading carry the source's separate pass colour.
                    target = model.HEADING if instance.get("source") == model.HEADING and field == model.HEADING_SHADOW_COLOUR else owner
                    for colour in (rule["original"], sample, [255, 0, 255, 0]):
                        model.validate_appearance_field(target, field, colour, preset)
                    for colour in invalid:
                        with self.assertRaises(ValueError, msg=f"accepted {colour!r}"):
                            model.validate_appearance_field(target, field, colour, preset)
                    if "layers" in rule:
                        base, active = rule["base"], field.split(".")[1]
                        self.assertEqual(model.button_sample_value({}, baseline, base, active), rule["original"])
                        layers = {}
                        for index, layer in enumerate(rule["layers"]):
                            rgba = [index, 255, 0, 128]
                            layers[f"state.{layer}.{base}"] = rgba
                            self.assertEqual(model.button_sample_value(layers, baseline, base, active), rgba)
                    if "sharedKind" in rule:
                        kind, shared = rule["sharedKind"], rule["sharedField"]
                        self.assertEqual(model.shared_value(kind, shared, sample, authored=True), sample)
                        for colour in invalid:
                            with self.assertRaises(ValueError, msg=f"accepted shared {colour!r}"):
                                model.shared_value(kind, shared, colour, authored=True)
                        definitions = {"design": {"kind": kind, "fields": {shared: sample}}}
                        linked = {**values, model.SHARED_LINK: "design"}
                        self.assertEqual(model.inherited_fields(definitions, linked, owner).get(field), sample)
                        self.assertNotIn(field, model.inherited_fields(definitions, {**linked, field: sample}, owner))
                        self.assertNotIn(field, model.inherited_fields(definitions, {**linked, model.SHARED_BASELINE: [field]}, owner))

    def test_malformed_commands_preserve_journal_and_explicit_null_remains_available(self):
        from authoring import FOCUS_DIRECTIONS
        direction = sorted(FOCUS_DIRECTIONS)[0]
        first, second, _ = ROW_IDS
        cases = [
            dict(command="set", element=first, field=direction),
            dict(command="reset", element=first, field=direction, resetTarget="unknown"),
            dict(command="reset", element=first, field=direction, revision=True),
            dict(command="reset", elements=[first], field=direction, expectedRevision=1.0),
            dict(command="reset", element=first, elements=[second], field=direction, expectedRevision=1),
        ]
        for bad in cases:
            with self.subTest(request=bad):
                folder, edit = self.journal_fixture("commands")
                saved = edit("set", element=first, field=direction, value=second)
                self.assertEqual(saved["interactionOverrides"][first][direction], second)
                primary = folder / "installation.json"
                backup = folder / "installation.previous.json"
                original = primary.read_bytes(), backup.read_bytes()
                with self.assertRaises(ValueError):
                    apply(folder.parent, {"identity": "commands", "revision": 1, **bad})
                self.assertEqual((primary.read_bytes(), backup.read_bytes()), original)
                cleared = edit("set", element=first, field=direction, value=None)
                self.assertEqual(cleared["revision"], 2)
                self.assertEqual(edit("undo")["interactionOverrides"][first][direction], second)
                self.assertEqual(edit("redo")["revision"], 4)
                self.assertEqual(open_record(folder, "commands")["cursor"], 2)

    def test_publication_keeps_the_exact_validated_previous_record(self):
        folder, edit = self.journal_fixture("previous-record")
        owner = ROW_IDS[0]
        edit("rename", element=owner, value="Game options")
        primary = folder / "installation.json"
        previous = folder / "installation.previous.json"
        original = b" \n" + primary.read_bytes()
        primary.write_bytes(original)
        undone = edit("undo")
        self.assertEqual(previous.read_bytes(), original)
        self.assertFalse(undone["history"][0]["applied"])
        undone_bytes = primary.read_bytes()
        redone = edit("redo")
        self.assertEqual(previous.read_bytes(), undone_bytes)
        self.assertEqual(redone["editor"][owner]["core.name"], "Game options")

    def test_previous_record_write_failure_can_retry_once(self):
        from authoring import JournalWriteFailed, PENDING_WRITE, repair_write

        identity = "previous-record-retry"
        folder, edit = self.journal_fixture(identity)
        owner = ROW_IDS[0]
        edit("rename", element=owner, value="Game options")
        primary = folder / "installation.json"
        previous = folder / "installation.previous.json"
        original, prior = primary.read_bytes(), previous.read_bytes()
        with patch("authoring.write_authoring_bytes", side_effect=OSError("previous copy is unavailable")):
            with self.assertRaises(JournalWriteFailed) as raised:
                edit("undo")
        prepared = raised.exception.prepared
        self.assertIsNotNone(prepared)
        self.assertEqual(primary.read_bytes(), original)
        self.assertEqual(previous.read_bytes(), prior)
        self.assertTrue((folder / PENDING_WRITE).is_file())
        restored = repair_write(folder.parent, dict(identity=identity, revision=1, token=prepared), False, None)
        self.assertEqual(restored["revision"], 2)
        self.assertFalse(restored["history"][0]["applied"])
        self.assertEqual(previous.read_bytes(), original)
        self.assertFalse((folder / PENDING_WRITE).exists())

    def test_recovery_archive_preserves_pending_bytes_under_a_long_path(self):
        from authoring import PENDING_WRITE, archive_pending
        from storage import windows_io_path

        parent = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        root = parent / ("x" * max(1, 165 - len(str(parent)) - 1))
        folder = root / ".vice-city-studio"
        folder.mkdir(parents=True)
        identity = "long-recovery-archive"
        open_record(folder, identity)
        primary = folder / "installation.json"
        original = primary.read_bytes()
        pending = folder / PENDING_WRITE
        partial = b'{"version":1,"state":'
        pending.write_bytes(partial)
        digest = hashlib.sha256(partial).hexdigest()
        archive = folder / ("recovery-pending-edit-" + digest + ".json")
        if os.name == "nt":
            self.assertLess(len(str(primary)), 260)
            self.assertGreater(len(str(archive)), 260)
        archive = windows_io_path(archive)
        self.addCleanup(archive.unlink, missing_ok=True)
        state = archive_pending(root, dict(identity=identity, revision=0, digest=digest))
        self.assertEqual(state["revision"], 0)
        self.assertEqual(primary.read_bytes(), original)
        self.assertEqual(archive.read_bytes(), partial)
        self.assertFalse(pending.exists())

    def test_ambiguous_journal_input_is_preserved_for_recovery(self):
        folder, edit = self.journal_fixture("journal-input")
        edit("rename", element=ROW_IDS[0], value="Game options")
        primary = folder / "installation.json"
        original = primary.read_text(encoding="utf-8")
        backup = (folder / "installation.previous.json").read_bytes()
        invalid = [
            original.replace('"schema": 4', '"schema": 1, "schema": 4', 1),
            original.replace('"schema": 4', '"schema": 4.0', 1),
            original.replace('"command": "rename"', '"command": "rename", "owners": []', 1),
            original.replace('"command": "rename"', '"command": "rename", "owners": "row"', 1),
            original.replace('"command": "rename"', '"command": "rename", "field": []', 1),
            original.replace('"time": "', '"unused": 1e999, "time": "', 1),
        ]
        for data in invalid:
            with self.subTest(invalid=data[:40]):
                self.assertNotEqual(data, original)
                encoded = data.encode("utf-8")
                primary.write_bytes(encoded)
                with self.assertRaises(ValueError):
                    open_record(folder, "journal-input")
                self.assertEqual(primary.read_bytes(), encoded)
                self.assertEqual((folder / "installation.previous.json").read_bytes(), backup)
        primary.write_text(original, encoding="utf-8")
        self.assertEqual(open_record(folder, "journal-input")["revision"], 1)

    def test_outro_artwork_uses_validated_stage_or_imported_pixels(self):
        import struct
        import zlib
        from authoring import OUTRO_ART, OUTRO_IMAGE, STOCK_OUTRO_IMAGE, state_for_ui
        from imported_images import PNG
        folder, edit = self.journal_fixture("outro-artwork")
        root = folder.parent
        (root / "txd").mkdir()
        def chunk(kind, data):
            return struct.pack("<III", kind, len(data), 0) + data
        entries = []
        for key in ("outro", "splash1"):
            header = bytearray(88)
            struct.pack_into("<I", header, 0, 8)
            header[8:8+len(key)] = key.encode()
            struct.pack_into("<IIHHBBBB", header, 72, 0x2600, 0, 2, 2, 8, 1, 0, 0)
            data = chunk(22, chunk(21, chunk(1, header + bytes(1024) + struct.pack("<I", 4) + bytes(4))))
            path = root / "txd" / (key + ".txd")
            path.write_bytes(data)
            entries.append(dict(path=path.relative_to(root).as_posix(), sha256=hashlib.sha256(data).hexdigest()))
        def assign(value):
            return edit("set", element=OUTRO_ART, field=OUTRO_IMAGE, value=value, stageSources=entries)
        self.assertEqual(assign("splash:splash1")["outroImage"], "splash:splash1")
        self.assertEqual(state_for_ui(open_record(folder, "outro-artwork"))["outroImage"], "splash:splash1")
        recorded=(folder/"installation.json").read_bytes()
        for invalid in ("splash:../other", "splash:splash3"):
            with self.assertRaises(ValueError):
                assign(invalid)
        stock=root/"txd/outro.txd"
        data=stock.read_bytes()
        stock.write_bytes(data[:-1]+bytes([1]))
        with self.assertRaisesRegex(ValueError, "changed"):
            edit("reset",element=OUTRO_ART,field=OUTRO_IMAGE,stageSources=entries)
        self.assertEqual(recorded,(folder/"installation.json").read_bytes())
        stock.write_bytes(data)
        self.assertEqual(edit("reset",element=OUTRO_ART,field=OUTRO_IMAGE,stageSources=entries)["outroImage"], STOCK_OUTRO_IMAGE)
        self.assertEqual(edit("undo",stageSources=entries)["outroImage"],"splash:splash1")
        self.assertEqual(edit("redo",stageSources=entries)["outroImage"],STOCK_OUTRO_IMAGE)
        def png_chunk(kind,data):
            return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data))
        png=root/"stage.png"
        png.write_bytes(PNG+png_chunk(b"IHDR",struct.pack(">IIBBBBB",1,1,8,6,0,0,0))
                       +png_chunk(b"IDAT",zlib.compress(bytes([0,1,2,3,255])))+png_chunk(b"IEND",b""))
        asset,=edit("image-import",selected=str(png))["imageAssets"]
        saved=assign(asset)
        self.assertEqual(saved["imageUses"][asset],[dict(owner=OUTRO_ART,field=OUTRO_IMAGE,scope="Instance")])
        with self.assertRaises(ValueError):
            edit("image-delete",asset=asset)

    def test_outro_paint_round_trips_source_owners_and_sparse_resets(self):
        from authoring import OUTRO_PAINT, state_for_ui
        folder, edit = self.journal_fixture("outro-paint")
        art = "MENUPAGE_OUTRO/image/outro"
        for owner, field in OUTRO_PAINT["owners"].items():
            saved = edit("set", element=owner, field=field, value=[12, 128, 236, 119])
            self.assertEqual(saved["appearanceOverrides"][owner][field], [12, 128, 236, 119])
            reopened = state_for_ui(open_record(folder, "outro-paint"))
            self.assertEqual(saved["appearanceOverrides"], reopened["appearanceOverrides"])
            self.assertEqual(set(reopened["appearanceOverrides"]), {owner})
            with self.assertRaises(ValueError):
                edit("set", element=owner, field=field, value=[1, 2, 300, 4])
            reset = edit("reset", element=owner, field=field)
            self.assertNotIn(owner, reset["appearanceOverrides"])
            undone = edit("undo")
            self.assertEqual(undone["appearanceOverrides"], saved["appearanceOverrides"])
            self.assertNotIn(owner, edit("redo")["appearanceOverrides"])
        with self.assertRaises(ValueError):
            edit("set", element=art, field="sp.outro.sides", value=[0, 1, 2, 3])

    def test_exact_font_uses_include_source_state_shared_and_creation_baselines(self):
        from authoring import FONT_FACE, HEADING, ROW_IDS, ROLE_FACES, HUD_CAPTIONS, state_for_ui
        folder,edit=self.journal_fixture("font-references")
        source=ROW_IDS[1]
        hud=next(iter(HUD_CAPTIONS["owners"]))
        original=open_record(folder,"font-references")
        def usage(owner,field,scope):
            return dict(owner=owner,field=field,scope=scope)
        first=state_for_ui(original)["fontUses"]
        for owner,role in [(row,"Heading") for row in ROW_IDS] + [(HEADING,"Heading"), (hud,"Bank"),
                           ("MENUPAGE_EXIT/heading","Heading"), ("MENUPAGE_EXIT/entry/0","Standard"),
                           ("MENUPAGE_EXIT/entry/1","Heading")]:
            self.assertIn(usage(owner,FONT_FACE,"Baseline"),first[ROLE_FACES[role]])
        self.assertEqual(3,len(set(ROLE_FACES.values())))
        font="font:" + hashlib.sha256(next((ROOT/"resources/fonts").rglob("BowlbyOne-Regular.ttf")).read_bytes()).hexdigest()+":0"
        missing="font:"+"f"*64+":0"
        focused="state.focused.text.face"
        edit("set",element=source,field=FONT_FACE,value=font)
        assigned=edit("set",element=source,field=focused,value=missing)
        self.assertIn(usage(source,FONT_FACE,"Reset baseline"),assigned["fontUses"][ROLE_FACES["Heading"]])
        self.assertIn(usage(source,focused,"Instance"),assigned["fontUses"][missing])
        design=edit("shared-create",element=source,value="Source Caption Font")["history"][-1]["element"]
        linked=edit("shared-apply",element=ROW_IDS[2],design=design)
        self.assertIn(usage(design,FONT_FACE,"Shared Design"),linked["fontUses"][font])
        self.assertIn(usage(ROW_IDS[2],focused,"Inherited"),linked["fontUses"][missing])
        copied=edit("duplicate",elements=[source])
        clone=copied["history"][-1]["element"]
        self.assertTrue(any(use["owner"]==clone and use["field"]==FONT_FACE for use in copied["fontUses"][font]))
        changed=edit("shared-set",design=design,field=FONT_FACE,value=ROLE_FACES["Bank"])
        self.assertIn(usage(design,FONT_FACE,"Shared baseline"),changed["fontUses"][font])
        self.assertIn(usage(ROW_IDS[2],FONT_FACE,"Inherited"),changed["fontUses"][ROLE_FACES["Bank"]])
        self.assertNotIn(usage(ROW_IDS[2],FONT_FACE,"Inherited"),changed["fontUses"][font])
        self.assertEqual(edit("undo")["fontUses"],copied["fontUses"])
        self.assertEqual(edit("redo")["fontUses"],changed["fontUses"])
        raw=(folder/"installation.json").read_bytes()
        self.assertEqual(state_for_ui(open_record(folder,"font-references"))["fontUses"],changed["fontUses"])
        self.assertEqual((folder/"installation.json").read_bytes(),raw)

    def test_stock_row_font_axes_preserve_dictionary_and_recover_on_all_three_rows(self):
        from authoring import FONT_SCALE_X, FONT_SCALE_Y, state_for_ui
        folder, edit = self.journal_fixture("stock-font-axes")
        dictionary = folder.parent / "TEXT" / "american.gxt"
        stock_bytes = dictionary.read_bytes()
        original = open_record(folder, "stock-font-axes")
        self.assertTrue(all(original["originals"][row][FONT_SCALE_Y] == 1 for row in ROW_IDS))
        changed = edit("set", elements=ROW_IDS, field=FONT_SCALE_Y, value=1.125)
        for row in ROW_IDS:
            self.assertEqual(changed["overrides"][row], {FONT_SCALE_Y: 1.13})
            self.assertEqual(changed["captionOriginals"][row]["text.mode"], "gxt")
        reset = edit("reset", elements=ROW_IDS, field=FONT_SCALE_Y)
        self.assertFalse(any(FONT_SCALE_Y in reset["overrides"].get(row, {}) for row in ROW_IDS))
        self.assertEqual(edit("undo")["overrides"], changed["overrides"])
        self.assertEqual(edit("redo")["overrides"], reset["overrides"])
        self.assertEqual(state_for_ui(open_record(folder,"stock-font-axes"))["overrides"], reset["overrides"])
        self.assertEqual(dictionary.read_bytes(), stock_bytes)

    def test_stock_font_scale_validates_button_artwork_and_smaller_state_insets(self):
        folder, edit = self.journal_fixture("stock-scaled-insets")
        row = ROW_IDS[1]
        field = "text.scaleY"
        disabled = "state.disabled.text.size"

        def box(size, vertical, height):
            return dict(width=120, height=height+16, originalWidth=72, originalHeight=12,
                        scale=0.6, verticalScale=vertical, size=size)

        # A 16 px square above the caption contributes to each measured state.
        edit("set", element=row, field="button.art", value="FRONTEN1/vc_logo")
        edit("set", element=row, field="button.arrange", value=2)
        edit("set", element=row, field=disabled, value=8)
        states = {row:{"disabled":box(8,1,4)}}
        edit("set", element=row, field=HIT_AREA, value=INSET_HIT, measurement=box(21,1,12), sampleMeasurements=states)
        edit("set", element=row, field=INSET_BOTTOM, value=19, measurement=box(21,1,12), sampleMeasurements=states)
        current = (folder/"installation.json").read_bytes()
        small = box(8, 0.5, 2)
        normal = box(21, 0.5, 6)
        with self.assertRaisesRegex(ValueError, "positive hit height"):
            edit("set", element=row, field=field, value=0.5, measurement=normal,
                 sampleMeasurements={row:{"disabled":small}})
        self.assertEqual((folder/"installation.json").read_bytes(), current)
        with self.assertRaisesRegex(ValueError, "selected vertical font scale"):
            edit("set", element=row, field=field, value=0.5, measurement=normal,
                 sampleMeasurements={row:{"disabled":box(8,1,4)}})
        self.assertEqual((folder/"installation.json").read_bytes(), current)
        design = edit("shared-create", element=row, value="Source row scale")["history"][-1]["element"]
        edit("shared-apply", element=row, design=design)
        before = (folder/"installation.json").read_bytes()
        with self.assertRaisesRegex(ValueError, "positive hit height"):
            edit("shared-set", design=design, field=field, value=0.5,
                 measurements={row:normal}, sampleMeasurements={row:{"disabled":small}})
        self.assertEqual((folder/"installation.json").read_bytes(), before)
        result = edit("shared-set", design=design, field=field, value=1.5,
                      measurements={row:box(21,1.5,18)}, sampleMeasurements={row:{"disabled":box(8,1.5,6)}})
        self.assertEqual(result["sharedInherited"][row][field], 1.5)
        self.assertEqual(edit("undo")["overrides"], result["overrides"])
        self.assertEqual(edit("redo")["sharedInherited"], result["sharedInherited"])

    def test_visual_hit_insets_follow_bound_geometry_and_creation_defaults(self):
        from authoring import HEADING, LOGO
        folder, edit = self.journal_fixture("bound-hit")
        journal = folder / "installation.json"
        owners = [LOGO, HEADING]
        heading_size = {"width": 117, "height": 34, "originalWidth": 117, "originalHeight": 34}
        with self.assertRaisesRegex(ValueError, "Assign an Action"):
            edit("set", element=LOGO, field=HIT_AREA, value=INSET_HIT)
        edit("behavior", elements=owners, target="MENUPAGE_OPTIONS", measurements={HEADING: heading_size})
        edit("set", elements=owners, field=HIT_AREA, value=INSET_HIT, measurements={HEADING: heading_size})
        edit("set", elements=owners, field=INSET_LEFT, value=16.375, measurements={HEADING: heading_size})
        saved = journal.read_bytes()
        for field, value, reason in ((HIT_AREA, SOURCE_HIT, "Choose a supported property option"),
                                     (INSET_RIGHT, 102, "positive hit width")):
            with self.assertRaisesRegex(ValueError, reason):
                edit("set", elements=owners, field=field, value=value, measurements={HEADING: heading_size})
            self.assertEqual(journal.read_bytes(), saved)
        design = edit("shared-create", element=LOGO, value="Bound artwork")["history"][-1]["element"]
        edit("shared-apply", element=LOGO, design=design)
        with self.assertRaisesRegex(ValueError, "positive hit width"):
            edit("shared-set", design=design, field=WIDTH, value=16)
        copy = edit("duplicate", element=LOGO)["history"][-1]["element"]
        edit("set", element=copy, field=INSET_LEFT, value=35)
        reset = edit("reset", element=copy, field=INSET_LEFT)
        self.assertEqual(reset["originals"][copy][INSET_LEFT], 16.38)
        self.assertNotIn(INSET_LEFT, reset["overrides"].get(copy, {}))
        edit("behavior", element=HEADING, target=None)
        with self.assertRaisesRegex(ValueError, "positive hit width"):
            edit("behavior", element=HEADING, target="MENUPAGE_OPTIONS", measurements={HEADING: {"width":16, "height":34}})
        restored = edit("undo")
        self.assertEqual(restored["bindings"][HEADING]["behavior.target"], "MENUPAGE_OPTIONS")
        self.assertEqual(open_record(folder, "bound-hit")["overrides"][HEADING][INSET_LEFT], 16.38)

    def test_registered_visual_commands_preserve_types_and_recover_atomically(self):
        from authoring import VISUAL_COMMANDS, LOGO, HEADING, BACKGROUND_IMAGE, ROW_IDS
        self.assertEqual(set(VISUAL_COMMANDS), {"MENUACTION_SUBTITLES","MENUACTION_LEGENDS"})
        folder,edit=self.journal_fixture("visual-commands")
        text=edit("insert",parent=MAIN,preset="text")["history"][-1]["element"]
        image=edit("insert",parent=MAIN,preset="image")["history"][-1]["element"]
        owners=[LOGO,HEADING,text,image,ROW_IDS[0]]
        journal=folder/"installation.json"
        for command in VISUAL_COMMANDS:
            prior=open_record(folder,"visual-commands")
            updated=edit("behavior",elements=owners,action=command)
            self.assertEqual(updated["revision"],prior["revision"]+1)
            after=open_record(folder,"visual-commands")
            self.assertEqual(after["originals"],prior["originals"])
            self.assertEqual(after.get("project"),prior.get("project"))
            for owner in owners:
                self.assertEqual(updated["bindings"][owner],{"behavior.action":command,"behavior.trigger":"activate"})
                self.assertIn(owner,updated["focusOrder"])
                self.assertEqual({k:v for k,v in after["overrides"][owner].items() if not k.startswith("behavior.")},
                                 {k:v for k,v in prior["overrides"].get(owner,{}).items() if not k.startswith("behavior.")})
            verify_record(after,"visual-commands")
        stable=journal.read_bytes()
        for fields in ({"action":"MENUACTION_QUITGAME"},{"action":"MENUACTION_SUBTITLES","target":"MENUPAGE_OPTIONS"},{"action":[]},{}):
            with self.assertRaises(ValueError):
                edit("behavior",elements=owners,**fields)
            self.assertEqual(journal.read_bytes(),stable)
        with self.assertRaises(ValueError):
            edit("behavior",elements=[LOGO,BACKGROUND_IMAGE],action="MENUACTION_SUBTITLES")
        self.assertEqual(journal.read_bytes(),stable)
        clone=edit("duplicate",elements=[image])["history"][-1]["element"]
        bound=edit("behavior",element=clone,target="MENUPAGE_OPTIONS")
        self.assertEqual(bound["bindings"][clone]["behavior.action"],"MENUACTION_CHANGEMENU")
        restored=edit("reset",element=clone,field="behavior.action")
        self.assertEqual(restored["bindings"][clone],updated["bindings"][image])
        cleared=edit("reset",elements=owners,field="behavior.action")
        self.assertTrue(all(key not in cleared["bindings"] for key in owners))
        self.assertEqual(edit("undo")["bindings"],restored["bindings"])
        self.assertEqual(edit("redo")["bindings"],cleared["bindings"])
        verify_record(open_record(folder,"visual-commands"),"visual-commands")

    def test_stock_button_reset_and_copy_use_their_own_binding_baselines(self):
        from authoring import ACTION, TARGET, SOURCE_BINDINGS

        folder, edit = self.journal_fixture("stock-menu-actions")
        row = ROW_IDS[0]
        edited = edit("behavior", element=row, target="MENUPAGE_OPTIONS")
        self.assertEqual(edited["bindings"][row][TARGET], "MENUPAGE_OPTIONS")
        clone = edit("duplicate", elements=[row])["history"][-1]["element"]
        cleared = edit("behavior", elements=[row, clone], target=None)
        self.assertEqual(cleared["bindings"][row], {ACTION: None})
        self.assertNotIn(clone, cleared["bindings"])
        unbound_copy = edit("duplicate", elements=[row])["history"][-1]["element"]
        current = edit("reset", elements=[row, clone], field=ACTION)
        self.assertNotIn(row, current["bindings"])
        self.assertEqual(current["bindings"][clone], edited["bindings"][row])
        self.assertNotIn(unbound_copy, current["bindingOriginals"])
        previous = edit("undo")
        self.assertEqual(previous["bindings"], cleared["bindings"])
        self.assertEqual(edit("redo")["bindings"], current["bindings"])
        self.assertEqual(edit("behavior", element=row, target=SOURCE_BINDINGS[row][TARGET])["bindings"], current["bindings"])
        verify_record(open_record(folder, "stock-menu-actions"), "stock-menu-actions")

    def test_standard_menu_typography_and_sparse_shared_links(self):
        from authoring import STANDARD_MENU_TEXT, STANDARD_WORDING_KEYS
        identity = "c" * 64
        folder, edit = self.journal_fixture(identity)
        row = "MENUPAGE_OPTIONS/entry/0"
        prompt = "MENUPAGE_EXIT/entry/0"
        heading = "MENUPAGE_EXIT/heading"
        catalogue = ROOT / "resources/catalogue"
        roles = json.loads((catalogue / "standard-menu-text.json").read_bytes())["owners"]
        game_map = json.loads((catalogue / "game-map.json").read_bytes())
        keyboard = json.loads((catalogue / "keyboard-controls.json").read_bytes())
        roles.update({f"{game_map['screen']}/{path}":role for path, role in game_map["roles"].items()})
        roles.update({f"{keyboard['screen']}/{part['path']}":part["face"] for part in keyboard["parts"] if "face" in part})
        self.assertEqual(STANDARD_MENU_TEXT, roles)
        for operation in ("LOADING", "DELETING", "SAVING"):
            self.assertEqual(STANDARD_MENU_TEXT[f"MENUPAGE_{operation}_IN_PROGRESS/small-message/text"], "message")
        self.assertEqual([STANDARD_MENU_TEXT[key] for key in (row, prompt, heading)], ["row", "prompt", "heading"])
        original = open_record(folder, identity)
        for owner in STANDARD_MENU_TEXT:
            baseline = {"text.size": 21, "text.color": [255,150,225,255]}
            role = roles[owner]
            if role in ("brief", "stat", "slot", "slot-date"):
                baseline["text.color"] = [0,0,0,255]
            elif role in ("helper", "binding-cell"):
                baseline["text.color"] = [255,255,255,255]
            elif role == "skin-row":
                baseline["text.color"] = [155,155,155,255]
            elif owner == "MENUPAGE_SKIN_SELECT/apply-cue":
                baseline["text.color"] = [255,150,225,120]
            if owner in STANDARD_WORDING_KEYS:
                baseline.update({"text.mode": "gxt", "text.key": STANDARD_WORDING_KEYS[owner],
                                 "text.literal": "", "text.formatted": "", "text.fallback": ""})
            self.assertEqual({field:original["originals"][owner][field] for field in baseline}, baseline)
        font = "font:" + hashlib.sha256(next((ROOT/"resources/fonts").rglob("BowlbyOne-Regular.ttf")).read_bytes()).hexdigest() + ":0"
        for owner in (row, prompt, heading):
            with self.assertRaises(ValueError):
                edit("set", element=owner, field="text.size", value=0)
            edit("set", element=owner, field="text.size", value=31.25)
            edit("set", element=owner, field="text.face", value=font)
            self.assertEqual(open_record(folder, identity)["overrides"][owner], {"text.size":31.25, "text.face":font})
        for owner in (prompt, heading):
            edit("reset", element=owner, field="text.size")
            edit("reset", element=owner, field="text.face")
        design = edit("shared-create", element=row, value="Source menu type")["history"][-1]["element"]
        edit("shared-apply", element=heading, design=design)
        changed = edit("shared-set", design=design, field="text.size", value=37.5)
        self.assertEqual(changed["sharedInherited"][heading]["text.size"], 37.5)
        self.assertEqual(changed["sharedInherited"][heading]["text.face"], font)
        edit("set", element=heading, field="text.size", value=42)
        changed = edit("shared-set", design=design, field="text.size", value=45)
        self.assertNotIn("text.size", changed["sharedInherited"][heading])
        edit("undo")
        edit("redo")
        self.assertEqual(open_record(folder, identity)["overrides"][heading]["text.size"],42)
        warning = "MENUPAGE_SAVE_CUSTOM_WARNING/entry/0"
        edit("set", element=warning, field="text.size", value=25)
        self.assertEqual(open_record(folder, identity)["overrides"][warning]["text.size"], 25)
        with self.assertRaises(ValueError):
            edit("set", element=warning + "/caption/FES_DEE", field="text.size", value=25)
        edit("reset",element=heading,field="text.size",resetTarget="baseline")
        changed = edit("reset",element=heading,field="text.size",resetTarget="shared")
        self.assertEqual(changed["sharedInherited"][heading]["text.size"],45)
        edit("shared-detach",element=heading)
        detached = open_record(folder,identity)
        self.assertEqual(detached["overrides"][heading],{"text.size":45,"text.face":font})
        edit("undo")
        edit("redo")
        self.assertEqual(open_record(folder,identity)["overrides"],detached["overrides"])
        for field,invalid in (("text.size",1025),("text.face","font:missing")):
            with self.assertRaises(ValueError):
                edit("set",element=heading,field=field,value=invalid)
        self.assertEqual(open_record(folder,identity)["revision"],detached["revision"]+2)
        legacy = open_record(folder,identity)
        for key in STANDARD_MENU_TEXT:
            for field in ("text.size", "text.color"):
                legacy["originals"][key].pop(field)
        verify_record(legacy,identity)
        self.assertEqual(legacy["originals"], detached["originals"])

    def test_file_status_source_paint_and_shared_caption_colour(self):
        from authoring import FILE_STATUS_PANELS, STANDARD_PRESENTATION
        identity = "d" * 64
        folder, edit = self.journal_fixture(identity)
        source = open_record(folder, identity)
        self.assertEqual(FILE_STATUS_PANELS, {screen + "/small-message" for screen in (
            "MENUPAGE_LOADING_IN_PROGRESS", "MENUPAGE_DELETING_IN_PROGRESS",
            "MENUPAGE_SAVING_IN_PROGRESS", "MENUPAGE_KEYBOARD_CONTROLS")})
        rgba = [40, 130, 217, 190]
        for panel in sorted(FILE_STATUS_PANELS):
            label = panel + "/text"
            for owner, field, stock in ((panel, "surface.color", [50,50,50,210]), (label, "text.color", [255,150,225,255])):
                self.assertEqual(source["originals"][owner][field], stock)
                with self.assertRaises(ValueError):
                    edit("set", element=owner, field=field, value=[0,200,0,300])
                edit("set", element=owner, field=field, value=rgba)
                self.assertEqual(open_record(folder,identity)["overrides"][owner], {field:rgba})
                edit("reset", element=owner, field=field)
                self.assertNotIn(owner, open_record(folder,identity)["overrides"])
        first, second = [panel + "/text" for panel in sorted(FILE_STATUS_PANELS)[:2]]
        design = edit("shared-create", element=first, value="Message colour")["history"][-1]["element"]
        edit("shared-apply", element=second, design=design)
        changed = edit("shared-set", design=design, field="text.color", value=rgba)
        self.assertEqual(changed["sharedInherited"][second]["text.color"], rgba)
        edit("set", element=second, field="text.color", value=STANDARD_PRESENTATION["normalColour"])
        self.assertEqual(open_record(folder,identity)["overrides"][second]["text.color"], STANDARD_PRESENTATION["normalColour"])
        inherited = edit("reset", element=second, field="text.color", resetTarget="shared")
        self.assertEqual(inherited["sharedInherited"][second]["text.color"], rgba)
        edit("shared-detach", element=second)
        detached = open_record(folder,identity)["overrides"][second]
        self.assertEqual(detached["text.color"], rgba)
        self.assertNotIn("text.mode", detached)
        edit("undo")
        edit("redo")
        self.assertEqual(open_record(folder,identity)["overrides"][second], detached)

    def test_registered_source_names_are_editor_only(self):
        from authoring import MENU_SCREENS, SOURCE_NAME_OWNERS
        identity = "9" * 64
        folder, edit = self.journal_fixture(identity)
        original = open_record(folder, identity)
        self.assertEqual(len(MENU_SCREENS), 41)
        for screen in MENU_SCREENS:
            self.assertIn(screen["id"], SOURCE_NAME_OWNERS)
            self.assertTrue(all(row["id"] in SOURCE_NAME_OWNERS for row in screen["entries"]))
        first, second = "MENUPAGE_OPTIONS", "MENUPAGE_OPTIONS/entry/4"
        for owner in (first, second, "HUD"):
            edit("rename", element=owner, value="Réglages")
        saved = open_record(folder, identity)
        self.assertEqual(saved["overrides"], original["overrides"])
        for owner in (first, second, "HUD"):
            self.assertEqual(saved["editor"][owner]["core.name"], "Réglages")
        for owner in ("MENUPAGE_LANGUAGE_SETTINGS", "MENUPAGE_DISABLED", first+"/entry/99"):
            with self.assertRaises(ValueError):
                edit("rename", element=owner, value="Unsupported")
        for blank in ("  ", "\ufeff", " \ufeff \ufeff "):
            with self.assertRaises(ValueError):
                edit("rename", element=first, value=blank)
        self.assertEqual(open_record(folder, identity), saved)
        import copy
        tampered = copy.deepcopy(saved)
        tampered["editor"][first]["editor.lock"] = True
        with self.assertRaises(ValueError):
            verify_record(tampered, identity)
        edit("undo")
        self.assertNotIn("HUD", open_record(folder, identity)["editor"])
        edit("redo")
        for owner in (first, second, "HUD"):
            edit("rename", element=owner, value=None)
        restored = open_record(folder, identity)
        self.assertEqual(restored["editor"], original.get("editor", {}))
        self.assertEqual(restored["overrides"], original["overrides"])

    def test_bom_names_preserve_meaningful_text_and_existing_journals(self):
        from authoring import LOGO
        identity = "8" * 64
        folder, edit = self.journal_fixture(identity)
        spelling = "\ufeff Vice City \ufeff"
        saved = edit("rename", element=LOGO, value=spelling)
        self.assertEqual(saved["editor"][LOGO]["core.name"], spelling)
        design = edit("shared-create", element=LOGO, value=spelling)["history"][-1]["element"]
        journal = folder / "installation.json"
        before = journal.read_bytes()
        for command in ("shared-create", "shared-rename", "shared-duplicate"):
            address = {"element": LOGO} if command == "shared-create" else {"design": design}
            with self.assertRaises(ValueError):
                edit(command, **address, value=" \ufeff ")
            self.assertEqual(journal.read_bytes(), before)
        # Earlier direct clients could save this spelling. Opening preserves the original bytes.
        serialized = json.dumps(json.loads(before), ensure_ascii=False)
        journal.write_text(serialized.replace(json.dumps(spelling, ensure_ascii=False),
                           json.dumps("\ufeff", ensure_ascii=False)), encoding="utf8")
        legacy = journal.read_bytes()
        self.assertEqual(open_record(folder, identity)["editor"][LOGO]["core.name"], "\ufeff")
        self.assertEqual(journal.read_bytes(), legacy)

    def test_document_creation_nesting_copy_and_replay_keep_their_screen(self):
        folder, edit = self.journal_fixture("screen-placement")
        screen, other = "MENUPAGE_OPTIONS", "MENUPAGE_STATS"
        parent = edit("insert", parent=screen, preset="container")["history"][-1]["element"]
        result = edit("insert", parent=parent, preset="image")
        image = result["history"][-1]["element"]
        self.assertEqual(result["instances"][image]["screen"], screen)
        self.assertEqual(result["hierarchy"]["screens"][screen]["parents"][image], parent)
        self.assertNotIn(parent, result["hierarchy"]["parents"])
        journal = folder / "installation.json"
        initial = journal.read_bytes()
        with self.assertRaises(ValueError):
            edit("hierarchy", elements=[image], parent=other, index=0)
        self.assertEqual(journal.read_bytes(), initial)
        clip = apply(folder.parent, dict(command="copy-elements", identity="screen-placement",
                     revision=result["revision"], elements=[parent]))
        result = edit("paste", parent=other, clipboard=clip)
        duplicate = result["history"][-1]["element"]
        child, = result["hierarchy"]["screens"][other]["children"][duplicate]
        self.assertEqual(result["instances"][child]["screen"], other)
        self.assertEqual(result["instances"][child]["parent"], duplicate)
        self.assertTrue(child.startswith(other + "/instance/"))
        self.assertNotIn(duplicate, edit("undo")["instances"])
        self.assertEqual(edit("redo")["instances"][child]["screen"], other)
        edit("delete", elements=[parent])
        self.assertEqual(open_record(folder, "screen-placement")["overrides"][child]["core.instance"]["parent"], duplicate)
        restored = edit("undo")
        self.assertEqual(restored["hierarchy"]["screens"][screen]["children"][parent], [image])
        self.assertEqual(restored["hierarchy"]["screens"][other]["children"][duplicate], [child])

    def test_canvas_insert_captures_position_and_rejects_stale_or_invalid_drops(self):
        folder, edit = self.journal_fixture("canvas-insertion")
        panel = edit("insert", preset="container", parent=MAIN)
        parent = panel["history"][-1]["element"]
        before = (folder / "installation.json").read_bytes()
        for point, revision in (({"x": 20}, 1), ({"x": False, "y": 1}, 1),
                                ({"x": 20000, "y": 0}, 1), ({"x": 12, "y": 2}, 0)):
            with self.assertRaises(ValueError):
                edit("insert", preset="image", parent=parent, position=point, expectedRevision=revision)
            self.assertEqual((folder / "installation.json").read_bytes(), before)
        result = edit("insert", preset="image", parent=parent, expectedRevision=1, position={"x": 37.125, "y": 25.623})
        owner = result["history"][-1]["element"]
        saved = open_record(folder, "canvas-insertion")["overrides"][owner]["core.instance"]
        self.assertEqual((saved["parent"], saved["creation"][X], saved["creation"][Y]), (parent, 37.13, 25.62))
        self.assertEqual((result["revision"], len(result["history"])), (2, 2))
        self.assertNotIn(owner, edit("undo")["instances"])
        self.assertIn(owner, edit("redo")["instances"])
        edit("move", element=owner, position={"x": 13, "y": 24})
        edit("reset", element=owner, field=X)
        local = open_record(folder, "canvas-insertion")["overrides"][owner]
        self.assertEqual((local.get(X, local["core.instance"]["creation"][X]), local[Y]), (37.13, 24))

    def test_canvas_drop_into_arranging_parent_captures_absolute_placement(self):
        folder, edit = self.journal_fixture("canvas-flow-placement")
        parent = edit("insert", preset="container", parent=MAIN)["history"][-1]["element"]
        for flow in (1, 2, 3):
            with self.subTest(flow=flow):
                edit("set", element=parent, field="layout.flow", value=flow)
                ordinary = edit("insert", preset="image", parent=parent)
                sibling = ordinary["history"][-1]["element"]
                journal = open_record(folder, "canvas-flow-placement")
                self.assertEqual(journal["overrides"][sibling]["core.instance"]["creation"]["layout.absolute"], 0)
                placed = edit("insert", preset="image", parent=parent, position={"x": 41.25, "y": 22.5},
                              expectedRevision=ordinary["revision"])
                owner = placed["history"][-1]["element"]
                snapshot = open_record(folder, "canvas-flow-placement")["overrides"][owner]["core.instance"]["creation"]
                self.assertEqual((snapshot["layout.absolute"], snapshot[X], snapshot[Y]), (1, 41.25, 22.5))
                self.assertEqual(placed["revision"], ordinary["revision"] + 1)
                self.assertNotIn(owner, edit("undo")["instances"])
                self.assertIn(owner, edit("redo")["instances"])
                edit("move", element=owner, position={"x": 19, "y": 23})
                edit("reset", element=owner, field=X)
                current = open_record(folder, "canvas-flow-placement")["overrides"][owner]
                self.assertEqual((current.get(X, snapshot[X]), current[Y]), (41.25, 23))

    def test_image_button_bound_artwork_and_creation_reset(self):
        import struct
        from authoring import BUTTON_ART, INSTANCE
        from image_resources import DICTIONARY, IMAGES

        folder, edit = self.journal_fixture("image-button")
        journal = folder / "installation.json"
        def chunk(kind, data):
            return struct.pack("<III", kind, len(data), 0) + data
        entries = []
        for resource in IMAGES.values():
            header = bytearray(88)
            struct.pack_into("<I", header, 0, 8)
            name = resource["entry"].encode("ascii")
            mask = (resource["embeddedMask"] or "").split("/")[-1].encode("ascii")
            header[8:8+len(name)] = name
            header[40:40+len(mask)] = mask
            width, height, compression = resource["width"], resource["height"], resource["compression"]
            struct.pack_into("<IIHHBBBB", header, 72, 0x100, bool(mask), width, height, 16, 1, 4, compression)
            length = (width // 4) * (height // 4) * (8 if compression == 1 else 16)
            entries.append(chunk(21, chunk(1, header + struct.pack("<I", length) + bytes(length))))
        dictionary = folder.parent / DICTIONARY
        dictionary.parent.mkdir()
        payload = chunk(22, b"".join(entries))
        dictionary.write_bytes(payload)
        digest = hashlib.sha256(payload).hexdigest()
        container = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
        before = journal.read_bytes()
        for version in (None, "0" * 64):
            with self.assertRaises(ValueError):
                edit("insert", parent=container, preset="image-button", imageDictionary=version)
            self.assertEqual(journal.read_bytes(), before)
        placed = edit("insert", parent=container, preset="image-button", imageDictionary=digest)
        owner = placed["history"][-1]["element"]
        item = open_record(folder, "image-button")["overrides"][owner][INSTANCE]
        self.assertEqual((item["preset"], item["parent"]), ("image-button", container))
        self.assertNotIn("binding", item)
        self.assertEqual((item["creation"][BUTTON_ART], item["creation"]["button.gap"]), ("FRONTEN1/vc_logo", 4))
        self.assertEqual(placed["imageOriginals"][owner][BUTTON_ART], "FRONTEN1/vc_logo")
        with self.assertRaisesRegex(ValueError, "compatible image"):
            edit("set", element=owner, field=BUTTON_ART, value="FRONTEN1/missing")
        text_box = {"width":80, "height":20, "originalWidth":80, "originalHeight":20}
        art_box = {**text_box, "width":240, "height":100}
        before = journal.read_bytes()
        with self.assertRaisesRegex(ValueError, "Wait for Design to measure the row"):
            edit("set", element=owner, field=BUTTON_ART, value=None, imageDictionary=digest)
        self.assertEqual(journal.read_bytes(), before)
        cleared = edit("set", element=owner, field=BUTTON_ART, value=None, imageDictionary=digest, measurement=text_box)
        self.assertIsNone(cleared["imageOverrides"][owner][BUTTON_ART])
        restored = edit("reset", element=owner, field=BUTTON_ART, imageDictionary=digest, measurement=art_box)
        self.assertNotIn(BUTTON_ART, restored["imageOverrides"].get(owner, {}))
        copy = edit("duplicate", element=owner, imageDictionary=digest)["history"][-1]["element"]
        copied = open_record(folder, "image-button")["overrides"][copy][INSTANCE]
        self.assertEqual(copied["creation"][BUTTON_ART], "FRONTEN1/vc_logo")
        self.assertNotEqual(copied["caption"]["key"], item["caption"]["key"])
        edit("undo")
        before = journal.read_bytes()
        dictionary.write_bytes(payload[:-1] + bytes([1]))
        with self.assertRaisesRegex(ValueError, "changed"):
            edit("redo", imageDictionary=digest)
        self.assertEqual(journal.read_bytes(), before)
        dictionary.write_bytes(payload)
        self.assertIn(copy, edit("redo", imageDictionary=digest)["instances"])
        self.assertEqual(open_record(folder, "image-button")["overrides"][copy][INSTANCE], copied)

    def test_reusable_independent_insert_captures_creation_defaults_in_one_revision(self):
        folder,edit=self.journal_fixture("independent-reusable")
        self.enterContext(patch("authoring.verified_english",return_value=("fixture",{"FEP_STG":"Start Game"})))
        (folder.parent/"TEXT"/"FrEnCh.GxT").write_bytes(authored_main({"FEP_STG":"Jouer"}))
        journal=folder/"installation.json"
        for preset,field,value,changed in (
                ("image","surface.opacity",.62,.37),("container","layout.paddingLeft",8.12,11.25),
                ("menu-text-button","state.focused.text.color",[201,48,62,224],[14,32,86,255]),
                ("button","button.gap",7.5,9.5),("text","text.size",23.75,29.5)):
            with self.subTest(preset=preset):
                source=edit("insert",preset=preset,parent=MAIN,language="american")["history"][-1]["element"]
                if preset=="button":
                    edit("set",element=source,field=SIZING,value=FIXED)
                    edit("set",element=source,field="button.art",value="FRONTEN1/vc_logo")
                design=edit("shared-create",element=source,value="Reusable "+preset)["history"][-1]["element"]
                edit("shared-set",design=design,field=field,value=value)
                linked=edit("insert",preset=preset,parent=MAIN,language="american",sharedDesign=design)["history"][-1]["element"]
                if preset=="text":
                    edit("shared-set",design=design,field="text.literal",value="Reusable wording")
                    edit("language",value="FrEnCh")
                    edit("shared-set",design=design,field="text.literal",value="Mot indépendant",language="FrEnCh")
                    edit("language",value="american")
                before=json.loads(journal.read_bytes())
                result=edit("insert",preset=preset,parent=MAIN,language="american",sharedDesign=design,sharedInsertion="copy")
                copy=result["history"][-1]["element"]
                saved=json.loads(journal.read_bytes())
                if preset in ("button","menu-text-button"):
                    self.assertEqual(result["sharedDesigns"][design]["insertionPreset"],preset)
                self.assertEqual(saved["revision"],before["revision"]+1)
                self.assertEqual(saved["cursor"],before["cursor"]+1)
                self.assertEqual(saved["sharedDesigns"],before["sharedDesigns"])
                self.assertEqual(saved["overrides"][copy]["core.instance"]["creation"][field],value)
                self.assertNotIn(copy,result["sharedLinks"])
                self.assertEqual(result["sharedLinks"][linked],design)
                self.assertNotIn(copy,edit("undo")["instances"])
                edit("redo")
                self.assertEqual(json.loads(journal.read_bytes())["overrides"][copy],saved["overrides"][copy])
                if preset=="text":
                    cap=saved["overrides"][copy]["text.caption"]
                    self.assertNotEqual(cap["key"],result["localizedCaptions"][linked]["key"])
                    self.assertEqual(cap["original"]["value"],"Reusable wording")
                    self.assertEqual(cap["translations"]["french"]["values"]["text.literal"],"Mot indépendant")
                    self.assertEqual(open_record(folder,"independent-reusable")["overrides"][copy]["core.instance"]["caption"],cap)
                    edit("shared-set",design=design,field="text.literal",value="Changed wording")
                    edit("set",element=copy,field="text.literal",value="Local only")
                    res=edit("reset",element=copy,field="text.literal",resetTarget="baseline")
                    self.assertEqual(res["localizedCaptions"][copy]["translations"]["american"]["values"]["text.literal"],"Reusable wording")
                result=edit("shared-set",design=design,field=field,value=changed)
                self.assertEqual(result["sharedInherited"][linked][field],changed)
                self.assertEqual(json.loads(journal.read_bytes())["overrides"][copy],saved["overrides"][copy])
                edit("set",element=copy,field=field,value=changed)
                edit("reset",element=copy,field=field,resetTarget="baseline")
                original=json.loads(journal.read_bytes())["overrides"][copy]
                self.assertEqual(original["core.instance"]["creation"][field],value)
                self.assertNotIn(field,original)
        raw=journal.read_bytes()
        for options in (dict(sharedInsertion="copy"),dict(sharedDesign=design,sharedInsertion="invalid"),
                        dict(sharedDesign=design,sharedInsertion="copy",preset="container")):
            with self.assertRaises(ValueError):
                edit("insert",**{"preset":"text","parent":MAIN,"language":"american",**options})
            self.assertEqual(journal.read_bytes(),raw)

    def test_independent_heading_logo_text_and_image_navigation_preserve_the_visual_owner(self):
        from authoring import LOGO,HEADING,BACKGROUND_IMAGE,CURSOR_OWNER,FOCUSABLE,RUNTIME_ENABLED
        folder,edit=self.journal_fixture("visual-actions")
        text=edit("insert",parent=MAIN,preset="text")["history"][-1]["element"]
        image=edit("insert",parent=MAIN,preset="image")["history"][-1]["element"]
        selection=[HEADING,LOGO,text,image]
        journal=folder/"installation.json"
        before=json.loads(journal.read_bytes())
        bound=edit("behavior",elements=selection,target="MENUPAGE_OPTIONS")
        self.assertEqual(bound["revision"],before["revision"]+1)
        after=json.loads(journal.read_bytes())
        self.assertEqual(after["originals"],before["originals"])
        self.assertEqual(after.get("hierarchy",{}),before.get("hierarchy",{}))
        for key in selection:
            self.assertEqual(bound["bindings"][key],{"behavior.action":"MENUACTION_CHANGEMENU",
                "behavior.trigger":"activate","behavior.target":"MENUPAGE_OPTIONS"})
            self.assertIn(key,bound["focusOrder"])
            self.assertEqual({f:v for f,v in after["overrides"][key].items() if not f.startswith("behavior.")},
                             before["overrides"].get(key,{}))
        stable=journal.read_bytes()
        for protected in (BACKGROUND_IMAGE,CURSOR_OWNER):
            with self.assertRaises(ValueError):edit("behavior",elements=[image,protected],target="MENUPAGE_NEW_GAME")
            self.assertEqual(journal.read_bytes(),stable)
        edit("set",element=LOGO,field=FOCUSABLE,value=0)
        disabled=edit("set",element=image,field=RUNTIME_ENABLED,value=0)
        self.assertEqual(disabled["overrides"][image][RUNTIME_ENABLED],0)
        cleared=edit("behavior",elements=[HEADING,text],target=None)
        self.assertTrue(all(key not in cleared["bindings"] and key not in cleared["focusOrder"] for key in [HEADING,text]))
        self.assertTrue(all(key in cleared["bindings"] for key in [LOGO,image]))
        self.assertEqual(edit("undo")["bindings"],bound["bindings"])
        self.assertEqual(edit("redo")["bindings"],cleared["bindings"])
        verify_record(open_record(folder,"visual-actions"),"visual-actions")

    def test_hovered_visual_colour_round_trips_shared_and_local_action_state(self):
        from authoring import HEADING, LOGO

        identity = "visual-hover-paint"
        folder, edit = self.journal_fixture(identity)
        journal = folder / "installation.json"
        image = edit("duplicate", element=LOGO)["history"][-1]["element"]
        text = edit("insert", parent=MAIN, preset="text")["history"][-1]["element"]
        inherited, local = [205, 67, 120, 255], [40, 115, 240, 255]
        for owners, field in (((LOGO, image), "state.hovered.image.tint"),
                              ((HEADING, text), "state.hovered.text.color")):
            design = edit("shared-create", element=owners[0], value=field)["history"][-1]["element"]
            for owner in owners:
                edit("shared-apply", element=owner, design=design)
                edit("behavior", element=owner, target="MENUPAGE_OPTIONS")
            initial = edit("shared-set", design=design, field=field, value=inherited)
            normal = {owner: initial["selectionPaints"][owner]["normal"] for owner in owners}
            for owner, peer in (owners, owners[::-1]):
                with self.subTest(owner=owner, field=field):
                    before = open_record(folder, identity)
                    outcome = edit("set", element=owner, field=field, value=local)
                    self.assertEqual(outcome["revision"], before["revision"] + 1)
                    self.assertEqual(outcome["selectionPaints"][owner]["hovered"][field], local)
                    self.assertEqual(outcome["selectionPaints"][peer]["hovered"][field], inherited)
                    self.assertEqual(outcome["selectionPaints"][owner]["normal"], normal[owner])
                    stable = journal.read_bytes()
                    with self.assertRaises(ValueError):
                        edit("set", element=owner, field=field, value=[256, 0, 0, 255])
                    self.assertEqual(journal.read_bytes(), stable)
                    cleared = edit("behavior", element=owner, target=None)
                    self.assertNotIn("hovered", cleared["selectionPaints"][owner])
                    self.assertEqual(open_record(folder, identity)["overrides"][owner][field], local)
                    assigned = edit("behavior", element=owner, target="MENUPAGE_OPTIONS")
                    self.assertEqual(assigned["selectionPaints"][owner]["hovered"][field], local)
                    reset = edit("reset", element=owner, field=field, resetTarget="shared")
                    self.assertEqual(reset["selectionPaints"][owner]["hovered"][field], inherited)
                    self.assertNotIn(field, open_record(folder, identity)["overrides"][owner])
        verify_record(open_record(folder, identity), identity)

    def test_navigation_on_copied_visuals_remaps_focus_and_retains_creation_binding(self):
        from authoring import FOCUSABLE, RUNTIME_ENABLED, FOCUS_DIRECTIONS
        folder,edit=self.journal_fixture("visual-copy")
        text=edit("insert",parent=MAIN,preset="text")["history"][-1]["element"]
        image=edit("insert",parent=MAIN,preset="image")["history"][-1]["element"]
        edit("behavior",elements=[text,image],target="MENUPAGE_OPTIONS")
        direction=sorted(FOCUS_DIRECTIONS)[0]
        edit("set",element=text,field=direction,value=image)
        edit("set",element=image,field=direction,value=text)
        edit("set",element=text,field=FOCUSABLE,value=0)
        last=edit("set",element=image,field=RUNTIME_ENABLED,value=0)
        clip=apply(folder.parent,dict(command="copy-elements",identity="visual-copy",
                   revision=last["revision"],elements=[text,image]))
        for command,kwargs in [("duplicate",dict(elements=[text,image])),("paste",dict(clipboard=clip,parent=MAIN))]:
            result=edit(command,**kwargs)
            added=set(result["instances"])-set(last["instances"])
            self.assertEqual(len(added),2)
            new_text=next(id for id in added if result["instances"][id]["preset"]=="text")
            new_image,=added-{new_text}
            for owner,peer,flag in [(new_text,new_image,FOCUSABLE),(new_image,new_text,RUNTIME_ENABLED)]:
                self.assertEqual(result["interactionOriginals"][owner][direction],peer)
                self.assertEqual(result["originals"][owner][flag],0)
                self.assertEqual(result["bindings"][owner],last["bindings"][text])
            edit("behavior",element=new_text,target=None)
            self.assertEqual(edit("reset",element=new_text,field="behavior.action")["bindings"][new_text],last["bindings"][text])
            edit("undo")
            edit("undo")
            self.assertEqual(edit("undo")["instances"],last["instances"])
        verify_record(open_record(folder,"visual-copy"),"visual-copy")

    def test_duplicate_multiple_roots_remaps_cross_subtree_focus_and_commits_once(self):
        from authoring import FOCUS_DIRECTIONS, INSTANCE
        folder,edit=self.journal_fixture("duplicate-roots")
        def insert(preset,parent):
            return edit("insert",preset=preset,parent=parent)["history"][-1]["element"]
        panel=insert("container",MAIN); child=insert("button",panel); peer=insert("button",MAIN)
        for key in (child,peer):edit("behavior",element=key,target="MENUPAGE_OPTIONS")
        direction=min(FOCUS_DIRECTIONS)
        edit("set",element=child,field=direction,value=peer)
        before=edit("set",element=peer,field=direction,value=child)
        result=edit("duplicate",elements=[peer,panel,child])
        self.assertEqual(result["revision"],before["revision"]+1)
        copies=set(result["instances"])-set(before["instances"])
        self.assertEqual(len(copies),3)
        panel_copy=next(key for key in copies if result["instances"][key]["preset"]=="container")
        child_copy,=result["hierarchy"]["children"][panel_copy]
        peer_copy,=copies-{panel_copy,child_copy}
        for source,new in [(panel,panel_copy),(peer,peer_copy)]:
            siblings=result["hierarchy"]["children"][MAIN]
            self.assertEqual(siblings[siblings.index(source)+1],new)
        journal=folder/"installation.json"
        raw=json.loads(journal.read_bytes())
        self.assertEqual(set(raw["history"][-1]["subtree"]["roots"]),{panel_copy,peer_copy})
        self.assertEqual(raw["overrides"][child_copy][INSTANCE]["creation"][direction],peer_copy)
        self.assertEqual(raw["overrides"][peer_copy][INSTANCE]["creation"][direction],child_copy)
        self.assertEqual(edit("undo")["instances"],before["instances"])
        self.assertEqual(edit("redo")["instances"],result["instances"])
        edit("lock",element=child,value=True)
        unchanged=journal.read_bytes()
        with self.assertRaises(ValueError):edit("duplicate",elements=[panel,peer])
        self.assertEqual(journal.read_bytes(),unchanged)

    def test_selection_parent_reset_restores_different_destinations_in_one_revision(self):
        from authoring import LOGO
        from visual_hierarchy import IDENTITY, multiply
        folder, edit = self.journal_fixture("selection-parents")
        journal = folder / "installation.json"

        def insert(preset, parent):
            return edit("insert", preset=preset, parent=parent)["history"][-1]["element"]

        group = insert("container", MAIN)
        child = insert("image", group)
        target = insert("container", MAIN)
        edit("set", element=group, field="transform.rotation", value=17.25)
        edit("set", element=target, field="layout.x", value=105.32)
        moved = edit("hierarchy", elements=[LOGO, child], parent=target, index=0)
        move_record = json.loads(journal.read_bytes())
        reset = dict(elements=[LOGO, child], field="core.parent")
        edit("lock", element=group, value=True)
        locked = journal.read_bytes()
        with self.assertRaisesRegex(ValueError, "Unlock"):
            edit("reset", **reset)
        self.assertEqual(journal.read_bytes(), locked)
        edit("lock", element=group, value=False)
        revision = json.loads(journal.read_bytes())["revision"]
        after = edit("reset", **reset)
        saved = json.loads(journal.read_bytes())
        self.assertEqual((saved["revision"], saved["history"][-1]["scope"]), (revision + 1, "hierarchy"))
        for owner, parent in ((LOGO, MAIN), (child, group)):
            self.assertEqual(after["hierarchy"]["parents"][owner], parent)
            def frame(state):
                view = state["hierarchy"]
                return multiply(view["containerWorld"][view["parents"][owner]], view["frames"].get(owner, IDENTITY))
            for actual, expected in zip(frame(after), frame(moved)):
                self.assertAlmostEqual(actual, expected)
        self.assertEqual(after["focusOrder"], moved["focusOrder"])
        unchanged = journal.read_bytes()
        self.assertEqual(edit("reset", **reset)["revision"], revision + 1)
        self.assertEqual(journal.read_bytes(), unchanged)
        self.assertEqual(edit("undo")["hierarchy"], moved["hierarchy"])
        self.assertEqual(json.loads(journal.read_bytes())["overrides"], move_record["overrides"])
        self.assertEqual(edit("redo")["hierarchy"], after["hierarchy"])
        self.assertEqual(open_record(folder, "selection-parents")["overrides"], saved["overrides"])

    def test_selection_parent_reset_checks_cycles_in_the_resulting_tree(self):
        folder, edit = self.journal_fixture("parent-cycle")
        journal = folder / "installation.json"
        outer = edit("insert", preset="container", parent=MAIN)["history"][-1]["element"]
        original = edit("insert", preset="container", parent=outer)
        inner = original["history"][-1]["element"]
        edit("hierarchy", elements=[inner], parent=MAIN, index=0)
        inverted = edit("hierarchy", elements=[outer], parent=inner, index=0)
        before = journal.read_bytes()
        with self.assertRaisesRegex(ValueError, "descendants"):
            edit("reset", elements=[inner], field="core.parent")
        self.assertEqual(journal.read_bytes(), before)
        restored = edit("reset", elements=[inner, outer], field="core.parent")
        self.assertEqual(restored["hierarchy"], original["hierarchy"])
        self.assertEqual(edit("undo")["hierarchy"], inverted["hierarchy"])
        self.assertEqual(edit("redo")["hierarchy"], original["hierarchy"])

    def test_selection_stacking_edges_preserve_each_sibling_group_and_pose(self):
        from authoring import LOGO, HEADING
        folder,edit=self.journal_fixture("stacking")
        def insert(preset,parent):
            return edit("insert",preset=preset,parent=parent)["history"][-1]["element"]
        panel=insert("container",MAIN)
        child=insert("text",panel)
        other=insert("button",panel)
        third=insert("text",panel)
        initial=edit("rename",element=child,value="Child")
        chosen=[child,LOGO,third]
        front=edit("order-selection",elements=chosen,edge="front")
        self.assertEqual(front["hierarchy"]["order"][-1],LOGO)
        self.assertEqual(front["hierarchy"]["children"][panel],[other,child,third])
        self.assertEqual(front["hierarchy"]["parents"],initial["hierarchy"]["parents"])
        self.assertEqual(front["hierarchy"]["frames"],initial["hierarchy"]["frames"])
        self.assertEqual(front["focusOrder"],initial["focusOrder"])
        journal=folder/"installation.json";unchanged=journal.read_bytes()
        self.assertEqual(edit("order-selection",elements=chosen,edge="front")["revision"],front["revision"])
        self.assertEqual(journal.read_bytes(),unchanged)
        back=edit("order-selection",elements=[panel,child,LOGO],edge="back")
        self.assertEqual(set(back["hierarchy"]["order"][:2]),{panel,LOGO})
        self.assertEqual(back["hierarchy"]["children"][panel],front["hierarchy"]["children"][panel])
        edit("undo")
        restored=edit("undo")
        self.assertEqual(restored["hierarchy"],initial["hierarchy"])
        edit("lock",element=other,value=True)
        locked=journal.read_bytes()
        with self.assertRaises(ValueError):edit("order-selection",elements=[panel,HEADING],edge="front")
        self.assertEqual(journal.read_bytes(),locked)

    def test_selection_sibling_index_edits_and_resets_each_parent_atomically(self):
        from authoring import HEADING, LOGO
        folder, edit = self.journal_fixture("selection-rank")
        journal = folder / "installation.json"
        group = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
        first, second, third = [edit("insert", parent=group, preset=preset)["history"][-1]["element"]
                                for preset in ("image", "text", "button")]
        chosen = [third, LOGO, first, HEADING]
        initial = state_for_ui(open_record(folder, "selection-rank"))["hierarchy"]
        revision = json.loads(journal.read_bytes())["revision"]
        moved = edit("order-selection", elements=chosen, index=1)
        self.assertEqual(moved["revision"], revision + 1)
        self.assertEqual(moved["hierarchy"]["order"][1:3], [HEADING, LOGO])
        self.assertEqual(moved["hierarchy"]["children"][group], [second, first, third])
        self.assertEqual(moved["hierarchy"]["frames"], initial["frames"])
        self.assertEqual(moved["hierarchy"]["parents"], initial["parents"])
        unchanged = journal.read_bytes()
        for invalid in (dict(index=2), dict(index=1.24), dict(index=True), dict(index=1, edge="front")):
            with self.assertRaises(ValueError):
                edit("order-selection", elements=chosen, **invalid)
            self.assertEqual(journal.read_bytes(), unchanged)
        self.assertEqual(edit("order-selection", elements=chosen, index=1)["revision"], revision + 1)
        self.assertEqual(journal.read_bytes(), unchanged)
        self.assertEqual(edit("undo")["hierarchy"], initial)
        self.assertEqual(edit("redo")["hierarchy"], moved["hierarchy"])
        restored = edit("reset", elements=chosen, field="core.order")
        self.assertEqual(restored["hierarchy"]["children"][group], [first, second, third])
        for source in (HEADING, LOGO):
            self.assertEqual(restored["hierarchy"]["order"].index(source), initial["baseline"][source])
        self.assertEqual(edit("undo")["hierarchy"], moved["hierarchy"])
        self.assertEqual(edit("redo")["hierarchy"], restored["hierarchy"])

    def test_delete_selected_subtrees_repairs_focus_and_preserves_reparented_survivors(self):
        from authoring import LOGO, INSTANCE, DEFAULT_FOCUS, FOCUS_DIRECTIONS, BACKGROUND_IMAGE
        folder, edit = self.journal_fixture("delete")
        journal = folder/"installation.json"
        def insert(preset, parent):
            return edit("insert", preset=preset, parent=parent)["history"][-1]["element"]
        parent = insert("container", MAIN)
        leaf = insert("button", parent)
        survivor = insert("text", parent)
        outside = insert("button", MAIN)
        for button in (leaf, outside):
            edit("behavior",element=button,target="MENUPAGE_OPTIONS")
        edit("hierarchy",elements=[survivor],parent=MAIN,index=0)
        direction = min(FOCUS_DIRECTIONS)
        edit("set",element=outside,field=direction,value=leaf)
        edit("set",element=MAIN,field=DEFAULT_FOCUS,value=leaf)
        start = journal.read_bytes()
        captured = apply(folder.parent,dict(command="copy-elements",elements=[outside],identity="delete",
                                            revision=json.loads(start)["revision"]))
        with self.assertRaisesRegex(ValueError,"default focus"):
            edit("delete", elements=[parent])
        self.assertEqual(journal.read_bytes(),start)
        edit("set",element=MAIN,field=DEFAULT_FOCUS,value=outside)
        edit("lock",element=leaf,value=True)
        for selection in ([parent], [BACKGROUND_IMAGE], [outside]):
            with self.assertRaises(ValueError):
                edit("delete",elements=selection)
        edit("lock",element=leaf,value=False)
        before = json.loads(journal.read_bytes())
        deleted = edit("delete",elements=[leaf,LOGO,parent])
        self.assertEqual(deleted["revision"],before["revision"]+1)
        self.assertNotIn(leaf,deleted["instances"])
        self.assertNotIn(parent,deleted["hierarchy"]["preorder"])
        self.assertNotIn(LOGO,deleted["hierarchy"]["preorder"])
        self.assertIn(survivor,deleted["instances"])
        self.assertEqual(deleted["hierarchy"]["parents"][survivor],MAIN)
        self.assertNotIn(leaf,deleted["focusOrder"])
        self.assertNotEqual(deleted["interactionOverrides"].get(outside,{}).get(direction),leaf)
        self.assertEqual(deleted["interactionOverrides"][MAIN][DEFAULT_FOCUS],outside)
        after=json.loads(journal.read_bytes())
        self.assertEqual(after["originals"],before["originals"])
        verify_record(after,"delete")
        import copy
        for corrupt in ("missing-event","unrelated-field","stale-source"):
            altered=copy.deepcopy(after)
            event=altered["history"][-1]
            if corrupt=="missing-event":
                del event["subtree"]
            elif corrupt=="unrelated-field":
                event["subtree"]["runtime"][outside]["after"][X]=399
            else:
                altered["editor"][LOGO]={"core.name":"stale logo"}
            with self.assertRaises(ValueError):verify_record(altered,"delete")
        deleted_bytes = journal.read_bytes()
        with self.assertRaisesRegex(ValueError,"focus target"):
            edit("paste",parent=MAIN,clipboard=captured)
        self.assertEqual(journal.read_bytes(),deleted_bytes)
        with patch("authoring.verify_dictionary",side_effect=ValueError("Dictionary changed")):
            with self.assertRaisesRegex(ValueError,"Dictionary changed"):edit("undo",imageDictionary="stale")
        self.assertEqual(journal.read_bytes(),deleted_bytes)
        with patch("authoring.verify_dictionary"):
            undone=edit("undo",imageDictionary="connected")
        self.assertEqual(undone["hierarchy"]["parents"][survivor],MAIN)
        self.assertEqual(undone["interactionOverrides"][outside][direction],leaf)
        restored=json.loads(journal.read_bytes())
        for key in ("overrides","editor","hierarchy","originals"):
            self.assertEqual(restored.get(key,{}),before.get(key,{}))
        redone=edit("redo")
        self.assertEqual(redone["hierarchy"],deleted["hierarchy"])
        self.assertEqual(open_record(folder,"delete")["overrides"],after["overrides"])
        inserted=insert("image",MAIN)
        self.assertNotEqual(inserted,LOGO)
        self.assertNotIn(LOGO,edit("duplicate",element=inserted)["hierarchy"]["preorder"])

    def test_subtree_paste_and_deletion_undo_validate_saved_image_bytes(self):
        import struct
        import zlib
        from imported_images import PNG
        from authoring import IMAGE_SOURCE
        folder,edit=self.journal_fixture("subtree-image")
        def chunk(kind,data):
            return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data))
        png=folder.parent/"fixture.png"
        png.write_bytes(PNG+chunk(b"IHDR",struct.pack(">2I5B",1,1,8,6,0,0,0))+
                        chunk(b"IDAT",zlib.compress(bytes([0,11,22,33,255])))+chunk(b"IEND",b""))
        asset,=edit("image-import",selected=str(png))["imageAssets"]
        owner=edit("insert",parent=MAIN,preset="image")["history"][-1]["element"]
        with patch("authoring.verify_dictionary"):
            state=edit("set",element=owner,field=IMAGE_SOURCE,value=asset)
        clip=apply(folder.parent,dict(command="copy-elements",elements=[owner],identity="subtree-image",revision=state["revision"]))
        path=folder/"assets"/(state["imageAssets"][asset]["raster"]+".rgba")
        original=path.read_bytes();changed=bytes([original[0]^255])+original[1:]
        journal=folder/"installation.json";before=journal.read_bytes()
        with patch("authoring.verify_dictionary"):
            path.write_bytes(changed)
            with self.assertRaisesRegex(ValueError,"Replace Image"):edit("paste",parent=MAIN,clipboard=clip)
            self.assertEqual(journal.read_bytes(),before)
            path.write_bytes(original)
            pasted=edit("paste",parent=MAIN,clipboard=clip)["history"][-1]["element"]
            edit("delete",elements=[pasted])
            deleted=journal.read_bytes()
            path.write_bytes(changed)
            with self.assertRaisesRegex(ValueError,"Replace Image"):edit("undo")
            self.assertEqual(journal.read_bytes(),deleted)
            path.write_bytes(original)
            self.assertIn(pasted,edit("undo")["instances"])

    def test_source_deletion_respects_required_focus_and_rejects_later_edits(self):
        from authoring import LOGO,DEFAULT_FOCUS,BACKDROP_OWNER
        folder,edit=self.journal_fixture("source-delete")
        first,second,last=ROW_IDS
        initial=edit("rename",element=last,value="Exit menu")
        for owner in (first,BACKDROP_OWNER):
            with self.assertRaises(ValueError):edit("delete",elements=[owner])
        state=edit("delete",elements=[LOGO,last])
        self.assertEqual(set(state["hierarchy"]["removed"]),{LOGO,last})
        self.assertNotIn(last,state["focusOrder"])
        self.assertFalse(any(row["owner"]==LOGO for rows in state["imageUses"].values() for row in rows))
        self.assertNotIn(last,state["editor"])
        unchanged=(folder/"installation.json").read_bytes()
        for command,fields in [("set",dict(element=LOGO,field=X,value=77)),
                               ("rename",dict(element=last,value="Gone")),("delete",dict(elements=[last])),
                               ("set",dict(element=MAIN,field=DEFAULT_FOCUS,value=last))]:
            with self.assertRaises(ValueError):edit(command,**fields)
            self.assertEqual((folder/"installation.json").read_bytes(),unchanged)
        edit("hierarchy",elements=[second],parent=MAIN,index=0)
        token=edit("insert",parent=MAIN,preset="text")["history"][-1]["element"]
        copied=edit("duplicate",element=token)
        self.assertEqual(set(copied["hierarchy"]["removed"]),{LOGO,last})
        for _ in range(3):edit("undo")
        with patch("authoring.verify_dictionary"):
            restored=edit("undo",imageDictionary="connected")
        self.assertEqual(restored["focusOrder"],initial["focusOrder"])
        self.assertEqual(restored["editor"][last],initial["editor"][last])
        self.assertEqual(restored["hierarchy"]["preorder"],initial["hierarchy"]["preorder"])
        self.assertEqual(restored["imageUses"],initial["imageUses"])

    def test_clipboard_keeps_copied_subtrees_and_remaps_each_paste_atomically(self):
        from authoring import INSTANCE,TEXT_CAPTION,BACKGROUND_IMAGE,FOCUS_DIRECTIONS
        folder,edit=self.journal_fixture("clipboard")
        journal=folder/"installation.json"
        def insert(preset,parent):
            return edit("insert",parent=parent,preset=preset)["history"][-1]["element"]
        paper=insert("container",MAIN)
        button=insert("button",paper)
        peer=insert("button",MAIN)
        for item in (button,peer):edit("behavior",element=item,target="MENUPAGE_OPTIONS")
        edit("set",element=button,field=X,value=86.25)
        nav=next(iter(sorted(FOCUS_DIRECTIONS)))
        edit("set",element=button,field=nav,value=peer)
        bytes_before=journal.read_bytes();raw=json.loads(bytes_before)
        def capture(ids):
            return apply(folder.parent,dict(command="copy-elements",identity="clipboard",revision=raw["revision"],elements=ids))
        with self.assertRaisesRegex(ValueError,"copied"):
            capture([BACKGROUND_IMAGE])
        clip=capture([peer,button,paper])
        self.assertEqual(len(clip["roots"]),2)
        self.assertEqual(journal.read_bytes(),bytes_before)
        import copy
        for slot,change in (("base","other-installation"),("roots",[]),("parentWorld",{})):
            bad={**clip,slot:change}
            with self.assertRaises(ValueError):edit("paste",parent=MAIN,clipboard=bad)
            self.assertEqual(journal.read_bytes(),bytes_before)
        malformed=copy.deepcopy(clip)
        malformed["children"][paper].append(paper)
        with self.assertRaises(ValueError):edit("paste",parent=MAIN,clipboard=malformed)
        self.assertEqual(journal.read_bytes(),bytes_before)
        edit("set",element=button,field=X,value=125)
        dest=insert("container",MAIN)
        edit("lock",element=dest,value=True)
        locked=journal.read_bytes()
        with self.assertRaisesRegex(ValueError,"Unlock"):
            edit("paste",parent=dest,clipboard=clip)
        self.assertEqual(journal.read_bytes(),locked)
        edit("lock",element=dest,value=False)
        before=json.loads(journal.read_bytes());copied=[]
        for _ in range(2):
            state=edit("paste",parent=dest,clipboard=clip);record=json.loads(journal.read_bytes())
            inserted=set(record["overrides"])-set(before["overrides"])
            self.assertEqual(len(inserted),3)
            group=next(key for key in inserted if record["overrides"][key][INSTANCE]["preset"]=="container")
            child,=state["hierarchy"]["children"][group]
            other,=inserted-{group,child}
            self.assertEqual(record["overrides"][child][INSTANCE]["creation"][X],86.25)
            self.assertEqual(record["overrides"][child][INSTANCE]["creation"][nav],other)
            self.assertEqual(state["hierarchy"]["parents"][other],dest)
            self.assertEqual(record["overrides"][button][X],125)
            caption=record["overrides"][child][TEXT_CAPTION]["key"]
            self.assertEqual(state["captionOriginals"][child]["text.key"], caption)
            self.assertNotIn(caption,copied);copied.append(caption)
            self.assertEqual(record["revision"],before["revision"]+1)
            before=record
        undo=edit("undo")
        self.assertNotIn(group,undo["instances"])
        self.assertNotIn(child,undo["instances"])
        self.assertNotIn(other,undo["instances"])
        edit("redo")
        self.assertEqual(open_record(folder,"clipboard")["overrides"],before["overrides"])

    def test_paste_converts_the_captured_parent_frame_without_resizing(self):
        import visual_hierarchy as visual
        from authoring import INSTANCE
        folder,edit=self.journal_fixture("paste-world")
        def insert(preset,parent):
            return edit("insert",parent=parent,preset=preset)["history"][-1]["element"]
        source=insert("container",MAIN);target=insert("container",MAIN);child=insert("image",source)
        for owner,values in [(source,{X:56,Y:71,"transform.rotation":43}),(target,{X:160,Y:28,"transform.rotation":-24}),
                             (child,{X:29.25,Y:31.75,WIDTH:47.5,HEIGHT:68.25})]:
            for field,value in values.items():state=edit("set",element=owner,field=field,value=value)
        world=state["hierarchy"]["containerWorld"][source]
        expected=visual.transform_point(world,29.25,31.75)
        clip=apply(folder.parent,dict(identity="paste-world",revision=state["revision"],command="copy-elements",elements=[child]))
        edit("set",element=source,field="transform.rotation",value=80)
        pasted=edit("paste",parent=target,clipboard=clip)
        owner=pasted["history"][-1]["element"];creation=open_record(folder,"paste-world")["overrides"][owner][INSTANCE]["creation"]
        current=pasted["hierarchy"]["containerWorld"][target]
        position=visual.transform_point(current,creation[X],creation[Y])
        for got,want in zip(position,expected):self.assertAlmostEqual(got,want)
        self.assertEqual((creation[WIDTH],creation[HEIGHT]),(47.5,68.25))
        restored=visual.multiply(current,pasted["hierarchy"]["frames"][owner])
        for got,want in zip(restored,world):self.assertAlmostEqual(got,want)

    def test_pasting_stock_artwork_requires_current_dictionary_without_touching_the_source(self):
        from authoring import LOGO,INSTANCE,IMAGE_SOURCE
        folder,edit=self.journal_fixture("clipboard-art")
        state=edit("set",element=LOGO,field=X,value=15)
        raw=(folder/"installation.json").read_bytes()
        clip=apply(folder.parent,dict(command="copy-elements",identity="clipboard-art",revision=state["revision"],elements=[LOGO]))
        self.assertEqual((folder/"installation.json").read_bytes(),raw)
        with patch("authoring.verify_dictionary",side_effect=ValueError("Dictionary changed")):
            with self.assertRaisesRegex(ValueError,"Dictionary changed"):
                edit("paste",parent=MAIN,clipboard=clip,imageDictionary="obsolete")
        self.assertEqual((folder/"installation.json").read_bytes(),raw)
        with patch("authoring.verify_dictionary") as checked:
            result=edit("paste",parent=MAIN,clipboard=clip,imageDictionary="connected")
            checked.assert_called_with(folder.parent,"connected",{"FRONTEN1/vc_logo", "FRONTEN1/vc_logom"})
        pasted=result["history"][-1]["element"]
        record=open_record(folder,"clipboard-art")
        self.assertEqual(record["overrides"][pasted][INSTANCE]["creation"][IMAGE_SOURCE],"FRONTEN1/vc_logo")
        self.assertEqual(record["overrides"][LOGO][X],15)
        edit("undo")
        before=(folder/"installation.json").read_bytes()
        with patch("authoring.verify_dictionary",side_effect=ValueError("Dictionary changed")):
            with self.assertRaisesRegex(ValueError,"Dictionary changed"):edit("redo",imageDictionary="obsolete")
        self.assertEqual((folder/"installation.json").read_bytes(),before)
        with patch("authoring.verify_dictionary"):
            restored=edit("redo",imageDictionary="connected")
            self.assertIn(pasted,restored["instances"])

    def test_shared_highlight_owned_geometry_and_material_respect_source_context(self):
        from authoring import HIGHLIGHT_AXES,HIGHLIGHT_INSETS,HIGHLIGHT_GEOMETRY,FRAME_TEXTURE,FRAME_UVS
        folder,edit=self.journal_fixture("shared-highlight-paint")
        owner=HIGHLIGHT_OWNER
        design=edit("shared-create",element=owner,value="Focus treatment")["history"][-1]["element"]
        edit("shared-apply",element=owner,design=design)
        journal=folder/"installation.json"
        def shared(field,value):
            return edit("shared-set",design=design,field=field,value=value)
        def reject(message,fn):
            before=journal.read_bytes()
            with self.assertRaisesRegex(ValueError,message):fn()
            self.assertEqual(journal.read_bytes(),before)
        def verify(field,value):
            state=shared(field,value)
            self.assertEqual(state["sharedDesigns"][design]["fields"][field],value)
            self.assertEqual(state["sharedInherited"][owner][field],value)
            self.assertEqual(set(json.loads(journal.read_bytes())["overrides"]),{owner})
            return state

        reject("Authored Offsets",lambda:shared(HIGHLIGHT_AXES[0],8))
        verify(HIGHLIGHT_GEOMETRY,1)
        for index,field in enumerate((*HIGHLIGHT_AXES,*HIGHLIGHT_INSETS)):
            verify(field,index+0.5)
        state=edit("set",element=owner,field=HIGHLIGHT_AXES[0],value=6.75)
        self.assertEqual(state["overrides"][owner][HIGHLIGHT_AXES[0]],6.75)
        edit("reset",element=owner,field=HIGHLIGHT_AXES[0],resetTarget="shared")
        reject("Background Image",lambda:shared("surface.fill",2))
        reject("Image fill",lambda:shared(FRAME_UVS[0],0.2))
        reject("border",lambda:shared("surface.borderWidth",3.5))
        with patch("authoring.verify_dictionary",side_effect=ValueError("Dictionary changed")):
            reject("Dictionary changed",lambda:shared(FRAME_TEXTURE,"FRONTEN1/background"))
        with patch("authoring.verify_dictionary"):
            verify(FRAME_TEXTURE,"FRONTEN1/background")
            verify("surface.fill",2)
            verify("image.address",1)
            verify("image.filter",0)
            for index,field in enumerate(FRAME_UVS):
                verify(field,(index+1)/10)
            edit("set",element=owner,field=FRAME_UVS[0],value=-0.25)
            reject("Clamp",lambda:shared("image.address",3))
            edit("reset",element=owner,field=FRAME_UVS[0],resetTarget="shared")
            verify("image.address",3)
            verify("surface.border",1)
            verify("surface.borderWidth",4.25)
            verify("surface.borderStyle",1)
            verify("surface.strokePosition",2)
            final=verify("surface.borderColor",[34,78,91,198])
            fields=final["sharedDesigns"][design]["fields"]
            state=edit("shared-detach",element=owner)
            self.assertEqual(json.loads(journal.read_bytes())["overrides"][owner],fields)
            edit("undo")
            self.assertEqual(open_record(folder,"shared-highlight-paint")["sharedDesigns"][design]["fields"],fields)

    def test_shared_backdrop_layout_preserves_child_draws_and_locked_geometry(self):
        from authoring import BACKDROP_OWNER,BACKGROUND_IMAGE,ASPECT_LOCK,IMAGE_GEOMETRY
        folder,edit=self.journal_fixture("shared-backdrop-layout")
        owner=BACKDROP_OWNER
        journal=folder/"installation.json"
        design=edit("shared-create",element=owner,value="Backdrop layout")["history"][-1]["element"]
        edit("shared-apply",element=owner,design=design)
        before=journal.read_bytes()
        with self.assertRaisesRegex(ValueError,"Fixed"):
            edit("shared-set",design=design,field=WIDTH,value=450)
        self.assertEqual(journal.read_bytes(),before)
        edit("shared-set",design=design,field=SIZING,value=FIXED)
        edits={X:18.25,Y:42.75,WIDTH:400,HEIGHT:280,"layout.constraintX":1,"layout.constraintY":1,
               "transform.rotation":31.25,"transform.flipX":1,"transform.flipY":1,
               "layout.minWidth":120,"layout.maxWidth":600,"layout.minHeight":85,"layout.maxHeight":420,
               "layout.overflow":1,PAD_LEFT:18,PAD_RIGHT:9,PAD_TOP:10,PAD_BOTTOM:12}
        for field,value in edits.items():
            state=edit("shared-set",design=design,field=field,value=value)
            self.assertEqual(state["sharedInherited"][owner][field],value)
        self.assertEqual(len(edits)+1,19)
        state=edit("shared-set-fields",design=design,fields={PAD_RIGHT:13,PAD_LEFT:13})
        self.assertEqual(state["sharedInherited"][owner][PAD_RIGHT],13)
        edit("lock",element=BACKGROUND_IMAGE,value=True)
        before=journal.read_bytes()
        with self.assertRaisesRegex(ValueError,"Unlock"):
            edit("shared-set-fields",design=design,fields={PAD_RIGHT:19,PAD_LEFT:19})
        with self.assertRaisesRegex(ValueError,"Unlock"):
            edit("shared-set",design=design,field="transform.rotation",value=22.5)
        self.assertEqual(journal.read_bytes(),before)
        edit("lock",element=BACKGROUND_IMAGE,value=False)
        edit("set",element=owner,field=ASPECT_LOCK,value=1)
        state=edit("set",element=owner,field=WIDTH,value=375)
        self.assertEqual(state["overrides"][owner][HEIGHT],262.5)
        edit("reset",element=owner,field=WIDTH,resetTarget="shared")
        edit("reset",element=owner,field=HEIGHT,resetTarget="shared")
        state=edit("resize-selection",elements=[owner],transforms={owner:dict(x=18.25,y=42.75,width=300,height=210)})
        self.assertEqual(state["overrides"][owner][WIDTH],300)
        self.assertNotIn(X,state["overrides"][owner])
        self.assertNotIn(BACKGROUND_IMAGE,state["overrides"])
        state=edit("undo")
        self.assertEqual(state["sharedInherited"][owner][WIDTH],400)
        state=edit("shared-set",design=design,field=SIZING,value=CONTENT)
        state=edit("shared-set",design=design,field=SIZING,value=FIXED)
        self.assertEqual(state["sharedInherited"][owner][HEIGHT],280)
        self.assertEqual(open_record(folder,"shared-backdrop-layout")["sharedDesigns"][design]["fields"][X],18.25)

    @patch("authoring.verify_dictionary")
    def test_all_source_style_fields_capture_clone_and_recover_without_changing_the_source_tree(self, dictionary):
        from authoring import SOURCE_STYLE,APPEARANCE_FIELDS,image_source_field
        folder,edit=self.journal_fixture("source-style-capture")
        # Build a small private archive from the original player clumps. The
        # selected member and the stock Reset member exercise the real reader.
        models=folder.parent/"models"
        models.mkdir()
        source=ROOT/"game-data"/"models"
        shutil.copyfile(source/"fronten2.txd",models/"fronten2.txd")
        with (source/"gta3.img").open("rb") as installed, (models/"gta3.img").open("wb") as archive, (models/"gta3.dir").open("wb") as directory:
            for sector,count,name in struct.iter_unpack("<II24s",(source/"gta3.dir").read_bytes()):
                if name.split(b"\0")[0].lower() not in (b"player.dff",b"player2.dff"):
                    continue
                installed.seek(sector*2048)
                directory.write(struct.pack("<II24s",archive.tell()//2048,count,name))
                archive.write(installed.read(count*2048))
        journal=folder/"installation.json"
        checked=set()
        skin_sample={
            "layout.x":20, "layout.y":30, "layout.width":585.25, "layout.height":395.5,
            "sp.skin.rowHeight":10.25, "sp.skin.bodyTop":80.5, "sp.skin.dateRight":64,
            "sp.skin.nameLeft":225, "sp.skin.scrollWidth":20, "sp.skin.buttonHeight":18,
            "sp.skin.buttonTexture":65, "sp.skin.panel.left":201, "sp.skin.panel.top":59,
            "sp.skin.panel.right":37, "sp.skin.panel.bottom":96, "sp.skin.rows":22,
            "sp.skin.preview.fov":48.25, "sp.skin.preview.x":1.57, "sp.skin.preview.y":-0.48,
            "sp.skin.preview.z":8.63, "sp.skin.preview.turn":-4.25, "sp.skin.preview.tick":13,
            "sp.skin.preview.clip":0,
            "sp.skin.model":"models/gta3.img#player2.dff",
            "sp.skin.upOff.texture":"FRONTEN2/downOn","sp.skin.upOn.texture":"FRONTEN2/downOff",
            "sp.skin.downOff.texture":"FRONTEN2/upOn","sp.skin.downOn.texture":"FRONTEN2/upOff",
        }
        radio_sample = {"image.source":"FRONTEN2/flash", "image.mask":"FRONTEN2/flasha",
                        "state.selected.image.source":"FRONTEN2/kchat"}
        for kind,descriptor in SOURCE_STYLE.items():
            owner=descriptor["owner"]
            state=edit("shared-create",element=owner,value="Source "+kind)
            design=state["history"][-1]["element"]
            hierarchy=state["hierarchy"]
            captured={}
            for field in descriptor["fields"]:
                source_field = image_source_field(owner) if kind == "radio-station" and field == "image.source" else field
                original = json.loads(journal.read_bytes())["originals"][owner]
                if field in ("layout.constraintX", "layout.constraintY"):
                    self.assertEqual(original[field], 0)
                    value = 4 if field == "layout.constraintX" else 3
                elif kind == "radio-station" and field in radio_sample:
                    value = radio_sample[field]
                elif field == "sp.map.viewportClip":
                    value = 0
                elif field=="surface.backImage" or kind=="slider" and field in ("meter.trackImage","meter.fillImage","meter.thumbImage"):
                    value="FRONTEN1/background"
                elif field=="surface.fill" and kind=="highlight":
                    value=2
                elif field=="image.address":
                    value=1
                elif field=="image.filter":
                    value=0
                elif field.startswith("uv."):
                    value=0.25
                elif field in APPEARANCE_FIELDS:
                    value=[115,66,187,223]
                elif kind in ("skin-list","skin-scrollbar","player-preview","skin-scroll-up","skin-scroll-down"):
                    value=skin_sample[field]
                elif field in ("highlight.shadow","motion.style","sp.highlight.fade"):
                    value=1
                elif field=="surface.opacity":
                    value=0.68
                elif field == "layout.overflow":
                    value=0
                elif field.startswith("layout.max"):
                    value=800 if kind=="backdrop" else 100
                else:
                    value=original[source_field]+1
                state=edit("shared-set",design=design,field=field,value=value)
                if kind=="slider" and field=="meter.gap":
                    captured.pop("sp.bars.width", None)
                captured[field]=value
                self.assertEqual(state["sharedDesigns"][design]["fields"][field],value)
                self.assertEqual(state["hierarchy"],hierarchy)
                checked.add((owner,field))
            copy=edit("shared-duplicate",design=design,value="Second "+kind)["history"][-1]["element"]
            state=edit("shared-apply",element=owner,design=copy)
            self.assertEqual(state["sharedDesigns"][copy]["baseline"],captured)
            if kind == "radio-station":
                expected = {**captured, image_source_field(owner):captured["image.source"]}
                del expected["image.source"]
            else:
                expected = captured
            self.assertEqual(state["sharedInherited"][owner],expected)
            before=journal.read_bytes()
            with self.assertRaisesRegex(ValueError,"Detach"):
                edit("shared-delete",design=copy)
            self.assertEqual(journal.read_bytes(),before)
            edit("lock",element=owner,value=True)
            with self.assertRaisesRegex(ValueError,"unlock"):
                edit("shared-detach",element=owner)
            edit("lock",element=owner,value=False)
            state=edit("shared-detach",element=owner)
            self.assertEqual(state["hierarchy"],hierarchy)
            edit("shared-delete",design=copy)
            edit("undo")
            self.assertEqual(open_record(folder,"source-style-capture")["sharedDesigns"][copy]["fields"],captured)
        dictionary.assert_called()
        original_owners = {SOURCE_STYLE[kind]["owner"] for kind in ("backdrop","highlight","highlight-shadow","cursor")}
        self.assertEqual(sum(owner in original_owners for owner,_ in checked),76)
        skin_owners={SOURCE_STYLE[kind]["owner"] for kind in ("skin-list","skin-scrollbar","player-preview","skin-scroll-up","skin-scroll-down")}
        self.assertEqual({field for owner,field in checked if owner in skin_owners},
                         skin_sample.keys() | {"sp.skin.list","sp.skin.current","sp.skin.applied","sp.skin.normal",
                                               "sp.skin.track","sp.skin.preview.ambient"})
        self.assertEqual(checked,{(spec["owner"],field) for spec in SOURCE_STYLE.values() for field in spec["fields"]})

    def test_shared_cursor_dimensions_respect_local_aspect_hotspot_and_sprite_geometry(self):
        from authoring import CURSOR_OWNER,ASPECT_LOCK
        folder,edit=self.journal_fixture("source-cursor-shared-size")
        journal=folder/"installation.json"
        owner=CURSOR_OWNER
        design=edit("shared-create",element=owner,value="Pointer geometry")["history"][-1]["element"]
        edit("shared-apply",element=owner,design=design)
        edit("shared-set",design=design,field="sp.cursor.width",value=60)
        edit("shared-set",design=design,field="sp.cursor.height",value=30)
        edit("set",element=owner,field=ASPECT_LOCK,value=1)
        state=edit("set",element=owner,field="sp.cursor.width",value=80)
        self.assertEqual(state["overrides"][owner]["sp.cursor.height"],40)
        edit("set",element=owner,field="sp.cursor.hotX",value=72)
        edit("reset",element=owner,field="sp.cursor.height",resetTarget="shared")
        before=journal.read_bytes()
        with self.assertRaisesRegex(ValueError,"Hotspot"):
            edit("reset",element=owner,field="sp.cursor.width",resetTarget="shared")
        self.assertEqual(journal.read_bytes(),before)
        edit("reset",element=owner,field="sp.cursor.hotX",resetTarget="shared")
        edit("reset",element=owner,field="sp.cursor.width",resetTarget="shared")
        edit("set",element=owner,field="layout.maxWidth",value=70)
        before=journal.read_bytes()
        with self.assertRaisesRegex(ValueError,"fit within its size limits"):
            edit("shared-set",design=design,field="sp.cursor.width",value=90)
        self.assertEqual(journal.read_bytes(),before)
        edit("shared-set",design=design,field="sp.cursor.width",value=67.125)
        self.assertEqual(open_record(folder,"source-cursor-shared-size")["sharedDesigns"][design]["fields"]["sp.cursor.width"],67.13)

    def test_source_part_shared_style_associations_keep_parent_roles_and_stock_recovery(self):
        from authoring import BACKDROP_OWNER,CURSOR_OWNER,HIGHLIGHT_SHADOW
        folder,edit=self.journal_fixture("source-part-shared-styles")
        journal=folder/"installation.json"
        styles=[(BACKDROP_OWNER,"backdrop","sp.backdrop.textureTint",[120,98,210,245],[241,156,59,255]),
                (HIGHLIGHT_OWNER,"highlight","sp.highlight.interval",12.2,18.7),
                (HIGHLIGHT_SHADOW,"highlight-shadow","surface.shadowOffsetX",-2.25,5.5),
                (CURSOR_OWNER,"cursor","sp.cursor.hotX",3.75,7.25)]
        for owner,kind,field,value,local in styles:
            state=edit("shared-create",element=owner,value="Reusable "+kind)
            design=state["history"][-1]["element"]
            self.assertEqual(state["sharedDesigns"][design]["kind"],kind)
            self.assertEqual(state["sharedDesigns"][design]["baseline"],{})
            raw=journal.read_bytes()
            with self.assertRaisesRegex(ValueError,"compatible"):
                edit("shared-apply",element=ROW_IDS[0],design=design)
            with self.assertRaisesRegex(ValueError,"compatible"):
                edit("insert",parent=MAIN,preset="button",sharedDesign=design)
            self.assertEqual(journal.read_bytes(),raw)
            edit("shared-apply",element=owner,design=design)
            if owner==HIGHLIGHT_SHADOW:
                edit("shared-set",design=design,field="highlight.shadow",value=1)
            state=edit("shared-set",design=design,field=field,value=value)
            self.assertEqual(state["sharedInherited"][owner][field],value)
            capture=state["originals"]
            state=edit("set",element=owner,field=field,value=local)
            self.assertNotIn(field,state["sharedInherited"][owner])
            self.assertEqual(json.loads(journal.read_bytes())["overrides"][owner][field],local)
            edit("reset",element=owner,field=field,resetTarget="baseline")
            state=edit("reset",element=owner,field=field,resetTarget="shared")
            self.assertEqual(state["sharedInherited"][owner][field],value)
            detached=edit("shared-detach",element=owner)
            self.assertEqual(detached["originals"],capture)
            self.assertEqual(json.loads(journal.read_bytes())["overrides"][owner][field],value)
            edit("undo")
            state=edit("shared-reset",design=design,field=field)
            self.assertNotIn(field,state["sharedInherited"][owner])
            edit("undo")
            edit("redo")
        raw=journal.read_bytes()
        current=open_record(folder,"source-part-shared-styles")
        self.assertEqual(current["revision"],json.loads(raw)["revision"])
        self.assertEqual(journal.read_bytes(),raw)

    def test_shared_wording_rejects_unmeasured_or_invalid_content_and_rolls_back_publication(self):
        from authoring import APPEARANCE
        folder,edit = self.journal_fixture("shared-wording-hit")
        journal = folder/"installation.json"
        owner = ROW_IDS[0]
        stock = {"FEP_STG":"Start Game","FEP_OPT":"Options"}
        self.enterContext(patch("authoring.verified_english",return_value=("fixture",stock)))
        design = edit("shared-create",element=owner,value="Hit label")["history"][-1]["element"]
        edit("shared-apply",element=owner,design=design)
        edit("set",element=owner,field="text.mode",value="literal")
        state=edit("shared-set",design=design,field="text.literal",value="Before")
        key=state["localizedCaptions"][owner]["key"]
        dictionary=folder/"assets"/"TEXT"/"american.gxt"
        measure=dict(width=104,height=28)
        edit("set",element=owner,field=HIT_AREA,value=INSET_HIT,measurement=measure)
        edit("set",element=owner,field=INSET_LEFT,value=10,measurement=measure)
        before=journal.read_bytes()
        published=dictionary.read_bytes()
        def change(**fields):
            return edit("shared-set",design=design,field="text.literal",value="After",**fields)
        with self.assertRaises(ValueError):
            change()
        self.assertEqual(journal.read_bytes(),before)
        original=state["originals"][owner]
        # A valid rectangle still needs the correct measured font in each preview state.
        box={**measure,"scale":original["text.scaleX"],"size":original["text.size"],"face":None}
        samples={sample:dict(box) for sample in APPEARANCE["previewLayers"]}
        samples["pressed"]["width"]=5
        with self.assertRaisesRegex(ValueError,"positive hit width"):
            change(sampleMeasurements={owner:samples})
        self.assertEqual(dictionary.read_bytes(),published)
        samples["pressed"]["width"]=104
        with patch("authoring.save",side_effect=OSError("simulated interrupted save")),self.assertRaises(OSError):
            change(sampleMeasurements={owner:samples})
        self.assertEqual(journal.read_bytes(),before)
        self.assertEqual(dictionary.read_bytes(),published)
        state=change(sampleMeasurements={owner:samples})
        self.assertEqual(state["localizedCaptions"][owner]["key"],key)
        self.assertNotEqual(dictionary.read_bytes(),published)
        edit("undo")
        self.assertEqual(dictionary.read_bytes(),published)
        open_record(folder,"shared-wording-hit")

    def test_copy_source_resource_keeps_translations_interpretation_and_external_key(self):
        from gxt import main_strings
        identity = "copy-source-resources"
        folder, edit = self.journal_fixture(identity)
        dictionaries = folder.parent / "TEXT"
        (dictionaries / "FrEnCh.GxT").write_bytes(authored_main({"FEP_STG": "~r~Jouer~s~"}))
        (dictionaries / "german.gxt").write_bytes(authored_main({"FEP_OPT": "Optionen"}))
        original_bytes = {p.name: p.read_bytes() for p in dictionaries.iterdir()}
        self.enterContext(patch("installation.ENGLISH_GXT", hashlib.sha256(original_bytes["american.gxt"]).hexdigest()))

        # A stock key has one formatted French translation and no German one.
        edit("language", value="german")
        stock = edit("duplicate", element=ROW_IDS[0])
        clone = stock["history"][-1]["element"]
        caption = stock["localizedCaptions"][clone]
        self.assertEqual(stock["captionOriginals"][clone]["text.key"], "FEP_STG")
        self.assertEqual(caption["original"], {"language": "american", "field": "text.literal", "value": "Start Game"})
        self.assertEqual(caption["translations"], {
            "american": {"field": "text.literal", "values": {"text.literal": "Start Game"}},
            "french": {"field": "text.formatted", "values": {"text.formatted": "~r~Jouer~s~"}},
        })

        # A binding to another Studio caption retains each wording channel.
        edit("language", value="american")
        inserted = edit("insert", parent=MAIN, preset="text")
        text = inserted["history"][-1]["element"]
        edit("set", element=text, field="text.literal", value="~r~ literal")
        edit("language", value="FrEnCh")
        edit("set", element=text, field="text.mode", value="formatted")
        authored = edit("set", element=text, field="text.formatted", value="~r~Rouge~s~")
        reference = authored["localizedCaptions"][text]
        bound = edit("set", element=ROW_IDS[1], field="text.key", value=reference["key"])
        clip = apply(folder.parent, dict(command="copy-elements", identity=identity, revision=bound["revision"], elements=[ROW_IDS[1]]))
        fresh = {caption["key"], reference["key"]}
        for operation, fields in (("duplicate", {"element": ROW_IDS[1]}), ("paste", {"clipboard": clip, "parent": MAIN})):
            copied = edit(operation, **fields)
            instance = copied["history"][-1]["element"]
            saved = copied["localizedCaptions"][instance]
            self.assertNotIn(saved["key"], fresh)
            fresh.add(saved["key"])
            self.assertEqual(copied["captionOriginals"][instance]["text.key"], reference["key"])
            self.assertEqual(saved, {**reference, "key": saved["key"]})
            published = folder / "assets" / "TEXT"
            for filename, wording in (("american.gxt", "~r~ literal"), ("FrEnCh.GxT", "~r~Rouge~s~")):
                self.assertEqual(main_strings((published / filename).read_bytes(), western=False)[1][saved["key"]], wording)
            self.assertNotIn(instance, edit("undo")["localizedCaptions"])
            self.assertEqual(edit("redo")["localizedCaptions"][instance], saved)
            persisted = open_record(folder, identity)["overrides"][instance]
            self.assertEqual(persisted["core.instance"]["caption"], saved)
        # This key is provided by the compiled reVC profile when the installed
        # dictionary has no entry. It is selectable from the connected catalogue.
        edit("set", element=ROW_IDS[1], field="text.key", value="FET_GFX")
        extension = edit("duplicate", element=ROW_IDS[1])
        owner = extension["history"][-1]["element"]
        self.assertEqual(extension["captionOriginals"][owner]["text.key"], "FET_GFX")
        self.assertEqual(extension["localizedCaptions"][owner]["translations"], {
            "american": {"field": "text.literal", "values": {"text.literal": "GRAPHICS SETUP"}},
        })
        self.assertEqual({p.name: p.read_bytes() for p in dictionaries.iterdir()}, original_bytes)

    def test_captured_multilingual_definition_duplicate_and_dormant_reset(self):
        from authoring import HEADING
        folder,edit=self.journal_fixture("captured-caption-wording")
        self.enterContext(patch("authoring.verified_english",return_value=("fixture",{"FEP_STG":"Start Game"})))
        (folder.parent/"TEXT"/"FrEnCh.GxT").write_bytes(authored_main({"FEP_STG":"Jouer"}))
        edit("set",element=HEADING,field="text.mode",value="literal")
        edit("set",element=HEADING,field="text.literal",value="Seeded")
        edit("language",value="FrEnCh")
        edit("set",element=HEADING,field="text.mode",value="formatted")
        edit("set",element=HEADING,field="text.formatted",value="~r~Rouge~s~",language="FrEnCh")
        state=edit("shared-create",element=HEADING,value="Bilingual")
        origin=state["history"][-1]["element"]
        copied=edit("shared-duplicate",design=origin,value="Bilingual copy")["history"][-1]["element"]
        edit("shared-set",design=copied,field="text.formatted",value="~g~Vert~s~",language="FrEnCh")
        state=edit("shared-reset",design=copied,field="text.formatted",language="FrEnCh")
        self.assertEqual(state["sharedDesigns"][copied]["content"],state["sharedDesigns"][origin]["content"])
        self.assertEqual(state["sharedDesigns"][copied]["baselineContent"],state["sharedDesigns"][origin]["content"])
        state=edit("insert",parent=MAIN,preset="text",sharedDesign=copied)
        new=state["history"][-1]["element"]
        self.assertEqual(state["localizedCaptions"][new]["translations"]["french"]["values"]["text.formatted"],"~r~Rouge~s~")
        self.assertNotEqual(state["localizedCaptions"][new]["key"],state["localizedCaptions"][HEADING]["key"])
        edit("language",value="american")
        state=edit("shared-detach",element=new)
        self.assertEqual(state["localizedCaptions"][new]["translations"]["american"]["values"]["text.literal"],"Seeded")
        open_record(folder,"captured-caption-wording")

    def test_shared_caption_local_and_created_resets_keep_languages_and_keys_independent(self):
        from authoring import HEADING
        folder,edit=self.journal_fixture("localized-content-scopes")
        (folder.parent/"TEXT"/"FrEnCh.GxT").write_bytes(authored_main({"FEP_STG":"Jouer"}))
        self.enterContext(patch("authoring.verified_english",return_value=("fixture",{"FEP_STG":"Start Game"})))
        design=edit("shared-create",element=HEADING,value="Heading and Text")["history"][-1]["element"]
        edit("shared-apply",element=HEADING,design=design)
        edit("set",element=HEADING,field="text.mode",value="literal")
        s=edit("shared-set",design=design,field="text.literal",value="Hello")
        key=s["localizedCaptions"][HEADING]["key"]
        self.assertEqual(s["localizedCaptions"][HEADING]["translations"]["american"]["values"]["text.literal"],"Hello")
        s=edit("reset",element=HEADING,field="text.literal",resetTarget="baseline",language="american")
        self.assertEqual(s["localizedCaptions"][HEADING]["translations"]["american"]["values"]["text.literal"],"")
        edit("shared-set",design=design,field="text.literal",value="World")
        s=edit("reset",element=HEADING,field="text.literal",resetTarget="shared",language="american")
        self.assertEqual(s["localizedCaptions"][HEADING]["translations"]["american"]["values"]["text.literal"],"World")
        self.assertEqual(s["localizedCaptions"][HEADING]["key"],key)
        s=edit("insert",parent=MAIN,preset="text",sharedDesign=design)
        owner=s["history"][-1]["element"]
        def wording(state,locale="american"):
            return state["localizedCaptions"][owner]["translations"][locale]["values"]["text.literal"]
        self.assertEqual(wording(s),"World")
        created=next(v for v in json.loads((folder/"installation.json").read_bytes())["overrides"][owner].values()
                     if isinstance(v,dict) and v.get("preset")=="text")
        initial=created["caption"]["translations"]["american"]["values"]["text.literal"]
        s=edit("set",element=owner,field="text.literal",value=initial,language="american")
        self.assertEqual(wording(s),initial)
        s=edit("shared-set",design=design,field="text.literal",value="Again")
        self.assertEqual(wording(s),initial)
        s=edit("reset",element=owner,field="text.literal",language="american",resetTarget="shared")
        self.assertEqual(wording(s),"Again")
        edit("language",value="FrEnCh")
        edit("shared-set",design=design,field="text.literal",value="Encore",language="FrEnCh")
        s=edit("set",element=owner,field="text.mode",value="formatted",language="FrEnCh")
        self.assertEqual(s["captionModeBaselines"][owner], "literal")
        s=edit("reset",element=owner,field="text.mode",language="FrEnCh")
        self.assertNotIn(owner,s["captionModeBaselines"])
        self.assertNotIn("text.mode",s["sharedInherited"].get(owner,{}))
        self.assertEqual(wording(s),"Again")
        self.assertNotEqual(s["localizedCaptions"][owner]["key"],key)
        open_record(folder,"localized-content-scopes")

    def test_shared_caption_translations_publish_per_use_and_survive_undo_and_detach(self):
        from gxt import main_strings
        folder, edit = self.journal_fixture("shared-localized-wording")
        root = folder.parent
        stock = {"FEP_STG":"Start Game","FEP_OPT":"Options"}
        self.enterContext(patch("authoring.verified_english",return_value=("fixture",stock)))
        french = root/"TEXT"/"FrEnCh.GxT"
        french.write_bytes(authored_main({"FEP_STG":"Commencer","FEP_OPT":"Options"}))
        captured = french.read_bytes()
        journal = folder/"installation.json"
        first, second, third = ROW_IDS
        design = edit("shared-create",element=first,value="Language group")["history"][-1]["element"]
        for owner in (first, second):
            edit("shared-apply", element=owner, design=design)
        def shared(field,value,lang):
            return edit("shared-set",design=design,field=field,value=value,language=lang)
        def published(name):
            return main_strings((folder/"assets"/"TEXT"/name).read_bytes(), western=False)[1]
        for owner in (first, second):
            edit("set",element=owner,field="text.mode",value="literal",language="american")
        saved=shared("text.literal","Start ~ here","american")
        keys={owner:saved["localizedCaptions"][owner]["key"] for owner in (first,second)}
        self.assertEqual(len(set(keys.values())),2)
        self.assertEqual(published("american.gxt"),{key:"Start ~ here" for key in keys.values()})
        edit("language",value="FrEnCh")
        before=journal.read_bytes()
        with self.assertRaisesRegex(ValueError,"available Language"):
            shared("text.literal","Stale editor","american")
        self.assertEqual(journal.read_bytes(),before)
        for owner in (first, second):
            edit("set",element=owner,field="text.mode",value="formatted",language="FrEnCh")
        before=journal.read_bytes()
        with self.assertRaises(ValueError):
            shared("text.formatted","~invalid~","FrEnCh")
        self.assertEqual(journal.read_bytes(),before)
        shared("text.formatted","~r~Jouer~s~","FrEnCh")
        self.assertEqual(published("FrEnCh.GxT"),{key:"~r~Jouer~s~" for key in keys.values()})
        edit("set",element=first,field="text.formatted",language="FrEnCh",value="~g~Local~s~")
        saved=shared("text.formatted","Continuer","FrEnCh")
        self.assertEqual(published("FrEnCh.GxT"),{keys[first]:"~g~Local~s~",keys[second]:"Continuer"})
        self.assertEqual(published("american.gxt"),{key:"Start ~ here" for key in keys.values()})
        edit("reset",element=first,field="text.formatted",resetTarget="shared",language="FrEnCh")
        self.assertEqual(published("FrEnCh.GxT")[keys[first]],"Continuer")
        saved=edit("shared-detach",element=first)
        self.assertEqual(saved["localizedCaptions"][first]["key"],keys[first])
        edit("shared-reset",design=design,field="text.formatted",language="FrEnCh")
        self.assertEqual(published("FrEnCh.GxT"),{keys[first]:"Continuer"})
        edit("undo")
        self.assertEqual(published("FrEnCh.GxT"),{key:"Continuer" for key in keys.values()})
        edit("redo")
        self.assertEqual(published("FrEnCh.GxT"),{keys[first]:"Continuer"})
        edit("shared-apply",element=third,design=design)
        self.assertEqual(len(published("american.gxt")),3)
        self.assertEqual(french.read_bytes(),captured)
        self.assertEqual(open_record(folder,"shared-localized-wording")["revision"],json.loads(journal.read_bytes())["revision"])

    def test_shared_resource_caption_scopes_keep_source_keys_and_independent_fallbacks(self):
        from authoring import HEADING, HUD_CAPTIONS
        folder, edit = self.journal_fixture("shared-caption-resources")
        first, second, third = ROW_IDS
        design = edit("shared-create", element=first, value="Shared label")["history"][-1]["element"]
        for row in (first, second):
            edit("shared-apply", element=row, design=design)
        journal = folder / "installation.json"
        self.enterContext(patch("authoring.verified_english",return_value=("fixture",{"FEP_STG":"Start Game","FEP_OPT":"Options"})))
        sources = json.loads(journal.read_bytes())["originals"]
        before = journal.read_bytes()
        with self.assertRaisesRegex(ValueError, "connected game text"):
            edit("shared-set", design=design, field="text.key", value="MISSING")
        self.assertEqual(journal.read_bytes(), before)
        edit("shared-set", design=design, field="text.key", value="FEP_OPT")
        state = edit("shared-set", design=design, field="text.fallback", value="Unavailable")
        for row in (first, second):
            self.assertEqual(state["sharedInherited"][row]["text.key"], "FEP_OPT")
            self.assertEqual(state["sharedInherited"][row]["text.fallback"], "Unavailable")
        self.assertNotIn(third,state["sharedInherited"])
        edit("set", element=first, field="text.key", value=sources[first]["text.key"])
        state = edit("shared-set", design=design, field="text.key", value="FEP_STG")
        self.assertEqual(state["captionOverrides"][first]["text.key"], sources[first]["text.key"])
        state = edit("reset", element=first, field="text.key", resetTarget="shared")
        self.assertEqual(state["sharedInherited"][first]["text.key"], "FEP_STG")
        state = edit("reset", element=second, field="text.key", resetTarget="baseline")
        self.assertEqual(state["captionOverrides"][second]["text.key"], sources[second]["text.key"])
        state = edit("shared-detach", element=first)
        self.assertEqual(state["captionOverrides"][first]["text.fallback"], "Unavailable")
        edit("undo")
        state = edit("shared-reset", design=design, field="text.fallback")
        self.assertNotIn("text.fallback", state["sharedInherited"][first])
        self.assertEqual(open_record(folder, "shared-caption-resources")["originals"], sources)
        heading = edit("shared-create", element=HEADING, value="Heading label")["history"][-1]["element"]
        edit("shared-set", design=heading, field="text.key", value="FEP_OPT")
        hud = next(iter(HUD_CAPTIONS["owners"]))
        state = edit("shared-apply", element=hud, design=heading)
        self.assertNotIn("text.key", state["sharedInherited"][hud])

    def test_shared_caption_size_freezes_each_use_and_keeps_original_measurements(self):
        folder, edit = self.journal_fixture("linked-caption-sizes")
        first, second, last = ROW_IDS
        design = edit("shared-create",element=first,value="Measured buttons")["history"][-1]["element"]
        for owner in (first,second):
            edit("shared-apply",element=owner,design=design)
        measured = {
            first:dict(width=128.25,height=23,originalWidth=100,originalHeight=21),
            second:dict(width=93.5,height=31,originalWidth=89,originalHeight=22)
        }
        journal = folder/"installation.json"
        raw = journal.read_bytes()
        with self.assertRaises(ValueError):
            edit("shared-set",design=design,field=SIZING,value=FIXED,measurements={first:measured[first]})
        self.assertEqual(journal.read_bytes(),raw)
        state = edit("shared-set",design=design,field=SIZING,value=FIXED,measurements=measured)
        for owner,box in measured.items():
            self.assertEqual([state["sharedInherited"][owner][k] for k in (SIZING,WIDTH,HEIGHT)],
                             [FIXED,box["width"],box["height"]])
            self.assertEqual([state["originals"][owner][k] for k in (WIDTH,HEIGHT)],
                             [box["originalWidth"],box["originalHeight"]])
            self.assertFalse({WIDTH,HEIGHT,SIZING} & state["overrides"].get(owner,{}).keys())
        edit("set",element=second,field="layout.minWidth",value=91)
        before = journal.read_bytes()
        with self.assertRaisesRegex(ValueError,"size limits"):
            edit("shared-set",design=design,field=WIDTH,value=90)
        self.assertEqual(journal.read_bytes(),before)
        edit("reset",element=second,field="layout.minWidth",resetTarget="shared")
        edit("set",element=first,field=WIDTH,value=151)
        state = edit("shared-set",design=design,field=WIDTH,value=182)
        self.assertEqual(state["overrides"][first][WIDTH],151)
        self.assertEqual(state["sharedInherited"][second][WIDTH],182)
        state = edit("shared-reset",design=design,field=WIDTH)
        self.assertEqual(state["sharedInherited"][second][WIDTH],93.5)
        state = edit("reset",element=first,field=WIDTH,resetTarget="shared")
        self.assertEqual(state["sharedInherited"][first][WIDTH],128.25)
        after = edit("shared-set",design=design,field=SIZING,value=CONTENT)
        self.assertNotIn(WIDTH,after["sharedInherited"][second])
        saved_overrides = json.loads(journal.read_bytes())["overrides"]
        restored = edit("undo")
        self.assertEqual(restored["sharedInherited"][second][WIDTH],93.5)
        edit("redo")
        reopened = open_record(folder,"linked-caption-sizes")
        self.assertEqual(reopened["overrides"],saved_overrides)
        # A later link records its own measured box in the same association transaction.
        edit("shared-set",design=design,field=SIZING,value=FIXED)
        later={last:dict(width=110.25,height=27,originalWidth=87,originalHeight=24)}
        state=edit("shared-apply",element=last,design=design,measurements=later)
        self.assertEqual(state["sharedInherited"][last][WIDTH],110.25)
        state=edit("shared-detach",element=last)
        self.assertEqual(state["overrides"][last][WIDTH],110.25)
        self.assertEqual(state["overrides"][last][HEIGHT],27)

    def test_shared_sizing_protects_hit_area_and_handles_created_captions(self):
        from authoring import HEADING, HUD_CAPTIONS
        folder, edit = self.journal_fixture("shared-size-hits")
        journal = folder/"installation.json"
        row = ROW_IDS[0]
        name = edit("shared-create",element=row,value="Hit box")["history"][-1]["element"]
        edit("shared-apply",element=row,design=name)
        measure = dict(width=80,height=31,originalWidth=80,originalHeight=28)
        edit("set",element=row,field=HIT_AREA,value=ELEMENT_BOUNDS,measurement=measure)
        before = journal.read_bytes()
        with self.assertRaises(ValueError):
            edit("shared-set",design=name,field=SIZING,value=FIXED,measurements={row:{**measure,"width":0}})
        self.assertEqual(journal.read_bytes(),before)
        edit("shared-set",design=name,field=SIZING,value=FIXED,measurements={row:measure})
        before = journal.read_bytes()
        with self.assertRaises(ValueError):
            edit("shared-set",design=name,field=HEIGHT,value=0)
        self.assertEqual(journal.read_bytes(),before)
        before=journal.read_bytes()
        with self.assertRaisesRegex(ValueError,"measure"):
            edit("shared-set",design=name,field=SIZING,value=CONTENT)
        self.assertEqual(journal.read_bytes(),before)
        text = edit("insert",parent=MAIN,preset="text")["history"][-1]["element"]
        style = edit("shared-create",element=HEADING,value="Text box")["history"][-1]["element"]
        edit("shared-apply",element=text,design=style)
        hud = next(iter(HUD_CAPTIONS["owners"]))
        edit("shared-apply",element=hud,design=style)
        state = edit("shared-set",design=style,field=SIZING,value=FIXED,measurements={text:measure})
        self.assertFalse({SIZING,WIDTH,HEIGHT} & state["sharedInherited"][hud].keys())
        edit("shared-set",design=style,field=WIDTH,value=104)
        state = edit("insert",parent=MAIN,preset="text",sharedDesign=style)
        added = state["history"][-1]["element"]
        self.assertEqual(state["sharedInherited"][added][WIDTH],104)
        self.assertNotIn(hud,state["sharedFixedSizes"])
        open_record(folder,"shared-size-hits")

    def test_shared_heading_placement_checks_linked_insertions_and_hud_fields(self):
        from authoring import HEADING, HUD_CAPTIONS
        folder, edit = self.journal_fixture("shared-heading-position")
        journal = folder / "installation.json"
        design = edit("shared-create", element=HEADING, value="Heading pose")["history"][-1]["element"]
        edit("shared-apply",element=HEADING,design=design)
        edit("shared-set",design=design,field=PLACEMENT,value=AUTOMATIC)
        before=journal.read_bytes()
        with self.assertRaises(ValueError):edit("insert",parent=MAIN,preset="text",sharedDesign=design)
        self.assertEqual(journal.read_bytes(),before)
        edit("shared-set",design=design,field=PLACEMENT,value=EXPLICIT)
        edit("shared-set",design=design,field=X,value=-31.25)
        edit("shared-set",design=design,field=Y,value=92.125)
        state=edit("insert",parent=MAIN,preset="text",sharedDesign=design)
        linked=state["history"][-1]["element"]
        hud=next(iter(HUD_CAPTIONS["owners"]))
        state=edit("shared-apply",element=hud,design=design)
        self.assertFalse({X,Y,PLACEMENT} & state["sharedInherited"][hud].keys())
        for owner in (linked,HEADING):
            self.assertEqual([state["sharedInherited"][owner][k] for k in (X,Y)],[-31.25,92.13])
        before=journal.read_bytes()
        with self.assertRaises(ValueError):edit("shared-set",design=design,field=PLACEMENT,value=AUTOMATIC)
        self.assertEqual(journal.read_bytes(),before)
        edit("set",element=HEADING,field=X,value=0)
        state=edit("shared-detach",element=HEADING)
        self.assertEqual([state["overrides"][HEADING][k] for k in (X,Y,PLACEMENT)], [0,92.13,EXPLICIT])
        self.assertEqual(state["sharedInherited"][linked][X],-31.25)
        edit("undo")
        self.assertEqual(edit("redo")["overrides"],state["overrides"])

    def test_shared_caption_positions_keep_automatic_rows_and_local_axes(self):
        folder, edit = self.journal_fixture("shared-row-positions")
        _, middle, last = ROW_IDS
        journal = folder / "installation.json"
        design = edit("shared-create",element=middle,value="Row position")["history"][-1]["element"]
        for owner in (middle,last):
            edit("shared-apply",element=owner,design=design)
        state = edit("shared-set", design=design, field=PLACEMENT, value=AUTOMATIC)
        for owner in (middle,last):
            self.assertEqual(state["sharedInherited"][owner][PLACEMENT], AUTOMATIC)
        raw = journal.read_bytes()
        for field in (X, Y):
            with self.assertRaises(ValueError):
                edit("shared-set", design=design, field=field, value=98)
            self.assertEqual(journal.read_bytes(),raw)
        edit("shared-set",design=design,field=PLACEMENT,value=EXPLICIT)
        state = edit("shared-set",design=design,field=X,value=88.125)
        self.assertEqual(state["sharedInherited"][middle][X],88.13)
        edit("shared-set",design=design,field=Y,value=144)
        state = edit("move",element=middle,position={"x":320,"y":144})
        self.assertEqual(state["overrides"][middle][X],320)
        self.assertNotIn(Y,state["overrides"][middle])
        edit("reset",element=middle,field=X,resetTarget="shared")
        state = edit("set",element=last,field=PLACEMENT,value=AUTOMATIC)
        self.assertEqual(state["overrides"][last][PLACEMENT],AUTOMATIC)
        before = journal.read_bytes()
        with self.assertRaises(ValueError):edit("set",element=last,field=X,value=4)
        self.assertEqual(journal.read_bytes(),before)
        edit("reset",element=last,field=PLACEMENT,resetTarget="shared")
        state=edit("shared-reset",design=design,field=Y)
        self.assertNotIn(Y,state["sharedInherited"][middle])
        edit("undo")
        self.assertEqual(edit("redo")["sharedDesigns"],state["sharedDesigns"])

    def test_unsupported_placement_is_rejected_without_rewriting_records(self):
        identity = "unsupported-placement"
        folder, edit = self.journal_fixture(identity)
        journal = folder / "installation.json"
        _, middle, last = ROW_IDS
        source = "MENUPAGE_DISPLAY_SETTINGS/entry/10"
        previous = folder / "installation.previous.json"
        edit("set", element=middle, field=PLACEMENT, value=EXPLICIT)
        design = edit("shared-create", element=middle, value="Shared placement")["history"][-1]["element"]
        edit("shared-apply", element=last, design=design)

        before, backup = journal.read_bytes(), previous.read_bytes()
        for command, owner in (("set", {"element": source}), ("set", {"element": last}),
                               ("set", {"elements": [middle, last]}), ("shared-set", {"design": design})):
            with self.subTest(command=command, owner=owner), self.assertRaisesRegex(ValueError, "(?i)placement"):
                edit(command, field=PLACEMENT, value=2, **owner)
            self.assertEqual(journal.read_bytes(), before)

        for target in ("originals", "overrides", "shared fields", "shared baseline", "history"):
            with self.subTest(target=target):
                invalid = json.loads(before)
                record = {"originals": invalid["originals"][source], "overrides": invalid["overrides"][middle],
                          "shared fields": invalid["sharedDesigns"][design]["fields"],
                          "shared baseline": invalid["sharedDesigns"][design]["baseline"],
                          "history": invalid["history"][0]["after"]}[target]
                record[PLACEMENT] = 2
                old_bytes = (" \n" + json.dumps(invalid)).encode("utf-8")
                journal.write_bytes(old_bytes)
                with self.assertRaisesRegex(ValueError, "(?i)placement"):
                    open_record(folder, identity)
                self.assertEqual(journal.read_bytes(), old_bytes)
                self.assertEqual(previous.read_bytes(), backup)

    def test_compiled_row_with_native_x_and_no_y_uses_explicit_source_baseline(self):
        from authoring import effective_geometry_overrides
        identity = "compiled-explicit-position"
        folder, edit = self.journal_fixture(identity)
        source = "MENUPAGE_DISPLAY_SETTINGS/entry/10"
        predecessor = "MENUPAGE_DISPLAY_SETTINGS/entry/9"

        def effective(owner):
            state = open_record(folder, identity)
            return geometry(owner, effective_geometry_overrides(state), state["originals"])

        self.assertEqual(effective(source), (EXPLICIT, 320, 328))
        edit("set", element=predecessor, field=PLACEMENT, value=EXPLICIT)
        _, previous_x, previous_y = effective(predecessor)
        edit("set", element=predecessor, field=X, value=previous_x + 12)
        edit("set", element=predecessor, field=Y, value=previous_y + 10)
        self.assertEqual(effective(source), (EXPLICIT, 320, 328))
        edit("set", element=source, field=PLACEMENT, value=AUTOMATIC)
        self.assertEqual(effective(source), (AUTOMATIC, previous_x + 12, 338))
        edit("reset", element=source, field=PLACEMENT)
        self.assertEqual(effective(source), (EXPLICIT, 320, 328))
        edit("undo")
        self.assertEqual(effective(source), (AUTOMATIC, previous_x + 12, 338))
        edit("redo")
        self.assertEqual(effective(source), (EXPLICIT, 320, 328))

    def test_shared_position_reset_preserves_dormant_coordinates_and_detaches(self):
        from authoring import effective_geometry_overrides
        folder, edit = self.journal_fixture("shared-position-reset")
        first, row, last = ROW_IDS
        design = edit("shared-create",element=row,value="Position")["history"][-1]["element"]
        state = edit("shared-apply",element=row,design=design)
        original = state["originals"][row]
        self.assertEqual(original[PLACEMENT], AUTOMATIC)
        raw = (folder/"installation.json").read_bytes()
        with self.assertRaises(ValueError):
            edit("shared-set",design=design,field=X,value=55)
        self.assertEqual((folder/"installation.json").read_bytes(),raw)
        edit("shared-set",design=design,field=PLACEMENT,value=EXPLICIT)
        edit("shared-set",design=design,field=X,value=55)
        edit("set",element=row,field=Y,value=42)
        edit("shared-reset",design=design,field=PLACEMENT)
        state = open_record(folder,"shared-position-reset")
        self.assertEqual(geometry(row,effective_geometry_overrides(state),state["originals"])[0],AUTOMATIC)
        state = edit("shared-detach",element=row)
        self.assertEqual(state["overrides"][row][PLACEMENT],AUTOMATIC)
        self.assertEqual((state["overrides"][row][X],state["overrides"][row][Y]), (55,42))
        state = edit("undo")
        state = open_record(folder,"shared-position-reset")
        _,x,y = geometry(row,effective_geometry_overrides(state),state["originals"])
        state = edit("move",element=row,position={"x":x+1,"y":y})
        self.assertEqual(state["overrides"][row][PLACEMENT], EXPLICIT)
        self.assertEqual(state["overrides"][row][Y], y)
        self.assertEqual(state["overrides"][row][X], x + 1)
        edit("shared-set",design=design,field=PLACEMENT,value=EXPLICIT)
        persisted = open_record(folder,"shared-position-reset")
        self.assertEqual(geometry(row,effective_geometry_overrides(persisted),persisted["originals"]), (EXPLICIT, x + 1, y))

    def test_shared_row_rules_validate_dependent_rows_and_parent_frames(self):
        from authoring import effective_geometry_overrides, layout_frames
        folder, edit = self.journal_fixture("linked-row-chain")
        first, middle, last = ROW_IDS
        design = edit("shared-create",element=first,value="Chain")["history"][-1]["element"]
        edit("shared-apply",element=first,design=design)
        edit("set",element=MAIN,field="menu.startY",value=65535)
        raw = (folder/"installation.json").read_bytes()
        with self.assertRaisesRegex(ValueError,"automatic row Y"):
            edit("shared-set",design=design,field=PLACEMENT,value=AUTOMATIC)
        self.assertEqual((folder/"installation.json").read_bytes(),raw)
        edit("shared-set",design=design,field=PLACEMENT,value=EXPLICIT)
        edit("shared-set",design=design,field=X,value=184)
        edit("shared-set",design=design,field=Y,value=121)
        container = edit("insert",parent=MAIN,preset="container")["history"][-1]["element"]
        edit("set",element=container,field=X,value=52)
        edit("hierarchy",elements=[middle],parent=container,index=0)
        edit("set",element=middle,field=PLACEMENT,value=AUTOMATIC)
        state = open_record(folder,"linked-row-chain")
        originals, frames = state["originals"], layout_frames(state)
        step = originals[MAIN]["menu.lineHeight"]
        coords = effective_geometry_overrides(state)
        self.assertEqual(geometry(middle,coords,originals,frames),(AUTOMATIC,132,121+step))
        self.assertEqual(geometry(last,coords,originals,frames),(AUTOMATIC,184,121+2*step))
        # Moving the first row through its definition still drives both successors.
        edit("shared-set",design=design,field=Y,value=135)
        state = open_record(folder,"linked-row-chain")
        self.assertEqual(geometry(last,effective_geometry_overrides(state),originals,frames),(AUTOMATIC,184,135+2*step))

    def test_image_definition_size_uses_source_extents_and_supports_local_aspect(self):
        from authoring import ASPECT_LOCK, BACKGROUND_IMAGE as image, CURSOR_SPRITE, LOGO
        folder, edit = self.journal_fixture("image-definition-size")
        journal = folder / "installation.json"
        design = edit("shared-create", element=image, value="Image extent")["history"][-1]["element"]
        for owner in (image, LOGO, CURSOR_SPRITE):
            edit("shared-apply", element=owner, design=design)
        state = edit("shared-set", design=design, field=SIZING, value=FIXED)
        self.assertFalse({SIZING, WIDTH, HEIGHT} & state["sharedDesigns"][design]["baseline"].keys())
        edit("shared-set", design=design, field=WIDTH, value=240)
        state = edit("shared-set", design=design, field=HEIGHT, value=160)
        for owner in (image, LOGO):
            self.assertEqual([state["sharedInherited"][owner][k] for k in (WIDTH,HEIGHT,SIZING)],[240,160,FIXED])
        self.assertNotIn(WIDTH,state["sharedInherited"][CURSOR_SPRITE])
        edit("set",element=image,field=ASPECT_LOCK,value=1)
        state=edit("set",element=image,field=WIDTH,value=120)
        self.assertEqual((state["overrides"][image][WIDTH],state["overrides"][image][HEIGHT]),(120,80))
        edit("set",element=image,field=ASPECT_LOCK,value=0)
        edit("reset",element=image,field=WIDTH,resetTarget="shared")
        edit("reset",element=image,field=HEIGHT,resetTarget="shared")
        state=edit("resize",element=image,box={"x":0,"y":0,"width":640,"height":160})
        self.assertEqual(state["overrides"][image][WIDTH],640)
        self.assertNotIn(HEIGHT,state["overrides"][image])
        edit("reset",element=image,field=WIDTH,resetTarget="shared")
        edit("set",element=image,field="layout.minWidth",value=200)
        raw=journal.read_bytes()
        with self.assertRaises(ValueError):
            edit("shared-set",design=design,field=WIDTH,value=180)
        self.assertEqual(journal.read_bytes(),raw)
        edit("shared-set",design=design,field=SIZING,value=CONTENT)
        raw=journal.read_bytes()
        for command,fields in (("shared-set",dict(design=design)),("set",dict(element=image))):
            with self.assertRaises(ValueError):
                edit(command,field=WIDTH,value=275,**fields)
            self.assertEqual(journal.read_bytes(),raw)
        edit("shared-reset",design=design,field=WIDTH)
        edit("shared-reset",design=design,field=HEIGHT)
        state=edit("shared-reset",design=design,field=SIZING)
        self.assertFalse({SIZING,WIDTH,HEIGHT} & state["sharedInherited"][image].keys())
        edit("undo")
        self.assertEqual(edit("redo")["sharedDesigns"],state["sharedDesigns"])

    def test_background_image_fixed_size_and_limits_stay_with_its_source_part(self):
        from authoring import ASPECT_LOCK, BACKGROUND_IMAGE, BACKDROP_OWNER, LOGO
        folder, edit = self.journal_fixture("source-image-size")
        image = BACKGROUND_IMAGE
        state = edit("set", element=BACKDROP_OWNER, field=X, value=11)
        self.assertEqual(state["originals"][image][SIZING], CONTENT)
        journal = folder / "installation.json"
        for field in (WIDTH, HEIGHT, "layout.minWidth"):
            before = journal.read_bytes()
            with self.assertRaises(ValueError):
                edit("set", element=image, field=field, value=300)
            self.assertEqual(journal.read_bytes(), before)
        sized = edit("set", element=image, field=SIZING, value=FIXED)
        self.assertEqual((sized["originals"][image][WIDTH], sized["originals"][image][HEIGHT]), (640, 448))
        edit("set", element=image, field=ASPECT_LOCK, value=1)
        changed = edit("set", element=image, field=WIDTH, value=320)
        self.assertEqual((changed["overrides"][image][WIDTH], changed["overrides"][image][HEIGHT]), (320, 224))
        self.assertEqual(changed["overrides"][BACKDROP_OWNER], {X: 11})
        edit("set", element=image, field=ASPECT_LOCK, value=0)
        edit("set", element=image, field="layout.minWidth", value=200)
        before = journal.read_bytes()
        with self.assertRaises(ValueError):
            edit("set", element=image, field=WIDTH, value=180)
        self.assertEqual(journal.read_bytes(), before)
        resized = edit("resize", element=image, box={"x": 10, "y": -5, "width": 240, "height": 138})
        self.assertEqual(resized["overrides"][image][HEIGHT],138)
        edit("set", elements=[image,LOGO], field=WIDTH, value=252.125)
        edit("lock", element=BACKDROP_OWNER, value=True)
        before = journal.read_bytes()
        with self.assertRaises(ValueError):
            edit("set", elements=[image,LOGO], field=WIDTH, value=299)
        self.assertEqual(journal.read_bytes(),before)
        edit("lock", element=BACKDROP_OWNER, value=False)
        cleared = edit("reset", element=image)
        self.assertFalse(cleared["overrides"].get(image))
        self.assertEqual(cleared["overrides"][LOGO][WIDTH],252.13)
        edit("undo")
        self.assertEqual(edit("redo")["overrides"],cleared["overrides"])

    def test_background_image_moves_in_its_own_parent_space(self):
        from authoring import BACKDROP_OWNER, LOGO
        folder, edit = self.journal_fixture("background-position")
        group = BACKDROP_OWNER
        image = group + "/image"
        frame = group + "/frame/left"
        edit("set", element=group, field="transform.rotation", value=30)
        edit("set", element=frame, field="transform.flipX", value=1)
        moved = edit("move", element=image, position={"x": -12.346, "y": 36.25})
        self.assertEqual(moved["overrides"][image], {X: -12.35, Y: 36.25})
        self.assertEqual(moved["overrides"][frame], {"transform.flipX": 1})
        self.assertEqual(moved["overrides"][group], {"transform.rotation": 30})
        self.assertNotIn(image, moved["hierarchy"]["movable"])
        self.assertEqual(moved["originals"][image][PLACEMENT], EXPLICIT)
        edit("set", elements=[image, LOGO], field=X, value=11.5)
        journal = folder / "installation.json"
        edit("lock", element=group, value=True)
        saved = journal.read_bytes()
        for command, options in (("move", dict(element=image, position={"x": 8, "y": 8})),
                                 ("set", dict(elements=[LOGO, image], field=Y, value=8))):
            with self.assertRaises(ValueError):
                edit(command, **options)
            self.assertEqual(journal.read_bytes(), saved)
        edit("lock", element=group, value=False)
        edit("reset", element=image, field=X)
        cleared = edit("reset", element=image, field=Y)
        self.assertFalse(cleared["overrides"].get(image))
        self.assertEqual(cleared["overrides"][LOGO][X], 11.5)
        edit("undo")
        self.assertEqual(edit("redo")["overrides"], cleared["overrides"])
        earlier = open_record(folder, "background-position")
        for key in (X, Y, PLACEMENT):
            del earlier["originals"][image][key]
        verify_record(earlier, earlier["base"])
        self.assertEqual([earlier["originals"][image][key] for key in (X, Y, PLACEMENT)], [0, 0, EXPLICIT])

    def test_image_shared_coordinates_preserve_unedited_axes_and_attachment(self):
        from authoring import BACKGROUND_IMAGE, CURSOR_SPRITE, LOGO
        folder, edit = self.journal_fixture("shared-position")
        journal = folder / "installation.json"
        design = edit("shared-create", element=LOGO, value="Image position")["history"][-1]["element"]
        for key in (X, Y):
            self.assertNotIn(key, open_record(folder, "shared-position")["sharedDesigns"][design]["baseline"])
        for owner in (BACKGROUND_IMAGE, LOGO, CURSOR_SPRITE):
            edit("shared-apply", element=owner, design=design)
        edit("shared-set", design=design, field=X, value=28)
        shared = edit("shared-set", design=design, field=Y, value=14.25)
        for target in (BACKGROUND_IMAGE, LOGO):
            self.assertEqual([shared["sharedInherited"][target][key] for key in (X, Y)], [28, 14.25])
        self.assertNotIn(X, shared["sharedInherited"][CURSOR_SPRITE])
        local = edit("move", element=BACKGROUND_IMAGE, position={"x": 0, "y": 14.25})
        self.assertEqual(local["overrides"][BACKGROUND_IMAGE][X], 0)
        self.assertNotIn(Y, local["overrides"][BACKGROUND_IMAGE])
        edit("shared-set", design=design, field=Y, value=-7)
        inherited = edit("reset", element=BACKGROUND_IMAGE, field=X, resetTarget="shared")
        self.assertEqual(inherited["sharedInherited"][BACKGROUND_IMAGE][X], 28)
        original = edit("reset", element=BACKGROUND_IMAGE, field=Y, resetTarget="baseline")
        self.assertEqual(original["overrides"][BACKGROUND_IMAGE][Y], 0)
        frozen = journal.read_bytes()
        with self.assertRaises(ValueError):
            edit("set", element=CURSOR_SPRITE, field=X, value=10)
        self.assertEqual(journal.read_bytes(), frozen)
        detached = edit("shared-detach", element=BACKGROUND_IMAGE)
        self.assertEqual(detached["overrides"][BACKGROUND_IMAGE][X], 28)
        self.assertEqual(detached["overrides"][BACKGROUND_IMAGE][Y], 0)
        edit("undo")
        self.assertEqual(edit("redo")["overrides"], detached["overrides"])

    def test_linked_image_and_backdrop_gestures_preserve_historical_axes(self):
        from authoring import BACKDROP_OWNER, BACKGROUND_IMAGE, LOGO, state_for_ui
        for source in (LOGO, BACKDROP_OWNER, BACKGROUND_IMAGE):
            with self.subTest(source=source):
                key = "legacy-linked-geometry"
                folder = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve() / ".vice-city-studio"
                folder.mkdir()
                text = folder.parent / "TEXT"
                text.mkdir()
                (text / "american.gxt").write_bytes(authored_main({"FEP_STG": "Start Game"}))
                path = folder / "installation.json"
                # An older Studio saved these exact values before numeric input was rounded.
                old = {X: 42.12345, Y: 14.25467, WIDTH: 187.98765, HEIGHT: 112.34567, SIZING: FIXED}
                event = dict(element=source, before={}, after=old, command="set")
                path.write_text(json.dumps(dict(schema=1, base=key, revision=1, cursor=1,
                                                history=[event], overrides={source: old})))
                revision = 1
                def edit(command, **fields):
                    nonlocal revision
                    state = apply(folder.parent, dict(identity=key, revision=revision, expectedRevision=revision,
                                                      command=command, **fields))
                    revision = state["revision"]
                    return state

                design, = edit("shared-create", element=source, value="Historical geometry")["sharedDesigns"]
                owners = [source]
                if source == LOGO:
                    owners.append(edit("insert", parent=MAIN, preset="image")["history"][-1]["element"])
                for owner in owners:
                    state = edit("shared-apply", element=owner, design=design)
                    for field in old:
                        if field in state["overrides"].get(owner, {}):
                            state = edit("reset", element=owner, field=field, resetTarget="shared")
                    self.assertEqual(state["sharedInherited"][owner][Y], old[Y])

                box = dict(x=old[X], y=old[Y], width=old[WIDTH], height=old[HEIGHT])
                before = path.read_bytes()
                for owner in owners:
                    edit("move", element=owner, position=dict(x=old[X], y=old[Y]))
                    edit("resize", element=owner, box=box)
                self.assertEqual(path.read_bytes(), before)
                moves = {owner: {"position": dict(x=-2.675, y=old[Y])} for owner in owners}
                if len(owners) > 1:
                    moved = edit("move", elements=owners, moves=moves)
                else:
                    moved = edit("move", element=source, **moves[source])
                for owner in owners:
                    self.assertEqual(moved["overrides"][owner][X], -2.68)
                    self.assertNotIn(Y, moved["overrides"][owner])
                resized = edit("resize-selection", elements=owners,
                               transforms={owner: {**box, "x": -2.68, "width": 235.125} for owner in owners})
                for owner in owners:
                    local = resized["overrides"][owner]
                    self.assertEqual((local[X], local[WIDTH]), (-2.68, 235.13))
                    self.assertNotIn(Y, local)
                    self.assertNotIn(HEIGHT, local)
                self.assertEqual(edit("undo")["overrides"], moved["overrides"])
                self.assertEqual(edit("redo")["overrides"], resized["overrides"])
                propagated = edit("shared-set", design=design, field=Y, value=20.555)
                for owner in owners:
                    self.assertEqual(propagated["sharedInherited"][owner][Y], 20.56)
                    reset = edit("reset", element=owner, field=WIDTH, resetTarget="shared")
                    self.assertEqual(reset["sharedInherited"][owner][WIDTH], old[WIDTH])
                reopened = open_record(folder, key)
                self.assertEqual(reopened["history"][0], event)
                self.assertEqual(reopened["sharedDesigns"][design]["fields"][HEIGHT], old[HEIGHT])
                self.assertEqual(state_for_ui(reopened)["overrides"], reset["overrides"])

    def test_backdrop_clip_visible_and_locked_child_reset(self):
        from authoring import BACKDROP_OWNER, LOGO
        folder, edit = self.journal_fixture("backdrop-overflow")
        field = "layout.overflow"
        image = BACKDROP_OWNER + "/image"
        edit("set", element=image, field="transform.rotation", value=30)
        edit("set", elements=[BACKDROP_OWNER, LOGO], field=field, value=0)
        saved = open_record(folder, "backdrop-overflow")
        self.assertEqual(saved["originals"][BACKDROP_OWNER][field], 1)
        for owner in (BACKDROP_OWNER, LOGO):
            self.assertEqual(saved["overrides"][owner], {field: 0})
        journal = folder / "installation.json"
        edit("lock", element=image, value=True)
        protected = journal.read_bytes()
        for command, options in (("reset", {}), ("reset", {"field": field}), ("set", {"field": field, "value": 1})):
            with self.assertRaises(ValueError):
                edit(command, element=BACKDROP_OWNER, **options)
            self.assertEqual(journal.read_bytes(), protected)
        edit("lock", element=image, value=False)
        protected = journal.read_bytes()
        with self.assertRaises(ValueError):
            edit("set", elements=[BACKDROP_OWNER, LOGO], field=field, value=2)
        self.assertEqual(journal.read_bytes(), protected)
        reset = edit("reset", element=BACKDROP_OWNER, field=field)
        self.assertFalse(reset["overrides"].get(BACKDROP_OWNER))
        self.assertEqual(reset["overrides"][image], {"transform.rotation": 30})
        self.assertEqual(reset["overrides"][LOGO], {field: 0})
        self.assertEqual(edit("undo")["overrides"], saved["overrides"])
        self.assertEqual(edit("redo")["overrides"], reset["overrides"])
        reset = open_record(folder, "backdrop-overflow")
        del reset["originals"][BACKDROP_OWNER][field]
        verify_record(reset, reset["base"])
        self.assertEqual(reset["originals"][BACKDROP_OWNER][field], 1)

    def test_backdrop_padding_is_sparse_atomic_and_protects_owned_parts(self):
        from authoring import BACKDROP_OWNER, HEADING
        folder, edit = self.journal_fixture("backdrop-padding")
        journal = folder / "installation.json"
        group = BACKDROP_OWNER
        image = group + "/image"
        edit("set", element=image, field="transform.rotation", value=17.5)
        for edge, value in zip(PADDING, (10.25, 20, 30, 40)):
            state = edit("set", elements=[group, HEADING], field=edge, value=value)
            for owner in (group, HEADING):
                self.assertEqual(state["originals"][owner][edge], 0)
                self.assertEqual(state["overrides"][owner][edge], value)
        self.assertEqual(state["overrides"][image], {"transform.rotation": 17.5})
        self.assertNotIn(WIDTH, state["overrides"][group])
        edit("lock", element=image, value=True)
        frozen = journal.read_bytes()
        for command, supplied in (("set", {"field": PAD_LEFT, "value": 60}), ("reset", {"field": PAD_LEFT}), ("reset", {})):
            with self.assertRaises(ValueError):
                edit(command, element=group, **supplied)
            self.assertEqual(journal.read_bytes(), frozen)
        edit("lock", element=image, value=False)
        frozen = journal.read_bytes()
        for targets, value in (([HEADING, group], -1), ([group, image], 40)):
            with self.assertRaises(ValueError):
                edit("set", elements=targets, field=PAD_RIGHT, value=value)
            self.assertEqual(journal.read_bytes(), frozen)
        edit("set", element=group, field=SIZING, value=FIXED)
        edit("set", element=group, field=WIDTH, value=0)
        cleared = edit("reset", element=group)
        self.assertFalse(cleared["overrides"].get(group))
        self.assertEqual(cleared["overrides"][HEADING], state["overrides"][HEADING])
        self.assertEqual(cleared["overrides"][image], state["overrides"][image])
        edit("undo")
        self.assertEqual(open_record(folder, "backdrop-padding")["overrides"][group][WIDTH], 0)
        edit("redo")
        older = open_record(folder, "backdrop-padding")
        for edge in PADDING:
            del older["originals"][group][edge]
        verify_record(older, older["base"])
        self.assertTrue(all(older["originals"][group][edge] == 0 for edge in PADDING))

    def test_backdrop_constraints_follow_part_locking_and_image_shared_scope(self):
        from authoring import BACKDROP_OWNER, LOGO
        folder, edit = self.journal_fixture("backdrop-constraints")
        journal = folder / "installation.json"
        image = BACKDROP_OWNER + "/image"
        horizontal, vertical = "layout.constraintX", "layout.constraintY"
        changed = edit("set", elements=[BACKDROP_OWNER, LOGO], field=horizontal, value=2)
        self.assertEqual(changed["overrides"][BACKDROP_OWNER], {horizontal: 2})
        self.assertEqual(changed["overrides"][LOGO], {horizontal: 2})
        edit("set", element=image, field=vertical, value=1)
        edit("lock", element=image, value=True)
        frozen = journal.read_bytes()
        for command, fields in (("set", dict(field=vertical, value=2)), ("reset", {})):
            with self.assertRaises(ValueError):
                edit(command, element=BACKDROP_OWNER, **fields)
            self.assertEqual(journal.read_bytes(), frozen)
        edit("lock", element=image, value=False)
        created = edit("shared-create", element=image, value="Background geometry")
        design = created["history"][-1]["element"]
        self.assertEqual(created["sharedDesigns"][design]["baseline"][vertical], 1)
        self.assertNotIn(horizontal, created["sharedDesigns"][design]["baseline"])
        edit("shared-apply", element=image, design=design)
        edit("reset", element=image, field=vertical, resetTarget="shared")
        inherited = edit("shared-set", design=design, field=vertical, value=2)
        self.assertEqual(inherited["sharedInherited"][image][vertical], 2)
        pinned = edit("reset-constraints", element=image)
        self.assertNotIn(vertical, pinned["sharedInherited"][image])
        self.assertEqual(pinned["overrides"][image][vertical], 0)
        restored = edit("undo")
        self.assertEqual(restored["sharedInherited"][image][vertical], 2)
        frozen = journal.read_bytes()
        with self.assertRaises(ValueError):
            edit("set", element=BACKDROP_OWNER, field=horizontal, value=5)
        self.assertEqual(journal.read_bytes(), frozen)
        self.assertEqual(open_record(folder, "backdrop-constraints")["revision"], restored["revision"])

    def test_source_backdrop_transform_keeps_parts_and_siblings_independent(self):
        from authoring import BACKDROP_OWNER, FRAME_OWNERS, HEADING
        folder, edit = self.journal_fixture("backdrop-pose")
        backdrop = BACKDROP_OWNER
        frame = next(iter(FRAME_OWNERS))
        edit("set", element=frame, field="transform.rotation", value=13.25)
        original = open_record(folder, "backdrop-pose")
        moved = edit("move", element=backdrop, position={"x": 32.456, "y": -15})
        self.assertEqual(moved["overrides"][backdrop], {X: 32.46, Y: -15})
        self.assertEqual(moved["overrides"][frame], original["overrides"][frame])
        members = [backdrop, HEADING]
        for field, value in (("transform.rotation", 29.67), ("transform.flipX", 1), ("transform.flipY", 1)):
            transformed = edit("set", elements=members, field=field, value=value)
            self.assertTrue(all(transformed["overrides"][id][field] == value for id in members))
        pose = open_record(folder, "backdrop-pose")["overrides"]
        edit("lock", element=frame, value=True)
        journal = folder / "installation.json"
        before = journal.read_bytes()
        with self.assertRaises(ValueError):
            edit("set", element=backdrop, field=X, value=21)
        self.assertEqual(before, journal.read_bytes())
        with self.assertRaises(ValueError):
            edit("reset", element=backdrop)
        self.assertEqual(before, journal.read_bytes())
        edit("lock", element=frame, value=False)
        for field in (X, Y, "transform.rotation", "transform.flipX", "transform.flipY"):
            edit("reset", element=backdrop, field=field)
        restored = open_record(folder, "backdrop-pose")["overrides"]
        self.assertFalse(restored.get(backdrop))
        self.assertEqual(restored[frame], pose[frame])
        self.assertEqual(restored[HEADING], pose[HEADING])
        edit("undo")
        self.assertEqual(open_record(folder, "backdrop-pose")["overrides"][backdrop], {"transform.flipY": 1})
        edit("redo")
        self.assertEqual(open_record(folder, "backdrop-pose")["overrides"], restored)

    def test_viewport_backdrop_sizing_limits_and_group_protection(self):
        from authoring import BACKDROP_OWNER
        folder, edit = self.journal_fixture("viewport-sizing")
        journal = folder / "installation.json"
        group = BACKDROP_OWNER
        fixed = edit("set", element=group, field=SIZING, value=FIXED)
        original = fixed["originals"][group]
        self.assertEqual((original[SIZING], original[WIDTH], original[HEIGHT]), (CONTENT, 640, 448))
        self.assertEqual(fixed["overrides"][group], {SIZING: FIXED})
        edit("set", element=group, field="layout.aspectLock", value=1)
        narrow = edit("set", element=group, field=WIDTH, value=320)
        self.assertEqual(narrow["overrides"][group], {SIZING: FIXED, WIDTH: 320, HEIGHT: 224})
        edit("set", element=group, field="layout.minHeight", value=112)
        def rejects(command, **fields):
            before = journal.read_bytes()
            with self.assertRaises(ValueError):
                edit(command, **fields)
            self.assertEqual(journal.read_bytes(), before)
        rejects("set", element=group, field=WIDTH, value=128)
        edit("lock", element=group + "/image", value=True)
        rejects("reset", element=group)
        rejects("reset", element=group, field="layout.aspectLock")
        rejects("set", element=group, field=HEIGHT, value=160)
        edit("lock", element=group + "/image", value=False)
        changed = edit("resize-selection", elements=[group], transforms={group: dict(x=40, y=30, width=160, height=112)})
        self.assertEqual(changed["overrides"][group][X], 40)
        self.assertEqual(changed["overrides"][group][HEIGHT], 112)
        reset = edit("reset", element=group)
        self.assertFalse(reset["overrides"].get(group))
        self.assertEqual(edit("undo")["overrides"], changed["overrides"])
        self.assertEqual(edit("redo")["overrides"], reset["overrides"])
        record = open_record(folder, "viewport-sizing")
        record["overrides"][group] = {SIZING: 999}
        record["history"][-1]["after"] = {SIZING: 999}
        with self.assertRaisesRegex(ValueError, "Invalid saved Sizing"):
            verify_record(record, "viewport-sizing")

    def test_caption_transforms_preserve_placement_and_scoped_history(self):
        from authoring import HEADING
        folder, edit = self.journal_fixture("caption-transforms")
        journal = folder / "installation.json"
        first, second = ROW_IDS[:2]
        owners = [HEADING, first, second]
        inserted = [edit("insert", parent=MAIN, preset=preset)["history"][-1]["element"] for preset in ("text", "button", "menu-text-button")]
        owners += inserted
        for name, value, baseline in (("transform.rotation", 28.246, 0), ("transform.flipX", 1, 0), ("transform.flipY", 1, 0)):
            result = edit("set", elements=owners, field=name, value=value)
            for owner in owners:
                self.assertEqual(result["originals"][owner][name], baseline)
                self.assertEqual(result["overrides"][owner][name], 28.25 if name.endswith("rotation") else value)
                self.assertNotIn(PLACEMENT, result["overrides"][owner])
            before = journal.read_bytes()
            with self.assertRaises(ValueError):
                edit("set", elements=owners, field=name, value=4000)
            self.assertEqual(before, journal.read_bytes())
            clone = edit("duplicate", element=inserted[0])["history"][-1]["element"]
            self.assertEqual(open_record(folder,"caption-transforms")["overrides"][clone]["core.instance"]["creation"][name], result["overrides"][inserted[0]][name])
        current = open_record(folder, "caption-transforms")
        _, x, y = geometry(first, current["overrides"], current["originals"])
        rotated = edit("rotate-selection", elements=[first], transforms={first: {"x": x, "y": y, "rotation": -47.25}})
        self.assertEqual(rotated["overrides"][first], {**current["overrides"][first], "transform.rotation": -47.25})
        self.assertEqual(rotated["overrides"][second], current["overrides"][second])
        edit("undo")
        self.assertEqual(open_record(folder, "caption-transforms")["overrides"], current["overrides"])
        self.assertEqual(edit("redo")["overrides"], rotated["overrides"])
        before = journal.read_bytes()
        with self.assertRaises(ValueError):
            edit("set", elements=[first, MAIN], field="transform.flipX", value=0)
        self.assertEqual(before, journal.read_bytes())
        older = json.loads(before)
        for owner in (HEADING, *ROW_IDS):
            for field in ("transform.rotation", "transform.flipX", "transform.flipY"):
                del older["originals"][owner][field]
        verify_record(older, older["base"])
        self.assertEqual(older["originals"][HEADING]["transform.rotation"], 0)
        for source, peer in ((HEADING,inserted[0]), (first,second)):
            design = edit("shared-create", element=source, value="Caption pose")["history"][-1]["element"]
            edit("shared-apply", element=peer, design=design)
            changed = edit("shared-set", design=design, field="transform.rotation", value=36.789)
            self.assertEqual(changed["sharedDesigns"][design]["fields"]["transform.rotation"],36.79)
            inherited = edit("reset", element=peer, field="transform.rotation", resetTarget="shared")
            self.assertEqual(inherited["sharedInherited"][peer]["transform.rotation"],36.79)
            pinned = edit("reset", element=peer, field="transform.rotation", resetTarget="baseline")
            self.assertNotIn("transform.rotation", pinned["sharedInherited"][peer])
        self.assertEqual(open_record(folder,"caption-transforms")["revision"],json.loads(journal.read_bytes())["revision"])

    def test_button_artwork_arrangement_gap_and_tint_selection(self):
        folder, edit = self.journal_fixture("button-composition")
        journal = folder / "installation.json"
        ids = [edit("insert", parent=MAIN, preset="button")["history"][-1]["element"] for _ in range(2)]
        first, second = ids
        for owner in ids:
            edit("set", element=owner, field=SIZING, value=FIXED)
            edit("set", element=owner, field="button.art", value="FRONTEN1/vc_logo")
        def reject(command, **fields):
            before = journal.read_bytes()
            with self.assertRaises(ValueError):
                edit(command, **fields)
            self.assertEqual(before, journal.read_bytes())
        for arrangement in (1, 2, 3, 4, 0):
            changed = edit("set", elements=ids, field="button.arrange", value=arrangement)
            for owner in ids:
                self.assertEqual(changed["overrides"][owner].get("button.arrange", 0), arrangement)
        edit("set", element=second, field="button.arrange", value=4)
        reject("set", elements=ids, field="button.gap", value=22)
        edit("set", elements=ids, field="button.arrange", value=1)
        spaced = edit("set", elements=ids, field="button.gap", value=12.345)
        self.assertTrue(all(spaced["overrides"][owner]["button.gap"] == 12.35 for owner in ids))
        colour = [12, 78, 44, 55]
        for state in ("normal", "selected", "hovered", "focused", "pressed", "disabled"):
            key = "image.tint" if state == "normal" else f"state.{state}.image.tint"
            painted = edit("set", elements=ids, field=key, value=colour)
            self.assertTrue(all(painted["appearanceOverrides"][owner][key] == colour for owner in ids))
        for field, value in [("button.arrange", 5), ("button.gap", -1), ("image.tint", [0, 0, 0, 256])]:
            reject("set", elements=ids, field=field, value=value)
            reject("set", elements=[first, ROW_IDS[0]], field=field, value=value)
        design = edit("shared-create", element=first, value="Button pairing")["history"][-1]["element"]
        for owner in ids:
            edit("shared-apply", element=owner, design=design)
        for field in ("button.arrange", "button.gap", "state.pressed.image.tint"):
            edit("reset", elements=ids, field=field, resetTarget="baseline")
            changed = edit("reset", elements=ids, field=field, resetTarget="shared")
            self.assertTrue(all(field in changed["sharedInherited"][owner] for owner in ids))
        edit("shared-set", design=design, field="button.arrange", value=4)
        reject("shared-set", design=design, field="button.gap", value=10)
        edit("shared-set", design=design, field="button.arrange", value=2)
        edit("shared-set", design=design, field="button.gap", value=10)
        with patch("authoring.verify_dictionary", side_effect=ValueError("Dictionary changed")) as verify:
            reject("set", element=second, field="image.mask", value="FRONTEN1/vc_logom", imageDictionary="changed")
            reject("shared-set", design=design, field="state.hovered.image.mask", value="FRONTEN1/vc_logom", imageDictionary="changed")
            self.assertEqual(verify.call_count, 2)
        duplicate = edit("duplicate", element=first)["history"][-1]["element"]
        captured = edit("shared-create", element=duplicate, value="Duplicated pairing")["sharedDesigns"]
        copy = next(item["fields"] for item in captured.values() if item["name"] == "Duplicated pairing")
        self.assertEqual(copy["button.gap"], 10)
        self.assertEqual(copy["button.arrange"], 2)
        self.assertEqual(copy["state.pressed.image.tint"], colour)
        edit("set", element=second, field="state.disabled.button.art", value=None)
        reject("set", elements=ids, field="state.disabled.image.tint", value=colour)
        self.assertEqual(open_record(folder, "button-composition")["revision"], json.loads(journal.read_bytes())["revision"])

    def test_button_masks_follow_effective_sources_and_scoped_resets(self):
        from authoring import creation_defaults, image_uses
        folder, edit = self.journal_fixture("button-artwork-mask")
        journal = folder / "installation.json"
        images = {"logo":"FRONTEN1/vc_logo","mouse":"FRONTEN1/mouse","background":"FRONTEN1/background"}
        masks = {"logo":"FRONTEN1/vc_logom","mouse":"FRONTEN1/mousea"}
        ids = [edit("insert", parent=MAIN,preset="button")["history"][-1]["element"] for _ in range(2)]
        first, second = ids
        for owner in ids:
            edit("set",element=owner,field=SIZING,value=FIXED)
            edit("set",element=owner,field="button.art",value=images["logo"])
        explicit = edit("set",elements=ids,field="image.mask",value=masks["logo"])
        self.assertTrue(all(explicit["imageOverrides"][owner]["image.mask"] == masks["logo"] for owner in ids))
        def rejected(message,command,**args):
            before=journal.read_bytes()
            with self.assertRaisesRegex(ValueError,message):
                edit(command,**args)
            self.assertEqual(journal.read_bytes(),before)
        rejected("dimensions","set",elements=ids,field="image.mask",value=masks["mouse"])
        rejected("dimensions","set",element=first,field="state.pressed.button.art",value=images["mouse"])
        edit("set",element=first,field="state.pressed.image.mask",value=None)
        edit("set",element=first,field="state.pressed.button.art",value=images["mouse"])
        edit("set",element=first,field="state.pressed.image.mask",value=masks["mouse"])
        rejected("dimensions","reset",element=first,field="state.pressed.image.mask")
        record=open_record(folder,"button-artwork-mask")
        self.assertIn(dict(owner=first,field="state.pressed.image.mask",scope="Instance"),image_uses(record)[masks["mouse"]])
        copy=edit("duplicate",element=first)["history"][-1]["element"]
        metadata=open_record(folder,"button-artwork-mask")["overrides"][copy]["core.instance"]
        original=creation_defaults(metadata)
        self.assertEqual(original["image.mask"],masks["logo"])
        self.assertEqual(original["state.pressed.image.mask"],masks["mouse"])
        design=edit("shared-create",element=first,value="Button masks")["history"][-1]["element"]
        linked=edit("shared-apply",element=second,design=design)
        self.assertEqual(linked["sharedInherited"][second]["state.pressed.image.mask"],masks["mouse"])
        edit("set",element=second,field="state.pressed.image.mask",value=None)
        edit("set",element=second,field="state.pressed.button.art",value=images["logo"])
        rejected("dimensions","reset",element=second,field="state.pressed.image.mask",resetTarget="shared")
        rejected("dimensions","shared-set",design=design,field="image.mask",value=masks["mouse"])
        stock=edit("shared-apply",element=ROW_IDS[0],design=design,
            measurements={ROW_IDS[0]:dict(width=92,height=24,originalWidth=92,originalHeight=24)})
        self.assertEqual(stock["sharedInherited"][ROW_IDS[0]]["image.mask"],masks["logo"])
        without_mask=edit("set",element=ROW_IDS[0],field="image.mask",value=None)
        self.assertIsNone(without_mask["imageOverrides"][ROW_IDS[0]]["image.mask"])
        rejected("dimensions","set",element=ROW_IDS[0],field="image.mask",value=masks["mouse"])
        edit("reset",element=second,field="state.pressed.button.art",resetTarget="shared")
        recovered=edit("reset",element=second,field="state.pressed.image.mask",resetTarget="shared")
        self.assertEqual(recovered["sharedInherited"][second]["state.pressed.image.mask"],masks["mouse"])

    def test_button_artwork_layout_uses_effective_state_rasters(self):
        from authoring import IMAGE_FIT, IMAGE_STRETCH, IMAGE_TILE
        folder, edit = self.journal_fixture("button-artwork-layout")
        journal = folder / "installation.json"
        first, peer = [edit("insert", parent=MAIN, preset="button")["history"][-1]["element"] for _ in range(2)]
        def rejected(message, command, **args):
            before = journal.read_bytes()
            with self.assertRaisesRegex(ValueError, message):
                edit(command, **args)
            self.assertEqual(journal.read_bytes(), before)
        for owner in (first, peer):
            edit("set", element=owner, field=SIZING, value=FIXED)
            result = edit("set", element=owner, field="button.art", value="FRONTEN1/background")
        self.assertEqual(result["originals"][first][IMAGE_FIT], IMAGE_STRETCH)
        rejected("Stretch", "set", element=first, field="image.alignY", value=2)
        edit("set", elements=[first,peer], field=IMAGE_FIT, value=1)
        for axis in "XY":
            result = edit("set", elements=[first,peer], field="image.align"+axis, value=2)
            self.assertEqual(result["overrides"][peer]["image.align"+axis], 2)
        edit("set", element=first, field="state.pressed.button.art", value="FRONTEN1/mouse")
        rejected("repeatable", "set", elements=[peer,first], field=IMAGE_FIT, value=IMAGE_TILE)
        for axis,span in (("X","Width"),("Y","Height")):
            field = "image.crop" + span
            rejected("whole", "set", element=first, field=field, value=5.5)
            rejected("source", "set", elements=[peer,first], field=field, value=33)
            edit("set", elements=[peer,first], field=field, value=24)
            rejected("source", "set", element=first, field="image.crop"+axis, value=9)
            edit("set", elements=[peer,first], field="image.crop"+axis, value=8)
        duplicate = edit("duplicate", element=first)["history"][-1]["element"]
        captured = open_record(folder,"button-artwork-layout")["overrides"][duplicate]["core.instance"]["creation"]
        self.assertEqual([captured["image.crop"+k] for k in ("X","Y","Width","Height")],[8,8,24,24])
        design = edit("shared-create", element=first, value="Button crop")["history"][-1]["element"]
        fresh = edit("insert", parent=MAIN, preset="button")["history"][-1]["element"]
        edit("set", element=fresh, field=SIZING, value=FIXED)
        linked = edit("shared-apply", element=fresh, design=design)
        self.assertEqual(linked["sharedInherited"][fresh]["image.cropWidth"],24)
        rejected("source", "shared-set",design=design,field="image.cropWidth",value=25)
        edit("shared-set",design=design,field="image.cropX",value=0)
        edit("shared-set",design=design,field="image.cropWidth",value=32)
        rejected("source", "shared-reset",design=design,field="image.cropX")
        source = edit("shared-apply",element=ROW_IDS[0],design=design,
            measurements={ROW_IDS[0]:dict(width=92,height=24,originalWidth=92,originalHeight=24)})
        self.assertEqual(source["sharedInherited"][ROW_IDS[0]][IMAGE_FIT],1)
        cropped = edit("set", element=ROW_IDS[0], field="image.cropWidth",value=5)
        self.assertEqual(cropped["overrides"][ROW_IDS[0]]["image.cropWidth"],5)
        rejected("source", "set", element=ROW_IDS[0], field="image.cropWidth",value=33)

    def test_button_artwork_uvs_validate_each_corner_and_preserve_legacy_sampling(self):
        from authoring import SPRITE_UV_BIAS, SPRITE_UVS, creation_defaults
        folder, edit = self.journal_fixture("button-artwork-uv")
        journal = folder / "installation.json"
        ids = [edit("insert", parent=MAIN, preset="button")["history"][-1]["element"] for _ in range(2)]
        first, second = ids
        for owner in ids:
            edit("set", element=owner, field=SIZING, value=FIXED)
            added = edit("set", element=owner, field="button.art", value="FRONTEN1/background")
        original = added["originals"][first]
        for field, spec in SPRITE_UVS.items():
            self.assertEqual(original[field], spec["original"] - SPRITE_UV_BIAS)
        instance = open_record(folder, "button-artwork-uv")["overrides"][first]["core.instance"]
        legacy = {**instance, "creation": {key:value for key,value in instance["creation"].items() if key not in SPRITE_UVS}}
        for field, spec in SPRITE_UVS.items():
            self.assertEqual(creation_defaults(legacy)[field], spec["original"])
            saved = journal.read_bytes()
            for value in (-0.001, 1.001):
                with self.assertRaisesRegex(ValueError, "0 and 1"):
                    edit("set", element=first, field=field, value=value)
            self.assertEqual(journal.read_bytes(), saved)
            edited = edit("set", elements=ids, field=field, value=0.375)
            for owner in ids:
                self.assertEqual(edited["overrides"][owner][field], 0.38)
        for owner in ids:
            edit("set", element=owner, field="image.address", value=1)
        wide = edit("set", elements=ids, field="uv.topLeftU", value=-3.125)
        self.assertEqual(wide["overrides"][second]["uv.topLeftU"], -3.13)
        duplicate = edit("duplicate", element=first)["history"][-1]["element"]
        copy = open_record(folder, "button-artwork-uv")["overrides"][duplicate]["core.instance"]["creation"]
        self.assertEqual(copy["uv.topLeftU"], -3.13)
        self.assertEqual(copy["image.address"], 1)
        saved = journal.read_bytes()
        with self.assertRaisesRegex(ValueError, "Clamp"):
            edit("set", elements=ids, field="image.address", value=3)
        with self.assertRaises(ValueError):
            edit("set", element=first, field="uv.topLeftU", value=32.001)
        self.assertEqual(journal.read_bytes(), saved)
        design = edit("shared-create", element=first, value="UV map")["history"][-1]["element"]
        peer = edit("insert", parent=MAIN, preset="button")["history"][-1]["element"]
        edit("set", element=peer, field=SIZING, value=FIXED)
        linked = edit("shared-apply", element=peer, design=design)
        self.assertEqual(linked["sharedInherited"][peer]["uv.topLeftU"], -3.13)
        source = edit("shared-apply", element=ROW_IDS[0], design=design,
            measurements={ROW_IDS[0]:dict(width=92,height=24,originalWidth=92,originalHeight=24)})
        self.assertEqual(source["sharedInherited"][ROW_IDS[0]]["uv.topLeftU"], -3.13)
        reset = edit("shared-set", design=design, field="uv.topLeftU", value=0.25)
        self.assertEqual(reset["sharedInherited"][peer]["uv.topLeftU"], 0.25)
        edit("set", element=peer, field="image.address", value=3)
        saved = journal.read_bytes()
        with self.assertRaisesRegex(ValueError, "0 and 1"):
            edit("shared-set", design=design, field="uv.topLeftU", value=1.001)
        with self.assertRaisesRegex(ValueError, "Clamp"):
            edit("shared-reset", design=design, field="uv.topLeftU")
        self.assertEqual(journal.read_bytes(), saved)

    def test_button_artwork_sampling_checks_every_state_and_shared_user(self):
        folder, edit = self.journal_fixture("button-artwork-sampling")
        journal = folder / "installation.json"
        background, mouse = "FRONTEN1/background", "FRONTEN1/mouse"
        address, filtering = "image.address", "image.filter"
        logo = edit("shared-create", element=MAIN + "/image/vc_logo", value="Stock Logo")
        definition = logo["sharedDesigns"][logo["history"][-1]["element"]]
        self.assertEqual(definition["baseline"][filtering], 1)
        self.assertNotIn(address, definition["baseline"])
        ids = [edit("insert", parent=MAIN, preset="button")["history"][-1]["element"] for _ in range(2)]
        first, second = ids
        for owner in ids:
            edit("set", element=owner, field=SIZING, value=FIXED)
            result = edit("set", element=owner, field="button.art", value=background)
            self.assertEqual(result["originals"][owner][address], 3)
            self.assertEqual(result["originals"][owner][filtering], 1)
        wrapped = edit("set", elements=ids, field=address, value=1)
        self.assertTrue(all(wrapped["overrides"][owner][address] == 1 for owner in ids))
        edit("set", elements=ids, field=filtering, value=0)
        saved = journal.read_bytes()
        for field, value in ((address,4),(address,True),(filtering,2),(filtering,False)):
            with self.assertRaises(ValueError):
                edit("set", element=first, field=field, value=value)
        with self.assertRaisesRegex(ValueError, "Wrap"):
            edit("set", element=first, field="button.art", value=None)
        from authoring import creation_defaults
        instance = open_record(folder, "button-artwork-sampling")["overrides"][first]["core.instance"]
        legacy = {**instance, "creation": {key:value for key,value in instance["creation"].items() if key not in (address, filtering)}}
        self.assertEqual((creation_defaults(legacy)[address],creation_defaults(legacy)[filtering]), (3,1))
        for state in ("normal","selected","focused","hovered","pressed","disabled"):
            field = "button.art" if state == "normal" else "state." + state + ".button.art"
            with self.assertRaisesRegex(ValueError, "Wrap"):
                edit("set", element=first, field=field, value=mouse)
        self.assertEqual(journal.read_bytes(), saved)
        created = edit("shared-create", element=first, value="Button artwork sampling")
        design = created["history"][-1]["element"]
        for field, value in ((address,1),(filtering,0)):
            self.assertEqual(created["sharedDesigns"][design]["baseline"][field], value)
        edit("shared-apply", element=ROW_IDS[0], design=design,
            measurements={ROW_IDS[0]:dict(width=92,height=24,originalWidth=92,originalHeight=24)})
        peer = edit("insert", parent=MAIN, preset="button")["history"][-1]["element"]
        edit("set", element=peer, field=SIZING, value=FIXED)
        linked = edit("shared-apply", element=peer, design=design)
        self.assertEqual(linked["sharedInherited"][ROW_IDS[0]][address], 1)
        self.assertEqual(linked["sharedInherited"][peer][address], 1)
        edit("set", element=peer, field=address, value=3)
        edit("set", element=peer, field="state.pressed.button.art", value=mouse)
        saved = journal.read_bytes()
        with self.assertRaisesRegex(ValueError, "Wrap"):
            edit("reset", element=peer, field=address, resetTarget="shared")
        self.assertEqual(journal.read_bytes(), saved)
        edit("shared-set", design=design, field=address, value=3)
        restored = edit("reset", element=peer, field=address, resetTarget="shared")
        self.assertEqual(restored["sharedInherited"][peer][address], 3)
        saved = journal.read_bytes()
        with self.assertRaisesRegex(ValueError, "Wrap"):
            edit("shared-reset", design=design, field=address)
        self.assertEqual(journal.read_bytes(), saved)
        filtered = edit("set", elements=[first, ROW_IDS[0]], field=filtering, value=1)
        for owner in (first, ROW_IDS[0]):
            self.assertEqual(filtered["overrides"][owner].get(filtering, 1), 1)
        self.assertEqual(filtered["history"][-1]["owners"], [first, ROW_IDS[0]])
        edit("reset", element=peer, field="state.pressed.button.art", resetTarget="shared")
        reset = edit("shared-reset", design=design, field=address)
        self.assertEqual(reset["sharedInherited"][peer][address], 1)
        undo = edit("undo")
        self.assertEqual(undo["sharedInherited"][peer][address], 3)
        self.assertEqual(edit("redo")["sharedInherited"][peer][address], 1)

    def test_fixed_caption_overflow_uses_source_and_creation_baselines(self):
        from authoring import HEADING, creation_defaults
        identity = "caption-overflow"
        folder, edit = self.journal_fixture(identity)
        journal = folder / "installation.json"
        field = "layout.overflow"
        size = dict(width=90, height=20, originalWidth=90, originalHeight=20)
        sources = [HEADING, *ROW_IDS]
        for owner in sources:
            edit("set", element=owner, field=SIZING, value=FIXED, measurement=size)
        changed = edit("set", elements=sources, field=field, value=0)
        for owner in sources:
            source_default = int(owner == HEADING)
            self.assertEqual(changed["originals"][owner][field], source_default)
            self.assertEqual(changed["overrides"][owner].get(field, source_default), 0)
        edit("undo")
        self.assertNotIn(field, open_record(folder, identity)["overrides"][HEADING])
        edit("redo")
        for source, preset in ((HEADING, "text"), (ROW_IDS[1], "button"), (ROW_IDS[2], "menu-text-button")):
            captured = int(source != HEADING)
            if captured:
                edit("set", element=source, field=field, value=captured)
            saved = edit("shared-create", element=source, value="Fixed caption content " + preset)
            design = saved["history"][-1]["element"]
            self.assertEqual(saved["sharedDesigns"][design]["baseline"][field], captured)
            peer = edit("insert", parent=MAIN, preset=preset)["history"][-1]["element"]
            record = open_record(folder, identity)
            item = record["overrides"][peer]["core.instance"]
            self.assertEqual(creation_defaults(item)[field], 0)
            legacy = {**item, "creation":{k:v for k,v in item["creation"].items() if k != field}}
            self.assertEqual(creation_defaults(legacy)[field], 1)
            unchanged = journal.read_bytes()
            with self.assertRaisesRegex(ValueError, "Fixed"):
                edit("set", elements=[source, peer], field=field, value=1)
            self.assertEqual(journal.read_bytes(), unchanged)
            copy = edit("duplicate", element=source)
            duplicate = copy["history"][-1]["element"]
            self.assertEqual(copy["originals"][duplicate][field], captured)
            linked = edit("shared-apply", element=peer, design=design, measurements={peer:size})
            self.assertEqual(linked["sharedInherited"][peer][SIZING], FIXED)
            edit("set", element=peer, field=SIZING, value=CONTENT, measurement=size)
            before = journal.read_bytes()
            with self.assertRaisesRegex(ValueError, "Fixed"):
                edit("set", element=peer, field=field, value=1)
            self.assertEqual(journal.read_bytes(), before)
            edit("set", element=peer, field=SIZING, value=FIXED, measurement=size)
            edit("shared-set", design=design, field=field, value=1-captured)
            local = edit("set", element=peer, field=field, value=captured)
            self.assertEqual(local["overrides"][peer][field], captured)
            released = edit("reset", element=peer, field=field, resetTarget="shared")
            self.assertEqual(released["sharedInherited"][peer][field], 1-captured)
            restored = edit("shared-reset", design=design, field=field)
            self.assertEqual(restored["sharedInherited"][peer][field], captured)
            before = journal.read_bytes()
            for value in (-1, 2, 0.5, True):
                with self.assertRaises(ValueError):
                    edit("shared-set", design=design, field=field, value=value)
            self.assertEqual(journal.read_bytes(), before)
        restored = edit("reset", elements=sources, field=field)
        for owner in sources:
            self.assertNotIn(field, restored["overrides"][owner])

        row = ROW_IDS[0]
        # Existing GXT-key remaps used the wrapping presenter before this field
        # existed. Both paths must retain their original draw on replay.
        dictionary = (folder.parent / "TEXT" / "american.gxt").read_bytes()
        self.enterContext(patch("installation.ENGLISH_GXT", hashlib.sha256(dictionary).hexdigest()))
        remapped = edit("set", element=row, field="text.key", value="FEP_OPT")
        self.assertEqual(remapped["originals"][row][field], 1)
        self.assertNotIn(field, remapped["overrides"][row])
        stock = edit("reset", element=row, field="text.key")
        self.assertEqual(stock["originals"][row][field], 0)

    def test_shared_caption_padding_scopes_and_recovery(self):
        from authoring import HEADING, HUD_CAPTIONS
        identity = "shared-caption-padding"
        folder, edit = self.journal_fixture(identity)
        path = folder / "installation.json"
        for source, preset in ((HEADING, "text"), (ROW_IDS[1], "button"), (ROW_IDS[2], "menu-text-button")):
            edit("set", element=source, field=PAD_RIGHT, value=7.25)
            created = edit("shared-create", element=source, value="Caption padding " + preset)
            design = created["history"][-1]["element"]
            baseline = created["sharedDesigns"][design]["fields"]
            self.assertEqual(baseline[PAD_RIGHT], 7.25)
            self.assertNotIn(PAD_LEFT, baseline)
            peer = edit("insert", parent=MAIN, preset=preset)["history"][-1]["element"]
            if preset != "text":
                edit("set", element=peer, field=SIZING, value=FIXED)
            applied = edit("shared-apply", design=design, element=peer)
            self.assertEqual(applied["sharedInherited"][peer][PAD_RIGHT], 7.25)
            self.assertNotIn(PAD_RIGHT, applied["overrides"].get(peer, {}))
            edit("set", element=peer, field=PAD_RIGHT, value=0)
            paired = edit("shared-set-fields", design=design, fields={PAD_LEFT:12.346, PAD_RIGHT:12.346})
            self.assertEqual(paired["sharedInherited"][peer][PAD_LEFT], 12.35)
            self.assertEqual(paired["overrides"][peer][PAD_RIGHT], 0)
            edit("undo")
            self.assertEqual(open_record(folder, identity)["sharedDesigns"][design]["fields"], baseline)
            edit("redo")
            released = edit("reset", element=peer, field=PAD_RIGHT, resetTarget="shared")
            self.assertEqual(released["sharedInherited"][peer][PAD_RIGHT], 12.35)
            unchanged = path.read_bytes()
            with self.assertRaises(ValueError):
                edit("shared-set-fields", design=design, fields={PAD_LEFT:18, PAD_RIGHT:-1})
            self.assertEqual(path.read_bytes(), unchanged)
            reset = edit("shared-reset", design=design, field=PAD_RIGHT)
            self.assertEqual(reset["sharedInherited"][peer][PAD_RIGHT], 7.25)
            self.assertEqual(reset["sharedInherited"][peer][PAD_LEFT], 12.35)
            if preset == "text":
                hud = next(iter(HUD_CAPTIONS["owners"]))
                result = edit("shared-apply", design=design, element=hud)
                self.assertTrue(set(PADDING).isdisjoint(result["sharedInherited"].get(hud, {})))

    def test_shared_caption_padding_validates_each_linked_content_hit(self):
        from authoring import APPEARANCE, FONT_SIZE, FONT_FACE, FONT_SCALE_X, sample_font_value
        identity = "shared-caption-padding-hit"
        folder, edit = self.journal_fixture(identity)
        owner, peer, _ = ROW_IDS
        created = edit("shared-create", element=owner, value="Row padding")
        design = created["history"][-1]["element"]
        edit("shared-apply", element=peer, design=design)
        source = created["originals"][peer]
        fields = created["sharedDesigns"][design]["fields"]
        samples = {state: dict(width=48, height=23, scale=fields.get(FONT_SCALE_X, source[FONT_SCALE_X]),
                               face=sample_font_value(fields, source, FONT_FACE, state),
                               size=sample_font_value(fields, source, FONT_SIZE, state))
                   for state in APPEARANCE["previewLayers"]}
        edit("set", element=peer, field=HIT_AREA, value=INSET_HIT, measurement=samples["normal"])
        edit("set", element=peer, field=INSET_LEFT, value=13, measurement=samples["normal"])
        request = dict(design=design, fields={PAD_LEFT:3, PAD_RIGHT:3})
        before = (folder / "installation.json").read_bytes()
        bad = {**samples, "pressed":{**samples["pressed"], "width":7}}
        with self.assertRaisesRegex(ValueError, "positive hit width"):
            edit("shared-set-fields", **request, sampleMeasurements={peer:bad})
        self.assertEqual((folder / "installation.json").read_bytes(), before)
        changed = edit("shared-set-fields", **request, sampleMeasurements={peer:samples})
        self.assertEqual(changed["sharedInherited"][peer][PAD_LEFT], 3)
        self.assertEqual(changed["overrides"][peer][INSET_LEFT], 13)

    def test_content_bounds_validate_disabled_caption_before_reducing_padding_or_releasing_fixed(self):
        from authoring import state_for_ui
        folder, edit = self.journal_fixture("state-content-bounds")
        row, peer = ROW_IDS[1], ROW_IDS[0]
        normal = dict(width=54, height=11, originalWidth=54, originalHeight=11, scale=0.6, size=21)
        disabled = {**normal, "width":20, "height":4, "size":8}
        samples = {row:{"disabled":disabled}}
        single = dict(measurement=normal, sampleMeasurements=samples)
        selection = dict(measurements={row:normal, peer:normal}, sampleMeasurements=samples)
        journal = folder/"installation.json"
        edit("set", element=row, field="state.disabled.text.size", value=8)
        edit("set", elements=[peer,row], field=PAD_LEFT, value=20, **selection)
        edit("set", element=row, field=HIT_AREA, value=INSET_HIT, **single)
        edit("set", element=row, field=INSET_LEFT, value=30, **single)
        before = journal.read_bytes()
        with self.assertRaisesRegex(ValueError, "positive hit width"):
            edit("reset", element=row, field=PAD_LEFT, **single)
        with self.assertRaisesRegex(ValueError, "positive hit width"):
            edit("set", elements=[peer,row], field=PAD_LEFT, value=0, **selection)
        self.assertEqual(journal.read_bytes(), before)
        edit("set", elements=[peer,row], field=SIZING, value=FIXED, **selection)
        edit("reset", elements=[peer,row], field=PAD_LEFT, **selection)
        before = journal.read_bytes()
        with self.assertRaisesRegex(ValueError, "positive hit width"):
            edit("set", elements=[peer,row], field=SIZING, value=CONTENT, **selection)
        with self.assertRaisesRegex(ValueError, "selected Font Size"):
            edit("reset", element=row, field=SIZING, measurement=normal, sampleMeasurements={row:{"disabled":normal}})
        self.assertEqual(journal.read_bytes(), before)
        edit("reset", element=row, field=INSET_LEFT, **single)
        recovered = edit("reset", elements=[peer,row], field=SIZING, **selection)
        edit("undo")
        self.assertEqual(edit("redo")["overrides"], recovered["overrides"])
        self.assertEqual(state_for_ui(open_record(folder,"state-content-bounds"))["overrides"], recovered["overrides"])

    def test_linked_rounded_state_checks_proposed_padding_and_font_with_source_hits(self):
        from authoring import APPEARANCE
        folder, edit = self.journal_fixture("rounded-padding")
        row = ROW_IDS[1]
        normal = dict(width=54, height=11, scale=0.6, size=21)
        disabled = {**normal,"width":20,"height":4,"size":8}
        samples = {state:disabled if state=="disabled" else normal for state in APPEARANCE["previewLayers"]}
        measurement = dict(measurement=normal, sampleMeasurements={row:samples})
        edit("set", element=row, field="state.disabled.text.size", value=8)
        edit("set", element=row, field=PAD_TOP, value=12, **measurement)
        edit("set", element=row, field="button.treatment", value=2)
        edit("set", element=row, field="surface.corner", value=1)
        edit("set", element=row, field="surface.radius", value=4, **measurement)
        before = (folder/"installation.json").read_bytes()
        with self.assertRaisesRegex(ValueError, "Corner Radius"):
            edit("reset", element=row, field=PAD_TOP, **measurement)
        self.assertEqual((folder/"installation.json").read_bytes(), before)
        design = edit("shared-create", element=row, value="Rounded source rows")["history"][-1]["element"]
        edit("reset", element=row, field="surface.radius", **measurement)
        edit("reset", element=row, field=PAD_TOP, **measurement)
        edit("shared-apply", element=row, design=design, measurements={row:normal}, sampleMeasurements={row:samples})
        before = (folder/"installation.json").read_bytes()
        def padding(value, boxes):
            return edit("shared-set-fields", design=design, fields={PAD_TOP:value,PAD_BOTTOM:value},
                        measurements={row:normal}, sampleMeasurements={row:boxes})
        with self.assertRaisesRegex(ValueError, "Corner Radius"):
            padding(0,samples)
        with self.assertRaisesRegex(ValueError, "selected Font Size"):
            padding(0,{**samples,"disabled":normal})
        self.assertEqual((folder/"installation.json").read_bytes(), before)
        recovered = padding(3,samples)
        edit("undo")
        self.assertEqual(edit("redo")["sharedDesigns"], recovered["sharedDesigns"])

    def test_shared_fixed_release_requires_the_rounded_states_own_font_measurement(self):
        from authoring import APPEARANCE
        folder, edit = self.journal_fixture("shared-rounded-release")
        row = ROW_IDS[1]
        normal = dict(width=54, height=11, originalWidth=54, originalHeight=11, scale=0.6, size=21)
        disabled = {**normal, "width":20, "height":4, "size":8}
        samples = {state:disabled if state=="disabled" else normal for state in APPEARANCE["previewLayers"]}
        measured = dict(measurements={row:normal}, sampleMeasurements={row:samples})
        edit("set", element=row, field="state.disabled.text.size", value=8)
        design = edit("shared-create", element=row, value="Rounded rows")["history"][-1]["element"]
        edit("shared-apply", element=row, design=design, **measured)
        edit("shared-set", design=design, field=SIZING, value=FIXED, **measured)
        for key, value in (("button.treatment",2),("surface.corner",1),("surface.radius",4)):
            edit("set", element=row, field=key, value=value)
        before = (folder/"installation.json").read_bytes()
        with self.assertRaisesRegex(ValueError, "selected Font Size"):
            edit("shared-set", design=design, field=SIZING, value=CONTENT, measurements={row:normal},
                 sampleMeasurements={row:{**samples,"disabled":normal}})
        with self.assertRaisesRegex(ValueError, "Corner Radius"):
            edit("shared-set", design=design, field=SIZING, value=CONTENT, **measured)
        self.assertEqual((folder/"installation.json").read_bytes(), before)
        edit("reset", element=row, field="surface.radius")
        edit("shared-set", design=design, field=SIZING, value=CONTENT)
        edit("set", element=row, field=PAD_TOP, value=3)
        edit("reset", element=row, field=PAD_TOP)

    def test_caption_constraint_scopes_preserve_placement_and_history(self):
        from authoring import HEADING, HUD_CAPTIONS
        identity = "caption-constraint-scopes"
        folder, edit = self.journal_fixture(identity)
        path = folder / "installation.json"
        horizontal, vertical = "layout.constraintX", "layout.constraintY"
        owners = [HEADING, *ROW_IDS]
        changed = edit("set", elements=owners, field=horizontal, value=2)
        for owner in owners:
            self.assertEqual(changed["overrides"][owner], {horizontal: 2})
            self.assertEqual(changed["originals"][owner][horizontal], 0)
        edit("set", element=ROW_IDS[0], field=vertical, value=1)
        for source, preset in ((HEADING, "text"), (ROW_IDS[0], "button"), (ROW_IDS[1], "menu-text-button")):
            created = edit("shared-create", element=source, value="Constrained " + preset)
            design = created["history"][-1]["element"]
            baseline = created["sharedDesigns"][design]["fields"]
            self.assertEqual(baseline[horizontal], 2)
            self.assertEqual(baseline.get(vertical), 1 if source == ROW_IDS[0] else None)
            child = edit("insert", parent=MAIN, preset=preset)["history"][-1]["element"]
            linked = edit("shared-apply", element=child, design=design)
            self.assertEqual(linked["sharedInherited"][child][horizontal], 2)
            edit("set", element=child, field=horizontal, value=1)
            edit("shared-set", design=design, field=horizontal, value=0)
            released = edit("reset", element=child, field=horizontal, resetTarget="shared")
            self.assertEqual(released["sharedInherited"][child][horizontal], 0)
            edit("shared-set", design=design, field=horizontal, value=4)
            edit("reset-constraints", design=design)
            self.assertEqual(open_record(folder, identity)["sharedDesigns"][design]["fields"][horizontal], 0)
            for command, args in (("set", {"element": child}), ("shared-set", {"design": design})):
                for value in (5, -1, 0.5):
                    before = path.read_bytes()
                    with self.assertRaises(ValueError):
                        edit(command, field=horizontal, value=value, **args)
                    self.assertEqual(before, path.read_bytes())
        edit("lock", element=ROW_IDS[2], value=True)
        before = path.read_bytes()
        for selection in ([HEADING, ROW_IDS[2]], [HEADING, next(iter(HUD_CAPTIONS["owners"]))]):
            with self.assertRaises(ValueError):
                edit("set", elements=selection, field=vertical, value=2)
            self.assertEqual(before, path.read_bytes())
        edit("lock", element=ROW_IDS[2], value=False)
        restored = edit("reset-constraints", elements=owners)
        for owner in owners:
            self.assertNotIn(horizontal, restored["overrides"].get(owner, {}))
        self.assertNotIn(vertical, restored["overrides"].get(ROW_IDS[0], {}))
        edit("undo")
        self.assertEqual(open_record(folder, identity)["overrides"][HEADING][horizontal], 2)
        edit("redo")
        self.assertNotIn(horizontal, open_record(folder, identity)["overrides"].get(HEADING, {}))

    def test_caption_constraint_creation_legacy_and_arranged_children(self):
        from authoring import creation_defaults
        folder, edit = self.journal_fixture("caption-constraint-parents")
        horizontal, vertical = "layout.constraintX", "layout.constraintY"
        parent = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
        children = []
        for preset in ("text", "button", "menu-text-button"):
            state = edit("insert", parent=parent, preset=preset)
            child = state["history"][-1]["element"]
            children.append(child)
            item = open_record(folder, "caption-constraint-parents")["overrides"][child]["core.instance"]
            self.assertEqual([item["creation"][axis] for axis in (horizontal, vertical)], [0, 0])
            previous = {key: value for key, value in item["creation"].items() if key not in (horizontal, vertical)}
            old = creation_defaults({**item, "creation":previous})
            self.assertEqual([old[axis] for axis in (horizontal, vertical)], [0, 0])
        edit("set", elements=children, field=horizontal, value=2)
        edit("set", element=parent, field="layout.flow", value=1)
        path = folder / "installation.json"
        before = path.read_bytes()
        with self.assertRaisesRegex(ValueError, "parent flow"):
            edit("set", elements=children, field=vertical, value=2)
        self.assertEqual(before, path.read_bytes())
        edit("set", element=children[0], field="layout.absolute", value=1)
        edit("set", element=children[0], field=vertical, value=2)
        saved = open_record(folder, "caption-constraint-parents")
        for child in children:
            self.assertEqual(saved["overrides"][child][horizontal], 2)
        self.assertEqual(saved["overrides"][children[0]][vertical], 2)

    def test_constraint_capture_survives_selection_history_and_copy(self):
        from authoring import CONSTRAINT_BASIS
        identity = "constraint-pose-capture"
        folder, edit = self.journal_fixture(identity)
        horizontal = "layout.constraintX"
        parent = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
        children = [edit("insert", parent=parent, preset="container")["history"][-1]["element"] for _ in range(2)]
        captures = {
            children[0]: {"parent": 720, "offset": -25, "sizeOffset": 47.125},
            children[1]: {"parent": 700, "offset": 14, "sizeOffset": -10},
        }
        journal = folder / "installation.json"
        saved = journal.read_bytes()
        for bad in ({children[0]: captures[children[0]]}, {**captures, children[0]: {**captures[children[0]], "parent": -1}}):
            with self.assertRaises(ValueError):
                edit("set", elements=children, field=horizontal, value=3, constraintBasis=bad)
            self.assertEqual(journal.read_bytes(), saved)
        changed = edit("set", elements=children, field=horizontal, value=3, constraintBasis=captures)
        self.assertEqual(changed["history"][-1]["owners"], children)
        persisted = open_record(folder, identity)
        for child, capture in captures.items():
            self.assertEqual(persisted["overrides"][child][horizontal], 3)
            self.assertEqual([persisted["overrides"][child][key] for key in CONSTRAINT_BASIS[horizontal]], list(capture.values()))
        self.assertEqual(edit("set", element=children[0], field=horizontal, value=3)["revision"], changed["revision"])
        undone = edit("undo")
        for child in children:
            self.assertTrue({horizontal, *CONSTRAINT_BASIS[horizontal]}.isdisjoint(undone["overrides"].get(child, {})))
        edit("redo")
        duplicated = edit("duplicate", element=children[0])
        clip = apply(folder.parent, dict(command="copy-elements", identity=identity,
                                         revision=duplicated["revision"], elements=children[:1]))
        pasted = edit("paste", parent=parent, clipboard=clip)
        for copied in (duplicated["history"][-1]["element"], pasted["history"][-1]["element"]):
            record = open_record(folder, identity)["overrides"][copied]
            self.assertEqual([record[key] for key in CONSTRAINT_BASIS[horizontal]], list(captures[children[0]].values()))
        reset = edit("reset-constraints", elements=children)
        for child in children:
            self.assertTrue({horizontal, *CONSTRAINT_BASIS[horizontal]}.isdisjoint(reset["overrides"].get(child, {})))
        persisted = journal.read_bytes()
        with self.assertRaises(ValueError):
            edit("set", element=children[0], field="layout.anchorX", value=1)
        self.assertEqual(journal.read_bytes(), persisted)

    def test_reset_constraints_is_one_selection_edit_and_recaptures_start_axes(self):
        from authoring import CONSTRAINT_BASIS, HEADING
        identity = "reset-selected-constraints"
        folder, edit = self.journal_fixture(identity)
        horizontal, vertical = "layout.constraintX", "layout.constraintY"
        edit("set", element=HEADING, field=horizontal, value=1)
        design = edit("shared-create", element=HEADING, value="Heading constraints")["history"][-1]["element"]
        edit("shared-set", design=design, field=vertical, value=4)
        edit("shared-apply", element=HEADING, design=design)
        child = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
        edit("set", element=child, field=X, value=37)
        owners = [HEADING, child]
        capture = {owner: {"parent": 680, "offset": 12, "sizeOffset": -5} for owner in owners}
        edit("set", elements=owners, field=horizontal, value=4, constraintBasis=capture)
        edit("set", element=HEADING, field=vertical, value=3, constraintBasis={HEADING: capture[HEADING]})
        captures = {
            HEADING: {horizontal: {"parent": 840, "offset": 17, "sizeOffset": 8},
                      vertical: {"parent": 480, "offset": -13, "sizeOffset": -4}},
            child: {horizontal: {"parent": 840, "offset": 5, "sizeOffset": 3},
                    vertical: {"parent": 480, "offset": 0, "sizeOffset": 0}},
        }
        journal = folder / "installation.json"
        edit("lock", element=child, value=True)
        frozen = journal.read_bytes()
        for fields in (dict(elements=owners), dict(element=HEADING, design=design),
                       dict(element=HEADING, resetTarget="shared"), dict(element=MAIN)):
            with self.assertRaises(ValueError):
                edit("reset-constraints", **fields)
            self.assertEqual(journal.read_bytes(), frozen)
        edit("lock", element=child, value=False)
        before = open_record(folder, identity)
        frozen = journal.read_bytes()
        for bad in ({HEADING: captures[HEADING]}, {**captures, child: {horizontal: captures[child][horizontal]}}):
            with self.assertRaises(ValueError):
                edit("reset-constraints", elements=owners, constraintBases=bad)
            self.assertEqual(journal.read_bytes(), frozen)
        with self.assertRaisesRegex(ValueError, "Reset Constraints"):
            edit("reset", element=child, field=horizontal, resetTarget="baseline")
        reset = edit("reset-constraints", elements=owners, constraintBases=captures)
        event = reset["history"][-1]
        self.assertEqual((event["command"], event["owners"], event["fields"]), ("reset-constraints", owners, [horizontal, vertical]))
        self.assertEqual(reset["revision"], before["revision"] + 1)
        self.assertEqual(reset["overrides"][child][X], 37)
        self.assertEqual([reset["originals"][child][key] for key in (horizontal, vertical)], [0, 0])
        self.assertTrue({horizontal, vertical}.isdisjoint(reset["sharedInherited"][HEADING]))
        saved = open_record(folder, identity)["overrides"]
        for owner, axes in captures.items():
            for field, basis in axes.items():
                self.assertEqual(saved[owner][field], 0)
                self.assertEqual([saved[owner][key] for key in CONSTRAINT_BASIS[field]], list(basis.values()))
        self.assertEqual(edit("reset-constraints", elements=owners, constraintBases=captures)["revision"], reset["revision"])
        edit("undo")
        self.assertEqual(open_record(folder, identity)["overrides"], before["overrides"])
        edit("redo")
        self.assertEqual(open_record(folder, identity)["overrides"], saved)
        edit("undo")
        one = edit("reset-constraints", element=child)
        self.assertEqual(one["overrides"][child], {X: 37})
        self.assertEqual(one["overrides"][HEADING][horizontal], 4)

    def test_reset_constraints_sets_shared_start_modes_without_resetting_other_fields(self):
        from authoring import HEADING
        identity = "reset-shared-constraints"
        folder, edit = self.journal_fixture(identity)
        horizontal, vertical = "layout.constraintX", "layout.constraintY"
        edit("set", element=HEADING, field=horizontal, value=1)
        design = edit("shared-create", element=HEADING, value="Heading constraints")["history"][-1]["element"]
        edit("shared-set", design=design, field=horizontal, value=3)
        edit("shared-set", design=design, field=vertical, value=4)
        before = edit("shared-set", design=design, field="transform.rotation", value=15)
        reset = edit("reset-constraints", design=design)
        self.assertEqual(reset["revision"], before["revision"] + 1)
        event = reset["history"][-1]
        self.assertEqual((event["command"], event["element"], event["fields"]), ("reset-constraints", design, [horizontal, vertical]))
        self.assertEqual(reset["sharedDesigns"][design]["fields"][horizontal], 0)
        self.assertEqual(reset["sharedDesigns"][design]["fields"][vertical], 0)
        self.assertEqual(reset["sharedDesigns"][design]["baseline"][horizontal], 1)
        self.assertEqual(reset["sharedDesigns"][design]["fields"]["transform.rotation"], 15)
        self.assertEqual(edit("undo")["sharedDesigns"], before["sharedDesigns"])
        self.assertEqual(edit("redo")["sharedDesigns"], reset["sharedDesigns"])
        self.assertEqual(open_record(folder, identity)["history"][-1]["scope"], "shared")

    def test_shared_constraint_reference_captures_preserve_inheritance_and_history(self):
        from authoring import CONSTRAINT_BASIS, SHARED_CONSTRAINT_BASIS
        identity = "shared-constraint-reference"
        folder, edit = self.journal_fixture(identity)
        horizontal, vertical = "layout.constraintX", "layout.constraintY"
        parents = [edit("insert", parent=MAIN, preset="container")["history"][-1]["element"] for _ in range(3)]
        first, second, offscreen = [
            edit("insert", parent=parent, preset="container")["history"][-1]["element"] for parent in parents]
        design = edit("shared-create", element=first, value="Shared frame")["history"][-1]["element"]
        for owner in (first, second, offscreen):
            revision = edit("shared-apply", element=owner, design=design)["revision"]
        initial_bases = {owner: {horizontal: dict(parent=extent, offset=offset, sizeOffset=0)}
                         for owner, extent, offset in zip((first, second, offscreen), (360, 480, 530), (0, 15, 23))}
        right = edit("shared-set", design=design, field=horizontal, value=2,
                     expectedRevision=revision, constraintBases=initial_bases)
        for owner, axes in initial_bases.items():
            self.assertEqual(right["sharedInherited"][owner][horizontal], 2)
            self.assertEqual(right["sharedInherited"][owner][CONSTRAINT_BASIS[horizontal][0]], axes[horizontal]["parent"])
            self.assertNotIn(SHARED_CONSTRAINT_BASIS, right["overrides"].get(owner, {}))
        edit("shared-set", design=design, field=vertical, value=3)
        local = edit("set", element=second, field=horizontal, value=4)
        resets = {
            first: {horizontal: dict(parent=560, offset=200, sizeOffset=0),
                    vertical: dict(parent=320, offset=0, sizeOffset=75)},
            second: {vertical: dict(parent=410, offset=3, sizeOffset=40)},
        }
        journal = folder / "installation.json"
        before = journal.read_bytes()
        with self.assertRaisesRegex(ValueError, "changed inherited constraints"):
            edit("reset-constraints", design=design, expectedRevision=local["revision"],
                 constraintBases={**resets, second: {**resets[second], horizontal: initial_bases[second][horizontal]}})
        with self.assertRaisesRegex(ValueError, "Shared Design changed"):
            edit("reset-constraints", design=design, expectedRevision=right["revision"], constraintBases=resets)
        self.assertEqual(journal.read_bytes(), before)
        reset = edit("reset-constraints", design=design, expectedRevision=local["revision"], constraintBases=resets)
        event = reset["history"][-1]
        self.assertEqual(reset["revision"], local["revision"] + 1)
        self.assertEqual((event["command"], event["owners"], event["fields"]),
                         ("reset-constraints", [first, second], [horizontal, vertical]))
        self.assertEqual(reset["overrides"][second][horizontal], 4)
        self.assertEqual(reset["sharedInherited"][offscreen][CONSTRAINT_BASIS[horizontal][0]], 530)
        for owner, axes in resets.items():
            for axis, basis in axes.items():
                self.assertEqual(reset["sharedInherited"][owner][axis], 0)
                self.assertEqual([reset["sharedInherited"][owner][key] for key in CONSTRAINT_BASIS[axis]], list(basis.values()))
        self.assertEqual(edit("undo")["sharedInherited"], local["sharedInherited"])
        self.assertEqual(edit("redo")["sharedInherited"], reset["sharedInherited"])
        self.assertEqual(open_record(folder, identity)["overrides"][first][SHARED_CONSTRAINT_BASIS], resets[first])
        released = edit("reset", element=second, field=horizontal, resetTarget="shared")
        self.assertEqual(released["sharedInherited"][second][horizontal], 0)
        self.assertEqual(released["sharedInherited"][second][CONSTRAINT_BASIS[horizontal][0]], 480)
        edit("checkpoint-create", name="Shared references")
        saved = open_record(folder, identity)
        digest = saved["named-checkpoints"]["Shared references"]["snapshot"]
        self.assertEqual(saved["design-snapshots"][digest]["runtime"][first][SHARED_CONSTRAINT_BASIS], resets[first])
        with patch("authoring.verify_dictionary"):
            duplicated = edit("duplicate", element=first)
            clip = apply(folder.parent, dict(command="copy-elements", identity=identity,
                                             revision=duplicated["revision"], elements=[first]))
            pasted = edit("paste", parent=parents[0], clipboard=clip)
            detached = edit("shared-detach", element=first)
        copied_owners = [event["history"][-1]["element"] for event in (duplicated, pasted)]
        for owner in copied_owners:
            record = open_record(folder, identity)["overrides"][owner]
            self.assertEqual(record[CONSTRAINT_BASIS[horizontal][0]], 560)
            self.assertNotIn(SHARED_CONSTRAINT_BASIS, record)
            self.assertNotIn("core.shared", record)
        self.assertEqual(detached["overrides"][first][horizontal], 0)
        self.assertEqual(detached["overrides"][first][CONSTRAINT_BASIS[horizontal][0]], 560)
        self.assertNotIn(SHARED_CONSTRAINT_BASIS, open_record(folder, identity)["overrides"][first])
        alternate = edit("shared-duplicate", design=design, value="Alternate frame")["history"][-1]["element"]
        switched = edit("shared-apply", element=second, design=alternate)
        self.assertNotIn(CONSTRAINT_BASIS[horizontal][0], switched["sharedInherited"][second])
        self.assertNotIn(SHARED_CONSTRAINT_BASIS, open_record(folder, identity)["overrides"][second])

    @staticmethod
    def previous_layout_bytes(state):
        """Build a schema-2 fixture from a normal journal using only the former modes."""
        from authoring import snapshot_id
        previous = {"layout.constraintX": "layout.anchorX", "layout.constraintY": "layout.anchorY"}

        def fields(value):
            if isinstance(value, dict):
                return {previous.get(key, key): fields(child) for key, child in value.items()}
            if isinstance(value, list):
                return [fields(child) for child in value]
            return previous.get(value, value) if isinstance(value, str) else value

        migrated = fields(state)
        migrated["schema"] = 2
        for owner in (ROW_IDS[0], ROW_IDS[1]):
            migrated["originals"][owner].update(dict.fromkeys(previous.values(), 3))
        if "design-snapshots" in migrated:
            digests = {key: snapshot_id(record) for key, record in migrated["design-snapshots"].items()}
            migrated["design-snapshots"] = {digests[key]: record for key, record in migrated["design-snapshots"].items()}
            for point in migrated["named-checkpoints"].values():
                point["snapshot"] = digests[point["snapshot"]]
            for event in migrated["history"]:
                if event["command"] == "checkpoint-rollback":
                    event.update(before=digests[event["before"]], after=digests[event["after"]])
        return json.dumps(migrated).encode()

    def test_migrate_constraints_retains_checkpoints_pending_redo_and_raw_archives(self):
        from authoring import PROJECT_SCHEMA
        identity = "constraint-schema-cutover"
        folder, edit = self.journal_fixture(identity)
        horizontal, vertical = "layout.constraintX", "layout.constraintY"
        first, second, _ = ROW_IDS
        edit("set", elements=[first, second], field=horizontal, value=2)
        created = edit("shared-create", element=first, value="Layout defaults")
        design = created["history"][-1]["element"]
        edit("shared-apply", element=second, design=design)
        edit("set", element=second, field=horizontal, value=0)
        edit("checkpoint-create", name="Keep position")
        edit("set", element=first, field=vertical, value=1)
        edit("checkpoint-rollback", name="Keep position")
        edit("undo")
        paths = [folder / name for name in ("installation.json", "installation.previous.json")]
        current = open_record(folder, identity)
        raw = {path: self.previous_layout_bytes(json.loads(path.read_bytes())) for path in paths}
        for path, data in raw.items():
            path.write_bytes(data)
        changed = self.previous_layout_bytes({**current, "overrides": {first: {horizontal: 9}}})
        paths[0].write_bytes(changed)
        with self.assertRaisesRegex(ValueError, "Invalid previous layout mode"):
            open_record(folder, identity)
        self.assertEqual(paths[0].read_bytes(), changed)
        self.assertEqual(paths[1].read_bytes(), raw[paths[1]])
        self.assertFalse(list(folder.glob("*.pre-layout-constraints-*.json")))

        paths[0].write_bytes(raw[paths[0]])
        migrated = open_record(folder, identity)
        self.assertEqual(migrated, current)
        self.assertEqual(migrated["schema"], PROJECT_SCHEMA)
        for path, data in raw.items():
            archive = folder / f"{path.name}.pre-layout-constraints-{hashlib.sha256(data).hexdigest()}.json"
            self.assertEqual(archive.read_bytes(), data)
            self.assertNotIn(b"layout.anchor", path.read_bytes())
        restored = edit("redo")
        self.assertEqual(restored["overrides"][first], {horizontal: 2})
        self.assertEqual(restored["overrides"][second][horizontal], 0)
        self.assertEqual(edit("undo")["overrides"][first][vertical], 1)

    def test_migrate_constraints_can_retry_an_interrupted_previous_schema_edit(self):
        from authoring import JournalWriteFailed, PENDING_WRITE, repair_write
        identity = "constraint-pending-cutover"
        folder, edit = self.journal_fixture(identity)
        owner = ROW_IDS[0]
        horizontal, vertical = "layout.constraintX", "layout.constraintY"
        edit("set", element=owner, field=horizontal, value=1)
        primary = folder / "installation.json"
        pending = folder / PENDING_WRITE
        with patch("authoring.write_authoring_bytes", side_effect=OSError("previous copy is unavailable")):
            with self.assertRaises(JournalWriteFailed) as failed:
                edit("set", element=owner, field=vertical, value=2)
        primary_raw = self.previous_layout_bytes(json.loads(primary.read_bytes()))
        primary.write_bytes(primary_raw)
        item = json.loads(pending.read_bytes())
        item["state"] = json.loads(self.previous_layout_bytes(item["state"]))
        item["baseHash"] = hashlib.sha256(primary_raw).hexdigest()
        pending.write_text(json.dumps(item), encoding="utf-8")
        restored = repair_write(folder.parent, dict(identity=identity, revision=1, token=failed.exception.prepared), False, None)
        self.assertEqual(restored["revision"], 2)
        self.assertEqual(restored["overrides"][owner], {horizontal: 1, vertical: 2})
        self.assertFalse(pending.exists())
        self.assertEqual(open_record(folder, identity)["overrides"][owner], restored["overrides"][owner])

    def test_migrate_schema_three_constraints_fills_start_defaults_and_keeps_legacy_redo(self):
        from authoring import PROJECT_SCHEMA
        identity = "constraint-defaults-cutover"
        folder, edit = self.journal_fixture(identity)
        horizontal, vertical = "layout.constraintX", "layout.constraintY"
        owner = ROW_IDS[0]
        edit("set", element=owner, field=horizontal, value=2)
        edit("reset-constraints", element=owner)
        edit("undo")
        before = open_record(folder, identity)
        before["schema"] = 3
        for values in before["originals"].values():
            for field in (horizontal, vertical):
                values.pop(field, None)
        event = before["history"][-1]
        event.pop("fields")
        event.update(command="reset", field=horizontal)
        primary = folder / "installation.json"
        raw = json.dumps(before).encode()
        primary.write_bytes(raw)
        current = open_record(folder, identity)
        self.assertEqual(current["schema"], PROJECT_SCHEMA)
        self.assertEqual([current["originals"][owner][key] for key in (horizontal, vertical)], [0, 0])
        self.assertEqual(current["overrides"][owner][horizontal], 2)
        archive = folder / f"installation.json.pre-constraint-defaults-{hashlib.sha256(raw).hexdigest()}.json"
        self.assertEqual(archive.read_bytes(), raw)
        redone = edit("redo")
        self.assertNotIn(horizontal, redone["overrides"].get(owner, {}))

    def test_rectangular_corners_keep_uniform_radius_and_independent_shared_pins(self):
        from authoring import LOGO, CURSOR_SPRITE
        folder, edit = self.journal_fixture("individual-corners")
        journal = folder / "installation.json"
        owners = [LOGO, CURSOR_SPRITE]
        left, right = "surface.radiusTopLeft", "surface.radiusTopRight"
        edit("set", elements=owners, field="surface.corner", value=1)
        edit("set", elements=owners, field="surface.radius", value=5)
        rounded = edit("set", elements=owners, field=left, value=4.125)
        self.assertEqual([rounded["overrides"][owner][left] for owner in owners], [4.13, 4.13])
        edit("set", element=LOGO, field=right, value=0)
        before = journal.read_bytes()
        for value in (-1, -0.001, 9000, 18):
            with self.assertRaises(ValueError):
                edit("set", elements=owners, field=left, value=value)
            self.assertEqual(journal.read_bytes(), before)
        reset = edit("reset", elements=owners, field=left)
        for owner in owners:
            self.assertNotIn(left, reset["overrides"][owner])
            self.assertEqual(reset["overrides"][owner]["surface.radius"], 5)
        self.assertEqual(reset["overrides"][LOGO][right], 0)
        edit("undo")
        created = edit("shared-create", element=LOGO, value="Left corner")
        design = created["history"][-1]["element"]
        fields = created["sharedDesigns"][design]["fields"]
        self.assertEqual((fields[left], fields[right]), (4.13, 0))
        self.assertNotIn("surface.radiusBottomLeft", fields)
        linked = edit("shared-apply", element=CURSOR_SPRITE, design=design)
        self.assertEqual(linked["sharedInherited"][CURSOR_SPRITE][right], 0)
        changed = edit("shared-set", design=design, field=right, value=7.555)
        self.assertEqual(changed["sharedDesigns"][design]["fields"][right], 7.56)
        sample = open_record(folder, "individual-corners")
        self.assertEqual(sample["sharedDesigns"][design]["fields"][right], 7.56)
        reset = edit("shared-reset", design=design, field=right)
        self.assertEqual(reset["sharedDesigns"][design]["fields"][right], 0)
        for field in (left,right,"surface.radiusBottomLeft","surface.radiusBottomRight"):
            edit("set", element=CURSOR_SPRITE, field=field, value=1)
        before = journal.read_bytes()
        with self.assertRaisesRegex(ValueError,"shorter side"):
            edit("set", element=CURSOR_SPRITE, field="surface.radius", value=18)
        self.assertEqual(journal.read_bytes(),before)


    def test_corner_edits_validate_hidden_and_linked_buttons_and_container_size(self):
        folder, edit = self.journal_fixture("corner-bounds")
        path = folder / "installation.json"
        first, second = ROW_IDS[:2]
        key = "surface.radiusBottomRight"
        size = dict(width=110,height=18,originalWidth=110,originalHeight=18)
        def rejected(reason, command, **attributes):
            before = path.read_bytes()
            with self.assertRaisesRegex(ValueError, reason):
                edit(command, **attributes)
            self.assertEqual(path.read_bytes(), before)
        design, = edit("shared-create", element=first, value="Button corners")["sharedDesigns"]
        rejected("Flat or Filled", "shared-set", design=design, field=key, value=8)
        edit("shared-set", design=design, field="button.treatment", value=2)
        rejected("Rounded", "shared-set", design=design, field=key, value=8)
        edit("shared-set", design=design, field="surface.corner", value=1)
        edit("set", element=second, field=SIZING, value=FIXED, measurement=size)
        for owner in (first, second):
            edit("shared-apply", element=owner, design=design)
        rejected("shorter side", "shared-set", design=design, field=key, value=9.25, measurements={first:size})
        update = edit("shared-set", design=design, field=key, value=8.25, measurements={first:size})
        self.assertEqual(update["sharedInherited"][second][key], 8.25)
        rejected("shorter side", "set", element=second, field=HEIGHT, value=16)
        inserted = edit("insert", preset="container", parent=MAIN)
        container = inserted["history"][-1]["element"]
        edit("set", element=container, field="surface.corner", value=1)
        edit("set", element=container, field=key, value=40)
        rejected("shorter side", "set", element=container, field=HEIGHT, value=50)
        edit("set", element=container, field="surface.corner", value=0)
        rejected("Rounded", "set", element=container, field=key, value=0)
        self.assertEqual(open_record(folder,"corner-bounds")["overrides"][container][key], 40)

    def test_container_flow_grid_scopes_cycles_and_padding_undo(self):
        identity = "container-flow"
        folder, edit = self.journal_fixture(identity)
        journal = folder / "installation.json"

        def rejected(message, command, **kwargs):
            before = journal.read_bytes()
            with self.assertRaisesRegex(ValueError, message):
                edit(command, **kwargs)
            self.assertEqual(journal.read_bytes(), before)

        panel, = edit("insert", parent=MAIN, preset="container")["instances"]
        group = edit("insert", parent=panel, preset="container")["history"][-1]["element"]
        child = edit("insert", parent=group, preset="image")["history"][-1]["element"]
        initial = open_record(folder, identity)
        rejected("Row or Column", "set", element=panel, field="layout.gap", value=6)
        rejected("arranging flow", "set", element=child, field="layout.absolute", value=1)
        edit("set", element=group, field=WIDTH, value=160)
        free_fill = edit("set", element=group, field="layout.widthPolicy", value=2)
        self.assertEqual(free_fill["overrides"][group]["layout.widthPolicy"], 2)
        self.assertNotIn(X, free_fill["overrides"][group])
        rejected("definite size", "set", element=panel, field="layout.widthPolicy", value=0)
        edit("set", element=panel, field="layout.flow", value=1)
        edit("set", element=panel, field="layout.childAlignment", value=2)
        edit("set", element=panel, field="layout.gap", value=6.127)
        height_policy, width_policy = "layout.heightPolicy", "layout.widthPolicy"
        edit("set", element=panel, field=height_policy, value=0)
        rejected("Fixed on this axis", "set", element=panel, field="layout.maxHeight", value=50)
        rejected("Fixed width and height", "set", element=panel, field="layout.aspectLock", value=1)
        edit("set", element=panel, field="surface.corner", value=1)
        rejected("rounded Container", "set", element=panel, field="surface.radius", value=2)
        edit("reset", element=panel, field="surface.corner")
        rejected("definite size", "set", element=group, field=height_policy, value=2)
        edit("set", element=group, field=width_policy, value=2)
        rejected("definite size", "set", element=panel, field=width_policy, value=0)
        edit("set", element=group, field="layout.marginLeft", value=-3.125)
        edit("set", element=group, field="layout.absolute", value=1)
        rejected("flow placement", "set", element=group, field="layout.marginTop", value=2)
        edit("reset", element=group, field="layout.absolute")
        rejected("absolute placement", "move", element=group, position=dict(x=20,y=15))
        edit("set", element=group, field="layout.flow", value=3)
        for field,value in {"layout.gridColumns":3,"layout.gridTracks":1,"layout.rowGap":8,"layout.columnGap":10}.items():
            edit("set", element=group, field=field, value=value)
        rejected("whole number", "set", element=group, field="layout.gridColumns", value=2.5)
        edit("set", element=child, field="layout.absolute", value=1)
        edit("move", element=child, position=dict(x=90,y=70))
        edit("reset", element=child, field="layout.absolute")
        rejected("absolute placement", "set", element=child, field=X, value=12)
        resized = edit("resize", element=child, box=dict(x=0,y=0,width=40,height=20))
        self.assertEqual((resized["overrides"][child][X], resized["overrides"][child][Y]), (90,70))
        edit("set", element=panel, field="layout.spacing", value=2)
        rejected("Fixed spacing", "set", element=panel, field="layout.gap", value=10)
        pair = [panel, group]
        padding = {PAD_LEFT:8, PAD_RIGHT:8}
        paired = edit("set-fields", elements=pair, fields=padding)
        self.assertEqual(paired["history"][-1]["fields"], list(padding))
        self.assertEqual(paired["history"][-1]["owners"], pair)
        self.assertTrue(all(paired["overrides"][owner][PAD_LEFT] == 8 for owner in pair))
        self.assertTrue(all(PAD_RIGHT not in edit_state for owner,edit_state in edit("undo")["overrides"].items() if owner in pair))
        self.assertEqual(edit("redo")["overrides"], paired["overrides"])
        rejected("opposite", "set-fields", elements=pair, fields={PAD_LEFT:8,PAD_TOP:8})
        rejected("between", "set-fields", elements=pair, fields={PAD_LEFT:12,PAD_RIGHT:-1})
        edit("set", element=group, field=width_policy, value=1)
        edit("set", element=group, field=height_policy, value=1)
        fixed_group = edit("resize-selection", elements=[group, child],
                           transforms={group:dict(x=120,y=70,width=160,height=70)})
        self.assertEqual(fixed_group["overrides"][group][WIDTH], 160)
        self.assertEqual(fixed_group["overrides"][group][HEIGHT], 70)
        self.assertNotIn(X, fixed_group["overrides"][group])
        self.assertEqual(fixed_group["overrides"][child][WIDTH], 40)
        before_rotation = hierarchy_projection(open_record(folder, identity))["containerWorld"][group]
        rotated = edit("set", element=group, field="transform.rotation", value=90)
        after_rotation = rotated["hierarchy"]["containerWorld"][group]
        before_center = (before_rotation[0]*80+before_rotation[2]*35+before_rotation[4],
                         before_rotation[1]*80+before_rotation[3]*35+before_rotation[5])
        after_center = (after_rotation[0]*80+after_rotation[2]*35+after_rotation[4],
                        after_rotation[1]*80+after_rotation[3]*35+after_rotation[5])
        self.assertAlmostEqual(after_center[0], before_center[0])
        self.assertAlmostEqual(after_center[1], before_center[1])
        shared = edit("shared-create", element=group, value="Grid Arrangement")
        design = shared["history"][-1]["element"]
        self.assertEqual(shared["sharedDesigns"][design]["kind"], "container")
        self.assertIn("surface.color", shared["sharedDesigns"][design]["fields"])
        applied = edit("insert", parent=panel, preset="container", sharedDesign=design)
        second = applied["history"][-1]["element"]
        self.assertEqual(applied["sharedInherited"][second]["layout.gridTracks"], 1)
        shared_pad = edit("shared-set-fields", design=design, fields={PAD_TOP:5,PAD_BOTTOM:5})
        self.assertEqual(shared_pad["sharedInherited"][second][PAD_BOTTOM], 5)
        edit("set-fields", element=second, fields={PAD_TOP:3,PAD_BOTTOM:3})
        edit("reset", element=second, field=PAD_TOP, resetTarget="baseline")
        reset = edit("reset", element=second, field=PAD_TOP, resetTarget="shared")
        self.assertEqual(reset["sharedInherited"][second][PAD_TOP], 5)
        self.assertEqual(reset["overrides"][second][PAD_BOTTOM], 3)
        edit("set", element=group, field="layout.flow", value=0)
        free = edit("move", element=child, position=dict(x=55,y=70))
        self.assertEqual(free["overrides"][child][X], 55)
        self.assertEqual(free["overrides"][group]["layout.gridColumns"], 3)
        self.assertEqual(free["overrides"][group]["layout.marginLeft"], -3.13)
        self.assertEqual(open_record(folder, identity)["overrides"][child]["core.instance"],
                         initial["overrides"][child]["core.instance"])
        verify_record(open_record(folder, identity), identity)

    def test_container_wrap_and_signed_gaps_validate_local_selection_and_shared_edits(self):
        from authoring import COLUMN, FLOW, GRID, ROW, WRAP, WRAP_GAP
        identity = "container-wrap"
        folder, edit = self.journal_fixture(identity)
        journal = folder / "installation.json"
        gap = "layout.gap"

        def rejected(message, command, **fields):
            before = journal.read_bytes()
            with self.assertRaisesRegex(ValueError, message):
                edit(command, **fields)
            self.assertEqual(journal.read_bytes(), before)

        row = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
        column = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
        rejected("Row or Column", "set", element=row, field=WRAP, value=1)
        edit("set", element=row, field=FLOW, value=ROW)
        edit("set", element=column, field=FLOW, value=COLUMN)
        pair = [row, column]
        rejected("Enable Wrap", "set", elements=pair, field=WRAP_GAP, value=6)
        rejected("supported property option", "set", element=row, field=WRAP, value=0.5)
        rejected("between", "set", element=row, field=gap, value=-16384.001)
        tracked = edit("set", elements=pair, field=gap, value=-7.125)
        self.assertEqual([tracked["overrides"][owner][gap] for owner in pair], [-7.13, -7.13])

        edit("set", element=row, field=WRAP, value=1)
        rejected("Enable Wrap", "set", elements=pair, field=WRAP_GAP, value=6)
        edit("set", elements=pair, field=WRAP, value=1)
        rejected("between", "set", element=row, field=WRAP_GAP, value=-0.001)
        spaced = edit("set", elements=pair, field=WRAP_GAP, value=6.125)
        self.assertEqual([spaced["overrides"][owner][WRAP_GAP] for owner in pair], [6.13, 6.13])
        self.assertNotIn(WRAP_GAP, edit("undo")["overrides"][column])
        self.assertEqual(edit("redo")["overrides"], spaced["overrides"])

        design = edit("shared-create", element=row, value="Wrapping row")["history"][-1]["element"]
        linked = edit("insert", parent=MAIN, preset="container", sharedDesign=design)
        peer = linked["history"][-1]["element"]
        self.assertEqual({key: linked["sharedInherited"][peer][key] for key in (WRAP, WRAP_GAP, gap)},
                         {WRAP: 1, WRAP_GAP: 6.13, gap: -7.13})
        edited = edit("shared-set", design=design, field=WRAP_GAP, value=14)
        self.assertEqual(edited["sharedInherited"][peer][WRAP_GAP], 14)
        override = edit("set", element=peer, field=WRAP_GAP, value=4)
        self.assertEqual(override["overrides"][peer][WRAP_GAP], 4)
        baseline = edit("reset", element=peer, field=WRAP_GAP, resetTarget="baseline")
        self.assertNotIn(WRAP_GAP, baseline["sharedInherited"][peer])
        inherited = edit("reset", element=peer, field=WRAP_GAP, resetTarget="shared")
        self.assertEqual(inherited["sharedInherited"][peer][WRAP_GAP], 14)
        edit("shared-set", design=design, field=WRAP, value=0)
        rejected("Enable Wrap", "shared-set", design=design, field=WRAP_GAP, value=2)
        edit("shared-reset", design=design, field=WRAP_GAP)
        edit("shared-reset", design=design, field=WRAP)
        edit("shared-set", design=design, field="layout.spacing", value=2)
        rejected("Fixed spacing", "shared-set", design=design, field=gap, value=-9)
        edit("shared-set", design=design, field=FLOW, value=GRID)
        rejected("Row or Column", "shared-set", design=design, field=WRAP, value=0)
        saved = open_record(folder, identity)
        self.assertEqual(saved["sharedDesigns"][design]["fields"][WRAP_GAP], 6.13)
        self.assertEqual(saved["sharedDesigns"][design]["fields"][WRAP], 1)
        self.assertEqual(saved["overrides"][column][gap], -7.13)

    def test_container_wrap_defaults_reopen_historical_sparse_creation_without_rewrite(self):
        from authoring import FLOW, ROW, WRAP, WRAP_GAP, creation_defaults
        identity = "historical-container-wrap-defaults"
        folder, edit = self.journal_fixture(identity)
        journal = folder / "installation.json"
        owner = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
        record = json.loads(journal.read_bytes())
        for snapshot in (record["overrides"][owner], record["history"][0]["after"]):
            del snapshot["core.instance"]["creation"][WRAP]
            del snapshot["core.instance"]["creation"][WRAP_GAP]
        journal.write_text(json.dumps(record), encoding="utf-8")
        before = journal.read_bytes()

        saved = open_record(folder, identity)
        creation = saved["overrides"][owner]["core.instance"]
        self.assertNotIn(WRAP, creation["creation"])
        self.assertEqual(creation_defaults(creation)[WRAP], 0)
        self.assertEqual(creation_defaults(creation)[WRAP_GAP], 0)
        self.assertEqual(journal.read_bytes(), before)
        edit("set", element=owner, field=FLOW, value=ROW)
        edit("set", element=owner, field=WRAP, value=1)
        edit("set", element=owner, field=WRAP_GAP, value=9)
        duplicate = edit("duplicate", element=owner)["history"][-1]["element"]
        copied = open_record(folder, identity)["overrides"][duplicate]["core.instance"]["creation"]
        self.assertEqual((copied[WRAP], copied[WRAP_GAP]), (1, 9))
        reset = edit("reset", element=owner, field=WRAP)
        self.assertNotIn(WRAP, reset["overrides"][owner])
        self.assertEqual(reset["overrides"][owner][WRAP_GAP], 9)
        self.assertEqual(open_record(folder, identity)["overrides"][duplicate]["core.instance"]["creation"], copied)

    def opposing_wrap_fixture(self, identity, *, nested=False):
        from authoring import COLUMN, FILL_PARENT, FLOW, HUG, ROW, SIZE_POLICY, WRAP
        folder, edit = self.journal_fixture(identity)

        def insert(parent):
            return edit("insert", parent=parent, preset="container")["history"][-1]["element"]

        outer = insert(MAIN)
        edit("set", element=outer, field=FLOW, value=ROW)
        parent = insert(outer) if nested else outer
        inner = insert(parent)
        for owner in ((parent, inner) if nested else (inner,)):
            edit("set", element=owner, field=SIZE_POLICY[WIDTH], value=HUG)
            edit("set", element=owner, field=SIZE_POLICY[HEIGHT], value=FILL_PARENT)
        edit("set", element=inner, field=FLOW, value=COLUMN)
        insert(inner)
        insert(inner)
        edit("set", element=inner, field=WRAP, value=1)
        return folder, edit, insert, outer, inner

    def test_opposing_wrap_allocation_rejects_new_layout_and_hierarchy_cycles(self):
        from authoring import ABSOLUTE, FIXED, SIZE_POLICY, WRAP
        identity = "opposing-wrap-allocation"
        folder, edit, insert, outer, inner = self.opposing_wrap_fixture(identity)
        journal = folder / "installation.json"

        def rejected(command, **fields):
            before = journal.read_bytes()
            with self.assertRaisesRegex(ValueError, "Opposing Wrap directions"):
                edit(command, **fields)
            self.assertEqual(journal.read_bytes(), before)

        edit("set", element=outer, field=WRAP, value=1)
        rejected("insert", parent=outer, preset="container")
        peer = insert(MAIN)
        rejected("hierarchy", elements=[peer], parent=outer, index=1)
        edit("set", element=outer, field=WRAP, value=0)
        edit("hierarchy", elements=[peer], parent=outer, index=1)
        rejected("set", element=outer, field=WRAP, value=1)
        design = edit("shared-create", element=outer, value="Wrapping row")["history"][-1]["element"]
        edit("shared-apply", element=outer, design=design)
        rejected("shared-set", design=design, field=WRAP, value=1)
        edit("set", element=inner, field=ABSOLUTE, value=1)
        edit("shared-set", design=design, field=WRAP, value=1)
        rejected("reset", element=inner, field=ABSOLUTE)
        edit("reset", element=inner, field=SIZE_POLICY[HEIGHT])
        edit("reset", element=inner, field=ABSOLUTE)
        saved = open_record(folder, identity)
        self.assertEqual(saved["sharedDesigns"][design]["fields"][WRAP], 1)
        self.assertEqual(saved["overrides"][inner]["core.instance"]["creation"][SIZE_POLICY[HEIGHT]], FIXED)

    def test_opposing_wrap_keeps_earlier_cycles_recoverable_through_history(self):
        from authoring import WRAP, validate_flow_tree
        identity = "legacy-opposing-wrap"
        folder, edit, insert, outer, inner = self.opposing_wrap_fixture(identity, nested=True)
        journal = folder / "installation.json"
        insert(outer)
        before = journal.read_bytes()
        with self.assertRaisesRegex(ValueError, "Opposing Wrap directions"):
            edit("set", element=outer, field=WRAP, value=1)
        self.assertEqual(journal.read_bytes(), before)

        # Earlier builds persisted the conflicting layout with two-pass rendering.
        with patch("authoring.wrapped_axis_conflicts", return_value=set()):
            edit("set", element=outer, field=WRAP, value=1)
        legacy = journal.read_bytes()
        self.assertEqual(validate_flow_tree(open_record(folder, identity)), {(outer, inner)})
        self.assertEqual(journal.read_bytes(), legacy)
        edit("set", element=outer, field="layout.gap", value=-2)
        revision = open_record(folder, identity)["revision"]
        edit("checkpoint-create", name="Earlier layout", expectedRevision=revision)
        edit("set", element=inner, field=WRAP, value=0)
        self.assertFalse(validate_flow_tree(open_record(folder, identity)))
        edit("undo")
        self.assertEqual(validate_flow_tree(open_record(folder, identity)), {(outer, inner)})
        edit("redo")
        self.assertFalse(validate_flow_tree(open_record(folder, identity)))
        revision = open_record(folder, identity)["revision"]
        edit("checkpoint-rollback", name="Earlier layout", expectedRevision=revision)
        self.assertEqual(validate_flow_tree(open_record(folder, identity)), {(outer, inner)})

    def test_panel_size_limits_share_explicit_zero_and_protect_atomic_resizing(self):
        folder, edit = self.journal_fixture("panel")
        first, = edit("insert", parent=MAIN, preset="container")["instances"]
        minimum, maximum = "layout.minWidth", "layout.maxWidth"
        min_height, max_height = "layout.minHeight", "layout.maxHeight"
        design, = edit("shared-create", element=first, value="Panel Bounds")["sharedDesigns"]
        def shared(field, value):
            return edit("shared-set", design=design, field=field, value=value)
        def rejected(message, command, **args):
            before = (folder / "installation.json").read_bytes()
            with self.assertRaisesRegex(ValueError, message):
                edit(command, **args)
            self.assertEqual((folder / "installation.json").read_bytes(), before)
        definition = open_record(folder, "panel")["sharedDesigns"][design]
        for field in (minimum, maximum, min_height, max_height):
            self.assertNotIn(field, definition["baseline"])
        edit("shared-apply", element=first, design=design)
        second = edit("insert", parent=MAIN, preset="container", sharedDesign=design)["history"][-1]["element"]
        owners = [first, second]
        zero = edit("set", elements=owners, field=minimum, value=0)
        self.assertEqual([zero["overrides"][key][minimum] for key in owners], [0, 0])
        shared(minimum, 20)
        edit("reset", elements=owners, field=minimum, resetTarget="baseline")
        restored = edit("reset", elements=owners, field=minimum, resetTarget="shared")
        for key in owners:
            self.assertEqual(restored["sharedInherited"][key][minimum], 20)
        shared(maximum, 400.125)
        shared(min_height, 1)
        shared(max_height, 120)
        rejected("Min Height", "shared-set", design=design, field=min_height, value=121)
        edit("set", element=second, field=minimum, value=350)
        rejected("Min Width", "shared-set", design=design, field=maximum, value=340)
        rejected("size limits", "set", elements=owners, field=WIDTH, value=342)
        rejected("size limits", "resize", element=first, box=dict(x=9,y=3,width=401,height=60))
        boxes = {key:dict(x=9,y=3,width=390,height=60) for key in owners}
        rejected("size limits", "resize-selection", elements=owners, transforms={**boxes,second:{**boxes[second],"height":150}})
        resized = edit("resize-selection", elements=owners, transforms=boxes)
        self.assertEqual([resized["overrides"][key][WIDTH] for key in owners], [390,390])
        edit("set", element=first, field="layout.aspectLock", value=1)
        rejected("size limits", "set", element=first, field=HEIGHT, value=70)
        edit("set", element=first, field=minimum, value=0)
        copied = edit("duplicate", element=first)
        copy = copied["history"][-1]["element"]
        self.assertEqual(copied["instances"][copy]["explicitSizeLimits"], [minimum])
        self.assertEqual(copied["originals"][copy][maximum], 400.13)
        edit("set", element=copy, field=minimum, value=13)
        reset = edit("reset", element=copy, field=minimum)
        self.assertNotIn(minimum, reset["overrides"].get(copy, {}))
        self.assertEqual(reset["instances"][copy]["explicitSizeLimits"], [minimum])
        self.assertEqual(edit("undo")["overrides"][copy][minimum], 13)
        self.assertEqual(edit("redo")["overrides"], reset["overrides"])
        verify_record(open_record(folder, "panel"), "panel")

    def test_panel_shared_image_and_surface_constraints_are_atomic(self):
        folder, edit = self.journal_fixture("panel")
        checked = self.enterContext(patch("authoring.verify_dictionary"))
        journal = folder / "installation.json"
        stock = "FRONTEN1/background"
        panel, = edit("insert", parent=MAIN, preset="container")["instances"]
        image = edit("insert", parent=MAIN, preset="image")["history"][-1]["element"]

        def rejected(message, command, **fields):
            before = journal.read_bytes()
            with self.assertRaisesRegex(ValueError, message):
                edit(command, **fields)
            self.assertEqual(journal.read_bytes(), before)

        for field, message in [("surface.radius", "Rounded"), ("surface.borderWidth", "border"),
                               ("image.fit", "Image fill")]:
            rejected(message, "set", element=panel, field=field, value=1)
        with patch("authoring.verify_dictionary", side_effect=ValueError("Dictionary changed")):
            rejected("Dictionary changed", "set", element=panel, field="surface.backImage", value=stock)
        edit("set", elements=[panel, image], field="surface.backImage", value=stock)
        checked.assert_called_once()
        edit("set", elements=[panel, image], field="surface.fill", value=2)
        edit("set", element=panel, field="image.fit", value=4)
        rejected("repeatable", "set", element=panel, field="surface.backImage", value="FRONTEN1/vc_logo")
        rejected("Background Image", "reset", element=panel, field="surface.backImage")
        edit("set", elements=[panel, image], field="image.fit", value=2)
        edit("set", element=panel, field="surface.corner", value=1)
        edit("set", element=panel, field="surface.radius", value=18.125)
        created = edit("shared-create", element=panel, value="Panel Surface")
        design, = created["sharedDesigns"]
        definition = created["sharedDesigns"][design]
        self.assertEqual(definition["kind"], "container")
        self.assertEqual(definition["fields"]["surface.radius"], 18.13)
        self.assertEqual(definition["fields"]["image.fit"], 2)
        self.assertNotIn(WIDTH, definition["fields"])
        rejected("compatible", "shared-apply", element=image, design=design)
        peer = edit("insert", parent=MAIN, preset="container", sharedDesign=design)["history"][-1]["element"]
        edit("shared-apply", element=panel, design=design)
        owners = [panel, peer]
        edit("reset", elements=owners, field="surface.radius", resetTarget="shared")
        edit("set", element=peer, field=HEIGHT, value=40)
        rejected("shorter side", "shared-set", design=design, field="surface.radius", value=21)
        edited = edit("shared-set", design=design, field="surface.radius", value=20)
        self.assertEqual([edited["sharedInherited"][key]["surface.radius"] for key in owners], [20, 20])
        rejected("shorter side", "set", elements=owners, field=HEIGHT, value=39)
        rejected("shorter side", "resize", element=peer, box=dict(x=5,y=5,width=100,height=39))
        edit("set", elements=owners, field="surface.radius", value=4)
        baseline = edit("reset", elements=owners, field="surface.radius", resetTarget="baseline")
        self.assertEqual([baseline["overrides"][key]["surface.radius"] for key in owners], [0, 0])
        restored = edit("reset", elements=owners, field="surface.radius", resetTarget="shared")
        self.assertEqual([restored["sharedInherited"][key]["surface.radius"] for key in owners], [20, 20])
        self.assertEqual(edit("undo")["overrides"], baseline["overrides"])
        self.assertEqual(edit("redo")["sharedInherited"], restored["sharedInherited"])
        rejected("Background Image", "shared-set", design=design, field="surface.backImage", value=None)
        edit("shared-set", design=design, field="surface.fill", value=1)
        edit("shared-set", design=design, field="surface.backImage", value=None)
        edit("shared-reset", design=design, field="surface.backImage")
        edit("set", element=panel, field="surface.fill", value=1)
        edit("reset", element=panel, field="surface.backImage", resetTarget="baseline")
        self.assertEqual(open_record(folder,"panel")["overrides"][panel]["surface.backImage"], None)
        edit("reset", element=panel, field="surface.backImage", resetTarget="shared")
        detached = edit("shared-detach", element=peer)
        self.assertEqual(detached["imageOverrides"][peer]["surface.backImage"], stock)
        self.assertEqual(detached["overrides"][peer]["surface.radius"], 20)
        self.assertEqual(detached["overrides"][peer][HEIGHT], 40)
        valid = verify_record(open_record(folder, "panel"), "panel")
        edit("set", element=peer, field="surface.radius", value=6)
        journal.write_bytes(b"{")
        self.assertEqual(open_record(folder, "panel"), valid)

    def test_container_cutover_migrates_saved_types_and_shared_design_once(self):
        folder, edit = self.journal_fixture("container-cutover")
        container, = edit("insert", parent=MAIN, preset="container")["instances"]
        child = edit("insert", parent=container, preset="container")["history"][-1]["element"]
        edit("set", element=container, field=X, value=48.375)
        edit("set", element=container, field=Y, value=36.125)
        edit("set", element=container, field=WIDTH, value=248)
        edit("set", element=container, field="surface.fill", value=1)
        edit("set", element=container, field="surface.color", value=[42, 80, 120, 210])
        shared = edit("shared-create", element=container, value="Container Look")
        design = shared["history"][-1]["element"]
        record_path = folder / "installation.json"
        record = open_record(folder, "container-cutover")
        record["overrides"][container]["core.instance"]["preset"] = "panel"
        record["overrides"][child]["core.instance"]["preset"] = "group"
        record["sharedDesigns"][design]["kind"] = "panel"
        for event in record["history"]:
            for field in ("before", "after"):
                local = event.get(field)
                if isinstance(local, dict) and local.get("core.instance", {}).get("preset") == "container":
                    local["core.instance"]["preset"] = "panel"
                definition = event.get(field)
                if isinstance(definition, dict) and definition.get("kind") == "container":
                    definition["kind"] = "panel"
        record_path.write_text(json.dumps(record), encoding="utf-8")
        source = record_path.read_bytes()
        reopened = open_record(folder, "container-cutover")
        self.assertEqual(reopened["overrides"][container]["core.instance"]["preset"], "container")
        self.assertEqual(reopened["overrides"][child]["core.instance"]["preset"], "container")
        self.assertEqual(reopened["overrides"][container][X], 48.38)
        self.assertEqual(reopened["overrides"][container][Y], 36.13)
        self.assertEqual(reopened["overrides"][container][WIDTH], 248)
        self.assertEqual(reopened["overrides"][container]["surface.fill"], 1)
        self.assertEqual(reopened["overrides"][container]["surface.color"], [42, 80, 120, 210])
        self.assertEqual(reopened["sharedDesigns"][design]["kind"], "container")
        self.assertEqual(reopened["overrides"][child]["core.instance"]["parent"], container)
        archives = list(folder.glob("installation.json.pre-container-cutover-*.json"))
        self.assertEqual(len(archives), 1)
        self.assertEqual(archives[0].read_bytes(), source)
        migrated_bytes = record_path.read_bytes()
        self.assertEqual(open_record(folder, "container-cutover"), reopened)
        self.assertEqual(record_path.read_bytes(), migrated_bytes)
        migrated = json.loads(migrated_bytes)
        self.assertNotIn('"preset": "group"', json.dumps(migrated))
        self.assertNotIn('"preset": "panel"', json.dumps(migrated))
        self.assertNotIn('"kind": "group"', json.dumps(migrated))
        self.assertNotIn('"kind": "panel"', json.dumps(migrated))

    def test_container_surface_radius_validation_and_history(self):
        folder, edit = self.journal_fixture("container-radius")
        container, = edit("insert", parent=MAIN, preset="container")["instances"]
        edit("set", element=container, field="surface.corner", value=1)
        before = open_record(folder, "container-radius")
        with self.assertRaisesRegex(ValueError, "shorter side"):
            edit("set", element=container, field="surface.radius", value=45)
        self.assertEqual(open_record(folder, "container-radius"), before)
        radius = edit("set", element=container, field="surface.radius", value=35)
        self.assertEqual(radius["overrides"][container]["surface.radius"], 35)
        undone = edit("undo")
        self.assertNotIn("surface.radius", undone["overrides"].get(container, {}))
        redone = edit("redo")
        self.assertEqual(redone["overrides"][container]["surface.radius"], 35)

    def test_transparent_container_rotation_uses_declared_layout_extent(self):
        folder, edit = self.journal_fixture("container-pivot")
        container, = edit("insert", parent=MAIN, preset="container")["instances"]
        self.assertEqual(open_record(folder, "container-pivot")["overrides"][container]["core.instance"]["creation"]["surface.fill"], 0)
        edit("set", element=container, field=X, value=42)
        edit("set", element=container, field=Y, value=26)
        rotated = edit("set", element=container, field="transform.rotation", value=90)
        frame = rotated["hierarchy"]["containerWorld"][container]
        centre = (160, 44)
        point = (frame[0]*centre[0]+frame[2]*centre[1]+frame[4],
                 frame[1]*centre[0]+frame[3]*centre[1]+frame[5])
        self.assertAlmostEqual(point[0], 202)
        self.assertAlmostEqual(point[1], 70)

    def test_rotation_keeps_flow_managed_children_in_their_authored_positions(self):
        identity = "managed-child-rotation"
        folder, edit = self.journal_fixture(identity)
        parent = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
        children = [edit("insert", parent=parent, preset=preset)["history"][-1]["element"]
                    for preset in ("image", "container")]
        for child in children:
            edit("set", element=child, field=X, value=28.25)
            edit("set", element=child, field=Y, value=-10.75)
        edit("set", element=parent, field="transform.rotation", value=19)
        edit("set", element=parent, field="transform.flipX", value=1)
        edit("set", element=parent, field="layout.flow", value=1)
        before = open_record(folder, identity)
        field = "transform.rotation"
        transforms = {child: {"x": 28.25, "y": -10.75, "rotation": angle}
                      for child, angle in zip(children, (90, -45))}

        result = edit("rotate-selection", elements=children, transforms=transforms)
        rotated = open_record(folder, identity)
        self.assertEqual(result["revision"], before["revision"] + 1)
        self.assertEqual(set(result["history"][-1]["owners"]), set(children))
        self.assertEqual(rotated.get("hierarchy"), before.get("hierarchy"))
        self.assertEqual(rotated["overrides"][parent], before["overrides"][parent])
        for child in children:
            self.assertEqual(rotated["overrides"][child],
                             {**before["overrides"][child], field: transforms[child]["rotation"]})
        for difference in (0, 0.001):
            same_rotation = {child: {**pose, "rotation": pose["rotation"] + difference}
                             for child, pose in transforms.items()}
            self.assertEqual(edit("rotate-selection", elements=children, transforms=same_rotation)["revision"],
                             result["revision"])

        journal = folder / "installation.json"
        unchanged = journal.read_bytes()
        for bad_position in (29, True):
            with self.assertRaises(ValueError):
                edit("rotate-selection", elements=children,
                     transforms={**transforms, children[1]: {**transforms[children[1]], "x": bad_position}})
            self.assertEqual(journal.read_bytes(), unchanged)
        edit("undo")
        self.assertEqual(open_record(folder, identity)["overrides"], before["overrides"])
        edit("redo")
        self.assertEqual(open_record(folder, identity)["overrides"], rotated["overrides"])

    def test_container_surface_persists_and_resets_contextually(self):
        with tempfile.TemporaryDirectory() as temp, patch("authoring.discover", return_value={"languages": []}):
            root = Path(temp)
            (root / ".vice-city-studio").mkdir()
            revision = 0

            def edit(command, **fields):
                nonlocal revision
                saved = apply(root, dict(identity="panel-surface", revision=revision, command=command, **fields))
                revision = saved["revision"]
                return saved

            panel = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
            created = open_record(root / ".vice-city-studio", "panel-surface")
            baseline = created["overrides"][panel]["core.instance"]["creation"]
            self.assertEqual(baseline["surface.fill"], 0)
            self.assertEqual(baseline["layout.width"], 320)
            with self.assertRaisesRegex(ValueError, "Background Image"):
                edit("set", element=panel, field="surface.fill", value=2)
            child = edit("insert", parent=panel, preset="image")["history"][-1]["element"]
            self.assertEqual(open_record(root / ".vice-city-studio", "panel-surface")["overrides"][child]["core.instance"]["parent"], panel)
            edit("set", element=panel, field="layout.width", value=420)
            edit("set", element=panel, field="surface.fill", value=1)
            coloured = edit("set", element=panel, field="surface.color", value=[40, 60, 80, 220])
            self.assertEqual(coloured["appearanceOverrides"][panel]["surface.color"], [40, 60, 80, 220])
            reset = edit("reset", element=panel, field="surface.color")
            self.assertNotIn("surface.color", reset["appearanceOverrides"].get(panel, {}))
            self.assertEqual(reset["appearanceOriginals"][panel]["surface.color"], [255, 255, 255, 255])
            self.assertEqual(edit("undo")["appearanceOverrides"][panel]["surface.color"], [40, 60, 80, 220])
            self.assertEqual(edit("redo")["appearanceOverrides"].get(panel, {}).get("surface.color"), None)
            reopened = verify_record(open_record(root / ".vice-city-studio", "panel-surface"), "panel-surface")
            self.assertEqual(reopened["overrides"][panel]["layout.width"], 420)
            self.assertEqual(reopened["overrides"][child]["core.instance"]["parent"], panel)

    def test_visual_conditions_on_source_parts_and_copied_creation_baselines(self):
        from authoring import CURSOR_OWNER, HEADING, LOGO, PARENTS, HUD_CAPTIONS, state_for_ui

        identity="visual-conditions"
        folder, edit=self.journal_fixture(identity)
        journal=folder/"installation.json"
        key="runtime.condition"
        settled="menu.settled"
        stock=[owner for owner in PARENTS if owner.startswith(MAIN+"/")]
        self.assertEqual(len(stock),16)
        original=source_originals()

        def set_condition(owner, value):
            return edit("set", element=owner, field=key, value=value)

        def reject(call):
            before=journal.read_bytes()
            with self.assertRaises(ValueError):
                call()
            self.assertEqual(journal.read_bytes(),before)

        changed=edit("set",elements=stock,field=key,value=settled)
        self.assertEqual(changed["revision"],1)
        self.assertEqual(changed["cursorCondition"],settled)
        self.assertEqual(set(changed["history"][-1]["owners"]),set(stock))
        for owner in set(stock)-{CURSOR_OWNER}:
            self.assertEqual(changed["interactionOverrides"][owner][key],settled)
        self.assertEqual(json.loads(journal.read_bytes())["originals"],original)
        self.assertEqual(changed["focusOrder"],list(ROW_IDS))
        self.assertFalse(changed["bindings"])
        restored=edit("undo")
        self.assertFalse(restored["interactionOverrides"])
        self.assertIsNone(restored["cursorCondition"])
        edit("redo")
        self.assertEqual(edit("set",elements=stock,field=key,value=settled)["revision"],3)
        reject(lambda:set_condition(LOGO,"unknown"))
        reject(lambda:set_condition(MAIN,settled))
        reject(lambda:set_condition(next(iter(HUD_CAPTIONS["owners"])),settled))
        cleared=edit("set",elements=stock,field=key,value=None)
        self.assertFalse(cleared["interactionOverrides"])
        self.assertIsNone(cleared["cursorCondition"])
        for preset in ("text","image","container"):
            inserted=edit("insert",parent=MAIN,preset=preset,language="american")
            owner=inserted["history"][-1]["element"]
            set_condition(owner,settled)
            self.assertNotIn(owner,inserted["focusOrder"])
            self.assertNotIn(owner,inserted["bindings"])
            copied=edit("duplicate",element=owner)
            duplicate=copied["history"][-1]["element"]
            self.assertEqual(copied["interactionOriginals"][duplicate][key],settled)
            self.assertNotIn(key,copied["interactionOverrides"].get(duplicate,{}))
            source=set_condition(duplicate,None)
            self.assertIn(key,source["interactionOverrides"][duplicate])
            self.assertIsNone(source["interactionOverrides"][duplicate][key])
            reject(lambda:edit("set",elements=[owner,duplicate],field=key,value="other-owner-predicate"))
            reset=edit("reset",element=duplicate,field=key)
            self.assertNotIn(key,reset["interactionOverrides"].get(duplicate,{}))
            self.assertEqual(reset["interactionOriginals"][duplicate][key],settled)
            self.assertEqual(edit("undo")["interactionOverrides"][duplicate][key],None)
            edit("redo")
        for owner in (HEADING,LOGO,ROW_IDS[0]):
            set_condition(owner,settled)
            copied=edit("duplicate",element=owner)
            copy=copied["history"][-1]["element"]
            self.assertEqual(copied["interactionOriginals"][copy][key],settled)
        unbound=edit("insert",parent=MAIN,preset="button",language="american")["history"][-1]["element"]
        reject(lambda:edit("set",elements=[LOGO,unbound],field=key,value=settled))
        edit("lock",element=LOGO,value=True)
        reject(lambda:edit("set",elements=[LOGO,HEADING],field=key,value=None))
        reopened=state_for_ui(open_record(folder,identity))
        self.assertEqual(reopened["interactionOriginals"][copy][key],settled)
        self.assertEqual(reopened["interactionOverrides"][HEADING][key],settled)
        self.assertEqual(json.loads(journal.read_bytes())["originals"],original)

    def test_editor_eye_retains_runtime_and_locks_across_menu_owners(self):
        from authoring import CURSOR_OWNER, HEADING, HIGHLIGHT_OWNER, LOGO, PARENTS
        with tempfile.TemporaryDirectory() as temp, patch("authoring.discover", return_value={"languages": []}):
            root = Path(temp)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            revision = 0
            def edit(command, **fields):
                nonlocal revision
                result = apply(root, dict(identity="menu-eyes", revision=revision, command=command, **fields))
                revision = result["revision"]
                return result

            group = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
            child = edit("insert", parent=group, preset="image")["history"][-1]["element"]
            edit("lock", element=group, value=True)
            edit("lock", element=LOGO, value=True)
            before = open_record(folder,"menu-eyes")
            for owner in [child,group,HEADING,LOGO,ROW_IDS[0],MAIN+"/backdrop",HIGHLIGHT_OWNER,CURSOR_OWNER,
                          *[key for key in PARENTS if PARENTS[key] in (MAIN+"/backdrop",CURSOR_OWNER,HIGHLIGHT_OWNER)]]:
                hidden = edit("set",element=owner,field="editor.visible",value=0)
                self.assertEqual(hidden["editor"][owner]["editor.visible"],0)
                self.assertEqual(hidden["runtimeRevision"],before["runtimeRevision"])
                edit("undo")
                self.assertEqual(open_record(folder,"menu-eyes")["editor"],before["editor"])
                edit("redo")
                edit("reset",element=owner,field="editor.visible")
                self.assertEqual(open_record(folder,"menu-eyes")["overrides"],before["overrides"])
            with self.assertRaisesRegex(ValueError,"Unlock"):
                edit("set",element=child,field=X,value=55)
            owners = [child, group, LOGO, MAIN+"/highlight/shadow"]
            hidden = edit("set",elements=owners,expectedRevision=revision,field="editor.visible",value=0)
            self.assertEqual(hidden["runtimeRevision"],before["runtimeRevision"])
            for owner in owners:
                self.assertEqual(hidden["editor"][owner]["editor.visible"],0)
            self.assertEqual(edit("undo")["editor"],before["editor"])
            self.assertEqual(edit("redo")["editor"],hidden["editor"])
            with self.assertRaisesRegex(ValueError,"Unlock"):
                edit("lock",elements=[child, LOGO],expectedRevision=revision,value=False)
            self.assertEqual(open_record(folder,"menu-eyes")["revision"],revision)
            unlocked = edit("lock",elements=owners,expectedRevision=revision,value=False)
            self.assertFalse(any(unlocked["editor"][owner].get("editor.lock") for owner in owners))
            self.assertEqual(edit("undo")["editor"],hidden["editor"])
            self.assertEqual(open_record(folder,"menu-eyes")["overrides"],before["overrides"])

    def test_selection_sizing_materializes_each_owner_and_validates_locked_proportions(self):
        with tempfile.TemporaryDirectory() as temp, patch("authoring.discover", return_value={"languages": []}):
            root = Path(temp)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            revision = 0
            selected = [MAIN+"/image/vc_logo", *ROW_IDS[:2]]
            logo, first, second = selected

            def edit(command, **request):
                nonlocal revision
                saved = apply(root, dict(command=command, revision=revision, identity="size-selection", **request))
                revision = saved["revision"]
                return saved

            def batch(command, field, **request):
                return edit(command, elements=selected, field=field, expectedRevision=revision, **request)

            original = open_record(folder, "size-selection")
            before = (folder/"installation.json").read_bytes()
            metrics = {row:dict(width=27.246+i, height=33.456, originalWidth=29.412345678+i,
                                originalHeight=31.2356879) for i, row in enumerate((first, second))}
            with self.assertRaisesRegex(ValueError, "measure"):
                batch("set", SIZING, value=FIXED, measurements={first: metrics[first]})
            self.assertEqual((folder/"installation.json").read_bytes(), before)
            fixed = batch("set", SIZING, value=FIXED, measurements=metrics)
            for row in (first, second):
                self.assertEqual(fixed["originals"][row][WIDTH], metrics[row]["originalWidth"])
                self.assertEqual(fixed["overrides"][row][WIDTH], round(metrics[row]["width"], 2))
            edit("set", element=logo, field="layout.aspectLock", value=1)
            locked = open_record(folder, "size-selection")
            sized = batch("set", WIDTH, value=82.125)
            for owner in selected:
                self.assertEqual(sized["overrides"][owner][WIDTH], 82.13)
            self.assertEqual(sized["overrides"][logo][HEIGHT], 82.13)
            for row in (first, second):
                self.assertEqual(sized["overrides"][row][HEIGHT], locked["overrides"][row][HEIGHT])
            edit("undo")
            self.assertEqual(open_record(folder, "size-selection")["overrides"], locked["overrides"])
            edit("redo")
            reset = batch("reset", WIDTH)
            for row in (first, second):
                self.assertNotIn(WIDTH, reset["overrides"][row])
                self.assertEqual(reset["originals"][row][WIDTH], metrics[row]["originalWidth"])
            batch("reset", SIZING)
            with self.assertRaisesRegex(ValueError, "measured dimension"):
                batch("set", HEIGHT, value=100)
            self.assertEqual(original["revision"], 0)

    def test_selected_image_constraints_reset_to_each_creation_or_source_limit(self):
        from authoring import LOGO
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            (root / "TEXT").mkdir()
            identity = "selected-size-limits"
            revision = 0

            def edit(command, **fields):
                nonlocal revision
                result = apply(root, dict(command=command, revision=revision, identity=identity, **fields))
                revision = result["revision"]
                return result

            field = "layout.minWidth"
            edit("set", element=LOGO, field=field, value=31.125)
            copy = edit("duplicate", element=LOGO)["history"][-1]["element"]
            edit("reset", element=LOGO, field=field)
            selected = [LOGO, copy]

            def batch(command, field, **fields):
                return edit(command, elements=selected, expectedRevision=revision, field=field, **fields)

            initial = open_record(folder, identity)
            for axis in ("Width", "Height"):
                maximum = "layout.max" + axis
                minimum = "layout.min" + axis
                edit("set", element=copy, field=maximum, value=90)
                before = (folder / "installation.json").read_bytes()
                with self.assertRaisesRegex(ValueError, "at most Max"):
                    batch("set", minimum, value=91)
                self.assertEqual((folder / "installation.json").read_bytes(), before)
                batch("set", maximum, value=110)
                changed = batch("set", minimum, value=52.125)
                for owner in selected:
                    self.assertEqual(changed["overrides"][owner][minimum], 52.13)
                    self.assertEqual(changed["overrides"][owner][maximum], 110)
                before = (folder / "installation.json").read_bytes()
                with self.assertRaisesRegex(ValueError, "size limits"):
                    batch("set", "layout." + axis.lower(), value=40)
                self.assertEqual((folder / "installation.json").read_bytes(), before)
                batch("reset", minimum)
                reset = open_record(folder, identity)
                for owner in selected:
                    self.assertNotIn(minimum, reset["overrides"][owner])
                    self.assertEqual(reset["overrides"][owner][maximum], 110)
                edit("undo")
                self.assertEqual(open_record(folder, identity)["overrides"][copy][minimum], 52.13)
                edit("redo")
                self.assertEqual(open_record(folder, identity)["overrides"], reset["overrides"])
                batch("reset", maximum)
            self.assertEqual(open_record(folder, identity)["overrides"], initial["overrides"])
            self.assertEqual(initial["overrides"][copy]["core.instance"]["creation"][field], 31.13)
            defined = batch("set", field, value=0)
            for owner in selected:
                self.assertEqual(defined["overrides"][owner][field], 0)
            self.assertEqual(batch("set", field, value=0)["revision"], defined["revision"])
            duplicate = edit("duplicate", element=copy)["history"][-1]["element"]
            nested = edit("duplicate", element=duplicate)["history"][-1]["element"]
            for owner in (duplicate, nested):
                self.assertEqual(open_record(folder, identity)["overrides"][owner]["core.instance"]["explicitSizeLimits"], [field])
                edit("set", element=owner, field=field, value=14)
                reset = edit("reset", element=owner, field=field)
                self.assertNotIn(field, reset["overrides"].get(owner, {}))
                self.assertEqual(reset["instances"][owner]["explicitSizeLimits"], [field])
            batch("reset", field)
            selected.append(ROW_IDS[0])
            previous = open_record(folder, identity)
            with self.assertRaisesRegex(ValueError, "Fixed"):
                batch("set", field, value=50)
            self.assertEqual(open_record(folder, identity), previous)
            selected[-1] = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
            supported = batch("set", field, value=50)
            self.assertEqual(supported["overrides"][selected[-1]][field], 50)
            edit("undo")

    def test_owned_image_parts_use_the_common_selection_property_scope(self):
        from authoring import ASPECT_LOCK, CURSOR_OWNER, CURSOR_SHADOW, CURSOR_SPRITE, LOGO
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            identity = "image-part-selection"
            revision = 0
            def edit(command, **fields):
                nonlocal revision
                state = apply(root, dict(identity=identity, revision=revision, command=command, **fields))
                revision = state["revision"]
                return state

            def batch(command, owners, field, **fields):
                return edit(command, elements=owners, expectedRevision=revision, field=field, **fields)

            owners = [CURSOR_OWNER, LOGO]
            changed = batch("set", owners, "layout.minWidth", value=15)
            raw = open_record(folder, identity)
            for owner in owners:
                self.assertEqual(raw["overrides"][owner]["layout.minWidth"], 15)
            before_lock = changed["runtimeRevision"]
            locked = batch("set", owners, ASPECT_LOCK, value=1)
            self.assertEqual(locked["runtimeRevision"], before_lock)
            self.assertTrue(all(locked["editor"][owner][ASPECT_LOCK] == 1 for owner in owners))
            edit("undo")
            self.assertEqual(open_record(folder, identity).get("editor", {}), raw.get("editor", {}))
            self.assertEqual(edit("redo")["editor"], locked["editor"])
            reset = batch("reset", owners, ASPECT_LOCK)
            self.assertEqual(reset["runtimeRevision"], before_lock)
            edit("lock", element=CURSOR_OWNER, value=True)
            previous = open_record(folder, identity)
            with self.assertRaisesRegex(ValueError, "Unlock"):
                batch("set", [LOGO, CURSOR_OWNER], ASPECT_LOCK, value=1)
            with self.assertRaisesRegex(ValueError, "locked"):
                batch("set", [LOGO, CURSOR_SPRITE], "transform.rotation", value=35)
            self.assertEqual(open_record(folder, identity), previous)
            edit("lock", element=CURSOR_OWNER, value=False)
            parts = [CURSOR_SPRITE, CURSOR_SHADOW, MAIN + "/backdrop/frame/left", LOGO]
            for field, value in (("transform.rotation", 16.125), ("transform.flipX", 1), ("transform.flipY", 1)):
                changed = batch("set", parts, field, value=value)
                self.assertTrue(all(changed["overrides"][part][field] == (16.13 if field=="transform.rotation" else 1)
                                    for part in parts))
                batch("reset", parts, field)
                self.assertTrue(all(field not in open_record(folder, identity)["overrides"].get(part, {}) for part in parts))
            visible = batch("set", [LOGO, CURSOR_SPRITE], "layout.overflow", value=0)
            self.assertEqual(visible["overrides"][CURSOR_SPRITE]["layout.overflow"], 0)
            self.assertEqual(visible["overrides"][LOGO]["layout.overflow"], 0)

    def test_selected_runtime_visibility_and_button_permissions_keep_editor_and_bindings(self):
        from authoring import BACKDROP_OWNER, FOCUSABLE, HEADING, HIGHLIGHT_SHADOW, RUNTIME_ENABLED, RUNTIME_VISIBLE
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            (root / "TEXT").mkdir()
            (root / "TEXT/american.gxt").write_bytes(authored_main({"FEP_STG": "Start Game"}))
            revision = 0
            identity = "visibility-selection"
            def edit(command, **fields):
                nonlocal revision
                result = apply(root, dict(command=command, identity=identity, revision=revision, **fields))
                revision = result["revision"]
                return result

            text = edit("insert", parent=MAIN, preset="text")["history"][-1]["element"]
            button = edit("insert", parent=MAIN, preset="button")["history"][-1]["element"]
            owners = [HEADING, text, BACKDROP_OWNER, HIGHLIGHT_OWNER, HIGHLIGHT_SHADOW, ROW_IDS[0], button]
            def batch(command, field, **fields):
                return edit(command, field=field, elements=owners, expectedRevision=revision, **fields)
            initial = open_record(folder, identity)
            hidden = batch("set", RUNTIME_VISIBLE, value=0)
            self.assertEqual(hidden["runtimeRevision"], hidden["revision"])
            self.assertTrue(all(hidden["overrides"][key][RUNTIME_VISIBLE] == 0 for key in owners))
            self.assertEqual(hidden["editor"], initial.get("editor", {}))
            edit("undo")
            self.assertEqual(open_record(folder, identity)["overrides"], initial["overrides"])
            self.assertEqual(edit("redo")["overrides"], hidden["overrides"])
            batch("reset", RUNTIME_VISIBLE)
            self.assertEqual(open_record(folder, identity)["overrides"], initial["overrides"])
            owners = [ROW_IDS[0], button]
            for field in (RUNTIME_ENABLED, FOCUSABLE):
                previous = (folder / "installation.json").read_bytes()
                with self.assertRaisesRegex(ValueError, "Assign an Action"):
                    batch("set", field, value=0)
                self.assertEqual((folder / "installation.json").read_bytes(), previous)
            assigned = edit("behavior", element=button, target="MENUPAGE_OPTIONS")
            for field in (RUNTIME_ENABLED, FOCUSABLE):
                saved = batch("set", field, value=0)
                self.assertTrue(all(saved["overrides"][key][field] == 0 for key in owners))
                self.assertEqual(saved["bindings"], assigned["bindings"])
                self.assertEqual(batch("reset", field)["overrides"], assigned["overrides"])

    def test_selection_transform_edits_preserve_linked_scopes(self):
        with tempfile.TemporaryDirectory() as temp, patch("authoring.discover", return_value={"languages": []}):
            root = Path(temp)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            revision = 0
            identity = "selection-transform-properties"

            def edit(command, **fields):
                nonlocal revision
                saved = apply(root, dict(identity=identity, revision=revision, command=command, **fields))
                revision = saved["revision"]
                return saved

            group = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
            image = edit("insert", parent=MAIN, preset="image")["history"][-1]["element"]
            logo = MAIN+"/image/vc_logo"
            design, = edit("shared-create", element=logo, value="Orientation")["sharedDesigns"]
            angle = "transform.rotation"
            for owner in (logo, image):
                edit("shared-apply", element=owner, design=design)
            edit("shared-set", design=design, field=angle, value=12.5)
            selected = [group, logo, image]
            before_gesture = open_record(folder, identity)
            targets = {}
            for key in (logo, image):
                instance = before_gesture["overrides"][key].get("core.instance")
                original = instance["creation"] if instance else before_gesture["originals"][key]
                current = {**original, **before_gesture["overrides"][key]}
                targets[key] = dict(x=current[X], y=current[Y], rotation=12.5)
            journal = (folder / "installation.json").read_bytes()
            edit("rotate-selection", elements=[logo, image], expectedRevision=revision, transforms=targets)
            self.assertEqual((folder / "installation.json").read_bytes(), journal)

            def batch(command, field, **fields):
                return edit(command, elements=selected, expectedRevision=revision, field=field, **fields)

            before = open_record(folder, identity)
            same = batch("set", angle, value=12.5)
            for owner in (image,logo):
                self.assertNotIn(angle,same["overrides"].get(owner, {}))
                self.assertEqual(same["sharedInherited"][owner][angle],12.5)
            edit("undo")
            after = batch("set", angle, value=-17.255)
            for owner in selected:
                self.assertEqual(after["overrides"][owner][angle], -17.26)
            with self.assertRaisesRegex(ValueError, "Shared Design"):
                batch("reset", angle, resetTarget="shared")
            self.assertEqual(open_record(folder, identity)["revision"], after["revision"])
            edit("undo")
            self.assertEqual(open_record(folder, identity)["overrides"], before["overrides"])
            edit("redo")
            selected.remove(group)
            reset = batch("reset", angle, resetTarget="shared")
            for owner in selected:
                self.assertEqual(reset["sharedInherited"][owner][angle], 12.5)
            batch("set", "transform.flipX", value=1)
            reset = batch("reset", angle, resetTarget="baseline")
            for owner in selected:
                self.assertEqual(reset["overrides"][owner][angle], reset["originals"][owner][angle])
                self.assertEqual(reset["overrides"][owner]["transform.flipX"], 1)
            self.assertEqual(reset["sharedDesigns"][design]["fields"][angle], 12.5)
            selected.append(ROW_IDS[0])
            flipped = batch("set", "transform.flipY", value=1)
            for owner in selected:
                self.assertEqual(flipped["overrides"][owner]["transform.flipY"], 1)
            selected.append(HIGHLIGHT_OWNER)
            before = (folder / "installation.json").read_bytes()
            with self.assertRaises(ValueError):
                batch("set", "transform.flipY", value=0)
            self.assertEqual((folder / "installation.json").read_bytes(), before)

    def test_selection_properties_preserve_baselines_and_recover_together(self):
        with tempfile.TemporaryDirectory() as temp, patch("authoring.discover", return_value={"languages": []}):
            root = Path(temp)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            identity = "selection-properties"
            revision = 0

            def edit(command, **fields):
                nonlocal revision
                saved = apply(root, dict(identity=identity, revision=revision, command=command, **fields))
                revision = saved["revision"]
                return saved

            group = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
            child = edit("insert", parent=group, preset="image")["history"][-1]["element"]
            row = ROW_IDS[1]
            selected = [group, row]

            def change(command, field, **fields):
                return edit(command, elements=selected, expectedRevision=revision, field=field, **fields)

            path = folder / "installation.json"
            original = path.read_bytes()
            for invalid in (
                    dict(command="set", element=group, elements=selected, field="editor.visible", value=0),
                    dict(command="reset", element=group, elements=selected, field="core.parent"),
                    dict(command="set", elements=[group, group], field=X, value=10),
                    dict(command="reset", elements=selected, field=X, resetTarget="shared")):
                with self.assertRaises(ValueError):
                    edit(expectedRevision=revision, **invalid)
                self.assertEqual(path.read_bytes(), original)
            with self.assertRaisesRegex(ValueError, "calculated coordinate"):
                change("set", Y, value=17)
            self.assertEqual(path.read_bytes(), original)
            change("set", PLACEMENT, value=EXPLICIT)
            edit("lock", element=child, value=True)
            protected = path.read_bytes()
            with self.assertRaisesRegex(ValueError, "locked"):
                change("set", X, value=2)
            self.assertEqual(path.read_bytes(), protected)
            edit("lock", element=child, value=False)
            before = open_record(folder, identity)
            change("set", X, value=123.456)
            after = open_record(folder, identity)
            self.assertEqual(after["revision"], before["revision"] + 1)
            for key in selected:
                # Even a consistent but unrelated Y change may not hitch a
                # ride in a multi-owner X transaction or its recoverable copy.
                corrupted = json.loads(path.read_bytes())
                event = corrupted["history"][-1]
                pair = event if key == event["element"] else event["placements"][key]
                pair["after"][Y] = corrupted["overrides"][key][Y] = 71.253881274
                with self.assertRaisesRegex(ValueError, "unrelated property"):
                    verify_record(corrupted, identity)
            for key in selected:
                self.assertEqual(after["overrides"][key][X], 123.46)
                self.assertEqual(after["overrides"][key].get(Y), before["overrides"].get(key, {}).get(Y))
            change("set", X, value=123.46)
            self.assertEqual(revision, after["revision"])
            change("reset", X)
            reset = open_record(folder, identity)
            for key in selected:
                self.assertNotIn(X, reset["overrides"].get(key, {}))
            edit("undo")
            self.assertEqual(open_record(folder, identity)["overrides"], after["overrides"])
            edit("redo")
            self.assertEqual(open_record(folder, identity)["overrides"], reset["overrides"])
            path.write_bytes(b"{")
            self.assertEqual(open_record(folder, identity)["overrides"], after["overrides"])

    def test_selection_padding_and_hit_insets_validate_each_owner_before_writing(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            identity = "selection-hit-geometry"
            (root / "TEXT").mkdir()
            (root / "TEXT/american.gxt").write_bytes(authored_main({"FET_OPT": "Options"}))
            revision = 0
            row = ROW_IDS[1]

            def edit(command, **fields):
                nonlocal revision
                state = apply(root, dict(command=command, identity=identity, revision=revision, **fields))
                revision = state["revision"]
                return state

            button = edit("insert", preset="button", parent=MAIN)["history"][-1]["element"]
            owners = [row, button]
            metrics = {row: dict(width=100, height=22), button: dict(width=36, height=18)}

            def batch(command, field, **fields):
                return edit(command, field=field, elements=owners, expectedRevision=revision,
                            measurements=metrics, **fields)

            path = folder / "installation.json"
            edit("set", element=row, field=PAD_LEFT, value=8)
            edit("set", element=button, field=PAD_RIGHT, value=12, measurement=metrics[button])
            for field, value in zip(PADDING, (7.125, 3.5, 16, 4)):
                previous = open_record(folder, identity)
                batch("set", field, value=value)
                saved = open_record(folder, identity)
                self.assertEqual(revision, previous["revision"] + 1)
                self.assertEqual(saved["cursor"], previous["cursor"] + 1)
                expected = 7.13 if field == PAD_LEFT else value
                for owner in owners:
                    self.assertEqual(saved["overrides"][owner], {**previous["overrides"][owner], field: expected})
            batch("set", HIT_AREA, value=INSET_HIT)
            for field, value in ((INSET_LEFT, 12), (INSET_TOP, 3), (INSET_RIGHT, -1.25), (INSET_BOTTOM, 1)):
                saved = batch("set", field, value=value)
                self.assertTrue(all(saved["overrides"][owner][field] == value for owner in owners))
            unchanged = path.read_bytes()
            for field, value, message in ((INSET_LEFT, 61, "positive hit width"),
                                          (INSET_BOTTOM, 23, "positive hit height"),
                                          (HIT_AREA, SOURCE_HIT, "Unsupported Hit Area")):
                with self.assertRaisesRegex(ValueError, message):
                    batch("set", field, value=value)
                self.assertEqual(path.read_bytes(), unchanged)
            for field in (*PADDING, INSET_LEFT, INSET_TOP, INSET_RIGHT, INSET_BOTTOM, HIT_AREA):
                previous = open_record(folder, identity)["overrides"]
                batch("reset", field)
                reset = open_record(folder, identity)
                for owner in owners:
                    expected = {key: value for key, value in previous[owner].items() if key != field}
                    self.assertEqual(reset["overrides"].get(owner, {}), expected)
                edit("undo")
                self.assertEqual(open_record(folder, identity)["overrides"], previous)
                edit("redo")
                self.assertEqual(open_record(folder, identity)["overrides"], reset["overrides"])
            self.assertEqual(reset["originals"][row][HIT_AREA], SOURCE_HIT)
            self.assertEqual(reset["overrides"][button]["core.instance"]["creation"][HIT_AREA], ELEMENT_BOUNDS)
            owners.append(MAIN + "/image/vc_logo")
            unchanged = path.read_bytes()
            for field, value, reason in ((PAD_LEFT, 1, "unavailable"),
                                         (HIT_AREA, ELEMENT_BOUNDS, "Assign an Action before editing the Hit Area")):
                with self.assertRaisesRegex(ValueError, reason):
                    batch("set", field, value=value)
                self.assertEqual(path.read_bytes(), unchanged)

    def test_multi_root_motion_commits_once_and_rejects_partial_moves(self):
        with tempfile.TemporaryDirectory() as temp, patch("authoring.discover", return_value={"languages": []}):
            root = Path(temp)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            identity = "multi-root"
            revision = 0

            def edit(command, **fields):
                nonlocal revision
                result = apply(root, dict(identity=identity, revision=revision, command=command, **fields))
                revision = result["revision"]
                return result

            group = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
            child = edit("insert", parent=group, preset="image")["history"][-1]["element"]
            row = ROW_IDS[0]
            selected = [child, group, row]
            moves = {group: {"position": {"x": 12.25, "y": -8}}, row: {"position": {"x": 300, "y": 200}}}
            def move(targets):
                return edit("move", elements=selected, moves=targets, expectedRevision=revision)

            baseline = open_record(folder, identity)
            for invalid in ({**moves, child: moves[group]}, {**moves, row: {"position": {"x": 99999, "y": 0}}}):
                with self.assertRaises(ValueError):
                    move(invalid)
                self.assertEqual(open_record(folder, identity), baseline)
            edit("lock", element=child, value=True)
            locked = open_record(folder, identity)
            with self.assertRaises(ValueError):
                move(moves)
            self.assertEqual(open_record(folder, identity), locked)
            edit("lock", element=child, value=False)
            before = open_record(folder, identity)
            move(moves)
            after = open_record(folder, identity)
            self.assertEqual(after["revision"], before["revision"] + 1)
            self.assertEqual(after["overrides"][group][X], 12.25)
            self.assertEqual(after["overrides"][row][Y], 200)
            self.assertEqual(after["overrides"][child], before["overrides"][child])
            edit("undo")
            self.assertEqual(open_record(folder, identity)["overrides"], before["overrides"])
            edit("redo")
            self.assertEqual(open_record(folder, identity)["overrides"], after["overrides"])

    def test_source_frame_rotation_persists_only_its_angle(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            owner = next(iter(FRAME_OWNERS))
            key = "transform.rotation"
            for revision, command in enumerate(("rotate-selection", "undo", "redo")):
                request = dict(identity="source-frame", revision=revision, command=command)
                if revision == 0:
                    request.update(elements=[owner], expectedRevision=revision, transforms={owner:dict(rotation=17.125)})
                apply(root, request)
                expected = {} if command == "undo" else {key:17.13}
                self.assertEqual(open_record(folder, "source-frame")["overrides"].get(owner, {}), expected)
            before = open_record(folder, "source-frame")
            for payload in ({"rotation": 361}, {"rotation": 1, "x": 0, "y": 0}):
                with self.assertRaises(ValueError):
                    apply(root, dict(identity="source-frame", revision=3, expectedRevision=3,
                                     command="rotate-selection", elements=[owner], transforms={owner: payload}))
                self.assertEqual(open_record(folder, "source-frame"), before)
            apply(root, dict(identity="source-frame", revision=3, command="lock", element=owner, value=True))
            with self.assertRaises(ValueError):
                apply(root, dict(identity="source-frame", revision=4, expectedRevision=4,
                                 command="rotate-selection", elements=[owner], transforms={owner: {"rotation": 9}}))

    def test_fixed_caption_size_limits_share_reset_and_validate_real_resizes(self):
        from authoring import ASPECT_LOCK, BACKDROP_OWNER, FONT_FACE, HEADING, HUD_CAPTIONS, validate_font_owner
        identity = "caption-size-limits"
        folder, edit = self.journal_fixture(identity)
        journal = folder / "installation.json"
        measure = dict(width=81.257, height=18.5, originalWidth=79.7654, originalHeight=17.25)
        low, high = "layout.minWidth", "layout.maxWidth"
        min_h, max_h = "layout.minHeight", "layout.maxHeight"

        def rejected(message, command, **fields):
            before = journal.read_bytes()
            with self.assertRaisesRegex(ValueError, message):
                edit(command, **fields)
            self.assertEqual(journal.read_bytes(), before)

        source = [HEADING, *ROW_IDS]
        authored = [edit("insert", preset=preset, parent=MAIN)["history"][-1]["element"]
                    for preset in ("text", "button", "menu-text-button")]
        owners = [*source, *authored]
        definitions = {}
        for kind, representative in (("caption", HEADING), ("button-caption", ROW_IDS[1])):
            ui = edit("shared-create", element=representative, value=kind)
            design = ui["history"][-1]["element"]
            self.assertEqual(ui["sharedDesigns"][design]["kind"], kind)
            self.assertFalse({low, high, min_h, max_h} & ui["sharedDesigns"][design]["fields"].keys())
            definitions[kind] = design
            edit("shared-set", design=design, field=high, value=200.005)
            edit("shared-set", design=design, field=max_h, value=60)
        for owner in owners:
            kind = "caption" if owner in (HEADING, authored[0]) else "button-caption"
            ui = edit("shared-apply", element=owner, design=definitions[kind])
            self.assertEqual(ui["sharedInherited"][owner][high], 200.01)
            rejected("Fixed", "set", element=owner, field=low, value=0)
            rejected("Fixed", "set", element=owner, field=ASPECT_LOCK, value=1)
            fixed = edit("set", element=owner, field=SIZING, value=FIXED, measurement=measure)
            if owner in source:
                self.assertEqual(fixed["originals"][owner][WIDTH], measure["originalWidth"])
                self.assertEqual(fixed["overrides"][owner][WIDTH], 81.26)
        edit("set", elements=owners, field=WIDTH, value=100)
        edit("set", elements=owners, field=HEIGHT, value=25)
        locked = edit("set", elements=owners, field=ASPECT_LOCK, value=1)
        self.assertEqual(locked["revision"], locked["runtimeRevision"] + 1)
        resized = edit("set", elements=owners, field=WIDTH, value=120)
        self.assertTrue(all(resized["overrides"][key][HEIGHT] == 30 for key in owners))
        rejected("size limits", "set", elements=owners, field=HEIGHT, value=60)
        rejected("locked aspect ratio", "resize", element=ROW_IDS[1], box=dict(x=320,y=199,width=100,height=20))
        for kind, design in definitions.items():
            edit("shared-set", design=design, field=low, value=10)
        explicit = edit("set", elements=owners, field=low, value=0)
        self.assertTrue(all(explicit["overrides"][key][low] == 0 for key in owners))
        copy = edit("duplicate", element=ROW_IDS[1])
        duplicate = copy["history"][-1]["element"]
        self.assertEqual(copy["instances"][duplicate]["explicitSizeLimits"], [low])
        self.assertEqual(copy["originals"][duplicate][high], 200.01)
        self.assertEqual(copy["editor"][duplicate][ASPECT_LOCK], 1)
        edit("set", element=duplicate, field=low, value=3)
        created = edit("reset", element=duplicate, field=low)
        self.assertNotIn(low, created["overrides"].get(duplicate, {}))
        self.assertEqual(created["instances"][duplicate]["explicitSizeLimits"], [low])
        baseline = edit("reset", elements=owners, field=low, resetTarget="baseline")
        self.assertTrue(all(low in baseline["sharedBaseline"][key] for key in owners))
        inherited = edit("reset", elements=owners, field=low, resetTarget="shared")
        self.assertTrue(all(inherited["sharedInherited"][key][low] == 10 for key in owners))
        self.assertEqual(edit("undo")["sharedBaseline"], baseline["sharedBaseline"])
        self.assertEqual(edit("redo")["sharedInherited"], inherited["sharedInherited"])
        content = edit("set", element=HEADING, field=SIZING, value=CONTENT, measurement=measure)
        self.assertEqual(content["overrides"][HEADING][WIDTH], 120)
        self.assertIn(ASPECT_LOCK, content["editor"][HEADING])
        rejected("Fixed", "set", elements=[ROW_IDS[0], HEADING], field=min_h, value=1)
        fixed = edit("set", element=HEADING, field=SIZING, value=FIXED, measurement=measure)
        self.assertEqual(fixed["overrides"][HEADING][WIDTH], 120)
        reset = edit("reset", element=HEADING, field=WIDTH)
        self.assertEqual(reset["originals"][HEADING][WIDTH], measure["originalWidth"])
        self.assertNotIn(WIDTH, reset["overrides"][HEADING])
        self.assertEqual(reset["overrides"][HEADING][HEIGHT], 30)
        hud = next(iter(HUD_CAPTIONS["owners"]))
        ui = edit("shared-apply", element=hud, design=definitions["caption"])
        self.assertFalse({low, high, min_h, max_h} & ui["sharedInherited"][hud].keys())
        for owner, bounds, aspect in ((hud, "size bounds", "aspect lock"), (BACKDROP_OWNER, "Fixed sizing", "Fixed sizing")):
            rejected(bounds, "set", element=owner, field=low, value=12)
            rejected(aspect, "set", element=owner, field=ASPECT_LOCK, value=1)
        panel = edit("insert", preset="container", parent=MAIN)["history"][-1]["element"]
        rejected("unavailable", "set", element=panel, field=FONT_FACE, value="font:" + "a"*64 + ":0")
        with self.assertRaisesRegex(ValueError, "font"):
            validate_font_owner(panel, FONT_FACE, "container")
        # Resizing a Fixed rounded Button must preserve its surface constraint.
        edit("reset", element=authored[1], field=ASPECT_LOCK)
        edit("set", element=authored[1], field="button.treatment", value=2)
        edit("set", element=authored[1], field="surface.corner", value=1)
        edit("set", element=authored[1], field="surface.radius", value=11)
        rejected("shorter side", "resize", element=authored[1], box=dict(x=20,y=20,width=100,height=20))
        previous = verify_record(open_record(folder, identity), identity)
        edit("set", element=authored[1], field="surface.radius", value=10)
        journal.write_bytes(b"{")
        self.assertEqual(open_record(folder, identity), previous)

    def test_existing_caption_snapshots_gain_bounds_without_rewriting_capture(self):
        from authoring import ASPECT_LOCK, HEADING, IMAGE_SIZE_LIMITS
        identity = "legacy-caption-size"
        folder, edit = self.journal_fixture(identity)
        text, = edit("insert", parent=MAIN, preset="text")["instances"]
        journal = folder / "installation.json"
        raw = open_record(folder, identity)
        captured = raw["overrides"][text]["core.instance"]["creation"]
        for snapshot in [captured, raw["history"][0]["after"]["core.instance"]["creation"],
                         *(raw["originals"][key] for key in [HEADING, *ROW_IDS])]:
            for field in (*IMAGE_SIZE_LIMITS, ASPECT_LOCK):
                snapshot.pop(field)
        journal.write_text(json.dumps(raw), encoding="utf-8")
        original_bytes = journal.read_bytes()
        restored = open_record(folder, identity)
        self.assertEqual(journal.read_bytes(), original_bytes)
        self.assertEqual(restored["overrides"][text]["core.instance"]["creation"], captured)
        ui = edit("set", element=text, field=SIZING, value=FIXED)
        self.assertEqual(ui["originals"][text]["layout.maxHeight"], 16384)
        self.assertEqual(ui["originals"][HEADING]["layout.minWidth"], 0)
        self.assertNotIn(WIDTH, ui["originals"][HEADING])
        edit("set", element=text, field="layout.minHeight", value=0)
        edit("set", element=text, field=ASPECT_LOCK, value=1)
        sized = edit("set", element=text, field=WIDTH, value=180)
        reset = edit("reset", element=text)
        self.assertNotIn(text, reset["overrides"])
        self.assertEqual(reset["editor"][text][ASPECT_LOCK], 1)
        self.assertEqual(reset["localizedCaptions"], sized["localizedCaptions"])
        self.assertEqual(edit("undo")["overrides"], sized["overrides"])
        self.assertEqual(edit("redo")["overrides"], reset["overrides"])
        reopened = verify_record(open_record(folder, identity), identity)
        self.assertEqual(reopened["overrides"][text]["core.instance"]["creation"], captured)

    def test_fixed_caption_resize_preserves_input_policy_and_typography(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            identity = "caption-box"
            revision = 0

            def edit(command, **fields):
                nonlocal revision
                state = apply(root, dict(identity=identity, revision=revision, command=command, **fields))
                revision = state["revision"]
                return state

            row = ROW_IDS[0]
            edit("set", element=row, field=SIZING, value=FIXED,
                 measurement=dict(width=80, height=12, originalWidth=80, originalHeight=12))
            before = open_record(folder, identity)
            _, x, y = geometry(row, before["overrides"], before["originals"])
            box = dict(x=x+10, y=y, width=100, height=12)
            edit("resize-selection", elements=[row], expectedRevision=revision, transforms={row:box})
            resized = open_record(folder, identity)
            self.assertEqual(resized["overrides"][row][WIDTH], 100)
            self.assertEqual(resized["overrides"][row][X], x+10)
            changed = {k for k in set(before["overrides"][row]) | set(resized["overrides"][row])
                       if before["overrides"][row].get(k) != resized["overrides"][row].get(k)}
            self.assertLessEqual(changed, {X, Y, PLACEMENT, WIDTH, HEIGHT})
            edit("undo")
            self.assertEqual(open_record(folder, identity)["overrides"], before["overrides"])

    def test_transform_selection_preserves_hierarchy_and_commits_once(self):
        with tempfile.TemporaryDirectory() as temp, patch("authoring.discover", return_value={"languages": []}):
            root = Path(temp)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            identity = "transform-selection"
            revision = 0

            def edit(command, **fields):
                nonlocal revision
                state = apply(root, dict(identity=identity, revision=revision, command=command, **fields))
                revision = state["revision"]
                return state

            def transform(command, owners, patches):
                return edit(command, elements=owners, transforms=patches, expectedRevision=revision)

            group = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
            inner = edit("insert", parent=group, preset="container")["history"][-1]["element"]
            image = edit("insert", parent=inner, preset="image")["history"][-1]["element"]
            other = edit("insert", parent=MAIN, preset="image")["history"][-1]["element"]
            for owner in (image, other):
                edit("set", element=owner, field=SIZING, value=FIXED)
            original = open_record(folder, identity)
            angles = {group:dict(x=24, y=8, rotation=32.16), other:dict(x=12, y=-6, rotation=27)}
            transform("rotate-selection", [inner, group, other], angles)
            rotated = open_record(folder, identity)
            self.assertEqual(rotated["revision"], original["revision"] + 1)
            self.assertEqual(rotated["overrides"][inner], original["overrides"][inner])
            self.assertEqual(rotated["overrides"][other]["transform.rotation"], 27)
            self.assertEqual(rotated["overrides"][group]["transform.rotation"], 32.16)
            self.assertEqual(rotated.get("hierarchy"), original.get("hierarchy"))
            boxes = {owner:dict(x=10, y=20, width=120, height=140) for owner in (group, other)}
            snapshot = (folder / "installation.json").read_bytes()
            with self.assertRaises(ValueError):
                transform("resize-selection", [group, other], {**boxes, other:{**boxes[other], "width":-1}})
            self.assertEqual((folder / "installation.json").read_bytes(), snapshot)
            transform("resize-selection", [group, other], boxes)
            resized = open_record(folder, identity)
            self.assertNotIn(WIDTH, resized["overrides"][image])
            self.assertEqual(resized["overrides"][other][HEIGHT], 140)
            self.assertEqual(resized["overrides"][group][WIDTH], 120)
            self.assertEqual(resized["overrides"][group][HEIGHT], 140)
            edit("undo")
            self.assertEqual(open_record(folder, identity)["overrides"], rotated["overrides"])
            edit("undo")
            self.assertEqual(open_record(folder, identity)["overrides"], original["overrides"])
            edit("redo")
            edit("redo")
            self.assertEqual(open_record(folder, identity)["overrides"], resized["overrides"])

    def test_nested_container_move_preserves_world_and_atomic_layout_history(self):
        import visual_hierarchy as visual
        from authoring import hierarchy_projection
        with tempfile.TemporaryDirectory() as temp, patch("authoring.discover", return_value={"languages": []}):
            root = Path(temp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            identity = "nested-groups"
            revision = 0

            def edit(command, **fields):
                nonlocal revision
                result = apply(root, dict(identity=identity, revision=revision, command=command, **fields))
                revision = result["revision"]
                return result

            def insert(parent, preset):
                return edit("insert", parent=parent, preset=preset)["history"][-1]["element"]

            def move(ids, parent, index=0):
                return edit("hierarchy", elements=ids, parent=parent, index=index, expectedRevision=revision)

            first = insert(MAIN, "container")
            inner = insert(first, "container")
            destination = insert(MAIN, "container")
            image = insert(MAIN, "image")
            edit("set", element=first, field=X, value=123.456)
            edit("set", element=inner, field="transform.rotation", value=34.567)
            edit("set", element=destination, field="transform.flipX", value=1)
            baseline = open_record(folder, identity)
            view = move([image], inner)["hierarchy"]
            matrix = visual.multiply(view["containerWorld"][inner], view["frames"][image])
            for value, expected in zip(matrix, visual.IDENTITY):
                self.assertAlmostEqual(value, expected)
            after = open_record(folder, identity)
            self.assertEqual(after["revision"], baseline["revision"] + 1)
            self.assertEqual(set(after["history"][-1]["placements"]), {image})
            self.assertEqual(after["overrides"][image]["core.instance"], baseline["overrides"][image]["core.instance"])
            self.assertEqual(edit("undo")["hierarchy"]["parents"][image], MAIN)
            self.assertEqual(open_record(folder, identity)["overrides"], baseline["overrides"])
            self.assertEqual(edit("redo")["hierarchy"]["parents"][image], inner)
            with self.assertRaises(ValueError):
                move([first], inner)
            # Keep the untouched automatic next row in the source table's coordinate system.
            from authoring import geometry, layout_frames
            stock = open_record(folder, identity)
            def row_point(record, row):
                return geometry(row, record["overrides"], record["originals"], layout_frames(record))[1:]
            next_row = row_point(stock, ROW_IDS[1])
            move([ROW_IDS[0]], inner)
            current = open_record(folder, identity)
            self.assertEqual(current["originals"], stock["originals"])
            for actual, expected in zip(row_point(current, ROW_IDS[1]), next_row):
                self.assertAlmostEqual(actual, expected)
            edit("undo")
            before = view["containerWorld"][inner]
            # Selecting a descendant along with its ancestor moves the subtree once.
            updated = move([inner, first, image], destination)["hierarchy"]
            self.assertEqual(updated["parents"][inner], first)
            self.assertEqual(updated["parents"][image], inner)
            for value, expected in zip(updated["containerWorld"][inner], before):
                self.assertAlmostEqual(value, expected)
            edit("lock", element=image, value=True)
            with self.assertRaisesRegex(ValueError, "Unlock"):
                move([first], MAIN)
            edit("lock", element=image, value=False)
            reset = edit("reset", element=image, field="core.parent")
            self.assertEqual(reset["hierarchy"]["parents"][image], MAIN)
            reopened = open_record(folder, identity)
            self.assertEqual(state_for_ui(reopened)["hierarchy"], reset["hierarchy"])

    def test_hierarchy_validates_entire_move_and_persists_one_history_event(self):
        from authoring import BACKDROP_OWNER, LOGO, CURSOR_OWNER, hierarchy_projection
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            identity = "hierarchy-fixture"
            state = open_record(folder, identity)
            original = hierarchy_projection(state)["order"]

            def move(elements, index, parent=MAIN, expected=0):
                return apply(root, dict(identity=identity, revision=0, expectedRevision=expected,
                                        parent=parent, elements=elements, index=index, command="hierarchy"))

            for elements, index, parent, expected in (
                    ([ROW_IDS[0], CURSOR_OWNER], 0, MAIN, 0), ([LOGO], 0, LOGO, 0),
                    ([ROW_IDS[0]], 0, "MENUPAGE_OPTIONS", 0), ([LOGO, LOGO], 0, MAIN, 0),
                    ([LOGO], 999, MAIN, 0), ([LOGO], 0, MAIN, 1)):
                with self.assertRaises(ValueError):
                    move(elements, index, parent, expected)
            self.assertEqual(move([LOGO], original.index(LOGO))["revision"], 0)
            result = move([ROW_IDS[1], ROW_IDS[0]], 0)
            self.assertEqual(result["hierarchy"]["order"][:2], ROW_IDS[:2])
            self.assertEqual(result["revision"], 1)
            self.assertEqual(open_record(folder, identity)["overrides"], {})
            apply(root, dict(identity=identity, revision=1, command="undo"))
            self.assertEqual(hierarchy_projection(open_record(folder, identity))["order"], original)
            apply(root, dict(identity=identity, revision=2, command="lock", element=BACKDROP_OWNER+"/image", value=True))
            before = (folder / "installation.json").read_bytes()
            with self.assertRaisesRegex(ValueError, "Unlock"):
                apply(root, dict(identity=identity, revision=3, expectedRevision=3, parent=MAIN, index=0,
                                 elements=[LOGO, BACKDROP_OWNER], command="hierarchy"))
            self.assertEqual(before, (folder / "installation.json").read_bytes())

    def test_selection_button_strokes_keep_derived_defaults_and_state_colour(self):
        identity = "button-strokes"
        folder, edit = self.journal_fixture(identity)
        owners = list(ROW_IDS[:2])
        journal = folder / "installation.json"
        for owner in owners:
            edit("set", element=owner, field="button.treatment", value=1)
        design, = edit("shared-create", element=owners[0], value="Flat Button")["sharedDesigns"]
        edit("shared-apply", element=owners[0], design=design)
        position = "surface.strokePosition"
        edit("shared-set", design=design, field=position, value=1)
        edit("set", elements=owners, field=position, value=2)
        self.assertTrue(all(open_record(folder, identity)["overrides"][owner][position] == 2 for owner in owners))
        edit("reset", element=owners[0], field=position, resetTarget="shared")
        edit("reset", element=owners[1], field=position, resetTarget="baseline")
        for invalid in (2.1, -1, 3):
            before = journal.read_bytes()
            with self.assertRaises(ValueError):
                edit("set", elements=owners, field=position, value=invalid)
            self.assertEqual(journal.read_bytes(), before)
        colour = "state.focused.surface.borderColor"
        edit("set", elements=owners, field="surface.borderWidth", value=4.256)
        edit("set", elements=owners, field=colour, value=[28, 86, 190, 121])
        saved = open_record(folder, identity)
        self.assertEqual(saved["history"][-1]["owners"], owners)
        for owner in owners:
            self.assertEqual(saved["overrides"][owner]["surface.borderWidth"], 4.26)
            self.assertEqual(saved["overrides"][owner][colour], [28, 86, 190, 121])
        edit("reset", elements=owners, field=colour, resetTarget="baseline")
        edit("undo")
        self.assertEqual(open_record(folder, identity)["overrides"], saved["overrides"])
        edit("redo")
        edit("set", elements=owners, field="surface.border", value=1)
        edit("set", element=owners[1], field="surface.border", value=0)
        before = journal.read_bytes()
        with self.assertRaisesRegex(ValueError, "Show the border"):
            edit("set", elements=owners, field=colour, value=[40, 100, 150, 255])
        self.assertEqual(journal.read_bytes(), before)

    def test_insets_respect_other_button_states_and_leave_mixed_selection_unchanged_on_rejection(self):
        folder, edit = self.journal_fixture("insets-state-font")
        first, second = ROW_IDS[:2]
        normal = dict(width=140, height=21, originalWidth=140, originalHeight=21, scale=0.6, size=21)
        disabled = {**normal, "width":70, "height":10, "size":10}
        samples = {second:{"disabled":disabled}}
        edit("set", element=second, field="state.disabled.text.size", value=10, measurement=disabled)
        destinations = (dict(element=second, measurement=normal),
                        dict(elements=[first, second], measurements={first:normal, second:normal}))
        edit("set", field=HIT_AREA, value=INSET_HIT, sampleMeasurements=samples, **destinations[1])
        journal = folder / "installation.json"
        for destination in destinations:
            for field, value, axis in ((INSET_LEFT, 76, "width"), (INSET_RIGHT, 70, "width"),
                                       (INSET_TOP, 12, "height"), (INSET_BOTTOM, 10, "height")):
                previous = journal.read_bytes()
                with self.assertRaisesRegex(ValueError, f"positive hit {axis}"):
                    edit("set", field=field, value=value, sampleMeasurements=samples, **destination)
                self.assertEqual(journal.read_bytes(), previous)
        edit("set", field=INSET_RIGHT, value=69, sampleMeasurements=samples, **destinations[1])
        saved = journal.read_bytes()
        for owner in (first, second):
            self.assertEqual(json.loads(saved)["overrides"][owner][INSET_RIGHT], 69)
        edit("undo")
        edit("redo")
        for owner in (first, second):
            self.assertEqual(json.loads(journal.read_bytes())["overrides"][owner][INSET_RIGHT], 69)

        edit("reset", element=second, field=HIT_AREA)
        smaller = {**disabled, "width":40, "size":6}
        edit("set", element=second, field="state.disabled.text.size", value=6, measurement=smaller)
        previous = journal.read_bytes()
        with self.assertRaisesRegex(ValueError, "positive hit width"):
            edit("set", element=second, field=HIT_AREA, value=INSET_HIT, measurement=normal,
                 sampleMeasurements={second:{"disabled":smaller}})
        self.assertEqual(journal.read_bytes(), previous)

    def test_local_artwork_removal_preserves_smaller_state_hit_region(self):
        folder, edit = self.journal_fixture("local-artwork-state-hit")
        first, second = ROW_IDS[:2]
        normal = dict(width=140, height=21, originalWidth=140, originalHeight=21, scale=0.6, size=21)
        disabled = {**normal, "width":70, "height":10, "size":10}
        for owner in (first, second):
            edit("set", element=owner, field="button.art", value="FRONTEN1/mouse")
        edit("set", element=second, field="state.disabled.text.size", value=10, measurement=disabled)
        with_image = {second:{"disabled":{**disabled, "width":86}}}
        edit("set", element=second, field=HIT_AREA, value=INSET_HIT, measurement=normal, sampleMeasurements=with_image)
        edit("set", element=second, field=INSET_LEFT, value=76, measurement=normal, sampleMeasurements=with_image)
        journal = folder / "installation.json"
        saved = journal.read_bytes()
        samples = {second:{"disabled":disabled}}
        for destination in (dict(element=second, measurement=normal),
                            dict(elements=[first, second], measurements={first:normal, second:normal})):
            with self.assertRaisesRegex(ValueError, "positive hit width"):
                edit("reset", field="button.art", sampleMeasurements=samples, **destination)
            self.assertEqual(journal.read_bytes(), saved)
        edit("set", element=second, field=INSET_LEFT, value=69, measurement=normal, sampleMeasurements=with_image)
        result = edit("reset", element=second, field="button.art", measurement=normal, sampleMeasurements=samples)
        self.assertNotIn("button.art", result["imageOverrides"].get(second, {}))

    def test_shared_artwork_reset_validates_stock_hit_and_corners_before_replacing_paint(self):
        from authoring import APPEARANCE
        folder, edit = self.journal_fixture("shared-stock-art-geometry")
        owner = ROW_IDS[0]
        design = edit("shared-create", element=owner, value="Optional Button Image")["history"][-1]["element"]
        edit("shared-apply", element=owner, design=design)
        large = dict(width=146, height=24, originalWidth=130, originalHeight=12, scale=0.6, size=21)
        small = {**large, "width":130, "height":12}
        for image_field in ("button.art", "state.pressed.button.art"):
            edit("shared-set", design=design, field=image_field, value="FRONTEN1/vc_logo")
            edit("set", element=owner, field=HIT_AREA, value=INSET_HIT, measurement=large)
            edit("set", element=owner, field=INSET_LEFT, value=137, measurement=large)
            journal = folder / "installation.json"
            saved = journal.read_bytes()
            samples = {owner:{sample:small for sample in APPEARANCE["previewLayers"]}}
            with self.assertRaisesRegex(ValueError, "positive hit width"):
                edit("shared-reset", design=design, field=image_field, sampleMeasurements=samples)
            self.assertEqual(saved, journal.read_bytes())
            edit("reset", element=owner, field=INSET_LEFT, measurement=large)
            edit("reset", element=owner, field=HIT_AREA)
            edit("set", element=owner, field="button.treatment", value=1)
            edit("set", element=owner, field="surface.corner", value=1)
            edit("set", element=owner, field="surface.radius", value=9, measurement=large)
            saved = journal.read_bytes()
            with self.assertRaisesRegex(ValueError, "Corner Radius"):
                edit("shared-reset", design=design, field=image_field, sampleMeasurements=samples)
            self.assertEqual(saved, journal.read_bytes())
            edit("reset", element=owner, field="surface.radius", measurement=large)
            result = edit("shared-reset", design=design, field=image_field, sampleMeasurements=samples)
            self.assertNotIn(image_field, result["sharedInherited"].get(owner, {}))
            edit("reset", element=owner, field="surface.corner")
            edit("reset", element=owner, field="button.treatment")

    def test_mixed_button_image_container_fill_keeps_each_owner_valid(self):
        from authoring import BUTTON_TREATMENT, LOGO
        folder,edit=self.journal_fixture("mixed-button-fill")
        button=ROW_IDS[0]
        container=edit("insert",parent=MAIN,preset="container")["history"][-1]["element"]
        image=edit("insert",parent=container,preset="image")["history"][-1]["element"]
        owners=[button,LOGO,container,image]
        edit("set",element=button,field=BUTTON_TREATMENT,value=2)
        for field,value in (("surface.fill",1),("surface.color",[20,40,75,125])):
            state=edit("set",elements=owners,field=field,value=value)
            self.assertEqual(set(state["history"][-1]["owners"]),set(owners))
        journal=folder/"installation.json"
        before=journal.read_bytes()
        with self.assertRaises(ValueError):
            edit("set",elements=owners,field="surface.fill",value=2)
        self.assertEqual(journal.read_bytes(),before)
        for field in ("surface.color","surface.fill"):
            prior=open_record(folder,"mixed-button-fill")["overrides"]
            edit("reset",elements=owners,field=field)
            cursor=open_record(folder,"mixed-button-fill")["cursor"]
            edit("undo")
            undone=open_record(folder,"mixed-button-fill")
            self.assertEqual(undone["cursor"],cursor-1)
            self.assertEqual(undone["overrides"],prior)
            edit("redo")

    def test_selected_captions_keep_independent_keys_and_language_mode_baselines(self):
        folder,edit=self.journal_fixture("caption-selection")
        stock=(folder.parent/"TEXT"/"american.gxt").read_bytes()
        self.enterContext(patch("installation.ENGLISH_GXT",hashlib.sha256(stock).hexdigest()))
        (folder.parent/"TEXT"/"french.gxt").write_bytes(authored_main({"FEP_STG":"Jouer","FEP_OPT":"Options"}))
        created=edit("insert",parent=MAIN,preset="text")["history"][-1]["element"]
        owners=[ROW_IDS[0],ROW_IDS[1],created]
        def change(field,value,language):
            return edit("set",elements=owners,field=field,value=value,language=language)
        def reset(field,language):
            return edit("reset",elements=owners,field=field,resetTarget="baseline",language=language)
        def translated(state,language,field):
            return [state["localizedCaptions"][owner]["translations"][language]["values"][field] for owner in owners]
        change("text.mode","literal","american")
        for boundary in ("","é"*2048):
            value=change("text.literal",boundary,"american")
            self.assertEqual(translated(value,"american","text.literal"),[boundary]*len(owners))
        english=change("text.literal","Start ~ menu","american")
        self.assertEqual(translated(english,"american","text.literal"),["Start ~ menu"]*len(owners))
        keys=[english["localizedCaptions"][owner]["key"] for owner in owners]
        self.assertEqual(len(set(keys)),len(owners))
        self.assertEqual(english["captionOriginals"][created]["text.key"], keys[-1])
        edit("language",value="french")
        change("text.mode","formatted","french")
        french=change("text.formatted","~b~Démarrer~s~","french")
        self.assertEqual(translated(french,"french","text.formatted"),["~b~Démarrer~s~"]*len(owners))
        journal=folder/"installation.json"
        before=journal.read_bytes()
        corrupt=json.loads(before)
        event=corrupt["history"][-1]
        peer,next_pair=next(iter(event["placements"].items()))
        next_pair["after"]["text.caption"]["translations"]["american"]["values"]["text.literal"]="Unrelated"
        corrupt["overrides"][peer]=next_pair["after"]
        with self.assertRaisesRegex(ValueError,"another caption translation"):
            verify_record(corrupt,"caption-selection")
        for field,value in (("text.formatted","é"*2050),("text.literal","Wrong mode")):
            with self.assertRaises(ValueError):
                change(field,value,"french")
            self.assertEqual(journal.read_bytes(),before)
        with self.assertRaisesRegex(ValueError,"Language"):
            change("text.formatted","Stale draft","american")
        self.assertEqual(journal.read_bytes(),before)
        reset("text.formatted","french")
        self.assertEqual(translated(edit("undo"),"french","text.formatted"),translated(french,"french","text.formatted"))
        edit("redo")
        reset("text.mode","french")
        changed=change("text.mode","gxt","french")
        self.assertEqual(translated(changed,"american","text.literal"),translated(english,"american","text.literal"))
        change("text.key","FEP_OPT","french")
        restored = reset("text.key","french")
        self.assertEqual(restored["captionOriginals"][created]["text.key"], keys[-1])
        self.assertNotIn("text.key", restored["captionOverrides"].get(created, {}))
        stored=open_record(folder,"caption-selection")
        self.assertEqual(stored["history"][-1]["field"],"text.key")

    def test_stock_captions_can_reference_a_studio_key_in_each_language(self):
        folder,edit=self.journal_fixture("referenced-studio-key")
        dictionary=(folder.parent/"TEXT"/"american.gxt").read_bytes()
        self.enterContext(patch("installation.ENGLISH_GXT",hashlib.sha256(dictionary).hexdigest()))
        (folder.parent/"TEXT"/"french.gxt").write_bytes(authored_main({"FEP_OPT":"Options"}))
        source=edit("insert",parent=MAIN,preset="text")["history"][-1]["element"]
        english=edit("set",element=source,field="text.literal",value="Look ~ here")
        key=english["localizedCaptions"][source]["key"]
        owners=list(ROW_IDS[:2])
        edit("set",element=owners[0],field="text.key",value=key)
        edit("language",value="french")
        grouped=edit("set",elements=owners,field="text.key",value=key,language="french")
        self.assertEqual([grouped["captionOverrides"][id]["text.key"] for id in owners],[key,key])
        edit("set",element=source,field="text.mode",value="formatted",language="french")
        translated=edit("set",element=source,field="text.formatted",value="~b~Ici~s~",language="french")
        self.assertEqual(translated["localizedCaptions"][source]["key"],key)
        design,=edit("shared-create",element=owners[0],value="Reusable key")["sharedDesigns"]
        shared=edit("shared-set",design=design,field="text.key",value=key,language="french")
        self.assertEqual(shared["sharedDesigns"][design]["fields"]["text.key"],key)
        before=(folder/"installation.json").read_bytes()
        with self.assertRaisesRegex(ValueError,"connected game text"):
            edit("set",elements=owners,field="text.key",value="NO_KEY")
        self.assertEqual((folder/"installation.json").read_bytes(),before)

    def test_selected_caption_key_collision_survives_undo_and_reversed_selection(self):
        from uuid import UUID
        folder,edit=self.journal_fixture("caption-key-collision")
        dictionary=(folder.parent/"TEXT"/"american.gxt").read_bytes()
        self.enterContext(patch("installation.ENGLISH_GXT",hashlib.sha256(dictionary).hexdigest()))
        # These two real instance IDs have the same six-digit first GXT key candidate.
        # Each successful insertion also generates an independent recovery token.
        with patch("authoring.uuid4",side_effect=[UUID(int=0x72e), UUID(int=1), UUID(int=0x865), UUID(int=2)]):
            owners=[edit("insert",parent=MAIN,preset="text")["history"][-1]["element"] for _ in range(2)]
        def keys(state):
            return [state["localizedCaptions"][owner]["key"] for owner in owners]
        state=edit("set",elements=owners,field="text.literal",value="First",language="american")
        self.assertEqual(len(set(keys(state))),2)
        self.assertIn("S952874",keys(state))
        edit("undo")
        resumed=edit("set",elements=owners[::-1],field="text.literal",value="Replacement",language="american")
        self.assertEqual(keys(resumed),keys(state))

    def test_selected_linked_caption_wording_resets_to_each_scope(self):
        folder,edit=self.journal_fixture("linked-caption-selection")
        dictionary=(folder.parent/"TEXT"/"american.gxt").read_bytes()
        self.enterContext(patch("installation.ENGLISH_GXT",hashlib.sha256(dictionary).hexdigest()))
        inserted=edit("insert",parent=MAIN,preset="menu-text-button")
        created=inserted["history"][-1]["element"]
        owners=[ROW_IDS[0],created]
        defaults=inserted["originals"][created]
        box=dict(width=150,height=24,scale=defaults["text.scaleX"],size=defaults["text.size"],face=inserted["fontOriginals"].get(created))
        for owner in owners:edit("set",element=owner,field="text.mode",value="literal",measurement=box)
        sizes={owner:box for owner in owners}
        design,=edit("shared-create",element=owners[0],value="Linked captions")["sharedDesigns"]
        edit("shared-set",design=design,field="text.literal",value="Shared words")
        samples={created:{sample:box for sample in ("normal","selected","hovered","focused","pressed","disabled")}}
        for owner in owners:edit("shared-apply",element=owner,design=design,measurements=sizes,sampleMeasurements=samples)
        field="text.literal"
        def visible(state):
            return [state["localizedCaptions"][id]["translations"]["american"]["values"][field] for id in owners]
        own=edit("set",elements=owners,field=field,value="Local words",measurements=sizes,sampleMeasurements=samples)
        self.assertEqual(visible(own),["Local words"]*2)
        def restore(target):
            return edit("reset",elements=owners,field=field,resetTarget=target,measurements=sizes,sampleMeasurements=samples)
        shared=restore("shared")
        self.assertEqual(visible(shared),["Shared words"]*2)
        self.assertEqual(visible(edit("undo")),visible(own))
        self.assertEqual(visible(edit("redo")),visible(shared))
        restored=restore("baseline")
        self.assertNotIn("Shared words",visible(restored))
        journal=folder/"installation.json"
        before=journal.read_bytes()
        with self.assertRaisesRegex(ValueError,"own baseline|creation mode"):
            edit("reset",elements=owners,field="text.mode",resetTarget="shared")
        self.assertEqual(journal.read_bytes(),before)
        self.assertEqual(visible(restore("shared")),visible(shared))

    def test_shared_background_change_checks_every_linked_button_fill(self):
        from authoring import BUTTON_TREATMENT, FRAME_TEXTURE
        folder,edit=self.journal_fixture("linked-fill-texture")
        owners=[ROW_IDS[0],edit("insert",parent=MAIN,preset="button")["history"][-1]["element"]]
        design,=edit("shared-create",element=owners[0],value="Linked fills")["sharedDesigns"]
        edit("shared-set",design=design,field=BUTTON_TREATMENT,value=2)
        edit("shared-set",design=design,field=FRAME_TEXTURE,value="FRONTEN1/mouse")
        for owner in owners:edit("shared-apply",element=owner,design=design)
        edit("set",elements=owners,field="state.hovered.surface.fill",value=2)
        journal=folder/"installation.json"
        for owner in owners:
            before=journal.read_bytes()
            for command in ("shared-set","shared-reset"):
                with self.assertRaisesRegex(ValueError,"Background Image"):
                    edit(command,design=design,field=FRAME_TEXTURE,value=None)
                self.assertEqual(journal.read_bytes(),before)
            edit("reset",element=owner,field="state.hovered.surface.fill")
        edit("shared-set",design=design,field=FRAME_TEXTURE,value=None)

    def test_group_button_style_reset_uses_each_linked_or_creation_baseline(self):
        from authoring import BUTTON_TREATMENT, SHARED_BASELINE, TRANSITION
        folder,edit=self.journal_fixture("group-linked-style")
        first=ROW_IDS[0]
        copy=edit("insert",parent=MAIN,preset="menu-text-button")["history"][-1]["element"]
        owners=[first,copy]
        design,=edit("shared-create",element=first,value="Linked treatments")["sharedDesigns"]
        edit("shared-set",design=design,field=BUTTON_TREATMENT,value=2)
        edit("shared-set",design=design,field=TRANSITION,value=2)
        for owner in owners:edit("shared-apply",element=owner,design=design)
        for field in (BUTTON_TREATMENT,TRANSITION):
            local=edit("set",elements=owners,field=field,value=1)
            for owner in owners:self.assertEqual(local["overrides"][owner][field],1)
            shared=edit("reset",elements=owners,field=field,resetTarget="shared")
            for owner in owners:
                self.assertNotIn(field,shared["overrides"].get(owner,{}))
                self.assertEqual(shared["sharedInherited"][owner][field],2)
            baseline=edit("reset",elements=owners,field=field,resetTarget="baseline")
            for owner in owners:
                self.assertEqual(baseline["overrides"][owner][field],baseline["originals"][owner][field])
            self.assertEqual(edit("undo")["sharedInherited"],shared["sharedInherited"])
            self.assertEqual(edit("redo")["overrides"],baseline["overrides"])
            edit("reset",elements=owners,field=field,resetTarget="shared")
        stored=open_record(folder,"group-linked-style")
        for owner in owners:self.assertNotIn(SHARED_BASELINE,stored["overrides"][owner])

    def test_group_button_styles_transitions_and_dependent_surfaces(self):
        from authoring import BUTTON_TREATMENT, TRANSITION, DURATION, EASING, FRAME_TEXTURE, BUTTON_STATES
        folder, edit = self.journal_fixture("group-button-styles")
        journal = folder / "installation.json"
        start = ROW_IDS[0]
        created = edit("insert", parent=MAIN, preset="button")["history"][-1]["element"]
        owners = [created,start]
        binding = edit("behavior", element=created, target="MENUPAGE_OPTIONS")["bindings"]
        def set_field(field,value):
            return edit("set", elements=owners, field=field, value=value)
        def rejects(field,value):
            before=journal.read_bytes()
            with self.assertRaises(ValueError):
                set_field(field,value)
            self.assertEqual(journal.read_bytes(),before)
        edit("set", element=start, field=BUTTON_TREATMENT, value=1)
        rejects("surface.fill",1)
        filled=set_field(BUTTON_TREATMENT,2)
        for owner in owners:
            self.assertEqual(filled["overrides"][owner][BUTTON_TREATMENT],2)
        self.assertEqual(filled["bindings"],binding)
        self.assertEqual(edit("undo")["overrides"][start][BUTTON_TREATMENT],1)
        self.assertEqual(edit("redo")["overrides"],filled["overrides"])
        texture="FRONTEN1/mouse"
        colour=[12,35,67,180]
        for state in ("normal",*BUTTON_STATES):
            prefix="" if state=="normal" else "state."+state+"."
            image, fill, paint = (prefix+name for name in (FRAME_TEXTURE,"surface.fill","surface.color"))
            set_field(fill,0)
            rejects(paint,colour)
            if state=="normal":
                rejects(fill,2)
            set_field(image,texture)
            set_field(fill,2)
            result=set_field(paint,colour)
            for owner in owners:
                self.assertEqual(result["appearanceOverrides"][owner][paint],colour)
            rejects(image,None)
            unchanged=journal.read_bytes()
            with self.assertRaisesRegex(ValueError,"Background Image"):
                edit("reset",elements=owners,field=image)
            self.assertEqual(journal.read_bytes(),unchanged)
            edit("reset",elements=owners,field=paint)
            edit("reset",elements=owners,field=fill)
            edit("reset",elements=owners,field=image)
        rejects(DURATION,12)
        rejects(EASING,0)
        for transition in (1,2):
            set_field(TRANSITION,transition)
            for invalid in (-1,1001,32.25):
                rejects(DURATION,invalid)
            for duration in (0,507,1000):set_field(DURATION,duration)
            for ease in (0,1):set_field(EASING,ease)
        rejects("state.pressScale",0.5)
        reset=edit("reset",elements=owners,field=BUTTON_TREATMENT)
        self.assertEqual(reset["bindings"],binding)
        self.assertEqual(open_record(folder,"group-button-styles")["revision"],reset["revision"])
        container=edit("insert",parent=MAIN,preset="container")["history"][-1]["element"]
        before=journal.read_bytes()
        for field in (BUTTON_TREATMENT,TRANSITION,DURATION,EASING):
            with self.assertRaises(ValueError):
                edit("set",elements=[start,container],field=field,value=1)
            self.assertEqual(journal.read_bytes(),before)

    def test_button_treatment_artwork_and_state_round_trip(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            revision = 0

            def edit(command, element=ROW_IDS[0], **options):
                nonlocal revision
                state = apply(root, dict(identity="button-fixture", revision=revision, command=command,
                                         element=element, **options))
                revision = state["revision"]
                return state

            assigned = edit("set", field="button.art", value="FRONTEN1/mouse")
            self.assertEqual(assigned["imageOverrides"][ROW_IDS[0]]["button.art"], "FRONTEN1/mouse")
            edit("reset", field="button.art")
            with self.assertRaisesRegex(ValueError, "timed Transition"):
                edit("set", field="state.time", value=0)
            edit("set", field="button.treatment", value=2)
            edit("set", field="state.transition", value=1)
            edit("set", field="state.time", value=0)
            with self.assertRaisesRegex(ValueError, "whole number"):
                edit("set", field="state.time", value=450.25)
            edit("set", field="state.pressed.surface.fill", value=0)
            edit("set", field="state.pressed.surface.opacity", value=0.223)
            stored = open_record(folder, "button-fixture")["overrides"][ROW_IDS[0]]
            self.assertEqual(stored["state.time"], 0)
            self.assertEqual(stored["state.pressed.surface.fill"], 0)
            self.assertEqual(stored["state.pressed.surface.opacity"], 0.22)
            with (patch("authoring.discover", return_value={"languages": []}),
                  patch("authoring.active_caption_language", return_value="american")):
                inserted = edit("insert", parent=MAIN, preset="button", language="american")
            button, = inserted["instances"]
            image = "FRONTEN1/mouse"
            measurement = dict(width=96, height=24, originalWidth=80, originalHeight=24)
            edit("set", button, field="state.pressed.button.art", value=image, measurement=measurement)
            edit("set", button, field="button.arrange", value=1, measurement=measurement)
            changed = edit("set", button, field="button.gap", value=123.456, measurement=measurement)
            self.assertEqual(changed["imageOverrides"][button]["state.pressed.button.art"], image)
            self.assertEqual(changed["overrides"][button]["button.gap"], 123.46)
            reset = edit("reset", button, field="state.pressed.button.art", measurement=measurement)
            self.assertNotIn(button, reset["imageOverrides"])
            self.assertEqual(reset["overrides"][button]["button.gap"], 123.46)
            self.assertEqual(edit("undo")["imageOverrides"][button]["state.pressed.button.art"], image)
            self.assertNotIn(button, edit("redo")["imageOverrides"])
            design, = edit("shared-create", value="Source Button Style")["sharedDesigns"]
            edit("shared-set", design=design, field="button.treatment", value=1)
            edit("shared-set", design=design, field="button.art", value=image)
            linked = edit("shared-apply", design=design)
            self.assertEqual(linked["sharedInherited"][ROW_IDS[0]]["button.art"], image)
            self.assertEqual(linked["overrides"][ROW_IDS[0]]["button.treatment"], 2)
            shared = edit("reset", field="button.treatment", resetTarget="shared")
            self.assertEqual(shared["sharedInherited"][ROW_IDS[0]]["button.treatment"], 1)
            original = edit("reset", field="button.treatment", resetTarget="baseline")
            self.assertEqual(original["overrides"][ROW_IDS[0]]["button.treatment"], 0)
            samples = {state:{**measurement, "scale":0.6, "size":21} for state in
                       ("normal", "selected", "hovered", "focused", "pressed", "disabled")}
            artwork = edit("shared-apply", button, design=design, sampleMeasurements={button:samples})
            self.assertEqual(artwork["sharedInherited"][button]["button.art"], image)

    def test_screen_layout_guards_derived_positions_and_preserves_captured_defaults(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            originals = source_originals()
            # Older projects captured only the origin and row spacing.
            for field in ("menu.xMargin", "menu.borderPolicy"):
                originals[MAIN].pop(field)
            journal = folder / "installation.json"
            journal.write_text(json.dumps(dict(schema=1, base="screen-layout", revision=0, overrides={}, originals=originals)))
            revision = 0

            def edit(command, element=MAIN, field=None, **kwargs):
                nonlocal revision
                state = apply(root, dict(identity="screen-layout", revision=revision, command=command,
                                         element=element, field=field, **kwargs))
                revision = state["revision"]
                return state

            first, second, last = ROW_IDS
            state = edit("set", field="menu.lineHeight", value=35)
            self.assertEqual(state["originals"][MAIN]["menu.xMargin"], 10)
            self.assertEqual(geometry(first, state["overrides"], state["originals"]), (EXPLICIT, 320, 170))
            self.assertEqual(geometry(second, state["overrides"], state["originals"]), (AUTOMATIC, 320, 205))
            edit("set", first, PLACEMENT, value=AUTOMATIC)
            edit("set", field="menu.startX", value=0)
            edit("set", field="menu.startY", value=65465)
            before = journal.read_bytes()
            for field, value in (("menu.startY", 65466), ("menu.lineHeight", 36), ("menu.leftRightHelp", 1)):
                with self.assertRaises(ValueError):
                    edit("set", field=field, value=value)
                self.assertEqual(journal.read_bytes(), before)
            state = open_record(folder, "screen-layout")
            self.assertEqual(geometry(last, state["overrides"], state["originals"]), (AUTOMATIC, 0, 65535))
            state = edit("reset", field="menu.startX")
            self.assertEqual(state["history"][-1]["fields"], ["menu.startX"])
            self.assertEqual(state["overrides"][MAIN], {"menu.lineHeight":35, "menu.startY":65465})
            self.assertEqual(edit("undo")["overrides"][MAIN]["menu.startX"], 0)
            self.assertNotIn("menu.startX", edit("redo")["overrides"][MAIN])

    def test_selection_direction_reset_restores_copied_neighbor_baselines(self):
        folder, edit = self.journal_fixture("copied-focus-baselines")
        start, options, quit = ROW_IDS
        sources = []
        for preset, neighbor in (("image",options),("text",quit)):
            owner = edit("insert", parent=MAIN, preset=preset)["history"][-1]["element"]
            edit("behavior", element=owner, target="MENUPAGE_OPTIONS")
            edit("set", element=owner, field="focus.right", value=neighbor)
            sources.append(owner)
        copied = edit("duplicate", elements=sources)
        copies = [id for id in copied["instances"] if id not in sources]
        baselines = {id: copied["interactionOriginals"][id]["focus.right"] for id in copies}
        self.assertEqual(set(baselines.values()), {options,quit})
        automatic = edit("set", elements=copies, field="focus.right", value=None)
        for id in copies:
            self.assertIsNone(automatic["interactionOverrides"][id]["focus.right"])
        assigned = edit("set", elements=copies, field="focus.right", value=start)
        restored = edit("reset", elements=copies, field="focus.right")
        self.assertEqual(restored["revision"], assigned["revision"] + 1)
        for id,base in baselines.items():
            self.assertEqual(restored["interactionOriginals"][id]["focus.right"],base)
            self.assertNotIn("focus.right", restored["interactionOverrides"].get(id,{}))
        self.assertEqual(edit("undo")["interactionOverrides"], assigned["interactionOverrides"])
        self.assertEqual(edit("redo")["interactionOverrides"], restored["interactionOverrides"])
        self.assertEqual(open_record(folder,"copied-focus-baselines")["revision"], restored["revision"]+2)

    def test_hidden_visual_ancestor_restricts_focus_choices_and_preserves_links(self):
        from authoring import DEFAULT_FOCUS, FOCUS_ORDER, RUNTIME_VISIBLE, focus_candidates
        folder, edit = self.journal_fixture("focus-ancestors")
        journal = folder / "installation.json"
        first, second, third = ROW_IDS
        outer = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
        inner = edit("insert", parent=outer, preset="container")["history"][-1]["element"]
        edit("hierarchy", elements=[second], parent=inner, index=0)
        edit("set", element=first, field="focus.down", value=second)
        edit("set", element=MAIN, field=DEFAULT_FOCUS, value=second)
        def eligible():
            record = open_record(folder, "focus-ancestors")
            return focus_candidates(record, hierarchy_projection(record)["parents"])
        hidden = edit("set", element=outer, field=RUNTIME_VISIBLE, value=0)
        self.assertEqual(eligible(), [first, third])
        self.assertEqual(hidden["interactionOverrides"][first]["focus.down"], second)
        self.assertEqual(hidden["interactionOverrides"][MAIN][DEFAULT_FOCUS], second)
        before = journal.read_bytes()
        for owner, field, value in ((third,"focus.left",second),(MAIN,DEFAULT_FOCUS,second),(second,FOCUS_ORDER,0)):
            with self.assertRaises(ValueError):
                edit("set", element=owner, field=field, value=value)
            self.assertEqual(journal.read_bytes(), before)
        with self.assertRaises(ValueError):
            edit("set", elements=[first,second], field=FOCUS_ORDER, value=0)
        self.assertEqual(journal.read_bytes(), before)
        edit("undo")
        self.assertEqual(eligible(), list(ROW_IDS))
        edit("set", element=outer, field="editor.visible", value=0)
        self.assertEqual(eligible(), list(ROW_IDS))

    def test_selection_focus_order_and_directions_recover_one_revision(self):
        from authoring import FOCUS_ORDER, FOCUS_DIRECTIONS, RUNTIME_ENABLED
        folder, edit = self.journal_fixture("group-navigation")
        journal = folder / "installation.json"
        start, options, quit = ROW_IDS
        target = edit("insert", parent=MAIN, preset="button")["history"][-1]["element"]
        edit("behavior", element=target, target="MENUPAGE_OPTIONS")
        second = edit("insert", parent=MAIN, preset="menu-text-button")["history"][-1]["element"]
        original = edit("behavior", element=second, target="MENUPAGE_NEW_GAME")
        selected = [second, start]
        def set_field(field, value):
            return edit("set", elements=selected, field=field, value=value)
        def rejects(field, value):
            before = journal.read_bytes()
            with self.assertRaises(ValueError):
                set_field(field, value)
            self.assertEqual(journal.read_bytes(), before)
        for invalid in (-1, 4, 1.5, True):
            rejects(FOCUS_ORDER, invalid)
        expected = [options, quit, start, second, target]
        moved = set_field(FOCUS_ORDER, 2)
        self.assertEqual(moved["revision"], original["revision"] + 1)
        self.assertEqual(moved["focusOrder"], expected)
        self.assertEqual(moved["hierarchy"], original["hierarchy"])
        self.assertEqual(moved["bindings"], original["bindings"])
        self.assertEqual(set(moved["focusOrderOverrides"]), set(selected))
        saved = journal.read_bytes()
        self.assertEqual(set_field(FOCUS_ORDER, 2)["revision"], moved["revision"])
        self.assertEqual(journal.read_bytes(), saved)
        self.assertEqual(edit("undo")["focusOrder"], original["focusOrder"])
        self.assertEqual(edit("redo")["focusOrder"], expected)
        self.assertEqual(open_record(folder, "group-navigation")["revision"], moved["revision"] + 2)
        restored = edit("reset", elements=selected, field=FOCUS_ORDER)
        self.assertEqual(restored["focusOrder"], original["focusOrder"])
        self.assertEqual(restored["focusOrderOverrides"], [])
        for field in sorted(FOCUS_DIRECTIONS):
            edit("set", element=start, field=field, value=quit)
            assigned = set_field(field, target)
            for owner in selected:
                self.assertEqual(assigned["interactionOverrides"][owner][field], target)
            for bad in selected:
                rejects(field, bad)
            self.assertEqual(edit("undo")["interactionOverrides"][start][field], quit)
            self.assertEqual(edit("redo")["interactionOverrides"][second][field], target)
            reset = edit("reset", elements=selected, field=field)
            for owner in selected:
                self.assertNotIn(field, reset["interactionOverrides"].get(owner, {}))
        edit("set", element=target, field=RUNTIME_ENABLED, value=0)
        rejects("focus.up", target)
        moved = set_field(FOCUS_ORDER, 1)
        self.assertEqual([id for id in moved["focusOrder"] if id != target], [options, start, second, quit])
        edit("set", element=second, field=RUNTIME_ENABLED, value=0)
        rejects(FOCUS_ORDER, 0)
        rejects("focus.down", quit)
        edit("lock", element=start, value=True)
        rejects("focus.down", None)
        edit("lock", element=start, value=False)
        reset = edit("reset", elements=selected, field=FOCUS_ORDER)
        self.assertEqual(reset["focusOrder"], original["focusOrder"])

    def test_main_menu_focus_resolves_unique_ranks_and_preserves_restricted_targets(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            identity = "menu-focus-fixture"
            initial = source_originals()
            for row in ROW_IDS:
                for field in ("runtime.visible", "runtime.enabled", "editor.visible", "focus.eligible"):
                    initial[row].pop(field)
            journal = folder / "installation.json"
            journal.write_text(json.dumps(dict(schema=1, base=identity, revision=0, overrides={}, originals=initial)))
            # Open the legacy installation before comparing an invalid edit with its connected journal.
            revision = open_record(folder, identity)["revision"]

            def edit(command, **kwargs):
                nonlocal revision
                result = apply(root, dict(identity=identity, revision=revision, command=command, **kwargs))
                self.assertEqual(result["revision"], revision + 1)
                revision = result["revision"]
                return result

            def rejected(element, field, value):
                before = journal.read_bytes()
                with self.assertRaises(ValueError):
                    apply(root, dict(identity=identity, revision=revision, command="set",
                                     element=element, field=field, value=value))
                self.assertEqual(journal.read_bytes(), before)

            first, second, last = ROW_IDS
            rejected(first, "focus.order", 1.5)
            rejected(first, "focus.order", 3)
            rejected(first, "focus.right", first)
            rejected(MAIN, "focus.initial", "MENUPAGE_OPTIONS/entry/0")
            rejected(first, "runtime.condition", "unregistered")
            self.assertEqual(edit("set", element=first, field="focus.order", value=2)["focusOrder"], [second, last, first])
            self.assertEqual(edit("set", element=last, field="focus.order", value=0)["focusOrder"], [last, second, first])
            self.assertEqual(edit("reset", element=first, field="focus.order")["focusOrder"], [first, last, second])
            self.assertEqual(edit("undo")["focusOrder"], [last, second, first])
            self.assertEqual(edit("redo")["focusOrder"], [first, last, second])
            edit("set", element=MAIN, field="focus.initial", value=last)
            edit("set", element=first, field="focus.right", value=last)
            result = edit("set", element=last, field="runtime.enabled", value=0)
            self.assertEqual(result["interactionOverrides"][MAIN], {"focus.initial": last})
            self.assertEqual(result["interactionOverrides"][first], {"focus.right": last})
            rejected(second, "focus.right", last)
            rejected(last, "focus.order", 0)
            result = edit("reset", element=last, field="runtime.enabled")
            self.assertEqual(result["focusOrderOverrides"], [last])
            self.assertEqual(edit("set", element=first, field="focus.order", value=2)["focusOrder"], [last, second, first])
            self.assertEqual(edit("set", element=last, field="focus.order", value=2)["focusOrder"], [second, first, last])
            self.assertEqual(edit("set", element=first, field="focus.order", value=2)["focusOrder"], [second, last, first])
            self.assertEqual(open_record(folder, identity)["revision"], revision)

    def test_image_aspect_lock_and_resize_use_distinct_journal_scopes(self):
        logo = MAIN + "/image/vc_logo"
        aspect_lock = "layout.aspectLock"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            identity = "image-sizing-fixture"
            with transaction(folder):
                open_record(folder, identity)

            locked = apply(root, dict(identity=identity, revision=0, command="set",
                                      element=logo, field=aspect_lock, value=1))
            self.assertEqual(locked["editor"], {logo: {aspect_lock: 1}})
            self.assertEqual(locked["runtimeRevision"], 0)
            self.assertEqual(locked["overrides"], {})

            linked = apply(root, dict(identity=identity, revision=1, command="set",
                                      element=logo, field=WIDTH, value=173.456))
            self.assertEqual(linked["overrides"][logo], {WIDTH: 173.46, HEIGHT: 173.46})
            self.assertEqual(linked["runtimeRevision"], 2)

            box = dict(x=27, y=8, width=180.12, height=180.12)
            resized = apply(root, dict(identity=identity, revision=2, command="resize", element=logo, box=box))
            self.assertEqual(resized["overrides"][logo], {WIDTH: 180.12, HEIGHT: 180.12})
            self.assertEqual(resized["revision"], 3)
            self.assertEqual(resized["history"][-1]["fields"], [HEIGHT, WIDTH])

            reset = apply(root, dict(identity=identity, revision=3, command="reset", element=logo, field=aspect_lock))
            self.assertEqual(reset["editor"], {})
            self.assertEqual(reset["runtimeRevision"], 3)
            self.assertEqual(reset["overrides"], resized["overrides"])
            undone = apply(root, dict(identity=identity, revision=4, command="undo"))
            self.assertEqual(undone["editor"], locked["editor"])
            self.assertEqual(undone["runtimeRevision"], 3)

    def test_shared_caption_font_overrides_preserve_baselines_and_dependents(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            identity = "shared-fixture"
            with transaction(folder):
                open_record(folder, identity)
            revision = 0

            def edit(command, **fields):
                nonlocal revision
                ui = apply(root, dict(identity=identity, revision=revision, command=command, **fields))
                self.assertEqual(ui["revision"], revision + 1)
                revision = ui["revision"]
                return ui

            first, second, unrelated = ROW_IDS
            size, face = "text.size", "text.face"
            selected = "state.selected.text.size"
            font = "font:" + "e" * 64 + ":0"
            ui = edit("shared-create", element=first, value="Reusable lettering")
            design, = ui["sharedDesigns"]
            captured_scale = ui["originals"][first]["text.scaleX"]
            self.assertEqual(ui["sharedDesigns"][design]["baseline"]["text.scaleX"], captured_scale)
            self.assertEqual(ui["sharedLinks"], {})
            for element in (first, second):
                edit("shared-apply", element=element, design=design)
            edit("shared-set", design=design, field=size, value=29.456)
            edit("shared-set", design=design, field=face, value=font)
            ui = edit("shared-set", design=design, field=selected, value=33)
            for element in (first, second):
                self.assertEqual(ui["sharedInherited"][element], {size: 29.46, selected: 33, face: font, "text.scaleX": captured_scale})
                self.assertFalse(ui["overrides"].get(element))
            self.assertNotIn(unrelated, ui["sharedInherited"])
            ui = edit("set", element=first, field=size, value=26)
            self.assertEqual(ui["overrides"][first][size], 26)
            self.assertNotIn(size, ui["sharedInherited"][first])
            ui = edit("reset", element=first, field=size, resetTarget="shared")
            self.assertEqual(ui["sharedInherited"][first][size], 29.46)
            self.assertEqual(edit("undo")["overrides"][first][size], 26)
            self.assertEqual(edit("redo")["sharedInherited"][first][size], 29.46)
            ui = edit("reset", element=first, field=face)
            self.assertEqual(ui["sharedBaseline"][first], [face])
            self.assertNotIn(face, ui["sharedInherited"][first])
            ui = edit("reset", element=first, field=face, resetTarget="shared")
            self.assertEqual(ui["sharedInherited"][first][face], font)
            with self.assertRaisesRegex(ValueError, "Detach"):
                apply(root, dict(identity=identity, revision=revision, command="shared-delete", design=design))
            ui = edit("shared-detach", element=first)
            self.assertNotIn(first, ui["sharedLinks"])
            self.assertEqual(ui["overrides"][first], {size: 29.46, selected: 33, "text.scaleX": captured_scale})
            self.assertEqual(ui["fontOverrides"][first], font)
            self.assertEqual(edit("undo")["sharedLinks"][first], design)
            self.assertNotIn(first, edit("redo")["sharedLinks"])
            with transaction(folder):
                stored = open_record(folder, identity)
            self.assertEqual(stored["sharedDesigns"][design]["fields"][size], 29.46)

    def test_polygon_baselines_keep_frame_coordinates_on_their_own_owner(self):
        originals = source_originals()
        for owner, points in FRAME_OWNERS.items():
            with self.subTest(owner=owner):
                self.assertEqual([originals[owner][field] for field in FRAME_AXES],
                                 [coordinate for point in points for coordinate in point])
                self.assertTrue(set(FRAME_UVS) <= originals[owner].keys())
        self.assertFalse(set(FRAME_AXES) & originals[HIGHLIGHT_OWNER].keys())
        self.assertTrue(set(FRAME_UVS) <= originals[HIGHLIGHT_OWNER].keys())

    def test_framing_polygon_selection_restores_each_source_corner_atomically(self):
        owners = [MAIN + "/backdrop/frame/" + side for side in ("left", "top", "bottom", "right")]
        field = "polygon.topLeftX"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            identity = "framing-polygon-selection"

            def record():
                return open_record(folder, identity)

            def edit(command, **changes):
                revision = record()["revision"]
                return apply(root, dict(identity=identity, revision=revision, expectedRevision=revision,
                                        command=command, **changes))

            source = source_originals()
            # The left and top share x=0. The bottom and right start at different x coordinates.
            # The bottom and left accept x=12, while the right would cross its source fan.
            edit("set", elements=owners[:3], field=field, value=12.126)
            saved = record()
            self.assertEqual(saved["history"][-1]["owners"], owners[:3])
            for owner in owners[:3]:
                self.assertEqual(saved["overrides"][owner], {field: 12.13})
            journal = (folder / "installation.json").read_bytes()
            for invalid in (12.13, -999, float("nan")):
                with self.assertRaises(ValueError):
                    edit("set", elements=owners, field=field, value=invalid)
                self.assertEqual((folder / "installation.json").read_bytes(), journal)
            with self.assertRaises(ValueError):
                edit("set", elements=[owners[0], HIGHLIGHT_OWNER], field=field, value=8)
            self.assertEqual((folder / "installation.json").read_bytes(), journal)
            with self.assertRaises(ValueError):
                apply(root, dict(identity=identity, revision=saved["revision"], expectedRevision=saved["revision"]-1,
                                 command="reset", elements=owners[:3], field=field))
            self.assertEqual((folder / "installation.json").read_bytes(), journal)
            edit("lock", element=owners[1], value=True)
            locked = (folder / "installation.json").read_bytes()
            with self.assertRaisesRegex(ValueError, "locked"):
                edit("reset", elements=owners[:3], field=field)
            self.assertEqual((folder / "installation.json").read_bytes(), locked)
            edit("lock", element=owners[1], value=False)
            edit("reset", elements=owners[:3], field=field)
            for owner in owners[:3]:
                self.assertNotIn(field, record()["overrides"].get(owner, {}))
                self.assertEqual(record()["originals"][owner][field], source[owner][field])
            self.assertEqual(edit("undo")["overrides"], {owner: {field: 12.13} for owner in owners[:3]})
            edit("redo")
            self.assertEqual(record()["overrides"], {})

    def test_rectangular_selection_uses_each_buttons_radius_limit(self):
        folder,edit=self.journal_fixture("button-radius-selection")
        first,second=ROW_IDS[:2]
        owners=[first,second]
        edit("set",element=first,field="button.treatment",value=1)
        initial_bytes=(folder/"installation.json").read_bytes()
        with self.assertRaisesRegex(ValueError, "Fixed sizing"):
            edit("resize",element=first,box=dict(x=50,y=90,width=180,height=24))
        self.assertEqual((folder/"installation.json").read_bytes(),initial_bytes)
        for owner,height in [(first,40),(second,24)]:
            edit("set",element=owner,field=SIZING,value=FIXED,measurement=dict(width=180,height=height,originalWidth=180,originalHeight=height))
            edit("set",element=owner,field="button.treatment",value=2)
        edit("set",elements=owners,field="surface.corner",value=1)
        initial=open_record(folder,"button-radius-selection")
        path=folder/"installation.json"
        before=path.read_bytes()
        with self.assertRaisesRegex(ValueError,"half the shorter side"):
            edit("set",elements=owners,field="surface.radius",value=12.01)
        self.assertEqual(path.read_bytes(),before)
        result=edit("set",elements=owners,field="surface.radius",value=11.986)
        for owner in owners:self.assertEqual(result["overrides"][owner]["surface.radius"],11.99)
        self.assertEqual(result["revision"],initial["revision"]+1)
        self.assertEqual(set(result["history"][-1]["owners"]),set(owners))
        edit("undo")
        self.assertEqual(open_record(folder,"button-radius-selection")["overrides"],initial["overrides"])
        self.assertEqual(edit("redo")["overrides"],result["overrides"])
        for owner in owners:self.assertNotIn("surface.radius",edit("reset",element=owner,field="surface.radius")["overrides"][owner])

    def test_shared_button_radius_checks_linked_content_and_fixed_sizes(self):
        identity="shared-rounded-buttons"
        folder,edit=self.journal_fixture(identity)
        first,second=ROW_IDS[:2]
        measured=dict(width=100,height=18,originalWidth=100,originalHeight=18)
        edit("set",element=second,field=SIZING,value=FIXED,measurement=measured)
        design,=edit("shared-create",element=first,value="Rounded Buttons")["sharedDesigns"]
        edit("shared-set",design=design,field="button.treatment",value=2)
        edit("shared-set",design=design,field="surface.corner",value=1)
        for owner in (first,second): edit("shared-apply",element=owner,design=design)
        path=folder/"installation.json"
        initial=path.read_bytes()
        for measurements in ({},{first:dict(measured,height=15)}):
            with self.assertRaises(ValueError):
                edit("shared-set",design=design,field="surface.radius",value=8,measurements=measurements)
            self.assertEqual(path.read_bytes(),initial)
        with self.assertRaisesRegex(ValueError,"half the shorter side"):
            edit("shared-set",design=design,field="surface.radius",value=10,measurements={first:dict(measured,height=50)})
        result=edit("shared-set",design=design,field="surface.radius",value=8.125,measurements={first:measured})
        self.assertEqual(result["sharedDesigns"][design]["fields"]["surface.radius"],8.13)
        for owner in (first,second):self.assertEqual(result["sharedInherited"][owner]["surface.radius"],8.13)
        self.assertEqual(edit("undo")["sharedDesigns"][design]["fields"].get("surface.radius",0),0)
        self.assertEqual(edit("redo")["sharedDesigns"][design]["fields"]["surface.radius"],8.13)

    def test_replace_selection_colour_validates_snapshot_and_recovers_all_owners(self):
        identity = "selection-colours"
        folder, edit = self.journal_fixture(identity)
        file = folder / "installation.json"
        left, top = (MAIN + "/backdrop/frame/" + side for side in ("left", "top"))
        owners = [left, top]
        original = [34, 51, 68, 190]
        replacement = [154, 81, 196, 221]
        edit("set", element=MAIN+"/backdrop", field="sp.backdrop.frameTint", value=original)
        edit("set", element=left, field="color.topLeft", value=[108, 94, 71, 255])
        edit("set", element=top, field="surface.border", value=1)
        edit("set", element=top, field="surface.borderColor", value=original)
        saved = open_record(folder, identity)
        corners = ["color." + corner for corner in ("topLeft", "topRight", "bottomLeft", "bottomRight")]
        members = {left: ["surface.color", *corners[1:]], top: ["surface.color", *corners, "surface.borderColor"]}
        def replace(source, **options):
            return edit("replace-colour", elements=owners, sample="normal", source=source, **options)
        for wrong in ({left: corners}, {**members, top: ["surface.borderColor", WIDTH]}, {**members, left: []}):
            before = file.read_bytes()
            with self.assertRaises(ValueError):
                replace(original, members=wrong, value=replacement)
            self.assertEqual(file.read_bytes(), before)
        edited = replace(original, members=members, value=replacement)
        self.assertEqual(edited["revision"], saved["revision"]+1)
        after = open_record(folder, identity)
        self.assertEqual(after["history"][-1]["owners"], owners)
        for owner, keys in members.items():
            for key in keys:
                self.assertEqual(after["overrides"][owner][key], replacement)
        self.assertEqual(after["overrides"][left]["color.topLeft"], [108, 94, 71, 255])
        self.assertEqual(after["overrides"][MAIN+"/backdrop"], saved["overrides"][MAIN+"/backdrop"])
        edit("undo")
        self.assertEqual(open_record(folder, identity)["overrides"], saved["overrides"])
        edit("redo")
        self.assertEqual(open_record(folder, identity)["overrides"], after["overrides"])
        replace(replacement, members=members, resetTarget="baseline")
        restored = open_record(folder, identity)
        self.assertEqual(restored["overrides"][left], saved["overrides"][left])
        self.assertEqual(restored["overrides"][top], {"surface.border": 1})
        edit("lock", element=left, value=True)
        before = file.read_bytes()
        with self.assertRaises(ValueError):
            replace(original, members={**members, top: ["surface.color", *corners]}, value=replacement)
        self.assertEqual(file.read_bytes(), before)

    def test_shared_colour_group_preserves_pins_and_resets_definition(self):
        identity = "shared-polygon-colours"
        folder, edit = self.journal_fixture(identity)
        left, bottom = (MAIN+"/backdrop/frame/"+x for x in ("left","bottom"))
        black, purple, amber = [0,0,0,255], [145,117,208,183], [233,199,115,215]
        fields = ["surface.color", "color.topLeft", "color.topRight", "color.bottomLeft", "color.bottomRight"]
        design, = edit("shared-create",element=left,value="Framing colours")["sharedDesigns"]
        result = edit("shared-apply",element=left,design=design)
        self.assertEqual(result["sharedPaints"][design]["normal"], dict.fromkeys(fields,black))
        edit("shared-apply",element=bottom,design=design)
        edit("set",element=bottom,field="color.topRight",value=amber)
        before = open_record(folder, identity)
        def replace(source, **args):
            return edit("shared-replace-colour",design=design,source=source,sample="normal",**args)
        path = folder/"installation.json"
        for args in [dict(fields=fields[:-1],value=purple),dict(fields=fields,value=[0,128,40,350]),
                     dict(fields=fields+["core.id"],value=purple),dict(fields=fields,resetTarget="shared")]:
            saved = path.read_bytes()
            with self.assertRaises(ValueError): replace(black,**args)
            self.assertEqual(saved,path.read_bytes())
        changed = replace(black,fields=fields,value=purple)
        self.assertEqual(changed["revision"],before["revision"]+1)
        self.assertEqual(set(changed["history"][-1]["fields"]),set(fields))
        self.assertEqual(changed["selectionPaints"][bottom]["normal"]["color.topRight"],amber)
        self.assertEqual(changed["selectionPaints"][left]["normal"],dict.fromkeys(fields,purple))
        self.assertEqual(changed["sharedPaints"][design]["normal"],dict.fromkeys(fields,purple))
        self.assertEqual(open_record(folder,identity)["overrides"],before["overrides"])
        self.assertEqual(edit("undo")["sharedDesigns"],before["sharedDesigns"])
        self.assertEqual(edit("redo")["sharedDesigns"],changed["sharedDesigns"])
        edit("shared-detach",element=left)
        edit("shared-detach",element=bottom)
        reset = replace(purple,fields=fields,resetTarget="baseline")
        self.assertEqual(reset["sharedDesigns"],before["sharedDesigns"])
        self.assertEqual(reset["sharedPaints"][design]["normal"],dict.fromkeys(fields,black))
        journal = open_record(folder, identity)
        journal["history"][-1]["fields"].append("layout.width")
        with self.assertRaises(ValueError): verify_record(journal,identity)

    def test_shared_colour_groups_resolve_image_aliases_and_button_states(self):
        folder,edit=self.journal_fixture("shared-paint-states")
        tint=[178,65,190,143]
        other=[31,122,222,187]
        sprite=MAIN+"/cursor/sprite"
        design,=edit("shared-create",element=sprite,value="Sprite paint")["sharedDesigns"]
        state=edit("shared-apply",element=sprite,design=design)
        original=state["sharedPaints"][design]["normal"]["image.tint"]
        changed=edit("shared-replace-colour",design=design,sample="normal",source=original,fields=["image.tint"],value=tint)
        self.assertEqual(changed["selectionPaints"][sprite]["normal"]["sp.cursor.tint"],tint)
        self.assertNotIn("sp.cursor.tint",changed["sharedDesigns"][design]["fields"])
        instance=ROW_IDS[0]
        button=edit("shared-create",element=instance,value="Focused Button paint")["history"][-1]["element"]
        edit("shared-set",design=button,field="button.treatment",value=1)
        field="state.focused.surface.borderColor"
        edit("shared-set",design=button,field=field,value=tint)
        state=edit("shared-apply",element=instance,design=button)
        normal=state["selectionPaints"][instance]["normal"]
        self.assertEqual(state["sharedPaints"][button]["focused"][field],tint)
        state=edit("shared-replace-colour",design=button,sample="focused",source=tint,fields=[field],value=other)
        self.assertEqual(state["selectionPaints"][instance]["normal"],normal)
        self.assertEqual(state["selectionPaints"][instance]["focused"][field],other)
        state=edit("shared-detach",element=instance)
        self.assertEqual(state["sharedPaints"][button]["focused"][field],other)
        state=edit("shared-replace-colour",design=button,sample="focused",source=other,fields=[field],resetTarget="baseline")
        self.assertNotIn(field,state["sharedDesigns"][button]["fields"])

    def test_selection_colour_fields_follow_button_state_and_shared_reset(self):
        identity = "state-colour-selection"
        folder, edit = self.journal_fixture(identity)
        owners = list(ROW_IDS[:2])
        field = "state.focused.surface.borderColor"
        colour = [20, 90, 130, 117]
        definition, = edit("shared-create", element=owners[0], value="Button Paint")["sharedDesigns"]
        edit("shared-set", design=definition, field="button.treatment", value=1)
        edit("shared-set", design=definition, field=field, value=colour)
        for owner in owners:
            linked = edit("shared-apply", element=owner, design=definition)
            self.assertEqual(linked["selectionPaints"][owner]["focused"][field], colour)
            self.assertNotIn("state.focused.surface.color", linked["selectionPaints"][owner]["focused"])
            self.assertNotIn("state.focused.image.tint", linked["selectionPaints"][owner]["focused"])
        members = {owner: [field] for owner in owners}
        def replace(source, **options):
            return edit("replace-colour", elements=owners, members=members, source=source, sample="focused", **options)
        before = open_record(folder, identity)
        replacement = [250, 80, 20, 219]
        changed = replace(colour, value=replacement)
        for owner in owners:
            self.assertEqual(changed["selectionPaints"][owner]["focused"][field], replacement)
            self.assertEqual(changed["selectionPaints"][owner]["normal"], linked["selectionPaints"][owner]["normal"])
        replace(replacement, resetTarget="shared")
        restored = open_record(folder, identity)
        self.assertEqual(restored["overrides"], before["overrides"])
        self.assertEqual(restored["sharedDesigns"], before["sharedDesigns"])
        original = (folder / "installation.json").read_bytes()
        with self.assertRaises(ValueError):
            replace(colour, value=[0, 255, 40, 256])
        self.assertEqual((folder / "installation.json").read_bytes(), original)
        record = open_record(folder, identity)
        record["history"][-1]["colourFields"][owners[0]] = ["core.id"]
        with self.assertRaisesRegex(ValueError, "colour replacement"):
            verify_record(record, identity)

    def test_framing_polygon_material_selection_uses_each_corners_own_baseline(self):
        identity = "framing-material-selection"
        folder, edit = self.journal_fixture(identity)
        journal = folder / "installation.json"
        owners = [MAIN + "/backdrop/frame/" + side for side in ("left", "top", "bottom", "right")]

        def rejected(field, value, members=owners):
            before = journal.read_bytes()
            with self.assertRaises(ValueError):
                edit("set", elements=members, field=field, value=value)
            self.assertEqual(journal.read_bytes(), before)

        with patch("authoring.verify_dictionary"):
            for owner in owners:
                edit("set", element=owner, field="surface.backImage", value="FRONTEN1/background")
                edit("set", element=owner, field="surface.fill", value=2)
        for corner in ("topLeft", "topRight", "bottomLeft", "bottomRight"):
            for field, value in [("uv." + corner + "U", 0.25), ("uv." + corner + "V", 0.75),
                                 ("color." + corner, [42, 99, 182, 137])]:
                before = open_record(folder, identity)["overrides"]
                edit("set", elements=owners, field=field, value=value)
                saved = open_record(folder, identity)
                self.assertEqual(saved["history"][-1]["owners"], owners)
                self.assertTrue(all(saved["overrides"][owner][field] == value for owner in owners))
                edit("reset", elements=owners, field=field, resetTarget="baseline")
                self.assertEqual(open_record(folder, identity)["overrides"], before)
                edit("undo")
                self.assertEqual(open_record(folder, identity)["overrides"], saved["overrides"])
                edit("redo")
                self.assertEqual(open_record(folder, identity)["overrides"], before)
        rejected("uv.topLeftU", 1.001)
        rejected("color.bottomRight", [0, 255, 256, 1])
        rejected("color.topRight", [1, 2, 3, 4], [owners[0], HIGHLIGHT_OWNER])
        edit("lock", element=owners[-1], value=True)
        rejected("color.topRight", [1, 2, 3, 4])
        edit("lock", element=owners[-1], value=False)
        edit("set", element=owners[-1], field="surface.fill", value=0)
        rejected("color.topRight", [1, 2, 3, 4])
        rejected("uv.bottomRightV", 0.4)

    def test_shared_framing_polygons_keep_source_shapes_and_dynamic_tints(self):
        identity = "shared-framing"
        folder, edit = self.journal_fixture(identity)
        journal = folder / "installation.json"
        left, top, right = [MAIN + "/backdrop/frame/" + side for side in ("left", "top", "right")]
        field = "polygon.topLeftX"

        def record():
            return open_record(folder, identity)

        def reject(command, **payload):
            before = journal.read_bytes()
            with self.assertRaises(ValueError):
                edit(command, **payload)
            self.assertEqual(journal.read_bytes(), before)

        design, = edit("shared-create", element=left, value="Frame treatment")["sharedDesigns"]
        self.assertEqual(record()["sharedDesigns"][design]["fields"], {})
        for owner in (left, top):
            edit("shared-apply", element=owner, design=design)
        geometry = edit("shared-set", design=design, field=field, value=12.126)
        for owner in (left, top):
            self.assertEqual(geometry["sharedInherited"][owner][field], 12.13)
        reject("shared-apply", element=right, design=design)
        reject("shared-set", design=design, field=field, value=16384)
        reject("shared-apply", element=MAIN+"/image/vc_logo", design=design)
        reject("shared-set", design=design, field="uv.topLeftU", value=0.25)
        edit("set", element=left, field=field, value=8)
        edit("shared-set", design=design, field=field, value=10)
        self.assertEqual(record()["overrides"][left][field], 8)
        edit("reset", element=left, field=field, resetTarget="baseline")
        self.assertEqual(record()["overrides"][left][field], 0)
        edit("reset", element=left, field=field, resetTarget="shared")
        rgba = [22, 65, 194, 233]
        edit("shared-set", design=design, field="color.topLeft", value=rgba)
        restored = edit("reset", elements=[left, top], field="color.topLeft", resetTarget="baseline")
        for owner in (left, top):
            self.assertNotIn("color.topLeft", restored["sharedInherited"][owner])
            self.assertNotIn("color.topLeft", restored["appearanceOverrides"].get(owner, {}))
        inherited = edit("reset", elements=[left, top], field="color.topLeft", resetTarget="shared")
        for owner in (left, top):
            self.assertEqual(inherited["sharedInherited"][owner]["color.topLeft"], rgba)
        with patch("authoring.verify_dictionary"):
            edit("shared-set", design=design, field="surface.backImage", value="FRONTEN1/background")
            edit("shared-set", design=design, field="surface.fill", value=2)
            edit("shared-set", design=design, field="image.address", value=1)
            edit("set", elements=[left, top], field="uv.topLeftU", value=-0.126)
            reject("shared-reset", design=design, field="image.address")
            edit("reset", elements=[left, top], field="uv.topLeftU", resetTarget="shared")
            edit("shared-reset", design=design, field="image.address")
            before = record()["overrides"]
            edit("shared-detach", element=left)
            self.assertNotIn("core.shared", record()["overrides"][left])
            self.assertEqual(record()["overrides"][left]["color.topLeft"], rgba)
            edit("undo")
            self.assertEqual(record()["overrides"], before)
            edit("redo")
            edit("shared-detach", element=top)
            edit("shared-delete", design=design)
            self.assertNotIn(design, record()["sharedDesigns"])
            edit("undo")
            self.assertIn(design, record()["sharedDesigns"])

    def test_image_instances_share_style_and_preserve_creation_resources(self):
        logo = MAIN + "/image/vc_logo"
        resource = "FRONTEN1/background"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            identity = "image-creation-fixture"
            with transaction(folder):
                open_record(folder, identity)
            revision = 0

            def edit(command, **fields):
                nonlocal revision
                ui = apply(root, dict(identity=identity, revision=revision, command=command, **fields))
                self.assertEqual(ui["revision"], revision + 1)
                revision = ui["revision"]
                return ui

            design, = edit("shared-create", element=logo, value="Image Treatment")["sharedDesigns"]
            edit("shared-apply", element=logo, design=design)
            with patch("authoring.discover", return_value={"languages": []}):
                created = edit("insert", parent=MAIN, preset="image", sharedDesign=design)
            original, = created["instances"]
            self.assertEqual(created["imageOriginals"][original]["image.source"], None)
            self.assertNotIn(original, created["localizedCaptions"])
            edit("shared-set", design=design, field="image.tint", value=[140, 200, 255, 210])
            ui = edit("shared-set", design=design, field="transform.rotation", value=123.456)
            for element in (logo, original):
                self.assertEqual(ui["sharedInherited"][element]["image.tint"], [140, 200, 255, 210])
                self.assertEqual(ui["sharedInherited"][element]["transform.rotation"], 123.46)
            edit("set", element=original, field="transform.rotation", value=45)
            ui = edit("reset", element=original, field="transform.rotation", resetTarget="baseline")
            self.assertEqual(ui["overrides"][original]["transform.rotation"], 0)
            ui = edit("reset", element=original, field="transform.rotation", resetTarget="shared")
            self.assertEqual(ui["sharedInherited"][original]["transform.rotation"], 123.46)
            with patch("authoring.verify_dictionary") as checked:
                edit("set", element=original, field="image.source", value=resource)
                checked.assert_called_once()
            edit("set", element=original, field="layout.maxWidth", value=123.456)
            with self.assertRaisesRegex(ValueError, "size limits"):
                apply(root, dict(identity=identity, revision=revision, command="set",
                                 element=original, field=WIDTH, value=125))
            edit("set", element=original, field=WIDTH, value=100)
            edit("set", element=original, field="uv.topRightU", value=0.85)
            ui = edit("set", element=original, field="editor.visible", value=0)
            self.assertEqual(ui["runtimeRevision"], revision - 1)
            with patch("authoring.discover", return_value={"languages": []}):
                copy = edit("duplicate", element=original)["history"][-1]["element"]
            with patch("authoring.verify_dictionary"):
                edit("set", element=copy, field="image.source", value=None)
                ui = edit("reset", element=copy, field="image.source")
            self.assertEqual(ui["imageOriginals"][copy]["image.source"], resource)
            self.assertEqual(ui["originals"][copy]["image.cropWidth"], 512)
            self.assertEqual(ui["originals"][copy]["uv.topRightU"], 0.85)
            self.assertNotIn(copy, ui["sharedLinks"])
            with transaction(folder):
                stored = open_record(folder, identity)
            self.assertEqual(stored["revision"], revision)

    def test_shared_cursor_parts_consume_only_their_own_image_fields(self):
        from authoring import CURSOR_OWNER, CURSOR_SHADOW, CURSOR_SPRITE, LOGO

        folder, edit = self.journal_fixture("shared-cursor-parts")
        journal = folder / "installation.json"
        sprite_tint, shadow_tint = "sp.cursor.tint", "sp.cursor.shadow"
        source = "sp.cursor.image.texture"
        navy, gold = [16, 52, 86, 220], [255, 196, 0, 172]
        design, = edit("shared-create", element=CURSOR_SPRITE, value="Pointer artwork")["sharedDesigns"]
        for owner in (CURSOR_SPRITE, CURSOR_SHADOW, LOGO):
            edit("shared-apply", element=owner, design=design)
        edit("shared-set", design=design, field="image.tint", value=navy)
        edit("shared-set", design=design, field="image.filter", value=0)
        edit("shared-set", design=design, field="surface.opacity", value=0.75)
        shared = edit("shared-set", design=design, field="transform.rotation", value=25)
        inherited = shared["sharedInherited"]
        self.assertEqual([inherited[owner][key] for owner, key in (
            (CURSOR_SPRITE, sprite_tint), (CURSOR_SHADOW, shadow_tint), (LOGO, "image.tint"))], [navy] * 3)
        self.assertEqual(inherited[CURSOR_SPRITE]["image.filter"], 0)
        shadow = inherited[CURSOR_SHADOW]
        self.assertEqual(shadow["surface.opacity"], 0.75)
        self.assertEqual(shadow["transform.rotation"], 25)
        self.assertLessEqual(set(shadow), {shadow_tint, "surface.opacity", "transform.rotation", "transform.flipX", "transform.flipY"})
        self.assertNotIn(CURSOR_OWNER, shared["sharedLinks"])
        both = [CURSOR_SPRITE, CURSOR_SHADOW]
        local_pair = edit("set", elements=both, field="surface.opacity", value=0.5)
        self.assertEqual([local_pair["overrides"][key]["surface.opacity"] for key in both], [0.5, 0.5])
        resumed_pair = edit("reset", elements=both, field="surface.opacity", resetTarget="shared")
        self.assertEqual([resumed_pair["sharedInherited"][key]["surface.opacity"] for key in both], [0.75, 0.75])
        for key, value in (("image.mask", None), (source, "FRONTEN1/vc_logo"),
                           ("image.tint", gold), ("image.filter", 1), ("surface.fill", 1)):
            before = journal.read_bytes()
            with self.assertRaises(ValueError, msg=key):
                edit("set", element=CURSOR_SHADOW, field=key, value=value)
            self.assertEqual(journal.read_bytes(), before)

        edit("set", element=CURSOR_SHADOW, field=shadow_tint, value=gold)
        captured = edit("shared-create", element=CURSOR_SHADOW, value="Shadow paint")
        shadow_design, = set(captured["sharedDesigns"]) - {design}
        self.assertEqual(captured["sharedDesigns"][shadow_design]["baseline"]["image.tint"], gold)
        self.assertNotIn("image.filter", captured["sharedDesigns"][shadow_design]["fields"])
        pinned = edit("reset", element=CURSOR_SHADOW, field=shadow_tint, resetTarget="baseline")
        self.assertEqual(pinned["appearanceOverrides"][CURSOR_SHADOW][shadow_tint], [100, 100, 100, 50])
        resumed = edit("reset", element=CURSOR_SHADOW, field=shadow_tint, resetTarget="shared")
        self.assertEqual(resumed["sharedInherited"][CURSOR_SHADOW][shadow_tint], navy)
        detached = edit("shared-detach", element=CURSOR_SHADOW)
        self.assertEqual(detached["appearanceOverrides"][CURSOR_SHADOW][shadow_tint], navy)
        self.assertNotIn(CURSOR_SHADOW, detached["sharedLinks"])
        self.assertEqual(edit("undo")["sharedInherited"][CURSOR_SHADOW][shadow_tint], navy)
        self.assertEqual(edit("redo")["sharedLinks"], detached["sharedLinks"])
        record = open_record(folder, "shared-cursor-parts")
        self.assertEqual(record["overrides"][CURSOR_SHADOW][shadow_tint], navy)
        self.assertNotIn(source, record["overrides"][CURSOR_SHADOW])
        self.assertEqual(record["sharedDesigns"][design]["fields"]["image.tint"], navy)

    def test_shared_shadow_offsets_keep_both_pointer_origins_independent(self):
        from authoring import CURSOR_OWNER, CURSOR_SHADOW, CURSOR_SPRITE, LOGO

        folder, edit = self.journal_fixture("pointer-offset-scope")
        journal = folder / "installation.json"
        x, y = "sp.cursor.shadowX", "sp.cursor.shadowY"
        image_design, = edit("shared-create", element=LOGO, value="Logo artwork")["sharedDesigns"]
        before = journal.read_bytes()
        with self.assertRaisesRegex(ValueError, "Cursor Shadow"):
            edit("shared-set", design=image_design, field=x, value=4)
        self.assertEqual(journal.read_bytes(), before)
        design = edit("shared-create", element=CURSOR_SHADOW, value="Shadow placement")["history"][-1]["element"]
        for owner in (CURSOR_SHADOW, CURSOR_SPRITE, LOGO):
            edit("shared-apply", element=owner, design=design)
        left = edit("shared-set", design=design, field=x, value=-12.125)
        self.assertEqual(left["sharedDesigns"][design]["baseline"][x], 10)
        self.assertEqual(left["sharedInherited"][CURSOR_SHADOW][x], -12.13)
        changed = edit("shared-set", design=design, field=y, value=7.255)
        self.assertEqual(changed["sharedInherited"][CURSOR_SHADOW][y], 7.26)
        self.assertNotIn(CURSOR_OWNER, changed["sharedLinks"])
        for other in (CURSOR_SPRITE, LOGO):
            self.assertTrue({x, y}.isdisjoint(changed["sharedInherited"][other]))
            before = journal.read_bytes()
            with self.assertRaises(ValueError):
                edit("set", element=other, field=x, value=12)
            self.assertEqual(journal.read_bytes(), before)
        before = journal.read_bytes()
        with self.assertRaises(ValueError):
            edit("shared-set", design=design, field=x, value=16384.01)
        self.assertEqual(journal.read_bytes(), before)
        pinned = edit("set", element=CURSOR_SHADOW, field=x, value=20.125)
        self.assertEqual(pinned["overrides"][CURSOR_SHADOW][x], 20.13)
        reset = edit("shared-reset", design=design, field=x)
        self.assertEqual(reset["sharedDesigns"][design]["fields"][x], 10)
        self.assertEqual(reset["overrides"][CURSOR_SHADOW][x], 20.13)
        self.assertEqual(reset["sharedInherited"][CURSOR_SHADOW][y], 7.26)
        edit("undo")
        resumed = edit("reset", element=CURSOR_SHADOW, field=x, resetTarget="shared")
        self.assertEqual(resumed["sharedInherited"][CURSOR_SHADOW][x], -12.13)
        original = edit("reset", element=CURSOR_SHADOW, field=y, resetTarget="baseline")
        self.assertEqual(original["overrides"][CURSOR_SHADOW][y], 3)
        edit("undo")
        again = edit("redo")
        self.assertEqual(again["overrides"], original["overrides"])
        self.assertEqual(open_record(folder, "pointer-offset-scope")["sharedDesigns"][design]["fields"][y], 7.26)

    def test_shared_image_fit_alignment_and_repeatability_across_instance_scopes(self):
        logo = MAIN + "/image/vc_logo"
        backdrop = MAIN + "/backdrop/image"
        identity = "shared-image-layout"
        with tempfile.TemporaryDirectory() as tmp, patch("authoring.discover", return_value={"languages": []}):
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            journal = folder / "installation.json"
            revision = 0

            def edit(command, **fields):
                nonlocal revision
                ui = apply(root, dict(identity=identity, revision=revision, command=command, **fields))
                self.assertEqual(ui["revision"], revision + 1)
                revision = ui["revision"]
                return ui

            def rejected(message, command, **fields):
                before = journal.read_bytes()
                with self.assertRaisesRegex(ValueError, message):
                    edit(command, **fields)
                self.assertEqual(journal.read_bytes(), before)

            design, = edit("shared-create", element=backdrop, value="Image Layout")["sharedDesigns"]
            def shared(field, value):
                return edit("shared-set", design=design, field=field, value=value)

            with patch("authoring.verify_dictionary", side_effect=ValueError("Dictionary changed")) as guard:
                rejected("Dictionary changed", "shared-set", design=design, field="image.source", value="FRONTEN1/background")
                rejected("Dictionary changed", "shared-set", design=design, field="image.mask", value="FRONTEN1/vc_logom")
                self.assertEqual(guard.call_count, 2)
            rejected("Stretch", "shared-set", design=design, field="image.alignY", value=0)
            shared("image.fit", 4)
            rejected("repeatable", "shared-set", design=design, field="image.mask", value="FRONTEN1/vc_logom")
            rejected("repeatable", "shared-set", design=design, field="image.source", value="FRONTEN1/vc_logo")
            edit("shared-apply", element=backdrop, design=design)
            rejected("repeatable", "shared-apply", element=logo, design=design)
            rejected("repeatable", "insert", parent=MAIN, preset="image", sharedDesign=design)
            shared("image.fit", 3)
            edit("shared-apply", element=logo, design=design)
            placed, = edit("insert", parent=MAIN, preset="image", sharedDesign=design)["instances"]
            shared("image.alignY", 2)
            ui = shared("image.alignX", 0)
            for owner in (backdrop, logo, placed):
                self.assertEqual(ui["sharedInherited"][owner]["image.alignX"], 0)
                self.assertEqual(ui["sharedInherited"][owner]["image.alignY"], 2)
            for owner in (logo, placed):
                edit("reset", element=owner, field="image.fit", resetTarget="baseline")
                rejected("Stretch", "set", element=owner, field="image.alignX", value=2)
            tiled = shared("image.fit", 4)
            for owner in (logo, placed):
                self.assertEqual(tiled["overrides"][owner]["image.fit"], 0)
                rejected("repeatable", "reset", element=owner, field="image.fit", resetTarget="shared")
            self.assertEqual(edit("undo")["sharedDesigns"][design]["fields"]["image.fit"], 3)
            self.assertEqual(edit("redo")["sharedInherited"][backdrop]["image.fit"], 4)
            shared("image.fit", 1)
            edit("reset", element=logo, field="image.fit", resetTarget="shared")
            pair = [backdrop, logo]
            def select(command, field, **options):
                return edit(command, elements=pair, expectedRevision=revision, field=field, **options)

            rejected("repeatable", "set", elements=pair, expectedRevision=revision, field="image.fit", value=4)
            rejected("Assign a source", "set", elements=[backdrop, placed], expectedRevision=revision, field="image.fit", value=2)
            selection = select("set", "image.fit", value=2)
            self.assertEqual(selection["history"][-1]["owners"], pair)
            for field, value in [("image.alignX", 2), ("image.alignY", 0), ("image.filter", 0)]:
                selected = select("set", field, value=value)
                self.assertEqual([selected["overrides"][owner][field] for owner in pair], [value, value])
                select("reset", field, resetTarget="shared")
            select("reset", "image.fit", resetTarget="baseline")
            rejected("Stretch", "set", elements=pair, expectedRevision=revision, field="image.alignY", value=2)
            select("reset", "image.fit", resetTarget="shared")
            self.assertEqual(edit("undo")["overrides"][backdrop]["image.fit"], 0)
            self.assertEqual(edit("redo")["sharedInherited"][logo]["image.fit"], 1)
            fields = open_record(folder, identity)["sharedDesigns"][design]["fields"]
            self.assertFalse(any(field.startswith("uv.") for field in fields))
            self.assertNotIn("image.address", fields)
            rejected("Use Reset", "shared-set", design=design, field="image.address", value=4)
            rejected("repeatable", "shared-set", design=design, field="image.address", value=1)
            rejected("between 0 and 1", "shared-set", design=design, field="uv.topLeftU", value=-0.25)
            for corner in ("topLeft", "topRight", "bottomLeft", "bottomRight"):
                for axis in ("U", "V"):
                    uv = "uv." + corner + axis
                    ui = shared(uv, 0.376)
                    self.assertEqual(ui["sharedInherited"][logo][uv], 0.38)
                    chosen = select("set", uv, value=0.754)
                    self.assertEqual([chosen["overrides"][o][uv] for o in pair], [0.75, 0.75])
                    baseline = select("reset", uv, resetTarget="baseline")
                    self.assertTrue(all(uv in baseline["sharedBaseline"][o] for o in pair))
                    self.assertTrue(all(uv not in baseline["overrides"].get(o,{}) for o in pair))
                    select("reset", uv, resetTarget="shared")
                    edit("shared-reset", design=design, field=uv)
            for owner in (logo, placed):
                edit("reset", element=owner, field="image.address", resetTarget="baseline")
            shared("image.address", 1)
            rejected("between 0 and 1", "shared-set", design=design, field="uv.bottomLeftV", value=2)
            for owner in (logo, placed):
                edit("reset", element=owner, field="uv.bottomLeftV", resetTarget="baseline")
            wrapped = shared("uv.bottomLeftV", 2.556)
            self.assertEqual(wrapped["sharedInherited"][backdrop]["uv.bottomLeftV"], 2.56)
            rejected("between 0 and 1", "shared-set", design=design, field="image.address", value=3)
            edit("shared-reset", design=design, field="uv.bottomLeftV")
            edit("shared-reset", design=design, field="image.address")
            sprite = MAIN+"/cursor/sprite"
            selected = edit("set", elements=[backdrop, sprite], expectedRevision=revision, field="image.fit", value=3)
            self.assertEqual(selected["overrides"][sprite]["image.fit"], 3)
            edit("undo")
            edit("set", element=logo, field="image.alignX", value=2)
            edit("shared-reset", design=design, field="image.alignX")
            detached = edit("shared-detach", element=logo)
            self.assertEqual(detached["overrides"][logo]["image.fit"], 1)
            self.assertEqual(detached["overrides"][logo]["image.alignX"], 2)
            self.assertEqual(detached["overrides"][logo]["image.alignY"], 2)
            self.assertEqual(open_record(folder, identity)["revision"], revision)
            journal.write_bytes(b'{"interrupted"')
            recovered = open_record(folder, identity)
            self.assertEqual(recovered["revision"], revision - 1)
            self.assertEqual(recovered["overrides"][logo]["core.shared"], design)
            self.assertEqual(recovered["overrides"][placed]["image.fit"], 0)

    def test_shared_horizontal_font_scale_validates_linked_hit_regions(self):
        from authoring import HEADING, HUD_CAPTIONS
        field = "text.scaleX"
        row, peer = ROW_IDS[:2]
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            revision = 0
            def edit(command, **args):
                nonlocal revision
                ui = apply(root,dict(identity="shared-font-scale",revision=revision,command=command,**args))
                revision = ui["revision"]
                return ui
            def reject(message,command,**args):
                before=(folder/"installation.json").read_bytes()
                with self.assertRaisesRegex(ValueError,message):
                    edit(command,**args)
                self.assertEqual(before,(folder/"installation.json").read_bytes())
            def measured(width,scale):
                return dict(width=width,height=17,originalWidth=72,originalHeight=17,scale=scale)
            headingDesign, = edit("shared-create",element=HEADING,value="Heading metrics")["sharedDesigns"]
            edit("shared-set",design=headingDesign,field=field,value=1.246)
            edit("shared-apply",element=HEADING,design=headingDesign)
            hud = next(iter(HUD_CAPTIONS["owners"]))
            ui = edit("shared-apply",element=hud,design=headingDesign)
            self.assertNotIn(field,ui["sharedInherited"][hud])
            self.assertEqual(ui["sharedInherited"][HEADING][field],1.25)

            ui = edit("shared-create",element=row,value="Row metrics")
            design=next(k for k in ui["sharedDesigns"] if k!=headingDesign)
            for owner in (row,peer):
                edit("shared-apply",element=owner,design=design)
            edit("set",element=row,field=HIT_AREA,value=INSET_HIT,measurement=measured(72,0.6))
            edit("set",element=row,field=INSET_LEFT,value=20,measurement=measured(72,0.6))
            reject("measure", "shared-set",design=design,field=field,value=0.1)
            reject("hit width","shared-set",design=design,field=field,value=0.1,measurements={row:measured(12,0.1)})
            reject("font scale","shared-set",design=design,field=field,value=1.25,measurements={row:measured(150,0.6)})
            ui=edit("shared-set",design=design,field=field,value=1.25,measurements={row:measured(150,1.25)})
            self.assertTrue(all(ui["sharedInherited"][key][field]==1.25 for key in (row,peer)))
            edit("set",element=row,field=field,value=1,measurement=measured(120,1))
            ui=edit("shared-set",design=design,field=field,value=0.1)
            self.assertEqual(ui["overrides"][row][field],1)
            reject("hit width","reset",element=row,field=field,resetTarget="shared",measurement=measured(12,0.1))
            edit("shared-reset",design=design,field=field)
            edit("reset",element=row,field=field,resetTarget="shared",measurement=measured(72,0.6))
            edit("undo")
            edit("redo")
            self.assertEqual(open_record(folder,"shared-font-scale")["revision"],revision)

    def test_shared_font_size_validates_changed_hit_samples_and_keeps_local_scopes(self):
        identity = "shared-font-size-hits"
        folder, edit = self.journal_fixture(identity)
        journal = folder / "installation.json"
        row, peer, unused = ROW_IDS
        size, selected, focused = "text.size", "state.selected.text.size", "state.focused.text.size"
        face_file = ROOT / "resources/fonts/pricedown/Pricedown-Regular.ttf"
        font = "font:" + hashlib.sha256(face_file.read_bytes()).hexdigest() + ":0"

        def measured(size, width=90, face=None):
            return dict(width=width, height=20, size=size, face=face, scale=0.6, originalWidth=90, originalHeight=20)

        def reject(message, command, **fields):
            before = journal.read_bytes()
            with self.assertRaisesRegex(ValueError, message):
                edit(command, **fields)
            self.assertEqual(journal.read_bytes(), before)

        button = edit("insert", parent=MAIN, preset="button")["history"][-1]["element"]
        design, = edit("shared-create", element=row, value="Button typography")["sharedDesigns"]
        for owner in [row, peer, unused, button]:
            edit("shared-apply", element=owner, design=design)
        edit("set", element=row, field=focused, value=36)
        edit("set", element=row, field="state.hovered.text.face", value=font)
        initial_samples = {row:{"hovered":measured(21, face=font), "focused":measured(36),
                                "pressed":measured(36, face=font)}}
        edit("set", element=row, field=HIT_AREA, value=INSET_HIT, measurement=measured(21), sampleMeasurements=initial_samples)
        edit("set", element=row, field=INSET_LEFT, value=30, measurement=measured(21), sampleMeasurements=initial_samples)
        edit("set", element=peer, field=SIZING, value=FIXED, measurement=measured(21))
        edit("set", element=peer, field=HIT_AREA, value=ELEMENT_BOUNDS)
        # peer uses fixed bounds; unused keeps its source hit rule. Only the
        # other two owners require sample measurements from the presenter.
        state_samples = ["selected", "hovered", "focused", "pressed", "disabled"]
        states = {row: {key: measured(24.25, face=font if key=="hovered" else None)
                        for key in ["selected", "hovered", "disabled"]},
                  button: {key: measured(24.25) for key in state_samples}}
        changed = dict(design=design, field=selected, value=24.246)
        reject("measure", "shared-set", **changed)
        reject("measure", "shared-set", **changed, sampleMeasurements={row:states[row]})
        for invalid, error in [(measured(21, face=font), "Font Size"), (measured(24.25), "font face"),
                               ({**measured(24.25, face=font), "scale":1.1}, "font scale"),
                               (measured(24.25, 30, font), "positive hit width")]:
            reject(error, "shared-set", **changed, sampleMeasurements={**states, row:{**states[row], "hovered":invalid}})
        ui = edit("shared-set", **changed, sampleMeasurements=states)
        self.assertEqual(ui["sharedInherited"][row][selected], 24.25)
        self.assertEqual(ui["overrides"][row][focused], 36)
        before = journal.read_bytes()
        edit("shared-set", **changed)
        self.assertEqual(journal.read_bytes(), before)

        ui = edit("reset", element=button, field=selected, measurement=measured(21))
        self.assertIn(selected, ui["sharedBaseline"][button])
        normal = {row:{"normal":measured(30)}, button:{key:measured(30) for key in ["normal", *state_samples]}}
        reject("measure", "shared-set", design=design, field=size, value=30,
               sampleMeasurements={**normal, button:{"normal":measured(30)}})
        edit("shared-set", design=design, field=size, value=30, sampleMeasurements=normal)
        restored = {row:{key:measured(30, face=font if key=="hovered" else None) for key in states[row]}}
        reject("measure", "shared-reset", design=design, field=selected)
        edit("shared-reset", design=design, field=selected, sampleMeasurements=restored)
        edit("set", element=button, field=size, value=28, measurement=measured(28))
        edit("reset", element=button, field=selected, resetTarget="shared", measurement=measured(28))
        edit("shared-reset", design=design, field=size, sampleMeasurements={
            row:{key:measured(21, face=font if key=="hovered" else None) for key in ["normal", *states[row]]}})
        ui = edit("reset", element=button, field=size, resetTarget="shared", measurement=measured(21))
        self.assertEqual(ui["sharedInherited"][button][size], 21)

        duplicate = edit("shared-duplicate", design=design, value="Alternate")["history"][-1]["element"]
        edit("shared-set", design=duplicate, field=size, value=15)
        measurements = {row:{key:measured(15, face=font if key=="hovered" else None) for key in ["normal", *states[row]]}}
        reject("measure", "shared-apply", element=row, design=duplicate)
        ui = edit("shared-apply", element=row, design=duplicate, sampleMeasurements=measurements)
        self.assertEqual(ui["sharedInherited"][row][size], 15)
        self.assertEqual(ui["overrides"][row][focused], 36)
        self.assertEqual(ui["sharedInherited"][button][size], 21)
        self.assertEqual(edit("undo")["sharedLinks"][row], design)
        self.assertEqual(edit("redo")["sharedLinks"][row], duplicate)
        before = journal.read_bytes()
        self.assertEqual(open_record(folder, identity)["overrides"][row]["core.shared"], duplicate)
        self.assertEqual(journal.read_bytes(), before)

    def test_selection_exact_faces_and_sample_resets(self):
        identity = "selection-exact-faces"
        folder, edit = self.journal_fixture(identity)
        journal = folder / "installation.json"
        rows = list(ROW_IDS[:2])
        base, scoped, size = "text.face", "state.focused.text.face", "state.focused.text.size"
        faces = ["font:" + hashlib.sha256((ROOT / "resources/fonts/pricedown" /
                 f"Pricedown-{style}.ttf").read_bytes()).hexdigest() + ":0" for style in ("Black", "Light")]
        assigned = dict(zip(rows, faces))
        base_result = edit("set", elements=rows, field=base, faceValues=assigned)
        self.assertEqual(base_result["fontOverrides"], assigned)
        focused = edit("set", elements=rows, field=scoped, faceValues=dict(zip(rows, reversed(faces))))
        self.assertEqual([focused["stateFontOverrides"][row][scoped] for row in rows], faces[::-1])
        self.assertEqual(focused["fontOverrides"], assigned)
        both = edit("set", elements=rows, field=size, value=24.125)
        self.assertEqual([both["overrides"][row][size] for row in rows], [24.13, 24.13])
        self.assertEqual(both["stateFontOverrides"], focused["stateFontOverrides"])
        for invalid in ({rows[0]:faces[0]}, {**assigned, rows[0]:"fake"}, {**assigned, rows[0]:None}):
            before = journal.read_bytes()
            with self.assertRaisesRegex(ValueError, "every selected caption"):
                edit("set", elements=rows, field=scoped, faceValues=invalid)
            self.assertEqual(journal.read_bytes(), before)
        before = journal.read_bytes()
        with self.assertRaises(ValueError):
            edit("set", elements=[rows[0], "MENUPAGE_START_MENU/logo"], field=scoped, value=faces[0])
        self.assertEqual(journal.read_bytes(), before)
        design, = edit("shared-create", element=rows[0], value="Button font")["sharedDesigns"]
        for row in rows:
            edit("shared-apply", design=design, element=row)
        edit("shared-set", design=design, field=scoped, value=faces[1])
        branch = edit("set", elements=rows, field=scoped, faceValues={rows[0]:None,rows[1]:faces[0]},resetTarget="shared")
        self.assertEqual(branch["sharedInherited"][rows[0]][scoped], faces[1])
        self.assertEqual(branch["stateFontOverrides"][rows[1]][scoped], faces[0])
        reset = edit("reset", elements=rows, field=scoped, resetTarget="baseline")
        self.assertTrue(all(scoped in reset["sharedBaseline"][row] for row in rows))
        self.assertEqual(reset["overrides"][rows[0]][size], 24.13)
        self.assertEqual(edit("undo")["stateFontOverrides"], branch["stateFontOverrides"])
        self.assertEqual(edit("redo")["sharedBaseline"], reset["sharedBaseline"])
        self.assertEqual(open_record(folder, identity)["overrides"], json.loads(journal.read_bytes())["overrides"])

    def test_shared_exact_faces_validate_content_hit_on_set_reset_and_apply(self):
        identity = "shared-exact-face-hits"
        folder, edit = self.journal_fixture(identity)
        journal = folder / "installation.json"
        owner = ROW_IDS[1]
        base, focused = "text.face", "state.focused.text.face"
        faces = {name: "font:" + hashlib.sha256(
            (ROOT / "resources/fonts/pricedown" / f"Pricedown-{name}.ttf").read_bytes()).hexdigest() + ":0"
                 for name in ("Black", "Hairline")}
        # The Design presenter measured FEP_OPT at 21 px, scale 0.6, in the shipped faces.
        widths = {None: 50.96525, faces["Black"]: 52.50965, faces["Hairline"]: 49.42085}

        def measurement(face=None):
            return dict(width=widths[face], height=21, originalWidth=widths[None], originalHeight=21,
                        size=21, scale=0.6, face=face)

        def samples(face, names):
            return {owner: {name: measurement(face) for name in names}}

        def reject(message, command, **request):
            before = journal.read_bytes()
            with self.assertRaisesRegex(ValueError, message):
                edit(command, **request)
            self.assertEqual(journal.read_bytes(), before)

        design, = edit("shared-create", element=owner, value="Source lettering")["sharedDesigns"]
        edit("shared-apply", element=owner, design=design)
        edit("set", element=owner, field=HIT_AREA, value=INSET_HIT, measurement=measurement())
        edit("set", element=owner, field=INSET_LEFT, value=50, measurement=measurement())
        edit("set", element=owner, field=focused, value=faces["Black"], measurement=measurement(faces["Black"]))
        affected = ("normal", "selected", "hovered", "pressed", "disabled")
        proposed = dict(design=design, field=base, value=faces["Hairline"])
        reject("measure", "shared-set", **proposed)
        reject("font face", "shared-set", **proposed, sampleMeasurements=samples(None, affected))
        reject("positive hit width", "shared-set", **proposed,
               sampleMeasurements=samples(faces["Hairline"], affected))
        edit("shared-set", design=design, field=base, value=faces["Black"],
             sampleMeasurements=samples(faces["Black"], affected))
        reset = dict(design=design, field=base)
        reject("measure", "shared-reset", **reset)
        state = edit("shared-reset", **reset, sampleMeasurements=samples(None, affected))
        self.assertEqual(state["stateFontOverrides"][owner][focused], faces["Black"])
        alternate = edit("shared-duplicate", design=design, value="Light lettering")["history"][-1]["element"]
        edit("shared-set", design=alternate, field=base, value=faces["Hairline"])
        reject("positive hit width", "shared-apply", element=owner, design=alternate,
               sampleMeasurements=samples(faces["Hairline"], affected))
        edit("set", element=owner, field=INSET_LEFT, value=45, measurement=measurement(),
             sampleMeasurements=samples(faces["Black"], ("focused","pressed")))
        state = edit("shared-apply", element=owner, design=alternate,
                     sampleMeasurements=samples(faces["Hairline"], affected))
        self.assertEqual(state["sharedLinks"][owner], alternate)
        self.assertEqual(edit("undo")["sharedLinks"][owner], design)
        self.assertEqual(edit("redo")["stateFontOverrides"][owner][focused], faces["Black"])

    def test_shared_vertical_font_scale_for_heading_and_text(self):
        from authoring import HEADING, HUD_CAPTIONS
        field = "text.scaleY"
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "TEXT").mkdir()
            (root / "TEXT/american.gxt").write_bytes(authored_main({"FEP_STG": "Start Game"}))
            folder = root / ".vice-city-studio"
            folder.mkdir()
            revision = 0
            def edit(command, **args):
                nonlocal revision
                ui = apply(root, dict(identity="shared-vertical-scale", revision=revision, command=command, **args))
                revision = ui["revision"]
                return ui
            def reject(message, command, **args):
                before = (folder / "installation.json").read_bytes()
                with self.assertRaisesRegex(ValueError, message):
                    edit(command, **args)
                self.assertEqual(before, (folder / "installation.json").read_bytes())

            ui = edit("shared-create", element=HEADING, value="Tall headings")
            design, = ui["sharedDesigns"]
            self.assertEqual(ui["sharedDesigns"][design]["baseline"][field], ui["originals"][HEADING][field])
            edit("shared-apply", element=HEADING, design=design)
            text, = edit("insert", parent=MAIN, preset="text", sharedDesign=design)["instances"]
            hud = next(iter(HUD_CAPTIONS["owners"]))
            ui = edit("shared-apply", element=hud, design=design)
            self.assertNotIn(field, ui["sharedInherited"][hud])
            reject("registered appearance", "set", element=hud, field=field, value=1.5)
            reject("", "shared-set", design=design, field=field, value=0)
            reject("", "shared-set", design=design, field=field, value=16.5)
            ui = edit("shared-set", design=design, field=field, value=1.456)
            self.assertEqual(ui["sharedDesigns"][design]["fields"][field], 1.46)
            for owner in (HEADING, text):
                self.assertEqual(ui["sharedInherited"][owner][field], 1.46)
                self.assertNotIn(field, ui["overrides"].get(owner, {}))
            edit("set", element=text, field="text.lineSpace", value=-20)
            reject("positive distance", "shared-set", design=design, field=field, value=0.5)
            edit("reset", element=text, field="text.lineSpace")
            ui = edit("set", element=text, field=field, value=3)
            self.assertEqual(ui["overrides"][text][field], 3)
            ui = edit("shared-set", design=design, field=field, value=1.1)
            self.assertEqual(ui["overrides"][text][field], 3)
            self.assertEqual(ui["sharedInherited"][HEADING][field], 1.1)
            ui = edit("reset", element=text, field=field, resetTarget="shared")
            self.assertEqual(ui["sharedInherited"][text][field], 1.1)
            ui = edit("reset", element=HEADING, field=field, resetTarget="baseline")
            self.assertEqual(ui["overrides"][HEADING][field], ui["originals"][HEADING][field])
            ui = edit("shared-reset", design=design, field=field)
            self.assertEqual(ui["sharedDesigns"][design]["fields"][field], ui["originals"][HEADING][field])
            ui = edit("shared-detach", element=text)
            self.assertEqual(ui["overrides"][text][field], ui["originals"][HEADING][field])
            edit("undo")
            ui = edit("redo")
            self.assertNotIn(text, ui["sharedLinks"])
            state = open_record(folder, "shared-vertical-scale")
            self.assertEqual(state["revision"], revision)
            self.assertEqual(state["sharedDesigns"][design]["fields"][field], state["originals"][HEADING][field])

    def test_shared_caption_metrics_follow_eligible_owners_and_scoped_resets(self):
        from authoring import HEADING, HUD_CAPTIONS

        identity = "shared-caption-metrics"
        folder, edit = self.journal_fixture(identity)
        stock = (folder.parent / "TEXT" / "american.gxt").read_bytes()
        # Keep dictionary parsing, lookup and assignment on the production path.
        with patch("installation.ENGLISH_GXT", hashlib.sha256(stock).hexdigest()):
            for owner in (HEADING, *ROW_IDS):
                key = "FEP_OPT" if owner == ROW_IDS[0] else "FEP_STG"
                edit("set", element=owner, field="text.key", value=key)

        groups = [
            (HEADING, [HEADING], ["text"]),
            (ROW_IDS[0], list(ROW_IDS), ["button", "menu-text-button"]),
        ]
        metrics = {
            "text.scaleY": (1.456, 1.46), "text.charSpace": (2.345, 2.35),
            "text.lineHeight": (29.505, 29.51), "text.lineSpace": (-2.345, -2.35),
            "text.slant": (0.245, 0.25), "text.slantRefX": (112.345, 112.35),
            "text.slantRefY": (48.125, 48.13),
        }
        hud = next(iter(HUD_CAPTIONS["owners"]))
        for source, stock_owners, presets in groups:
            with self.subTest(source=source):
                edit("set", element=source, field="text.charSpace", value=0.75)
                created = edit("shared-create", element=source, value="Lettering " + presets[0])
                design = created["history"][-1]["element"]
                self.assertEqual(created["sharedDesigns"][design]["baseline"]["text.charSpace"], 0.75)
                edit("reset", element=source, field="text.charSpace")
                for owner in stock_owners:
                    edit("shared-apply", element=owner, design=design)
                authored = [edit("insert", parent=MAIN, preset=preset, sharedDesign=design)["history"][-1]["element"]
                            for preset in presets]
                if source == HEADING:
                    edit("shared-apply", element=hud, design=design)
                else:
                    for owner in authored:
                        edit("set", element=owner, field=SIZING, value=FIXED)
                for field, (typed, expected) in metrics.items():
                    before = open_record(folder, identity)
                    state = edit("shared-set", design=design, field=field, value=typed)
                    self.assertEqual(state["revision"], before["revision"] + 1)
                    self.assertEqual(state["history"][-1]["fields"], [field])
                    self.assertEqual(state["sharedDesigns"][design]["fields"][field], expected)
                    for owner in [*stock_owners, *authored]:
                        self.assertEqual(state["sharedInherited"][owner][field], expected, (owner, field))
                        self.assertNotIn(field, state["overrides"].get(owner, {}))
                    self.assertNotIn(field, state["sharedInherited"].get(hud, {}))

                pair = [source, authored[0]]
                for reference in ("text.slantRefX", "text.slantRefY"):
                    mixed = edit("set", elements=pair, field=reference, value=-12.345)
                    self.assertEqual([mixed["overrides"][key][reference] for key in pair], [-12.35, -12.35])
                    edit("set", element=source, field="text.slant", value=0)
                    before = (folder / "installation.json").read_bytes()
                    with self.assertRaisesRegex(ValueError, "nonzero Slant"):
                        edit("set", elements=pair, field=reference, value=60)
                    self.assertEqual((folder / "installation.json").read_bytes(), before)
                    edit("reset", element=source, field="text.slant", resetTarget="shared")
                    shared = edit("reset", elements=pair, field=reference, resetTarget="shared")
                    self.assertEqual([shared["sharedInherited"][key][reference] for key in pair], [metrics[reference][1]] * 2)
                field = "text.charSpace"
                for owner in (source, authored[0]):
                    local = edit("set", element=owner, field=field, value=4.1)
                    self.assertEqual(local["overrides"][owner][field], 4.1)
                    baseline = edit("reset", element=owner, field=field, resetTarget="baseline")
                    self.assertEqual(baseline["overrides"][owner][field], baseline["originals"][owner][field])
                    restored = edit("reset", element=owner, field=field, resetTarget="shared")
                    self.assertEqual(restored["sharedInherited"][owner][field], 2.35)
                    self.assertEqual(edit("undo")["overrides"], baseline["overrides"])
                    self.assertEqual(edit("redo")["sharedInherited"], restored["sharedInherited"])
                reset = edit("shared-reset", design=design, field=field)
                self.assertEqual(reset["sharedDesigns"][design]["fields"][field], 0.75)
                self.assertEqual(reset["sharedInherited"][authored[0]][field], 0.75)
                self.assertEqual(reset["sharedInherited"][source]["text.slant"], 0.25)
                reset = edit("shared-reset", design=design, field="text.slantRefX")
                self.assertNotIn("text.slantRefX", reset["sharedDesigns"][design]["fields"])
                reopened = open_record(folder, identity)
                self.assertEqual(reopened["sharedDesigns"], reset["sharedDesigns"])
                self.assertEqual(reopened["revision"], reset["revision"])
                # A second, valid metric must not be smuggled into the recorded Reset.
                reopened["sharedDesigns"][design]["fields"]["text.lineSpace"] = 4
                reopened["history"][-1]["after"]["fields"]["text.lineSpace"] = 4
                with self.assertRaisesRegex(ValueError, "unrelated property"):
                    verify_record(reopened, identity)

    def test_shared_caption_metric_constraints_are_atomic(self):
        identity = "shared-line-validation"
        folder, edit = self.journal_fixture(identity)
        journal = folder / "installation.json"

        def rejected(command, **fields):
            before = journal.read_bytes()
            with self.assertRaises(ValueError):
                edit(command, **fields)
            self.assertEqual(journal.read_bytes(), before)

        for preset in ("text", "button"):
            with self.subTest(preset=preset):
                owner = edit("insert", parent=MAIN, preset=preset)["history"][-1]["element"]
                design = edit("shared-create", element=owner, value="Line layout " + preset)["history"][-1]["element"]
                for field, invalid in (("text.charSpace", 256.01), ("text.scaleY", 0), ("text.slant", 4.01),
                                       ("text.slantRefX", 20), ("text.slantRefY", 10)):
                    rejected("shared-set", design=design, field=field, value=invalid)
                edit("shared-set", design=design, field="text.lineHeight", value=20)
                rejected("shared-set", design=design, field="text.lineSpace", value=-20)
                measured = {"width": 80, "height": 20}
                if preset == "button":
                    rejected("shared-apply", element=owner, design=design)
                edit("shared-apply", element=owner, design=design, measurements={owner: measured})
                peer = edit("insert", parent=MAIN, preset=preset, sharedDesign=design)["history"][-1]["element"]
                edit("set", element=peer, field="text.lineHeight", value=6, measurement=measured)
                measurements = {owner: measured, peer: measured}
                rejected("shared-set", design=design, field="text.lineSpace", value=-6, measurements=measurements)
                if preset == "button":
                    edit("set", element=peer, field=HIT_AREA, value=INSET_HIT, measurement=measured)
                    edit("set", element=peer, field=INSET_LEFT, value=16, measurement=measured)
                    rejected("shared-set", design=design, field="text.lineSpace", value=-5.99,
                             measurements={owner: measured, peer: {**measured, "width": 16}})
                accepted = edit("shared-set", design=design, field="text.lineSpace", value=-5.99, measurements=measurements)
                self.assertEqual(accepted["sharedInherited"][owner]["text.lineHeight"], 20)
                self.assertEqual(accepted["overrides"][peer]["text.lineHeight"], 6)
                self.assertEqual(accepted["sharedInherited"][peer]["text.lineSpace"], -5.99)
                if preset == "button":
                    edit("shared-reset", design=design, field="text.lineHeight", measurements=measurements)
                    rejected("shared-set", design=design, field="state.selected.text.size", value=5)
        previous = open_record(folder, identity)
        edit("shared-rename", design=design, value="Renamed lettering")
        journal.write_bytes(b"{")
        self.assertEqual(open_record(folder, identity), previous)

    def test_shared_caption_wrap_edges_modes_and_proportional_spacing(self):
        from authoring import HEADING, HUD_CAPTIONS

        identity = "shared-caption-wrapping"
        folder, edit = self.journal_fixture(identity)
        journal = folder / "installation.json"
        stock = (folder.parent / "TEXT" / "american.gxt").read_bytes()
        with patch("installation.ENGLISH_GXT", hashlib.sha256(stock).hexdigest()):
            for source in (HEADING, *ROW_IDS):
                key = "FEP_OPT" if source == ROW_IDS[0] else "FEP_STG"
                edit("set", element=source, field="text.key", value=key)

        align, rule, prop = "text.align", "text.wrapRule", "text.proportional"
        left, center, right = "text.wrapLeftPath", "text.wrapCenter", "text.wrapRightPath"
        hud = next(iter(HUD_CAPTIONS["owners"]))

        def reject(command, **fields):
            before = journal.read_bytes()
            with self.assertRaises(ValueError):
                edit(command, **fields)
            self.assertEqual(journal.read_bytes(), before)

        for sources, presets in (([HEADING], ["text"]), (list(ROW_IDS), ["button", "menu-text-button"])):
            source = sources[0]
            with self.subTest(source=source):
                edit("move", element=source, position={"x": 320, "y": 100})
                edit("set", element=source, field=prop, value=0)
                created = edit("shared-create", element=source, value="Wrapping " + presets[0])
                design = created["history"][-1]["element"]
                self.assertEqual(created["sharedDesigns"][design]["baseline"][prop], 0)
                edit("reset", element=source, field=prop)
                for item in sources:
                    edit("shared-apply", element=item, design=design)
                authored = [edit("insert", parent=MAIN, preset=preset, sharedDesign=design)["history"][-1]["element"]
                            for preset in presets]
                if source == HEADING:
                    edit("shared-apply", element=hud, design=design)
                else:
                    for item in authored:
                        edit("set", element=item, field=SIZING, value=FIXED)
                peer = authored[0]
                edit("set", element=peer, field=X, value=540)

                def shared(field, value):
                    state = edit("shared-set", design=design, field=field, value=value)
                    self.assertEqual(state["history"][-1]["fields"], [field])
                    stored = state["sharedDesigns"][design]["fields"][field]
                    for item in [*sources, *authored]:
                        self.assertEqual(state["sharedInherited"][item][field], stored)
                    self.assertNotIn(field, state["sharedInherited"].get(hud, {}))
                    return stored

                for field, invalid in ((align, 1.5), (rule, 3), (prop, 2), (center, 80)):
                    reject("shared-set", design=design, field=field, value=invalid)
                shared(align, 0)
                shared(rule, 1)
                reject("shared-set", design=design, field=right, value=90)
                # 470 is valid for the source at 320 but lies left of the peer at 540.
                reject("shared-set", design=design, field=left, value=470)
                self.assertEqual(shared(left, 621.456), 621.46)
                shared(align, 2)
                shared(rule, 2)
                self.assertEqual(shared(right, 90.125), 90.13)
                shared(align, 1)
                reject("shared-set", design=design, field=center, value=0)
                self.assertEqual(shared(center, 98.245), 98.25)
                shared(prop, 1)
                pair = [peer, source]
                selected = edit("set", elements=pair, field=center, value=74)
                self.assertEqual(selected["history"][-1]["owners"], pair)
                self.assertEqual([selected["overrides"][item][center] for item in pair], [74, 74])
                edit("set", element=source, field=rule, value=0)
                reject("set", elements=pair, field=center, value=65)
                edit("reset", element=source, field=rule, resetTarget="shared")
                resumed = edit("reset", elements=pair, field=center, resetTarget="shared")
                self.assertEqual([resumed["sharedInherited"][item][center] for item in pair], [98.25, 98.25])
                for item in (source, peer):
                    local = edit("set", element=item, field=center, value=60.125)
                    self.assertEqual(local["overrides"][item][center], 60.13)
                    pinned = edit("reset", element=item, field=center, resetTarget="baseline")
                    self.assertEqual(pinned["overrides"][item][center], pinned["originals"][item][center])
                    inherited = edit("reset", element=item, field=center, resetTarget="shared")
                    self.assertEqual(inherited["sharedInherited"][item][center], 98.25)
                    self.assertEqual(edit("undo")["overrides"], pinned["overrides"])
                    self.assertEqual(edit("redo")["sharedInherited"], inherited["sharedInherited"])
                shared(rule, 0)
                reject("shared-set", design=design, field=center, value=78)
                shared(rule, 1)
                shared(align, 0)
                edit("set", element=peer, field=left, value=550)
                shared(align, 1)
                edit("set", element=peer, field=X, value=570)
                # Re-enabling the dormant local left edge would leave a negative width.
                reject("shared-set", design=design, field=align, value=0)
                edit("reset", element=peer, field=left, resetTarget="shared")
                shared(align, 0)
                restored = edit("shared-reset", design=design, field=prop)
                self.assertEqual(restored["sharedInherited"][peer][prop], 0)
                self.assertEqual(restored["sharedInherited"][source][center], 98.25)
                stored = open_record(folder, identity)
                self.assertEqual(stored["sharedDesigns"], restored["sharedDesigns"])
                self.assertEqual(stored["revision"], restored["revision"])

    def test_shared_caption_effects_guard_controls_and_preserve_independent_paint(self):
        from authoring import HEADING, HUD_CAPTIONS

        identity = "shared-caption-effects"
        folder, edit = self.journal_fixture(identity)
        journal = folder / "installation.json"
        stock = (folder.parent / "TEXT" / "american.gxt").read_bytes()
        background, tight, background_ink = "text.background", "text.backgroundOnly", "text.backgroundColor"
        offset, shadow_ink = "text.shadowOffset", "text.shadowColor"
        outline, outline_ink = "text.outlineWidth", "text.outlineColor"
        pass_x, pass_y, pass_ink = "header.passX", "header.passY", "header.passColor"
        ink = [12, 87, 161, 131]
        with patch("installation.ENGLISH_GXT", hashlib.sha256(stock).hexdigest()):
            for owner in [HEADING, *ROW_IDS]:
                key = "FEP_OPT" if owner == ROW_IDS[0] else "FEP_STG"
                edit("set", element=owner, field="text.key", value=key)
        copy = edit("duplicate", element=HEADING)["history"][-1]["element"]
        text = edit("insert", parent=MAIN, preset="text")["history"][-1]["element"]
        button = edit("insert", parent=MAIN, preset="button")["history"][-1]["element"]
        menu_button = edit("insert", parent=MAIN, preset="menu-text-button")["history"][-1]["element"]
        hud = next(iter(HUD_CAPTIONS["owners"]))

        def rejected(command, **fields):
            before = journal.read_bytes()
            with self.assertRaises(ValueError):
                edit(command, **fields)
            self.assertEqual(journal.read_bytes(), before)

        generic = edit("shared-create", element=text, value="Ordinary lettering")["history"][-1]["element"]
        rejected("shared-set", design=generic, field=pass_ink, value=ink)
        # Older caption definitions may have no captured second pass. A real
        # Heading use establishes its applicability without converting the type.
        edit("shared-apply", element=HEADING, design=generic)
        legacy = edit("shared-set", design=generic, field=pass_x, value=-3.25)
        self.assertEqual(legacy["sharedInherited"][HEADING][pass_x], -3.25)
        edit("shared-detach", element=HEADING)
        edit("reset", element=HEADING, field=pass_x)
        for source, owners in ((HEADING, [HEADING, copy, text]), (ROW_IDS[0], [*ROW_IDS, button, menu_button])):
            with self.subTest(source=source):
                created = edit("shared-create", element=source, value="Letter paint " + source.split("/")[-1])
                design = created["history"][-1]["element"]
                if source == HEADING:
                    self.assertEqual(created["sharedDesigns"][design]["baseline"][pass_ink], [30, 30, 30, 255])
                    edit("shared-apply", element=hud, design=design)
                for owner in owners:
                    edit("shared-apply", element=owner, design=design)
                for field, value in [(background_ink, ink), (tight, 0), (outline_ink, ink), (offset, 1.5),
                                     (outline, 16.001), (background, 2)]:
                    rejected("shared-set", design=design, field=field, value=value)
                if source == HEADING:
                    rejected("shared-set", design=design, field=shadow_ink, value=ink)
                for field, typed, expected in [(background, 1, 1), (tight, 0, 0), (background_ink, ink, ink),
                                              (offset, 4, 4), (shadow_ink, ink, ink), (outline, 2.345, 2.35), (outline_ink, ink, ink)]:
                    state = edit("shared-set", design=design, field=field, value=typed)
                    self.assertEqual(state["history"][-1]["fields"], [field])
                    for owner in owners:
                        self.assertEqual(state["sharedInherited"][owner][field], expected)
                    self.assertNotIn(field, state["sharedInherited"].get(hud, {}))
                rejected("shared-set", design=design, field=outline_ink, value=[12, 87, 161, 256])
                off = edit("shared-set", design=design, field=background, value=0)
                self.assertEqual(off["sharedDesigns"][design]["fields"][background_ink], ink)
                rejected("set", element=source, field=background_ink, value=ink)
                edit("shared-set", design=design, field=background, value=1)
                local = edit("set", elements=owners, field=outline, value=3.5)
                self.assertTrue(all(local["overrides"][owner][outline] == 3.5 for owner in owners))
                baseline = edit("reset", elements=owners, field=outline, resetTarget="baseline")
                self.assertTrue(all(baseline["overrides"][owner][outline] == 0 for owner in owners))
                inherited = edit("reset", elements=owners, field=outline, resetTarget="shared")
                self.assertEqual(inherited["sharedInherited"][source][outline], 2.35)
                self.assertEqual(edit("undo")["overrides"], baseline["overrides"])
                self.assertEqual(edit("redo")["sharedInherited"], inherited["sharedInherited"])
                if source == HEADING:
                    for field, value in ((pass_x,-3.46), (pass_y,8.52), (pass_ink,[21,32,43,129])):
                        second_pass = edit("shared-set", design=design, field=field, value=value)
                        for owner in (HEADING, copy):
                            self.assertEqual(second_pass["sharedInherited"][owner][field], value)
                            self.assertEqual(second_pass["sharedInherited"][owner][shadow_ink], ink)
                        for owner in (text, hud):
                            self.assertNotIn(field, second_pass["sharedInherited"][owner])
                            rejected("set", element=owner, field=field, value=value)
                    edit("set", elements=[copy, HEADING], field=pass_x, value=-2.5)
                    edit("reset", elements=[copy, HEADING], field=pass_x, resetTarget="shared")
                    rejected("set", elements=[copy, text], field=pass_x, value=2)
                else:
                    for sample in ("selected", "hovered", "focused", "pressed", "disabled"):
                        for base in (background_ink, shadow_ink, outline_ink):
                            key = f"state.{sample}.{base}"
                            sampled = edit("shared-set", design=design, field=key, value=[31,62,93,172])
                            self.assertTrue(all(sampled["sharedInherited"][owner][key] == [31,62,93,172] for owner in owners))
                            self.assertEqual(sampled["sharedInherited"][source][base], ink)
                    edit("set", element=button, field=outline, value=0)
                    rejected("set", elements=[source,button], field="state.pressed.text.outlineColor", value=ink)
                    with patch("installation.ENGLISH_GXT", hashlib.sha256(stock).hexdigest()):
                        edit("reset", element=ROW_IDS[-1], field="text.key")
                    mixed = [button, ROW_IDS[-1]]
                    before = open_record(folder, identity)["overrides"]
                    edit("set", elements=mixed, field=background, value=0)
                    changed = open_record(folder, identity)["overrides"]
                    self.assertEqual(changed, {**before, **{owner: {**before[owner], background:0} for owner in mixed}})
                    reset = edit("reset", elements=mixed, field=background, resetTarget="shared")
                    for owner in mixed:
                        self.assertEqual(reset["sharedInherited"][owner][background], 1)
                    self.assertEqual(open_record(folder, identity)["overrides"], before)
                restored = edit("shared-reset", design=design, field=outline_ink)
                self.assertNotIn(outline_ink, restored["sharedDesigns"][design]["fields"])
                self.assertEqual(open_record(folder, identity)["sharedDesigns"], restored["sharedDesigns"])
        previous = open_record(folder, identity)
        edit("shared-rename", design=design, value="Preserved lettering")
        journal.write_bytes(b"{")
        self.assertEqual(open_record(folder, identity), previous)

    def test_caption_opacity_and_mixed_drawable_selection(self):
        from authoring import HEADING, LOGO, HUD_CAPTIONS
        from gxt import authored_main
        opacity = "surface.opacity"
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "TEXT").mkdir()
            (root / "TEXT/american.gxt").write_bytes(authored_main({"FEP_STG": "Start Game"}))
            folder = root / ".vice-city-studio"
            folder.mkdir()
            revision = 0
            def edit(command, **fields):
                nonlocal revision
                ui = apply(root, dict(identity="draw-opacity", revision=revision, command=command, **fields))
                revision = ui["revision"]
                return ui
            def pair(command, owners, **fields):
                return edit(command, elements=owners, expectedRevision=revision, field=opacity, **fields)

            ui = edit("set",element=HEADING,field=opacity,value=0.634)
            self.assertEqual(ui["overrides"][HEADING][opacity],0.63)
            design, = edit("shared-create",element=HEADING,value="Soft Ink")["sharedDesigns"]
            edit("reset",element=HEADING,field=opacity)
            edit("shared-apply",element=HEADING,design=design)
            text, = edit("insert",parent=MAIN,preset="text",sharedDesign=design)["instances"]
            hud = next(iter(HUD_CAPTIONS["owners"]))
            ui = edit("shared-apply",element=hud,design=design)
            self.assertNotIn(opacity,ui["sharedInherited"][hud])
            edit("shared-set",design=design,field=opacity,value=0)
            owners=[HEADING,text,LOGO]
            ui=pair("set",owners,value=0.46)
            self.assertTrue(all(ui["overrides"][k][opacity] == 0.46 for k in owners))
            before=(folder/"installation.json").read_bytes()
            with self.assertRaises(ValueError): pair("set",owners,value=1.02)
            self.assertEqual(before,(folder/"installation.json").read_bytes())
            pair("reset",owners,resetTarget="baseline")
            ui=pair("reset",owners[:2],resetTarget="shared")
            self.assertTrue(all(ui["sharedInherited"][k][opacity] == 0 for k in owners[:2]))
            edit("undo")
            edit("redo")
            state=open_record(folder,"draw-opacity")
            self.assertEqual(state["revision"],revision)
            self.assertEqual(state["originals"][HEADING][opacity],1)

    def test_shared_caption_foreground_and_selected_states(self):
        from authoring import HEADING, HUD_CAPTIONS
        colour = "text.color"
        selected = "state.selected.text.color"
        headingTint = [19, 147, 235, 123]
        owners = [MAIN + "/entry/0", MAIN + "/entry/1"]
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            revision = 0
            def edit(command, **args):
                nonlocal revision
                ui = apply(root, dict(identity="caption-colour", command=command, revision=revision, **args))
                revision = ui["revision"]
                return ui
            def pair(command, elements, field, **args):
                return edit(command, elements=elements, expectedRevision=revision, field=field, **args)

            design, = edit("shared-create", element=HEADING, value="Headings")["sharedDesigns"]
            created = open_record(folder, "caption-colour")
            stock = created["originals"][HEADING][colour]
            for field in (colour, "surface.opacity"):
                self.assertEqual(created["sharedDesigns"][design]["baseline"].get(field),
                                 created["originals"][HEADING][field])
            edit("shared-set", design=design, field=colour, value=headingTint)
            edit("shared-apply", design=design, element=HEADING)
            hud = next(iter(HUD_CAPTIONS["owners"]))
            ui = edit("shared-apply", design=design, element=hud)
            self.assertNotIn(colour, ui["sharedInherited"][hud])
            self.assertEqual(ui["sharedInherited"][HEADING][colour], headingTint)
            ui = pair("set", [HEADING, owners[0]], colour, value=[0,0,0,0])
            self.assertEqual(ui["appearanceOverrides"][HEADING][colour], [0,0,0,0])
            before = (folder / "installation.json").read_bytes()
            for keys, key, value in (([owners[0], HEADING], selected, [0,0,0,0]), (owners,colour,[0,0,0,256])):
                with self.assertRaises(ValueError):
                    pair("set", keys, key, value=value)
                self.assertEqual((folder / "installation.json").read_bytes(), before)
            ui = pair("reset", [HEADING, owners[0]], colour, resetTarget="baseline")
            self.assertEqual(ui["appearanceOverrides"][HEADING][colour], stock)
            ui = edit("reset", element=HEADING, field=colour, resetTarget="shared")
            self.assertEqual(ui["sharedInherited"][HEADING][colour], headingTint)
            for state in ("selected","focused","hovered","pressed","disabled"):
                key = "state."+state+".text.color"
                ui = pair("set", owners, key, value=[71,18,202,199])
                self.assertTrue(all(ui["appearanceOverrides"][owner][key] == [71,18,202,199] for owner in owners))
                pair("reset",owners,key)
            edit("undo")
            edit("redo")
            recovered = open_record(folder,"caption-colour")
            self.assertEqual(recovered["revision"], revision)
            self.assertEqual(recovered["sharedDesigns"][design]["fields"][colour], headingTint)

    def test_caption_selection_metrics_are_atomic_and_recover(self):
        from authoring import HEADING, LOGO
        first, second = MAIN + "/entry/0", MAIN + "/entry/1"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            identity = "caption-selection-metrics"
            revision = 0
            def edit(command, **fields):
                nonlocal revision
                ui = apply(root, dict(command=command, revision=revision, identity=identity, **fields))
                revision = ui["revision"]
                return ui
            def selected(command, owners, field, **fields):
                return edit(command, elements=owners, expectedRevision=revision, field=field, **fields)

            # Source row and heading use different horizontal scales.
            ui = selected("set", [first, HEADING], "text.scaleX", value=0.834)
            self.assertEqual([ui["overrides"][key]["text.scaleX"] for key in (first, HEADING)], [0.83, 0.83])
            ui = selected("set", [HEADING, first], "text.scaleY", value=1.5)
            self.assertEqual([ui["overrides"][key]["text.scaleY"] for key in (HEADING, first)], [1.5, 1.5])
            ui = selected("reset", [HEADING, first], "text.scaleY")
            self.assertTrue(all("text.scaleY" not in ui["overrides"][key] for key in (HEADING, first)))
            before = (folder / "installation.json").read_bytes()
            for owners, field, value in (([HEADING, LOGO], "text.scaleY", 1.5),
                                         ([first, LOGO], "text.size", 18), ([first, second], "text.scaleX", 0)):
                with self.assertRaises(ValueError):
                    selected("set", owners, field, value=value)
                self.assertEqual((folder / "installation.json").read_bytes(), before)

            design, = edit("shared-create", element=first, value="Row Type")["sharedDesigns"]
            for key in (first, second):
                edit("shared-apply", element=key, design=design)
            edit("shared-set", design=design, field="text.size", value=21)
            ui = selected("set", [first, second], "text.size", value=28.246)
            self.assertEqual([ui["overrides"][key]["text.size"] for key in (first,second)], [28.25]*2)
            selected("reset", [first,second], "text.size", resetTarget="baseline")
            restored = selected("reset", [first,second], "text.size", resetTarget="shared")
            self.assertTrue(all(restored["sharedInherited"][key]["text.size"] == 21 for key in (first,second)))
            edit("undo")
            self.assertEqual(edit("redo")["sharedInherited"], restored["sharedInherited"])
            state = open_record(folder, identity)
            self.assertEqual(state["revision"], revision)
            self.assertEqual(state["overrides"][first]["text.scaleX"], 0.83)

    def test_shared_image_constraints_and_size_limits(self):
        from authoring import LOGO
        backdrop = MAIN + "/backdrop/image"
        identity = "shared-layout-bounds"
        with tempfile.TemporaryDirectory() as tmp, patch("authoring.discover", return_value={"languages": []}):
            root = Path(tmp)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            revision = 0

            def edit(command, **fields):
                nonlocal revision
                ui = apply(root, dict(identity=identity, revision=revision, command=command, **fields))
                revision = ui["revision"]
                return ui

            def reject(message, command, **fields):
                journal = folder / "installation.json"
                before = journal.read_bytes()
                with self.assertRaisesRegex(ValueError, message):
                    edit(command, **fields)
                self.assertEqual(journal.read_bytes(), before)

            design, = edit("shared-create", element=LOGO, value="Resizable")["sharedDesigns"]
            def shared(field, value):
                return edit("shared-set", design=design, field=field, value=value)

            minimum, maximum = "layout.minWidth", "layout.maxWidth"
            for key in (minimum, maximum, "layout.constraintX", "layout.constraintY"):
                self.assertNotIn(key, open_record(folder, identity)["sharedDesigns"][design]["baseline"])
            shared(minimum, 0)
            shared(maximum, 123.456)
            reject("Min Width", "shared-set", design=design, field=minimum, value=124)
            reject("supported", "shared-set", design=design, field="layout.constraintY", value=5)
            shared("layout.constraintX", 2)
            shared("layout.constraintY", 1)
            edit("shared-apply", element=backdrop, design=design)
            edit("shared-apply", element=LOGO, design=design)
            placed, = edit("insert", parent=MAIN, preset="image", sharedDesign=design)["instances"]
            ui = edit("set", element=placed, field=WIDTH, value=120)
            for field in (minimum, maximum, "layout.constraintX", "layout.constraintY"):
                self.assertEqual(ui["sharedInherited"][backdrop][field], ui["sharedInherited"][placed][field])
            self.assertEqual(ui["originals"][backdrop][SIZING], CONTENT)
            reject("Fixed sizing", "set", element=backdrop, field=WIDTH, value=100)
            for field in (minimum, maximum, "layout.constraintX", "layout.constraintY"):
                self.assertIn(field, ui["sharedInherited"][placed])
            reject("size limits", "set", element=placed, field=WIDTH, value=124)
            reject("size limits", "resize", element=placed, box=dict(x=0, y=0, width=124, height=32))
            edit("set", element=placed, field=minimum, value=80)
            reject("Min Width", "shared-set", design=design, field=maximum, value=79)
            owners = [LOGO, placed]
            def selected(command, field, **fields):
                return edit(command, elements=owners, expectedRevision=revision, field=field, **fields)
            selected("set", "layout.constraintX", value=1)
            ui = selected("reset", minimum, resetTarget="baseline")
            self.assertTrue(all(minimum in ui["sharedBaseline"][key] for key in owners))
            shared(minimum, 20)
            ui = selected("reset", minimum, resetTarget="shared")
            self.assertTrue(all(ui["sharedInherited"][key][minimum] == 20 for key in owners))
            self.assertEqual(edit("undo")["sharedBaseline"], {backdrop: [], **{key: [minimum] for key in owners}})
            self.assertEqual(edit("redo")["sharedInherited"], ui["sharedInherited"])
            shared(minimum, 0)
            copy = edit("duplicate", element=placed)
            duplicate = copy["history"][-1]["element"]
            self.assertIn(minimum, copy["instances"][duplicate]["explicitSizeLimits"])
            self.assertEqual(copy["originals"][duplicate][maximum], 123.46)
            edit("shared-reset", design=design, field=maximum)
            edit("set", element=placed, field=WIDTH, value=180)
            verify_record(open_record(folder, identity), identity)

    def test_image_surface_definitions_and_selected_overrides(self):
        from authoring import CURSOR_SPRITE, LOGO
        backdrop = MAIN + "/backdrop/image"
        identity = "image-surfaces"
        with tempfile.TemporaryDirectory() as tmp, patch("authoring.discover", return_value={"languages": []}):
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            journal = folder / "installation.json"
            revision = 0

            def edit(command, **fields):
                nonlocal revision
                result = apply(root, dict(identity=identity, revision=revision, command=command, **fields))
                self.assertEqual(result["revision"], revision + 1)
                revision = result["revision"]
                return result

            def reject(message, command, **fields):
                before = journal.read_bytes()
                with self.assertRaisesRegex(ValueError, message):
                    edit(command, **fields)
                self.assertEqual(journal.read_bytes(), before)

            design, = edit("shared-create", element=LOGO, value="Surface")["sharedDesigns"]

            def shared(field, value):
                return edit("shared-set", design=design, field=field, value=value)

            def select(command, field, **options):
                return edit(command, elements=[LOGO, backdrop, placed], expectedRevision=revision, field=field, **options)

            reject("visible fill", "shared-set", design=design, field="surface.color", value=[0, 0, 0, 0])
            reject("Background Image", "shared-set", design=design, field="surface.fill", value=2)
            reject("border", "shared-set", design=design, field="surface.strokePosition", value=1)
            reject("Rounded", "shared-set", design=design, field="surface.radius", value=8)
            shared("surface.fill", 1)
            shared("surface.color", [32, 80, 125, 0])
            shared("surface.border", 1)
            shared("surface.borderColor", [255, 0, 48, 255])
            shared("surface.borderStyle", 2)
            shared("surface.strokePosition", 1)
            shared("surface.borderWidth", 4.257)
            shared("surface.corner", 1)
            shared("surface.radius", 12.125)
            with patch("authoring.verify_dictionary", side_effect=ValueError("Dictionary changed")):
                reject("Dictionary changed", "shared-set", design=design, field="surface.backImage", value="FRONTEN1/background")
            with patch("authoring.verify_dictionary") as guard:
                shared("surface.backImage", "FRONTEN1/background")
                guard.assert_called_once()
            shared("surface.fill", 2)
            edit("shared-apply", element=LOGO, design=design)
            edit("shared-apply", element=backdrop, design=design)
            placed, = edit("insert", parent=MAIN, preset="image", sharedDesign=design)["instances"]
            rejected_radius = dict(design=design, field="surface.radius", value=512)
            reject("shorter side", "shared-set", **rejected_radius)
            reject("shorter side", "set", element=placed, field=HEIGHT, value=10)
            reject("Flat or Filled", "set", elements=[placed, ROW_IDS[0]], expectedRevision=revision,
                   field="surface.border", value=1)
            selected = select("set", "surface.borderWidth", value=0)
            self.assertEqual(selected["history"][-1]["owners"], [LOGO, backdrop, placed])
            for owner in [LOGO, backdrop, placed]:
                self.assertEqual(selected["overrides"][owner]["surface.borderWidth"], 0)
            restored = select("reset", "surface.borderWidth", resetTarget="shared")
            self.assertEqual(restored["sharedInherited"][LOGO]["surface.borderWidth"], 4.26)
            select("reset", "surface.borderWidth", resetTarget="baseline")
            select("set", "surface.color", value=[3, 2, 1, 255])
            shared("surface.fill", 0)
            reject("visible fill", "set", elements=[placed, LOGO], expectedRevision=revision,
                   field="surface.color", value=[1, 1, 1, 255])
            shared("surface.fill", 1)
            select("reset", "surface.color", resetTarget="shared")
            ready = edit("set", elements=[LOGO, CURSOR_SPRITE], expectedRevision=revision, field="surface.corner", value=1)
            self.assertEqual(ready["overrides"][CURSOR_SPRITE]["surface.corner"], 1)
            self.assertIn(dict(owner=placed, field="surface.backImage", scope="Inherited"), ready["imageUses"]["FRONTEN1/background"])
            undone = edit("undo")
            self.assertNotIn("surface.corner", undone["overrides"].get(CURSOR_SPRITE, {}))
            self.assertEqual(edit("redo")["overrides"], ready["overrides"])
            verify_record(open_record(folder, identity), identity)

    def test_imported_crop_uses_the_resolved_raster_dimensions(self):
        import struct
        import zlib
        from imported_images import PNG

        def chunk(kind, body):
            return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))

        identity = "large-crop"
        with tempfile.TemporaryDirectory() as tmp, patch("authoring.discover", return_value={"languages": []}):
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            png = root / "wide.png"
            png.write_bytes(PNG + chunk(b"IHDR", struct.pack(">2I5B", 1024, 4, 8, 2, 0, 0, 0)) +
                            chunk(b"IDAT", zlib.compress((b'\0' + bytes(range(256)) * 12) * 4)) + chunk(b"IEND", b""))
            revision = 0
            def edit(command, **fields):
                nonlocal revision
                ui = apply(root, dict(identity=identity, revision=revision, command=command, **fields))
                revision = ui["revision"]
                return ui

            asset, = edit("image-import", selected=str(png))["imageAssets"]
            logo = MAIN + "/image/vc_logo"
            design, = edit("shared-create", element=logo, value="Wide artwork")["sharedDesigns"]
            edit("shared-set", design=design, field="image.source", value=asset)
            edit("shared-set", design=design, field="image.mask", value=None)
            edit("shared-apply", element=logo, design=design)
            created, = edit("insert", parent=MAIN, preset="image", sharedDesign=design)["instances"]
            for owner in (logo, created):
                ui = edit("set", element=owner, field="image.cropWidth", value=768)
                self.assertEqual(ui["overrides"][owner]["image.cropWidth"], 768)
                edit("set", element=owner, field="image.cropWidth", value=200)
                edit("set", element=owner, field="image.cropX", value=824)
                before = (folder / "installation.json").read_bytes()
                with self.assertRaisesRegex(ValueError, "source width"):
                    edit("set", element=owner, field="image.cropX", value=825)
                self.assertEqual((folder / "installation.json").read_bytes(), before)
            owners = [logo, created]
            def selected(command, field, **fields):
                return edit(command, field=field, elements=owners, expectedRevision=revision, **fields)

            selected("set", "image.cropX", value=0)
            edit("shared-set", design=design, field="image.cropWidth", value=700)
            edit("shared-set", design=design, field="image.cropX", value=300)
            selected("reset", "image.cropWidth", resetTarget="shared")
            ui = selected("reset", "image.cropX", resetTarget="shared")
            self.assertTrue(all(ui["sharedInherited"][owner]["image.cropX"] == 300 for owner in owners))
            before = (folder / "installation.json").read_bytes()
            for field, value in [("image.cropWidth", 725), ("image.cropHeight", 5), ("image.cropY", 1)]:
                with self.assertRaisesRegex(ValueError, "source width|source height"):
                    selected("set", field, value=value)
                self.assertEqual((folder / "installation.json").read_bytes(), before)
            with self.assertRaisesRegex(ValueError, "whole number"):
                selected("set", "image.cropHeight", value=3.5)
            selected("set", "image.cropWidth", value=724)
            selected("set", "image.cropHeight", value=3)
            selected("set", "image.cropY", value=1)
            with self.assertRaisesRegex(ValueError, "source width"):
                selected("reset", "image.cropWidth", resetTarget="baseline")
            selected("reset", "image.cropX", resetTarget="baseline")
            restored = selected("reset", "image.cropWidth", resetTarget="baseline")
            self.assertEqual(restored["overrides"][logo]["image.cropWidth"], 256)
            self.assertIn("image.cropWidth", restored["sharedBaseline"][created])
            self.assertEqual(edit("undo")["overrides"][logo]["image.cropWidth"], 724)
            self.assertEqual(edit("redo")["sharedBaseline"][created], restored["sharedBaseline"][created])
            before = (folder / "installation.json").read_bytes()
            assets = {p.name for p in (folder/"assets").iterdir()}
            png.write_bytes(PNG + chunk(b"IHDR", struct.pack(">2I5B", 512, 4, 8, 2, 0, 0, 0)) +
                            chunk(b"IDAT", zlib.compress((b'\0' + bytes(range(256)) * 6) * 4)) + chunk(b"IEND", b""))
            with self.assertRaisesRegex(ValueError, "source width"):
                edit("image-replace", asset=asset, selected=str(png))
            self.assertEqual((folder/"installation.json").read_bytes(), before)
            self.assertEqual({p.name for p in (folder/"assets").iterdir()}, assets)
            self.assertEqual(open_record(folder, identity)["revision"], revision)

    def test_windows_sharing_error_retries_only_the_atomic_journal_replace(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp).resolve()
            folder=root/".vice-city-studio"
            folder.mkdir()
            journal=folder/"installation.json"
            with transaction(folder):
                open_record(folder,"sharing-fixture")
            original=journal.read_bytes()
            real_replace=os.replace
            attempts=[]

            def temporarily_blocked(source, target):
                if target == journal:
                    attempts.append(Path(source).read_bytes())
                    if len(attempts)==1:
                        error=PermissionError("Destination temporarily open")
                        error.winerror=5
                        raise error
                return real_replace(source,target)

            change=dict(identity="sharing-fixture",revision=0,command="set",element=ROW_IDS[0],
                        field="layout.y",value=280)
            with patch("storage.os.replace", side_effect=temporarily_blocked):
                state=apply(root,change)
            self.assertEqual(state["revision"],1)
            self.assertEqual(state["runtimeRevision"],1)
            self.assertEqual(len(state["history"]),1)
            self.assertEqual(len(attempts),2)
            self.assertEqual(attempts[0],attempts[1])
            self.assertEqual(journal.read_bytes(),attempts[1])
            self.assertEqual((folder/"installation.previous.json").read_bytes(),original)

    def test_editor_scope_and_parent_lock(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp).resolve()
            folder=root/".vice-city-studio"
            folder.mkdir()
            def command(revision,kind,element,**fields):
                return apply(root,dict(identity="scope-fixture",revision=revision,command=kind,element=element,**fields))
            main="MENUPAGE_START_MENU"
            parent=main+"/backdrop"
            child=parent+"/frame/top"
            row=main+"/entry/0"
            command(0,"set",row,field="layout.y",value=280)
            command(1,"rename",child,value="  Cadre Δ ")
            command(2,"lock",parent,value=True)
            before=(folder/"installation.json").read_bytes()
            for operation,value in [("lock",True),("rename","change")]:
                with self.assertRaisesRegex(ValueError,"Unlock"):
                    command(3,operation,child,value=value)
            self.assertEqual((folder/"installation.json").read_bytes(),before)
            state=command(3,"undo",parent)
            self.assertEqual(state["runtimeRevision"],1)
            self.assertEqual(state["editor"],{child:{"core.name":"  Cadre Δ "}})
            command(4,"undo",child)
            self.assertEqual(command(5,"undo",row)["runtimeRevision"],6)
            self.assertEqual(command(6,"redo",row)["overrides"],{row:{"layout.y":280}})
            state=command(7,"redo",child)
            self.assertEqual(state["runtimeRevision"],7)
            self.assertEqual(state["editor"],{child:{"core.name":"  Cadre Δ "}})

    def test_recovery_and_conflicts(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp).resolve()
            folder=root/".vice-city-studio"
            folder.mkdir()
            with transaction(folder):
                baseline=open_record(folder,"fixture-base")
            self.assertEqual(baseline["revision"],0)
            change=dict(identity="fixture-base",revision=0,command="set",element="MENUPAGE_START_MENU/entry/0",
                        field="layout.y",value=280)
            self.assertEqual(apply(root,change)["revision"],1)
            with self.assertRaisesRegex(ValueError,"newer revision"):
                apply(root,change)
            with self.assertRaisesRegex(ValueError,"between"):
                apply(root,dict(change,revision=1,field="text.scaleX",value=0))
            self.assertEqual(apply(root,dict(change,revision=1,command="undo"))["overrides"],{})
            file=folder/"installation.json"
            file.write_bytes(b'{"partial":')
            with transaction(folder):
                recovered=open_record(folder,"fixture-base")
            self.assertEqual(recovered["revision"],1)
            self.assertEqual(recovered["overrides"][change["element"]]["layout.y"],280)
            self.assertEqual(next(folder.glob("unreadable-*.json")).read_bytes(),b'{"partial":')
            before=file.read_bytes()
            with self.assertRaisesRegex(ValueError,"schema changed"):
                with transaction(folder):
                    open_record(folder,"other-base")
            self.assertEqual(file.read_bytes(),before)
            recovered["cursor"]=100
            file.write_text(json.dumps(recovered))
            with self.assertRaisesRegex(ValueError,"journal header"):
                apply(root,dict(change,revision=1))

    def test_placement_transactions_and_scoped_reset(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            path = folder / "installation.json"
            revision = 0
            def command(kind, element, field=None, **kwargs):
                nonlocal revision
                state = apply(root, dict(identity="placement", revision=revision, command=kind,
                                         element=element, field=field, **kwargs))
                revision = state["revision"]
                return state
            first, second, third = ROW_IDS
            def effective(state, element):
                return geometry(element, state["overrides"], state["originals"])

            state = command("set", first, Y, value=190)
            self.assertEqual(effective(state, second), (AUTOMATIC, 320, 219))
            self.assertEqual(effective(state, third), (AUTOMATIC, 320, 248))
            before = path.read_bytes()
            for element, field, value in [(first, PLACEMENT, 2), (second, Y, 10),
                                          (second, PLACEMENT, True), (second, PLACEMENT, 4)]:
                with self.assertRaises(ValueError):
                    command("set", element, field, value=value)
            self.assertEqual(path.read_bytes(), before)
            state = command("move", second, position={"x":320, "y":219})
            self.assertEqual(state["revision"], 1)
            self.assertEqual(path.read_bytes(), before)

            state = command("move", second, position={"x":0, "y":219})
            self.assertEqual(effective(state, second), (EXPLICIT, 0, 219))
            state = command("set", second, Y, value=0)
            self.assertEqual(effective(state, second), (EXPLICIT, 0, 0))
            state = command("set", second, "text.scaleX", value=1)
            state = command("reset", second, X)
            self.assertEqual(effective(state, second), (EXPLICIT, 320, 0))
            self.assertEqual(state["history"][-1]["fields"], [X])
            self.assertEqual(state["overrides"][second]["text.scaleX"], 1)
            self.assertEqual(state["overrides"][first], {Y:190})
            self.assertEqual(effective(command("undo", second), second), (EXPLICIT, 0, 0))
            self.assertEqual(effective(command("redo", second), second), (EXPLICIT, 320, 0))
            with patch.dict(SOURCE_LAYOUT, {"menu.lineHeight":60}):
                reopened = open_record(folder, "placement")
                self.assertEqual(effective(reopened, second), (EXPLICIT, 320, 0))
                state = command("reset", second, PLACEMENT)
                self.assertEqual(effective(state, second), (AUTOMATIC, 320, 219))
                self.assertEqual(state["history"][-1]["fields"], [PLACEMENT])
                self.assertEqual(state["overrides"][second][Y], 0)
                self.assertEqual(state["originals"][MAIN]["menu.lineHeight"], 29)
                state = command("set", second, PLACEMENT, value=EXPLICIT)
                self.assertEqual(effective(state, second), (EXPLICIT, 320, 0))
                state = command("reset", second, Y)
                self.assertEqual(effective(state, second), (EXPLICIT, 320, 199))
            state = command("reset", second)
            self.assertNotIn(second, state["overrides"])
            state = command("set", first, PLACEMENT, value=AUTOMATIC)
            self.assertEqual(effective(state, first), (AUTOMATIC, 320, 100))
            self.assertEqual(effective(state, second), (AUTOMATIC, 320, 129))
            state = command("move", second, position={"x":140.25, "y":28})
            self.assertEqual(effective(state, second), (EXPLICIT, 140.25, 28))
            self.assertEqual(effective(command("undo", second), second), (AUTOMATIC, 320, 129))

    def test_explicit_upgrade_preserves_coordinates_and_installation_record(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            first, second, _ = ROW_IDS
            path = folder / "installation.json"
            legacy = dict(schema=1, base="legacy", revision=2, overrides={second:{X:0}})
            path.write_text(json.dumps(legacy))
            before = path.read_bytes()
            backup = folder / "installation.previous.json"
            backup.write_bytes(before)
            manifest = dict(projectIdentity="current", sha256="legacy", entries=[])
            with self.assertRaisesRegex(ValueError, "Existing edits are preserved"):
                open_record(folder, "current")
            with self.assertRaisesRegex(ValueError, "Upgrade this saved project"):
                open_record(folder, "legacy")
            self.assertEqual(upgrade_records(folder, manifest, {"languages": []}, set()), 2)
            self.assertEqual(path.read_bytes(), before)
            self.assertEqual(upgrade_records(folder, manifest, {"languages": []}, set(), apply=True), 2)
            self.assertEqual(upgrade_records(folder, manifest, {"languages": []}, set(), apply=True), 0)
            self.assertEqual([p.read_bytes() for p in folder.glob("before-upgrade-*.json")], [before, before])
            self.assertEqual(backup.read_bytes(), path.read_bytes())
            state = open_record(folder, "current")
            self.assertEqual(geometry(second, state["overrides"], state["originals"]), (EXPLICIT, 0, 199))
            state = apply(root, dict(identity="current", revision=2, command="reset", element=second, field=X))
            self.assertEqual(state["overrides"], {second:{PLACEMENT:EXPLICIT}})
            self.assertEqual(state["revision"], 3)
            self.assertIn("originals", json.loads(path.read_text()))
            apply(root, dict(identity="current", revision=3, command="reset", element=second))
            apply(root, dict(identity="current", revision=4, command="set", element=first, field=Y, value=16384))
            before = path.read_bytes()
            with self.assertRaisesRegex(ValueError, "Calculated Y is 16413 px"):
                apply(root, dict(identity="current", revision=5, command="set", element=second,
                                 field=PLACEMENT, value=EXPLICIT))
            self.assertEqual(path.read_bytes(), before)

    def test_authored_numbers_are_rounded_before_persistence(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            path = folder / "installation.json"
            row = ROW_IDS[0]
            revision = 0
            def command(kind, field=None, **params):
                nonlocal revision
                state = apply(root, dict(identity="precision", revision=revision, command=kind,
                                         element=row, field=field, **params))
                revision = state["revision"]
                return state

            state = command("set", X, value=123.456)
            self.assertEqual(state["overrides"][row][X], 123.46)
            before = path.read_bytes()
            command("set", X, value=123.457)
            self.assertEqual(path.read_bytes(), before)
            state = command("move", position={"x":-1.005,"y":2.675})
            self.assertEqual(state["overrides"][row], {X:-1.01, Y:2.68})
            state = command("set", X, value=-0.0049)
            self.assertEqual(state["overrides"][row][X], 0)
            self.assertIsInstance(state["overrides"][row][X], int)
            self.assertEqual(command("undo")["overrides"][row][X], -1.01)
            self.assertEqual(command("redo")["overrides"][row][X], 0)
            state = command("set", PAD_TOP, value=8.025)
            self.assertEqual(state["overrides"][row][PAD_TOP], 8.03)
            state = command("set", "text.scaleX", value=0.825)
            self.assertEqual(state["overrides"][row]["text.scaleX"], 0.83)
            before = path.read_bytes()
            for field, raw in [(X,16384.0001), (PAD_LEFT,-0.001), ("text.scaleX",0.0099)]:
                with self.assertRaisesRegex(ValueError, "between"):
                    command("set", field, value=raw)
            with self.assertRaisesRegex(ValueError, "between"):
                command("move", position={"x":-16384.001,"y":2.68})
            self.assertEqual(path.read_bytes(), before)
            self.assertFalse(any(raw in path.read_text() for raw in ("123.456", "123.457", "-1.005", "2.675", "-0.0049", "8.025", "0.825")))
            saved = open_record(folder, "precision")
            self.assertEqual(saved["overrides"], state["overrides"])

    def test_precision_for_source_measurements_and_existing_axes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            path = folder / "installation.json"
            first, second, _ = ROW_IDS
            # Preserve full precision recorded on a row whose source mode is Explicit.
            event = dict(element=first, before={}, after={X:200.76543,Y:191.11567})
            path.write_text(json.dumps(dict(schema=1,base="legacy",revision=1,cursor=1,
                                            history=[event],overrides={first:event["after"]})))
            revision = 1
            def command(kind, element, field=None, **params):
                nonlocal revision
                state = apply(root, dict(identity="legacy", revision=revision, command=kind,
                                         element=element, field=field, **params))
                revision = state["revision"]
                return state
            state = command("move", first, position={"x":201.76543,"y":191.11567})
            self.assertEqual(state["overrides"][first], {X:201.77,Y:191.11567})
            self.assertEqual(json.loads(path.read_text())["history"][0], event)
            state = command("set", second, PLACEMENT, value=EXPLICIT)
            self.assertEqual(state["overrides"][second][Y], 220.12)
            self.assertEqual(state["overrides"][first][Y], 191.11567)
            state = command("undo", second)
            self.assertAlmostEqual(geometry(second, state["overrides"], state["originals"])[2], 220.11567)
            state = command("move", second, position={"x":210.555,"y":191.11567 + 29})
            self.assertEqual(state["overrides"][second], {X:210.56,Y:220.12,PLACEMENT:EXPLICIT})
            raw = dict(width=35.55555, height=17.09441, originalWidth=36.98765, originalHeight=15.12345)
            state = command("set", second, SIZING, value=FIXED, measurement=raw)
            self.assertEqual(state["overrides"][second][WIDTH], 35.56)
            self.assertEqual(state["overrides"][second][HEIGHT], 17.09)
            self.assertEqual(state["originals"][second][WIDTH], raw["originalWidth"])
            state = command("set", second, WIDTH, value=123.456)
            self.assertEqual(state["overrides"][second][WIDTH], 123.46)
            state = command("reset", second, WIDTH)
            self.assertNotIn(WIDTH, state["overrides"][second])
            self.assertEqual(state["originals"][second][WIDTH], 36.98765)
            state = command("set", second, HIT_AREA, value=INSET_HIT)
            state = command("set", second, INSET_TOP, value=-2.675)
            self.assertEqual(state["overrides"][second][INSET_TOP], -2.68)
            before = path.read_bytes()
            with self.assertRaisesRegex(ValueError, "positive Width"):
                command("set", second, WIDTH, value=0.004)
            self.assertEqual(path.read_bytes(), before)
            self.assertEqual(json.loads(path.read_text())["history"][0], event)
            self.assertEqual(open_record(folder, "legacy")["originals"][second][HEIGHT], 15.12345)

    def test_sizing_measurement_and_child_reset(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            path = folder / "installation.json"
            row = ROW_IDS[1]
            logo = MAIN + "/image/vc_logo"
            revision = 0
            def command(kind, element, field=None, **kwargs):
                nonlocal revision
                state = apply(root, dict(identity="sizes", revision=revision, command=kind,
                                         element=element, field=field, **kwargs))
                revision = state["revision"]
                return state

            # The source-backed text measure uses separate effective and stock
            # contexts, so changing font scale before changing Sizing is safe.
            command("set", row, "text.scaleX", value=1.2)
            before = path.read_bytes()
            for field, value in [(WIDTH, 10), (HEIGHT, 0), (SIZING, FIXED), (SIZING, -1)]:
                with self.assertRaises(ValueError):
                    command("set", row, field, value=value)
            self.assertEqual(path.read_bytes(), before)
            measurement = dict(width=92.5, height=18.25, originalWidth=46.25, originalHeight=18.25)
            state = command("set", row, SIZING, value=FIXED, measurement=measurement)
            self.assertEqual(state["overrides"][row][WIDTH], 92.5)
            self.assertEqual(state["originals"][row][WIDTH], 46.25)
            self.assertEqual(state["originals"][row][HEIGHT], 18.25)
            state = command("set", row, HEIGHT, value=0)
            self.assertEqual(state["overrides"][row][HEIGHT], 0)
            before = path.read_bytes()
            for field, value in [(WIDTH, -1), (HEIGHT, 16385), (WIDTH, True)]:
                with self.assertRaises(ValueError):
                    command("set", row, field, value=value)
            self.assertEqual(path.read_bytes(), before)
            state = command("reset", row, WIDTH)
            self.assertEqual(state["history"][-1]["fields"], [WIDTH])
            self.assertEqual(state["overrides"][row], {"text.scaleX":1.2, SIZING:FIXED, HEIGHT:0})
            self.assertEqual(command("undo", row)["overrides"][row][WIDTH], 92.5)
            command("redo", row)
            reopened = open_record(folder, "sizes")
            self.assertEqual(reopened["originals"][row][WIDTH], 46.25)
            self.assertNotIn(WIDTH, reopened["overrides"][row])
            state = command("reset", row, SIZING)
            self.assertEqual(state["history"][-1]["fields"], [SIZING])
            self.assertEqual(state["overrides"][row], {"text.scaleX":1.2, HEIGHT:0})
            state = command("set", row, SIZING, value=FIXED)
            self.assertEqual(state["overrides"][row][HEIGHT], 0)
            command("reset", row)
            # A previous full reset removes dormant Fixed dimensions, while
            # retaining the original snapshot if later measurements differ.
            changed = {**measurement, "width":68.5, "originalWidth":48}
            state = command("set", row, SIZING, value=FIXED, measurement=changed)
            self.assertEqual(state["overrides"][row][WIDTH], 68.5)
            self.assertEqual(state["originals"][row][WIDTH], 46.25)
            state = command("set", logo, WIDTH, value=202.5)
            self.assertEqual(state["originals"][logo][WIDTH], 130)
            command("set", logo, SIZING, value=CONTENT)
            state = command("reset", logo, SIZING)
            self.assertEqual(state["overrides"][logo], {WIDTH:202.5})
            state = command("reset", logo, WIDTH)
            self.assertNotIn(logo, state["overrides"])

    def test_hit_area_and_dependent_geometry_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            path = folder / "installation.json"
            revision = 0
            row = ROW_IDS[1]
            content = dict(width=100, height=20, originalWidth=100, originalHeight=20)
            def command(kind, field=None, element=row, **kwargs):
                nonlocal revision
                state = apply(root, dict(identity="hits", revision=revision, command=kind,
                                         element=element, field=field, **kwargs))
                revision = state["revision"]
                return state

            command("set", HIT_AREA, value=ELEMENT_BOUNDS, measurement=content)
            before = path.read_bytes()
            for field, value in [(INSET_LEFT, 1), (HIT_AREA, True), (HIT_AREA, 3)]:
                with self.assertRaises(ValueError):
                    command("set", field, value=value, measurement=content)
            with self.assertRaisesRegex(ValueError, "Assign an Action before editing the Hit Area"):
                command("set", HIT_AREA, element=MAIN+"/image/vc_logo", value=ELEMENT_BOUNDS)
            self.assertEqual(path.read_bytes(), before)
            command("set", HIT_AREA, value=INSET_HIT, measurement=content)
            command("set", INSET_RIGHT, value=-5.5, measurement=content)
            command("set", INSET_LEFT, value=101, measurement=content)
            command("set", INSET_TOP, value=12, measurement=content)
            command("set", INSET_BOTTOM, value=7, measurement=content)
            before = path.read_bytes()
            for kind, field, kwargs in [
                ("reset", INSET_RIGHT, {"measurement":content}),
                ("set", INSET_BOTTOM, {"value":8,"measurement":content}),
                ("set", "text.scaleX", {"value":0.3,"measurement":{**content, "width":50,"scale":0.3}}),
                ("set", INSET_TOP, {"value":2}),
            ]:
                with self.assertRaises(ValueError):
                    command(kind, field, **kwargs)
            self.assertEqual(path.read_bytes(), before)
            state = command("reset", INSET_LEFT, measurement=content)
            self.assertEqual(state["history"][-1]["fields"], [INSET_LEFT])
            self.assertEqual(state["overrides"][row][INSET_RIGHT], -5.5)
            self.assertEqual(command("undo")["overrides"][row][INSET_LEFT], 101)
            command("redo")
            with self.assertRaisesRegex(ValueError, "selected font scale"):
                command("set", "text.scaleX", value=0.7, measurement={**content, "scale":0.6})
            command("set", "text.scaleX", value=0.7, measurement={**content, "scale":0.7})
            command("set", SIZING, value=FIXED, measurement=content)
            before = path.read_bytes()
            for field, value in [(HEIGHT, 19), (WIDTH, 0), (INSET_LEFT, 105.5)]:
                with self.assertRaises(ValueError):
                    command("set", field, value=value)
            self.assertEqual(path.read_bytes(), before)
            command("set", INSET_TOP, value=1.25)
            command("set", HEIGHT, value=8.5)
            with self.assertRaisesRegex(ValueError,"positive hit height"):
                command("reset", SIZING, measurement={**content, "height":8})
            command("reset", HIT_AREA)
            state = command("set", HEIGHT, value=0)
            self.assertEqual(state["originals"][row][HIT_AREA], SOURCE_HIT)
            self.assertEqual(state["overrides"][row][INSET_TOP], 1.25)
            with self.assertRaisesRegex(ValueError,"positive Width"):
                command("set", HIT_AREA, value=ELEMENT_BOUNDS)
            self.assertEqual(open_record(folder, "hits")["overrides"], state["overrides"])

    def test_padding_source_fixed_and_scoped_reset(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            path = folder / "installation.json"
            row = ROW_IDS[0]
            glyphs = dict(width=60.5, height=12, originalWidth=30.25, originalHeight=12)
            revision = 0
            def command(kind, field=None, element=row, **kwargs):
                nonlocal revision
                state = apply(root, dict(identity="padding", revision=revision, command=kind,
                                         element=element, field=field, measurement=glyphs, **kwargs))
                revision = state["revision"]
                return state
            command("set", "text.scaleX", value=1.2)
            for field, value in zip(PADDING, (8, 5, 12.5, 9)):
                state = command("set", field, value=value)
                self.assertEqual(state["originals"][row][field], 0)
            before = path.read_bytes()
            with self.assertRaises(ValueError):
                command("set", PAD_LEFT, element=MAIN+"/image/vc_logo", value=20)
            for invalid in (-1, 16385, True):
                with self.assertRaises(ValueError):
                    command("set", PAD_TOP, value=invalid)
            self.assertEqual(path.read_bytes(), before)
            state = command("set", SIZING, value=FIXED)
            self.assertEqual((state["overrides"][row][WIDTH], state["overrides"][row][HEIGHT]), (81, 26))
            self.assertEqual((state["originals"][row][WIDTH], state["originals"][row][HEIGHT]), (30.25, 12))
            state = command("reset", PAD_RIGHT)
            self.assertEqual(state["history"][-1]["fields"], [PAD_RIGHT])
            self.assertEqual(state["overrides"][row][WIDTH], 81)
            self.assertEqual(state["overrides"][row][PAD_LEFT], 8)
            self.assertEqual(command("undo")["overrides"][row][PAD_RIGHT], 12.5)
            state = command("redo")
            self.assertEqual(open_record(folder, "padding")["overrides"], state["overrides"])
            # In Content the visual rectangle expands with padding, and an
            # inset may consume some of that new space. A child reset that
            # would empty the interactive rectangle must be rejected atomically.
            command("reset", SIZING)
            command("set", HIT_AREA, value=INSET_HIT)
            command("set", INSET_LEFT, value=65)
            before = path.read_bytes()
            with self.assertRaisesRegex(ValueError, "positive hit width"):
                command("reset", PAD_LEFT)
            self.assertEqual(path.read_bytes(), before)
            command("reset", HIT_AREA)
            command("reset", PAD_LEFT)
            command("reset", PAD_TOP)
            state = command("set", PAD_BOTTOM, value=16384)
            self.assertEqual(state["overrides"][row][PAD_BOTTOM], 16384)
            self.assertNotIn(ROW_IDS[1], state["overrides"])
            # A saved pre-Padding baseline is extended on its next accepted
            # write. Browsing/reopening alone preserves the journal bytes.
            old = json.loads(path.read_text())
            for element in ROW_IDS:
                for field in PADDING:
                    old["originals"][element].pop(field)
            path.write_text(json.dumps(old))
            old_bytes = path.read_bytes()
            self.assertEqual(open_record(folder,"padding")["originals"][row][PAD_TOP], 0)
            self.assertEqual(path.read_bytes(), old_bytes)


if __name__=="__main__":
    unittest.main()
