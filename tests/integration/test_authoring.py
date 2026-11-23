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
                       apply, geometry, open_record, source_originals, transaction)
from upgrade_saved_project import upgrade_records


class AuthoringTransactions(unittest.TestCase):
    def test_polygon_baselines_keep_frame_coordinates_on_their_own_owner(self):
        originals = source_originals()
        for owner, points in FRAME_OWNERS.items():
            with self.subTest(owner=owner):
                self.assertEqual([originals[owner][field] for field in FRAME_AXES],
                                 [coordinate for point in points for coordinate in point])
                self.assertTrue(set(FRAME_UVS) <= originals[owner].keys())
        self.assertFalse(set(FRAME_AXES) & originals[HIGHLIGHT_OWNER].keys())
        self.assertTrue(set(FRAME_UVS) <= originals[HIGHLIGHT_OWNER].keys())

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
