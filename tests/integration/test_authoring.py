"""Exercise disk revision conflicts and interrupted authoring records in a disposable fixture."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"src/services"))
from authoring import (AUTOMATIC, AUTOMATIC_Y, CONTENT, ELEMENT_BOUNDS, EXPLICIT, FIXED,
                       FRAME_AXES, FRAME_OWNERS, FRAME_UVS, HIGHLIGHT_OWNER,
                       HEIGHT, HIT_AREA, INSET_BOTTOM, INSET_HIT, INSET_LEFT, INSET_RIGHT,
                       INSET_TOP, MAIN, PAD_BOTTOM, PAD_LEFT, PAD_RIGHT, PAD_TOP, PADDING,
                       PLACEMENT, ROW_IDS, SIZING, SOURCE_HIT, SOURCE_LAYOUT, WIDTH, X, Y,
                       apply, geometry, open_record, source_originals, transaction, verify_record)
from upgrade_saved_project import upgrade_records
from gxt import authored_main


class AuthoringTransactions(unittest.TestCase):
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

            group = edit("insert", parent=MAIN, preset="group")["history"][-1]["element"]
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
            with self.assertRaisesRegex(ValueError, "unavailable"):
                batch("set", field, value=50)
            self.assertEqual(open_record(folder, identity), previous)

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

            group = edit("insert", parent=MAIN, preset="group")["history"][-1]["element"]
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
            with self.assertRaisesRegex(ValueError, "without that transform"):
                batch("set", "transform.flipY", value=1)
            self.assertEqual(open_record(folder, identity)["revision"], reset["revision"])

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

            group = edit("insert", parent=MAIN, preset="group")["history"][-1]["element"]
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
            for field, value in ((PAD_LEFT, 1), (HIT_AREA, ELEMENT_BOUNDS)):
                with self.assertRaisesRegex(ValueError, "unavailable"):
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

            group = edit("insert", parent=MAIN, preset="group")["history"][-1]["element"]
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

            group = edit("insert", parent=MAIN, preset="group")["history"][-1]["element"]
            inner = edit("insert", parent=group, preset="group")["history"][-1]["element"]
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
            boxes = {owner:dict(x=10, y=20, width=120, height=140) for owner in (image, other)}
            snapshot = (folder / "installation.json").read_bytes()
            with self.assertRaises(ValueError):
                transform("resize-selection", [group, other], {**boxes, other:{**boxes[other], "width":-1}})
            self.assertEqual((folder / "installation.json").read_bytes(), snapshot)
            transform("resize-selection", [group, image, other], boxes)
            resized = open_record(folder, identity)
            self.assertEqual(resized["overrides"][image][WIDTH], 120)
            self.assertEqual(resized["overrides"][other][HEIGHT], 140)
            self.assertEqual(resized["overrides"][group], rotated["overrides"][group])
            edit("undo")
            self.assertEqual(open_record(folder, identity)["overrides"], rotated["overrides"])
            edit("undo")
            self.assertEqual(open_record(folder, identity)["overrides"], original["overrides"])
            edit("redo")
            edit("redo")
            self.assertEqual(open_record(folder, identity)["overrides"], resized["overrides"])

    def test_nested_group_move_preserves_world_and_atomic_layout_history(self):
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

            first = insert(MAIN, "group")
            inner = insert(first, "group")
            destination = insert(MAIN, "group")
            image = insert(MAIN, "image")
            edit("set", element=first, field=X, value=123.456)
            edit("set", element=inner, field="transform.rotation", value=34.567)
            edit("set", element=destination, field="transform.flipX", value=1)
            baseline = open_record(folder, identity)
            view = move([image], inner)["hierarchy"]
            matrix = visual.multiply(view["groupWorld"][inner], view["frames"][image])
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
            before = view["groupWorld"][inner]
            # Selecting a descendant along with its ancestor moves the subtree once.
            updated = move([inner, first, image], destination)["hierarchy"]
            self.assertEqual(updated["parents"][inner], first)
            self.assertEqual(updated["parents"][image], inner)
            for value, expected in zip(updated["groupWorld"][inner], before):
                self.assertAlmostEqual(value, expected)
            edit("lock", element=image, value=True)
            with self.assertRaisesRegex(ValueError, "Unlock"):
                move([first], MAIN)
            edit("lock", element=image, value=False)
            reset = edit("reset", element=image, field="core.parent")
            self.assertEqual(reset["hierarchy"]["parents"][image], MAIN)
            reopened = open_record(folder, identity)
            self.assertEqual(hierarchy_projection(reopened), reset["hierarchy"])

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

            with self.assertRaisesRegex(ValueError, "text-only Button"):
                edit("set", field="button.art", value="FRONTEN1/mouse")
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
            self.assertNotIn("button.art", linked["sharedInherited"][ROW_IDS[0]])
            self.assertEqual(linked["overrides"][ROW_IDS[0]]["button.treatment"], 2)
            shared = edit("reset", field="button.treatment", resetTarget="shared")
            self.assertEqual(shared["sharedInherited"][ROW_IDS[0]]["button.treatment"], 1)
            original = edit("reset", field="button.treatment", resetTarget="baseline")
            self.assertEqual(original["overrides"][ROW_IDS[0]]["button.treatment"], 0)
            artwork = edit("shared-apply", button, design=design)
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
            revision = 0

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
            before = (folder / "installation.json").read_bytes()
            for owners, field, value in (([HEADING, first], "text.scaleY", 1.5),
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

    def test_shared_image_anchors_and_size_limits(self):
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
            for key in (minimum, maximum, "layout.anchorX", "layout.anchorY"):
                self.assertNotIn(key, open_record(folder, identity)["sharedDesigns"][design]["baseline"])
            shared(minimum, 0)
            shared(maximum, 123.456)
            reject("Min Width", "shared-set", design=design, field=minimum, value=124)
            reject("Reset", "shared-set", design=design, field="layout.anchorY", value=3)
            shared("layout.anchorX", 2)
            shared("layout.anchorY", 1)
            edit("shared-apply", element=backdrop, design=design)
            edit("shared-apply", element=LOGO, design=design)
            placed, = edit("insert", parent=MAIN, preset="image", sharedDesign=design)["instances"]
            ui = edit("set", element=placed, field=WIDTH, value=120)
            for field in (minimum, maximum, "layout.anchorX", "layout.anchorY"):
                self.assertNotIn(field, ui["sharedInherited"][backdrop])
                self.assertIn(field, ui["sharedInherited"][placed])
            reject("size limits", "set", element=placed, field=WIDTH, value=124)
            reject("size limits", "resize", element=placed, box=dict(x=0, y=0, width=124, height=32))
            edit("set", element=placed, field=minimum, value=80)
            reject("Min Width", "shared-set", design=design, field=maximum, value=79)
            owners = [LOGO, placed]
            def selected(command, field, **fields):
                return edit(command, elements=owners, expectedRevision=revision, field=field, **fields)
            selected("set", "layout.anchorX", value=1)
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
            reject("compatible surface", "set", elements=[placed, ROW_IDS[0]], expectedRevision=revision,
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
            for element, field, value in [(first, PLACEMENT, AUTOMATIC_Y), (second, Y, 10),
                                          (second, PLACEMENT, True), (second, PLACEMENT, 4)]:
                with self.assertRaises(ValueError):
                    command("set", element, field, value=value)
            self.assertEqual(path.read_bytes(), before)
            state = command("move", second, position={"x":320, "y":219})
            self.assertEqual(state["revision"], 1)
            self.assertEqual(path.read_bytes(), before)

            state = command("set", second, PLACEMENT, value=AUTOMATIC_Y)
            self.assertEqual(effective(state, second), (AUTOMATIC_Y, 320, 219))
            state = command("move", second, position={"x":0, "y":219})
            self.assertEqual(effective(state, second), (AUTOMATIC_Y, 0, 219))
            state = command("set", second, PLACEMENT, value=EXPLICIT)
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
            with self.assertRaisesRegex(ValueError, "no row Hit Area"):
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
