"""Exercise the authored text encoding independently of the editor journal."""
import hashlib
import json
import os
import struct
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "src/services"))
from authoring import HEADING, LOGO, MAIN, ROW_IDS, TEXT_CAPTION, apply, open_record, source_originals
from connect import directory_identity, initialize, refresh_dictionaries
from gxt import authored_main, discover, main_strings
from storage import save, windows_io_path
from upgrade_saved_project import upgrade_records


class AuthoredDictionary(unittest.TestCase):
    def test_scoped_caption_mode_reset_and_live_shared_fallback(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            studio, text = root/".vice-city-studio", root/"TEXT"
            studio.mkdir()
            text.mkdir()
            stock = {"FEM_MM":"Main Menu","FEP_STG":"Start Game"}
            for language in ("american","french","german"):
                (text/(language+".gxt")).write_bytes(authored_main(stock))
            self.enterContext(patch("authoring.verified_english",return_value=(None,stock)))
            revision = 0
            def edit(command,**fields):
                nonlocal revision
                result = apply(root,dict(command=command,identity="mode-reset",revision=revision,**fields))
                revision = result["revision"]
                return result

            def modes(result,owner=HEADING):
                return result["captionModeResets"].get(owner,{})

            def published(result,owner=HEADING):
                key = result["localizedCaptions"][owner]["key"]
                return main_strings((studio/"assets/TEXT/french.gxt").read_bytes(),western=False)[1][key]

            create = edit("insert",parent=MAIN,preset="text")["history"][-1]["element"]
            edit("language",value="french")
            for owner in (HEADING,create):
                changed=edit("set",element=owner,field="text.mode",value="formatted")
                baseline = "gxt" if owner == HEADING else "literal"
                self.assertEqual(modes(changed,owner),{"baseline":baseline})
                restored=edit("reset",element=owner,field="text.mode")
                self.assertNotIn("french",restored["captionOverrides"].get(owner,{}).get("text.languageModes",{}))
                self.assertEqual(modes(restored,owner),{})
            edit("language",value="american")
            design=edit("shared-create",element=HEADING,value="Reusable heading")["history"][-1]["element"]
            edit("shared-apply",element=HEADING,design=design)
            edit("shared-set",design=design,field="text.mode",value="literal")
            edit("set",element=HEADING,field="text.mode",value="formatted")
            edit("language",value="french")
            edit("set",element=HEADING,field="text.mode",value="literal")
            edit("set",element=HEADING,field="text.literal",value="Sans format")
            edit("set",element=HEADING,field="text.mode",value="formatted")
            changed=edit("set",element=HEADING,field="text.formatted",value="~g~Format~s~")
            self.assertEqual(modes(changed),{"baseline":"gxt","shared":"literal"})
            restored=edit("reset",element=HEADING,field="text.mode",resetTarget="baseline")
            self.assertEqual(modes(restored),{"shared":"literal"})
            resumed=edit("reset",element=HEADING,field="text.mode",resetTarget="shared")
            self.assertEqual(modes(resumed),{"baseline":"gxt"})
            self.assertNotIn("text.mode",resumed["captionLocalFields"][HEADING])
            self.assertTrue(resumed["captionIndependent"][HEADING]["inheritsLanguageMode"])
            self.assertEqual(resumed["captionOverrides"][HEADING]["text.languageModes"]["french"],"literal")
            self.assertEqual(published(resumed),"Sans format")
            before_reopen=open_record(studio,"mode-reset")["overrides"][HEADING]
            self.assertNotIn("french",before_reopen.get("text.languageModes",{}))
            self.assertEqual(modes(edit("undo")),{"shared":"literal"})
            self.assertEqual(modes(edit("redo")),{"baseline":"gxt"})
            self.assertEqual(open_record(studio,"mode-reset")["overrides"][HEADING],before_reopen)
            en=edit("language",value="american")
            self.assertEqual(en["captionOverrides"][HEADING]["text.mode"],"formatted")
            de=edit("language",value="german")["captionOverrides"][HEADING]
            self.assertEqual(de.get("text.languageModes",{}).get("german",de["text.mode"]),"formatted")
            edit("language",value="american")
            edit("shared-set",design=design,field="text.mode",value="formatted")
            updated=edit("language",value="french")
            self.assertEqual(updated["captionOverrides"][HEADING]["text.languageModes"]["french"],"formatted")
            self.assertEqual(published(updated),"~g~Format~s~")
            edit("shared-set",design=design,field="text.mode",value="literal")
            copy=edit("duplicate",element=HEADING)["history"][-1]["element"]
            detached=edit("shared-detach",element=HEADING)
            for owner in (HEADING,copy):
                self.assertEqual(detached["captionOverrides"][owner]["text.languageModes"]["french"],"literal")
                self.assertEqual(published(detached,owner),"Sans format")
                self.assertNotIn("text.sharedModeLanguages",open_record(studio,"mode-reset")["overrides"][owner])
            edited_copy=edit("set",element=copy,field="text.mode",value="gxt")
            self.assertEqual(modes(edited_copy,copy)["baseline"],"literal")
            restored_copy=edit("reset",element=copy,field="text.mode",resetTarget="baseline")
            self.assertEqual(restored_copy["captionOverrides"][copy]["text.languageModes"]["french"],"literal")

    def test_caption_mode_commits_require_the_captured_language_in_each_scope(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            studio, text = root / ".vice-city-studio", root / "TEXT"
            studio.mkdir()
            text.mkdir()
            stock = {"FEM_MM": "Main Menu", "FEP_STG": "Start Game", "FEP_OPT": "Options"}
            for name in ("american.gxt", "FrEnCh.GxT"):
                (text / name).write_bytes(authored_main(stock))
            revision = 0

            def edit(command, **fields):
                nonlocal revision
                if command in ("set", "reset", "shared-apply"):
                    fields["measurement"] = dict(width=96, height=24, originalWidth=96, originalHeight=24)
                result = apply(root, dict(command=command, identity="mode", revision=revision, **fields))
                revision = result["revision"]
                return result

            def snapshot():
                owned = studio / "assets/TEXT"
                return ((studio / "installation.json").read_bytes(),
                        {p.name: p.read_bytes() for p in owned.glob("*.gxt")})

            def reject_mode(target, prefix="", language="american"):
                before = snapshot()
                for command, options in (("set", {"value": "formatted"}), ("reset", {})):
                    with self.subTest(target=target, command=prefix+command), self.assertRaisesRegex(ValueError, "available Language"):
                        edit(prefix+command, **target, field="text.mode", language=language, **options)
                    self.assertEqual(snapshot(), before)

            with patch("authoring.verified_english", return_value=(None, stock)):
                owners = [HEADING, *ROW_IDS]
                for preset in ("text", "button", "menu-text-button"):
                    owners.append(edit("insert", parent=MAIN, preset=preset)["history"][-1]["element"])
                edit("set", element=HEADING, field="text.mode", value="literal", language="american")
                en = edit("set", element=HEADING, field="text.literal", value="English heading", language="american")
                heading_key = en["localizedCaptions"][HEADING]["key"]
                english = snapshot()[1]["american.gxt"]
                self.assertEqual(main_strings(english, western=False)[1][heading_key], "English heading")
                edit("language", value="FrEnCh")
                for captured in (None, False, 1, [], {}):
                    reject_mode({"element": HEADING}, language=captured)
                edit("set", element=HEADING, field="text.mode", value="formatted")
                edit("reset", element=HEADING, field="text.mode")
                for owner in owners:
                    reject_mode({"element": owner})
                    edit("set", element=owner, field="text.mode", value="formatted", language="french")
                    edit("set", element=owner, field="text.formatted", value="~g~Français~s~", language="french")
                self.assertEqual(snapshot()[1]["american.gxt"], english)
                french = main_strings(snapshot()[1]["FrEnCh.GxT"], western=False)[1]
                self.assertEqual(len(french), len(owners))
                self.assertEqual(set(french.values()), {"~g~Français~s~"})
                fr_mode = open_record(studio, "mode")["overrides"][HEADING]
                edit("reset", element=HEADING, field="text.mode", language="FrEnCh")
                after_reset = open_record(studio, "mode")["overrides"][HEADING]
                self.assertNotEqual(fr_mode, after_reset)
                edit("undo")
                self.assertEqual(open_record(studio, "mode")["overrides"][HEADING], fr_mode)
                edit("redo")
                self.assertEqual(open_record(studio, "mode")["overrides"][HEADING], after_reset)
                for source, peer in ((HEADING, owners[-3]), (ROW_IDS[0], owners[-2]), (owners[-2], owners[-1])):
                    design = edit("shared-create", element=source, value="Mode "+source.split("/")[-1])["history"][-1]["element"]
                    edit("shared-apply", element=peer, design=design)
                    reject_mode({"design": design}, "shared-")
                    reject_mode({"element": peer})
                    for captured in (None, 7):
                        reject_mode({"design": design}, "shared-", captured)
                        reject_mode({"element": peer}, language=captured)
                    before = snapshot()
                    for captured in ("american", None, 7):
                        with self.assertRaisesRegex(ValueError, "available Language"):
                            edit("reset", element=peer, field="text.mode", resetTarget="shared", language=captured)
                        self.assertEqual(snapshot(), before)
                (text / "FrEnCh.GxT").rename(text / "absent.bin")
                reject_mode({"element": HEADING}, language="FrEnCh")

    @unittest.skipUnless(os.name == "nt", "Windows recovery path lengths")
    def test_upgrade_under_long_installation_path_retains_exact_recovery_copy(self):
        # The installation and journal fit MAX_PATH. The retained name with the
        # original journal's complete digest exceeds it.
        temp = Path(tempfile.gettempdir()).resolve()
        with tempfile.TemporaryDirectory(dir=windows_io_path(temp)) as temporary:
            root = temp / Path(temporary).name
            root /= "Studio saved project with spaces " + "x" * max(0, 145 - len(str(root)))
            folder = root / ".vice-city-studio"
            folder.mkdir(parents=True)
            owner = HEADING
            legacy = {"text.mode": "literal", "text.literal": "Previously saved English"}
            journal = folder / "installation.json"
            original = dict(schema=1, base="old-installation", revision=1, cursor=1,
                            overrides={owner: legacy}, history=[
                                dict(element=owner, before={}, after=legacy, command="set", revision=1)])
            journal.write_text(json.dumps(original), encoding="utf-8")
            before = journal.read_bytes()
            filename = f"before-upgrade-installation-{hashlib.sha256(before).hexdigest()}.json"
            self.assertGreater(len(str(folder / filename)), 260)
            manifest = dict(projectIdentity="current", sha256="old-installation", entries=[])
            dictionaries = {"languages": []}
            self.assertEqual(upgrade_records(folder, manifest, dictionaries, set()), 1)
            self.assertEqual(journal.read_bytes(), before)
            self.assertEqual(upgrade_records(folder, manifest, dictionaries, set(), apply=True), 1)
            backup = windows_io_path(folder) / filename
            self.assertEqual(backup.read_bytes(), before)
            self.assertEqual(upgrade_records(folder, manifest, dictionaries, set(), apply=True), 0)
            migrated = open_record(folder, "current")
            self.assertEqual(migrated["overrides"][owner]["text.caption"]["original"]["value"],
                             legacy["text.literal"])

    def test_selected_actions_restore_each_creation_binding(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            (root / "TEXT").mkdir()
            (root / "TEXT/american.gxt").write_bytes(authored_main({"FEP_STG": "Start Game"}))
            revision = 0
            def edit(command, **fields):
                nonlocal revision
                ui = apply(root, dict(command=command, identity="actions", revision=revision, **fields))
                revision = ui["revision"]
                return ui
            first, second = [edit("duplicate", element=row)["history"][-1]["element"] for row in ROW_IDS[:2]]
            owners = [first, second]
            baseline = open_record(folder, "actions")
            self.assertNotEqual(*(baseline["overrides"][key]["behavior.target"] for key in owners))
            for fields in (dict(elements=[first, ROW_IDS[0]], target=None),
                           dict(elements=owners, target="unregistered"), dict(elements=owners)):
                with self.assertRaises(ValueError):
                    edit("behavior", expectedRevision=revision, **fields)
                self.assertEqual(open_record(folder, "actions"), baseline)
            cleared = edit("behavior", elements=owners, expectedRevision=revision, target=None)
            self.assertEqual(cleared["history"][-1]["owners"], owners)
            self.assertFalse(any(key in cleared["bindings"] for key in owners))
            self.assertEqual(edit("behavior", elements=owners, expectedRevision=revision, target=None)["revision"],
                             baseline["revision"] + 1)
            target = baseline["overrides"][second]["behavior.target"]
            assigned = edit("behavior", elements=owners, expectedRevision=revision, target=target)
            self.assertEqual([assigned["bindings"][key]["behavior.target"] for key in owners], [target, target])
            self.assertEqual(edit("undo")["bindings"], cleared["bindings"])
            self.assertEqual(edit("redo")["bindings"], assigned["bindings"])
            edit("reset", elements=owners, expectedRevision=revision, field="behavior.action")
            self.assertEqual(open_record(folder, "actions")["overrides"], baseline["overrides"])
            edit("behavior", elements=owners, expectedRevision=revision, target=None)
            edit("reset", elements=owners, expectedRevision=revision, field="behavior.action")
            self.assertEqual(open_record(folder, "actions")["overrides"], baseline["overrides"])

    def test_duplicate_group_recovers_nested_translations_and_source_image(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            folder = root / ".vice-city-studio"
            folder.mkdir()
            (root / "TEXT").mkdir()
            stock = {"FEP_STG": "Start Game", "FEM_MM": "Main Menu"}
            for lang in ("american", "french"):
                (root / "TEXT" / (lang + ".gxt")).write_bytes(authored_main(stock))
            revision = 0

            def edit(command, **fields):
                nonlocal revision
                result = apply(root, dict(command=command, identity="copy", revision=revision, **fields))
                revision = result["revision"]
                return result

            def insert(parent, preset):
                return edit("insert", parent=parent, preset=preset)["history"][-1]["element"]

            def published(language):
                return main_strings((folder / "assets/TEXT" / (language + ".gxt")).read_bytes(), western=False)[1]

            group = insert(MAIN, "container")
            inner = insert(group, "container")
            text = insert(inner, "text")
            edit("set", element=inner, field="transform.rotation", value=25)
            edit("hierarchy", elements=[LOGO], parent=inner, index=0, expectedRevision=revision)
            edit("hierarchy", elements=[ROW_IDS[0]], parent=inner, index=2, expectedRevision=revision)
            edit("hierarchy", elements=[HEADING], parent=inner, index=3, expectedRevision=revision)
            edit("set", element=HEADING, field="header.passY", value=-5.125)
            edit("set", element=HEADING, field="header.passColor", value=[50, 60, 75, 193])
            edit("set", element=LOGO, field="editor.visible", value=0)
            edit("language", value="french")
            with patch("authoring.verified_english", return_value=(None, stock)):
                edit("set", element=text, field="text.literal", value="Café", language="french")
                edit("set", element=HEADING, field="text.mode", value="literal", language="french")
                edit("set", element=HEADING, field="text.literal", value="Menu principal", language="french")
            original = open_record(folder, "copy")
            dictionaries = {lang: published(lang) for lang in ("american", "french")}
            edit("lock", element=text, value=True)
            with self.assertRaises(ValueError):
                edit("duplicate", element=group)
            edit("lock", element=text, value=False)
            before = open_record(folder, "copy")
            def fail_journal(path, data):
                if path == folder / "installation.json":
                    raise OSError("test journal publication failure")
                save(path, data)
            with patch("authoring.save", side_effect=fail_journal), self.assertRaises(OSError):
                edit("duplicate", element=group)
            self.assertEqual(open_record(folder, "copy"), before)
            for lang in dictionaries:
                self.assertEqual(published(lang), dictionaries[lang])
            ui = edit("duplicate", element=group)
            copied = ui["history"][-1]["element"]
            copy_inner, = ui["hierarchy"]["children"][copied]
            image, caption, row, title = ui["hierarchy"]["children"][copy_inner]
            after = open_record(folder, "copy")
            self.assertEqual(after["revision"], before["revision"] + 1)
            self.assertEqual(ui["hierarchy"]["frames"][image], ui["hierarchy"]["frames"][LOGO])
            self.assertEqual(ui["originals"][copy_inner]["transform.rotation"], 25)
            self.assertEqual(ui["editor"][image]["editor.visible"], 0)
            self.assertEqual(ui["imageOriginals"][image]["image.source"], "FRONTEN1/vc_logo")
            row_record = after["overrides"][row]
            self.assertEqual(row_record["behavior.target"], "MENUPAGE_NEW_GAME")
            self.assertEqual(row_record["core.instance"]["creation"]["text.key"], "FEP_STG")
            row_key = row_record[TEXT_CAPTION]["key"]
            copy_key = after["overrides"][caption][TEXT_CAPTION]["key"]
            old_key = original["overrides"][text][TEXT_CAPTION]["key"]
            self.assertNotEqual(copy_key, old_key)
            title_record = after["overrides"][title]
            title_key = title_record[TEXT_CAPTION]["key"]
            source_key = original["overrides"][HEADING][TEXT_CAPTION]["key"]
            self.assertNotEqual(title_key, source_key)
            self.assertEqual(title_record["core.instance"]["source"], HEADING)
            self.assertEqual(ui["captionOriginals"][title]["text.key"], "FEM_MM")
            self.assertEqual(ui["originals"][title]["header.passY"], -5.13)
            self.assertEqual(ui["appearanceOriginals"][title]["header.passColor"], [50, 60, 75, 193])
            for lang in dictionaries:
                expected = {**dictionaries[lang], copy_key: dictionaries[lang][old_key]}
                if source_key in dictionaries[lang]:
                    expected[title_key] = dictionaries[lang][source_key]
                if lang == "french":
                    expected[row_key] = stock["FEP_STG"]
                self.assertEqual(published(lang), expected)
            edit("undo")
            reopened = open_record(folder, "copy")
            for store in ("overrides", "editor", "hierarchy"):
                self.assertEqual(reopened[store], before[store])
            for lang in dictionaries:
                self.assertEqual(published(lang), dictionaries[lang])
            edit("redo")
            reopened = open_record(folder, "copy")
            for store in ("overrides", "editor", "hierarchy"):
                self.assertEqual(reopened[store], after[store])
            self.assertEqual(published("french")[copy_key], "Café")
            self.assertEqual(published("french")[title_key], "Menu principal")
            edit("set", element=title, field="header.passX", value=-3.755)
            self.assertEqual(edit("reset", element=title, field="header.passX")["originals"][title]["header.passX"], -7)
            repeated = edit("duplicate", element=title)
            title_copy = repeated["history"][-1]["element"]
            self.assertEqual(repeated["instances"][title_copy]["source"], HEADING)
            self.assertNotEqual(repeated["localizedCaptions"][title_copy]["key"], title_key)

    def test_main_uses_sorted_keys_and_byte_offsets(self):
        strings = {"Z000003": "", "Z000002": "Café\u00a0– 雪", "Z000001": "😀 ~n~ Menu"}
        payload = authored_main(strings)
        self.assertEqual(struct.unpack_from("<4sI8sI4sI", payload),
                         (b"TABL", 12, b"MAIN\0\0\0\0", 20, b"TKEY", 36))
        offsets = list(struct.iter_unpack("<I8s", payload[28:64]))
        self.assertEqual([key.rstrip(b"\0") for _, key in offsets],
                         [b"Z000001", b"Z000002", b"Z000003"])
        self.assertEqual(offsets[1][0], len((strings["Z000001"] + "\0").encode("utf-16le")))
        self.assertEqual(main_strings(payload, western=False), (1, strings))

    def test_rejects_incomplete_or_invalid_text(self):
        for strings in ({}, {"8LETTERS": "Long key"}, {"Z000001": "zero\0byte"}):
            with self.subTest(strings=strings), self.assertRaises(ValueError):
                authored_main(strings)
        with self.assertRaises(ValueError):
            main_strings(authored_main({"Z000001": "complete"})[:-2], western=False)

    def test_explicit_upgrade_preserves_english_caption_and_undo_history(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            source, studio = root / "TEXT", root / ".vice-city-studio"
            source.mkdir()
            studio.mkdir()
            stock = {"FET_STA": "Start Game"}
            for name in ("american.gxt", "FrEnCh.GxT"):
                (source / name).write_bytes(authored_main(stock))
            journal = studio / "installation.json"
            published = studio / "assets/TEXT"
            legacy = {"text.mode": "literal", "text.literal": "Keep ~n~ verbatim", "text.formatted": "~r~Dormant~s~"}
            first = dict(element=HEADING, before={}, after=legacy, command="set", revision=1)
            save(journal, dict(schema=1, base="fixture", revision=1, cursor=1, history=[first],
                               originals=source_originals(), overrides={HEADING: legacy}))
            revision = 1
            original_bytes = journal.read_bytes()
            candidate = {"directory": directory_identity(root), "projectIdentity": "fixture",
                         "sha256": "fixture", "entries": []}
            with self.assertRaisesRegex(ValueError, "Upgrade this saved project"):
                initialize(root, candidate)
            self.assertEqual(journal.read_bytes(), original_bytes)
            self.assertEqual(upgrade_records(studio, candidate, discover(root), set(), apply=True), 1)
            self.assertEqual([p.read_bytes() for p in studio.glob("before-upgrade-*.json")], [original_bytes])
            upgraded = open_record(studio, "fixture")
            self.assertEqual(upgraded["history"][0]["after"], upgraded["overrides"][HEADING])
            caption = upgraded["overrides"][HEADING][TEXT_CAPTION]
            self.assertEqual(caption["translations"]["american"]["values"], {
                "text.literal": legacy["text.literal"], "text.formatted": legacy["text.formatted"]})
            initialize(root, candidate)

            def edit(command, **details):
                nonlocal revision
                state = apply(root, dict(command=command, element=HEADING, identity="fixture", revision=revision,
                                         **details))
                self.assertEqual(state["revision"], revision + 1)
                revision += 1
                return state

            def dictionary(name):
                return main_strings((published / name).read_bytes(), western=False)[1]

            with patch("authoring.verified_english", return_value=(None, stock)):
                edit("language", value="FrEnCh")
                mode = edit("set", field="text.mode", value="formatted")
                self.assertEqual(mode["captionOverrides"][HEADING]["text.mode"], "literal")
                self.assertEqual(mode["captionOverrides"][HEADING]["text.languageModes"], {"french": "formatted"})
                before = json.loads(journal.read_bytes())
                french = "~y~Lancer~s~~n~la partie"
                migrated = edit("set", field="text.formatted", value=french, language="FrEnCh")
                caption = migrated["localizedCaptions"][HEADING]
                key = caption["key"]
                self.assertEqual(caption["translations"], {
                    "american": {"field": "text.literal", "values": {
                        "text.literal": legacy["text.literal"], "text.formatted": legacy["text.formatted"]}},
                    "french": {"field": "text.formatted", "values": {"text.formatted": french}},
                })
                self.assertEqual(caption["original"], {"language": "american", "field": "text.literal",
                                                       "value": legacy["text.literal"]})
                after = json.loads(journal.read_bytes())
                self.assertEqual(after["history"][:-1], before["history"])
                self.assertEqual(after["history"][-1]["before"], before["overrides"][HEADING])
                self.assertNotIn("text.literal", after["overrides"][HEADING])
                self.assertNotIn("text.formatted", after["overrides"][HEADING])
                self.assertEqual(dictionary("american.gxt"), {key: legacy["text.literal"]})
                self.assertEqual(dictionary("FrEnCh.GxT"), {key: french})
                edit("undo")
                self.assertEqual(open_record(studio, "fixture")["overrides"], before["overrides"])
                self.assertEqual(dictionary("american.gxt"), {key: legacy["text.literal"]})
                self.assertFalse((published / "FrEnCh.GxT").exists())
                edit("redo")
                self.assertEqual(open_record(studio, "fixture")["overrides"][HEADING][TEXT_CAPTION], caption)
                self.assertEqual(dictionary("american.gxt"), {key: legacy["text.literal"]})
                self.assertEqual(dictionary("FrEnCh.GxT"), {key: french})
                edit("language", value="american")
                edit("set", field="text.mode", value="formatted")
                self.assertEqual(dictionary("american.gxt"), {key: legacy["text.formatted"]})
                self.assertEqual(dictionary("FrEnCh.GxT"), {key: french})
                before_refresh = journal.read_bytes()
                renamed = source / "french.gxt"
                (source / "FrEnCh.GxT").rename(source / "renaming.tmp")
                (source / "renaming.tmp").rename(renamed)
                refreshed = refresh_dictionaries(root, candidate)
                self.assertEqual(refreshed["diagnostics"], [])
                self.assertEqual({file.name for file in published.iterdir()}, {"american.gxt", "french.gxt"})
                self.assertEqual(dictionary("french.gxt"), {key: french})
                stock_french = renamed.read_bytes()
                renamed.write_bytes(authored_main({key: "Conflicting stock key"}))
                diagnostic = refresh_dictionaries(root, candidate)["diagnostics"]
                self.assertEqual(diagnostic[0]["filename"], "Authored dictionaries")
                self.assertIn(key, diagnostic[0]["message"])
                self.assertEqual(dictionary("french.gxt"), {key: french})
                renamed.unlink()
                self.assertEqual(refresh_dictionaries(root, candidate)["diagnostics"], [])
                self.assertFalse((published / "french.gxt").exists())
                renamed.write_bytes(stock_french)
                self.assertEqual(refresh_dictionaries(root, candidate)["diagnostics"], [])
                self.assertEqual(dictionary("french.gxt"), {key: french})
                self.assertEqual(journal.read_bytes(), before_refresh)

    def test_caption_history_publication_and_mission_collision(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            source, studio = root / "TEXT", root / ".vice-city-studio"
            source.mkdir()
            studio.mkdir()
            stock = {"FET_STA": "Start Game"}
            main = authored_main(stock)[20:]
            collision = "S" + hashlib.sha256(f"{HEADING}:0".encode()).hexdigest()[:6].upper()
            mission = authored_main({collision: "Mission text"})[20:]
            french = (struct.pack("<4sI8sI8sI", b"TABL", 24, b"MAIN", 32, b"MISSION", 32 + len(main))
                      + main + b"MISSION\0" + mission)
            (source / "american.gxt").write_bytes(authored_main(stock))
            (source / "FrEnCh.GxT").write_bytes(french)
            self.assertEqual([(item["id"], item["normalizedId"]) for item in discover(root)["languages"]],
                             [("american", "american"), ("FrEnCh", "french")])
            published = studio / "assets/TEXT"
            record = studio / "installation.json"
            revision = 0

            def edit(command, element=HEADING, **details):
                nonlocal revision
                result = apply(root, dict(command=command, element=element, identity="fixture", revision=revision,
                                          **details))
                revision = result["revision"]
                return result

            def dictionary(name):
                return main_strings((published / name).read_bytes(), western=False)[1]

            with patch("authoring.verified_english", return_value=(None, stock)):
                edit("set", field="text.mode", value="literal")
                state = edit("set", field="text.literal", value="Start ~ now", language="american")
                key = state["localizedCaptions"][HEADING]["key"]
                self.assertNotEqual(key, collision)
                self.assertEqual(dictionary("american.gxt"), {key: "Start ~ now"})
                edit("language", value="FrEnCh")
                before = record.read_bytes()
                with self.assertRaisesRegex(ValueError, "available Language"):
                    edit("set", field="text.literal", value="Wrong language", language="american")
                self.assertEqual(record.read_bytes(), before)
                original_write = (published / "american.gxt").read_bytes()
                with patch("authoring.save", side_effect=OSError("Storage error")), self.assertRaises(OSError):
                    edit("set", field="text.literal", value="Réessayer", language="FrEnCh")
                self.assertEqual(record.read_bytes(), before)
                self.assertEqual((published / "american.gxt").read_bytes(), original_write)
                state = edit("set", field="text.literal", value="", language="FrEnCh")
                self.assertEqual(dictionary("FrEnCh.GxT"), {key: ""})
                self.assertEqual(state["localizedCaptions"][HEADING]["key"], key)
                self.assertEqual(json.loads(record.read_bytes())["history"][-1]["language"], "FrEnCh")
                edit("undo")
                self.assertFalse((published / "FrEnCh.GxT").exists())
                edit("redo")
                self.assertEqual(dictionary("FrEnCh.GxT"), {key: ""})
                edit("reset", field="text.literal", language="FrEnCh")
                self.assertFalse((published / "FrEnCh.GxT").exists())
                self.assertEqual(dictionary("american.gxt"), {key: "Start ~ now"})
                row = ROW_IDS[0]
                edit("set", row, field="text.mode", value="formatted")
                peer = edit("set", row, field="text.formatted", value="~r~Café~s~", language="FrEnCh")
                peer_key = peer["localizedCaptions"][row]["key"]
                self.assertNotEqual(peer_key, key)
                self.assertEqual(dictionary("FrEnCh.GxT"), {peer_key: "~r~Café~s~"})
            self.assertEqual((source / "FrEnCh.GxT").read_bytes(), french)


if __name__ == "__main__":
    unittest.main()
