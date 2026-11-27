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
from authoring import HEADING, LOGO, MAIN, ROW_IDS, TEXT_CAPTION, apply, authored_dictionary_payloads, caption_signature, creation_defaults, open_record, source_originals
from authoring import JournalRecoveryRequired, JournalWriteFailed, repair_write
from connect import directory_identity, initialize, refresh_dictionaries
from gxt import authored_main, discover, main_strings
from storage import save, windows_io_path
from upgrade_saved_project import upgrade_records


class AuthoredDictionary(unittest.TestCase):
    def test_main_menu_destinations_keep_source_captions_independent(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            studio = root / ".vice-city-studio"
            source = root / "TEXT"
            studio.mkdir()
            source.mkdir()
            stock = {"FEP_STG": "Start Game", "FEO_CON": "Controller Setup", "FEM_YES": "Yes"}
            for locale in ("american", "french"):
                (source / (locale + ".gxt")).write_bytes(authored_main(stock))
            self.enterContext(patch("authoring.verified_english", return_value=(None, stock)))
            revision = 0

            def edit(command, **values):
                nonlocal revision
                state = apply(root, dict(command=command, identity="source-captions", revision=revision, **values))
                revision = state["revision"]
                return state

            heading = "MENUPAGE_NEW_GAME/heading"
            option = "MENUPAGE_OPTIONS/entry/0"
            choice = "MENUPAGE_EXIT/entry/2"
            original = open_record(studio, "source-captions")
            self.assertEqual(original["originals"][heading]["text.key"], original["originals"][ROW_IDS[0]]["text.key"])
            self.assertNotIn("text.mode", original["originals"]["MENUPAGE_EXIT/entry/0"])
            for owner in (heading, option, choice):
                edit("set", element=owner, field="text.mode", value="literal")
                saved = edit("set", element=owner, field="text.literal", value=owner.split("/")[0])
            keys = {owner: saved["localizedCaptions"][owner]["key"] for owner in (heading, option, choice)}
            self.assertEqual(len(set(keys.values())), 3)
            self.assertNotIn(ROW_IDS[0], saved["localizedCaptions"])
            self.assertEqual(saved["captionOriginals"][option]["text.key"], "FEO_CON")
            english = (studio / "assets/TEXT/american.gxt").read_bytes()
            edit("language", value="french")
            edit("set", element=option, field="text.mode", value="formatted")
            saved = edit("set", element=option, field="text.formatted", value="~r~Commandes~s~")
            self.assertEqual(saved["localizedCaptions"][option]["key"], keys[option])
            self.assertEqual(main_strings((studio / "assets/TEXT/french.gxt").read_bytes(), western=False)[1],
                             {keys[option]: "~r~Commandes~s~"})
            self.assertEqual((studio / "assets/TEXT/american.gxt").read_bytes(), english)
            restored = edit("reset", element=option, field="text.mode")
            self.assertEqual(restored["captionOverrides"][option]["text.languageModes"]["french"], "gxt")
            self.assertEqual(restored["captionOverrides"][option]["text.mode"], "literal")
            edit("undo")
            edit("redo")
            self.assertEqual(open_record(studio, "source-captions")["overrides"][option]["text.caption"]["key"], keys[option])
            design = edit("shared-create", element=option, value="Shared destination wording")["history"][-1]["element"]
            edit("shared-apply", element=choice, design=design)
            edit("set", element=choice, field="text.mode", value="literal")
            edit("shared-set", design=design, field="text.literal", value="Confirmation")
            edit("set", element=choice, field="text.literal", value="Confirmer")
            shared = edit("reset", element=choice, field="text.literal", resetTarget="shared")
            self.assertEqual(shared["localizedCaptions"][choice]["translations"]["french"]["values"]["text.literal"], "Confirmation")
            self.assertEqual(shared["captionOverrides"][choice]["text.languageModes"]["french"], "literal")
            journal = (studio / "installation.json").read_bytes()
            with self.assertRaises(ValueError):
                edit("behavior", element=choice, target="MENUPAGE_OPTIONS")
            self.assertEqual((studio / "installation.json").read_bytes(), journal)

    def test_first_wording_after_linking_destination_styles_reserves_keys_in_one_transaction(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            studio = root / ".vice-city-studio"
            studio.mkdir()
            (root / "TEXT").mkdir()
            words = {"FEP_STG": "Start Game", "FEO_CON": "Controller Setup"}
            (root / "TEXT/american.gxt").write_bytes(authored_main(words))
            self.enterContext(patch("authoring.verified_english", return_value=(None, words)))
            revision = 0

            def edit(command, **values):
                nonlocal revision
                state = apply(root, dict(command=command, identity="later-wording", revision=revision, **values))
                revision = state["revision"]
                return state

            owners = ["MENUPAGE_OPTIONS/entry/0", "MENUPAGE_NEW_GAME/heading"]
            design = edit("shared-create", element=owners[0], value="Shared source style")["history"][-1]["element"]
            for owner in owners:
                edit("shared-apply", element=owner, design=design)
            saved = edit("shared-set", design=design, field="text.literal", value="Shared caption")
            keys = [saved["localizedCaptions"][owner]["key"] for owner in owners]
            self.assertEqual(len(set(keys)), 2)
            record = open_record(studio, "later-wording")
            self.assertEqual(set(record["history"][-1]["placements"]), set(owners))
            asset = studio / "assets/TEXT/american.gxt"
            published = asset.read_bytes()
            self.assertEqual(main_strings(published, western=False)[1], dict.fromkeys(keys, "Shared caption"))
            edit("undo")
            self.assertFalse(asset.exists())
            edit("redo")
            self.assertEqual(asset.read_bytes(), published)
            self.assertEqual(open_record(studio, "later-wording")["overrides"], record["overrides"])

    def test_old_status_style_reopens_without_publishing_words_until_reapplied(self):
        from authoring import STYLE_ONLY_CAPTIONS
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            (root / "TEXT").mkdir()
            stock = {"FESZ_WR":"Saving", "FEP_STG":"Start Game"}
            (root / "TEXT/american.gxt").write_bytes(authored_main(stock))
            self.enterContext(patch("authoring.verified_english", return_value=(None, stock)))
            revision = 0
            def edit(command, **values):
                nonlocal revision
                state = apply(root, dict(command=command, identity="status-link", revision=revision, **values))
                revision = state["revision"]
                return state
            owner = "MENUPAGE_SAVING_IN_PROGRESS/small-message/text"
            design = edit("shared-create", element=HEADING, value="Status type")["history"][-1]["element"]
            edit("shared-set", design=design, field="text.literal", value="Wait here")
            with patch("authoring.STYLE_ONLY_CAPTIONS", STYLE_ONLY_CAPTIONS | {owner}):
                edit("shared-apply", element=owner, design=design)
            before = (folder / "installation.json").read_bytes()
            original = open_record(folder, "status-link")
            self.assertNotIn("text.sharedCaptionKey", original["overrides"][owner])
            self.assertEqual((folder / "installation.json").read_bytes(), before)
            state = edit("shared-apply", element=owner, design=design)
            self.assertEqual(state["localizedCaptions"][owner]["translations"]["american"]["values"]["text.literal"], "Wait here")
            self.assertNotIn(owner, edit("undo")["localizedCaptions"])
            self.assertEqual(edit("redo")["localizedCaptions"][owner], state["localizedCaptions"][owner])

    def test_file_warning_pairs_keep_independent_authored_translations_and_resets(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            folder = root / ".vice-city-studio"
            folder.mkdir()
            (root / "TEXT").mkdir()
            source = {"FES_DEL":"DELETE", "FES_DEE":"Delete failed", "FET_SG":"SAVE", "FES_CMP":"Save failed", "FEM_OK":"OK"}
            source_bytes = authored_main(source)
            for filename in ("american.gxt", "FrEnCh.GxT"):
                (root / "TEXT" / filename).write_bytes(source_bytes)
            self.enterContext(patch("authoring.verified_english", return_value=(None, source)))
            revision = 0
            def edit(command, **values):
                nonlocal revision
                state = apply(root, dict(command=command, identity="file-error", revision=revision, **values))
                revision = state["revision"]
                return state
            screen = "MENUPAGE_SAVE_CUSTOM_WARNING"
            originals = open_record(folder, "file-error")["originals"]
            owners = [screen + "/heading/caption/" + key for key in ("FET_SG", "FES_DEL")] + [
                screen + "/entry/0/caption/" + key for key in ("FES_CMP", "FES_DEE")]
            published = {}
            for owner in owners:
                key = originals[owner]["text.key"]
                self.assertEqual(key, owner.rsplit("/", 1)[1])
                edit("set", element=owner, field="text.mode", value="literal")
                words = edit("set", element=owner, field="text.literal", value=source[key] + " ~")
                published[words["localizedCaptions"][owner]["key"]] = source[key] + " ~"
            self.assertEqual(len(published), 4)
            self.assertEqual(main_strings((folder / "assets/TEXT/american.gxt").read_bytes(), western=False)[1], published)
            edit("language", value="FrEnCh")
            label = owners[-1]
            edit("set", element=label, field="text.mode", value="formatted")
            words = edit("set", element=label, field="text.formatted", value="~r~Effacement~s~")
            key = words["localizedCaptions"][label]["key"]
            self.assertEqual(main_strings((folder / "assets/TEXT/FrEnCh.GxT").read_bytes(), western=False)[1], {key:"~r~Effacement~s~"})
            edit("reset", element=label, field="text.formatted")
            edit("undo")
            self.assertEqual(open_record(folder, "file-error")["overrides"][label]["text.caption"]["key"], key)
            edit("redo")
            self.assertFalse((folder / "assets/TEXT/FrEnCh.GxT").exists())
            self.assertEqual((root / "TEXT/FrEnCh.GxT").read_bytes(), source_bytes)

    def test_conditional_quit_wording_keeps_both_provider_keys_and_language_modes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            studio = root / ".vice-city-studio"
            studio.mkdir()
            (root / "TEXT").mkdir()
            source = {"FEQ_SRW": "Quit before loading?", "FEQ_SRE": "Leave this game?", "FEM_YES": "Yes"}
            for locale in ("american", "french"):
                (root / "TEXT" / (locale + ".gxt")).write_bytes(authored_main(source))
            self.enterContext(patch("authoring.verified_english", return_value=(None, source)))
            revision = 0

            def edit(command, **values):
                nonlocal revision
                saved = apply(root, dict(command=command, identity="quit-provider", revision=revision, **values))
                revision = saved["revision"]
                return saved

            label = "MENUPAGE_EXIT/entry/0"
            startup, loaded = (label + "/caption/" + key for key in ("FEQ_SRW", "FEQ_SRE"))
            initial = open_record(studio, "quit-provider")
            self.assertEqual([initial["originals"][resource]["text.key"] for resource in (startup, loaded)], ["FEQ_SRW", "FEQ_SRE"])
            catalogue = json.loads((ROOT / "resources/catalogue/wasm-menus.json").read_text())
            screen = next(page for page in catalogue["screens"] if page["id"] == "MENUPAGE_EXIT")
            self.assertEqual((screen["entries"][0]["action"], screen["entries"][0]["captionKey"]), ("MENUACTION_LABEL", "FEQ_SRE"))
            self.assertNotIn("text.mode", initial["originals"][label])
            alternate = edit("set", element=startup, field="text.key", value="FEM_YES")
            self.assertEqual(alternate["captionOverrides"][startup]["text.key"], "FEM_YES")
            fallback = edit("set", element=startup, field="text.fallback", value="Leave?")
            self.assertEqual(fallback["captionOverrides"][startup]["text.fallback"], "Leave?")
            self.assertNotIn(loaded, fallback["captionOverrides"])
            edit("reset", element=startup, field="text.key")
            edit("reset", element=startup, field="text.fallback")
            for resource, text in ((startup, "Leave the menu?"), (loaded, "Leave this session?")):
                edit("set", element=resource, field="text.mode", value="literal")
                saved = edit("set", element=resource, field="text.literal", value=text)
            created = edit("shared-create", element=label, captionOwner=startup, value="Startup wording")
            definition = created["sharedDesigns"][created["history"][-1]["element"]]
            self.assertEqual(definition["content"]["text.caption"]["translations"]["american"]["values"]["text.literal"], "Leave the menu?")
            first, second = (saved["localizedCaptions"][key]["key"] for key in (startup, loaded))
            self.assertNotEqual(first, second)
            english = (studio / "assets/TEXT/american.gxt").read_bytes()
            self.assertEqual(main_strings(english, western=False)[1], {first: "Leave the menu?", second: "Leave this session?"})
            edit("language", value="french")
            edit("set", element=loaded, field="text.mode", value="formatted")
            saved = edit("set", element=loaded, field="text.formatted", value="~r~Quitter ?~s~")
            self.assertEqual([saved["localizedCaptions"][key]["key"] for key in (startup, loaded)], [first, second])
            localized = (studio / "assets/TEXT/french.gxt").read_bytes()
            self.assertEqual(main_strings(localized, western=False)[1], {second: "~r~Quitter ?~s~"})
            self.assertEqual((studio / "assets/TEXT/american.gxt").read_bytes(), english)
            protected = (studio / "installation.json").read_bytes()
            with self.assertRaises(ValueError):
                edit("set", element=loaded, field="text.formatted", value="~unknown~")
            with self.assertRaises(ValueError):
                edit("behavior", element=loaded, target="MENUPAGE_NEW_GAME")
            with self.assertRaises(ValueError):
                edit("set", element=label, field="text.key", value="FEM_YES")
            self.assertEqual((studio / "installation.json").read_bytes(), protected)
            edit("reset", element=loaded, field="text.formatted")
            self.assertFalse((studio / "assets/TEXT/french.gxt").exists())
            reset = edit("reset", element=loaded, field="text.mode")
            self.assertEqual(reset["captionOverrides"][loaded]["text.languageModes"]["french"], "gxt")
            self.assertNotIn("text.languageModes", reset["captionOverrides"][startup])
            edit("undo")
            edit("undo")
            self.assertEqual((studio / "assets/TEXT/french.gxt").read_bytes(), localized)
            edit("redo")
            edit("redo")
            self.assertEqual(open_record(studio, "quit-provider")["revision"], revision)

    def test_conditional_shared_wording_is_grouped_while_each_resource_keeps_its_interpretation(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            studio = root / ".vice-city-studio"
            studio.mkdir()
            (root / "TEXT").mkdir()
            stock = {"FEQ_SRW": "Exit from startup?", "FEQ_SRE": "Exit this session?", "FEM_YES": "Yes"}
            for lang in ("american", "french"):
                (root / "TEXT" / (lang + ".gxt")).write_bytes(authored_main(stock))
            self.enterContext(patch("authoring.verified_english", return_value=(None, stock)))
            label = "MENUPAGE_EXIT/entry/0"
            early, late = (label + "/caption/" + k for k in ("FEQ_SRW", "FEQ_SRE"))
            revision = 0
            def edit(cmd, **values):
                nonlocal revision
                saved = apply(root, dict(command=cmd, identity="conditional-link", revision=revision, **values))
                revision = saved["revision"]
                open_record(studio, "conditional-link")
                return saved

            # A pre-existing shared style originally offered only font and colour on this prompt.
            design = edit("shared-create", element=label, value="Previous prompt style")["history"][-1]["element"]
            edit("shared-set", design=design, field="text.key", value="FEM_YES")
            edit("shared-apply", element=label, design=design)
            store = studio / "installation.json"
            old = json.loads(store.read_bytes())
            for resource in (early, late):
                old["originals"].pop(resource)
                old["overrides"].pop(resource)
            for key in ("owners","placements"):
                old["history"][-1].pop(key)
            historical = json.dumps(old, ensure_ascii=False).encode()
            store.write_bytes(historical)
            unchanged = open_record(studio, "conditional-link")
            self.assertEqual(store.read_bytes(), historical)
            self.assertTrue(all(key not in unchanged["overrides"] for key in (early, late)))
            self.assertEqual(unchanged["overrides"][label]["core.shared"], design)
            # Applying the same style explicitly enrolls its new caption resources in one transaction.
            linked = edit("shared-apply", element=label, design=design)
            self.assertEqual(set(linked["history"][-1]["owners"]), {label, early, late})
            self.assertEqual([linked["sharedInherited"][key]["text.key"] for key in (early,late)], ["FEM_YES"]*2)
            edit("undo")
            self.assertEqual(open_record(studio, "conditional-link")["overrides"], unchanged["overrides"])
            edit("redo")
            edit("shared-set", design=design, field="text.literal", value="Shared English")
            edit("set", element=early, field="text.mode", value="literal")
            saved = edit("set", element=early, field="text.literal", value="Local startup")
            keys = [saved["localizedCaptions"][key]["key"] for key in (early,late)]
            self.assertEqual(len(set(keys)), 2)
            asset = studio / "assets/TEXT/american.gxt"
            self.assertEqual(main_strings(asset.read_bytes(), western=False)[1], {keys[0]:"Local startup",keys[1]:"Shared English"})
            edit("language", value="french")
            edit("set", element=late, field="text.mode", value="formatted")
            edit("shared-set", design=design, field="text.formatted", value="~g~Quitter ?~s~")
            edit("set", element=late, field="text.formatted", value="~r~Partir ?~s~")
            edit("reset", element=late, field="text.formatted", resetTarget="baseline")
            shared = edit("reset", element=late, field="text.formatted", resetTarget="shared")
            self.assertEqual(shared["localizedCaptions"][late]["translations"]["french"]["values"]["text.formatted"], "~g~Quitter ?~s~")
            self.assertEqual(shared["captionOverrides"][late]["text.languageModes"]["french"], "formatted")
            self.assertNotIn("text.languageModes", shared["captionOverrides"][early])
            before = open_record(studio, "conditional-link")["overrides"]
            reset = edit("reset", element=label)
            self.assertEqual(set(reset["history"][-1]["owners"]), {label, early, late})
            for owner in (label, early, late):
                self.assertNotIn(owner, open_record(studio, "conditional-link")["overrides"])
            self.assertFalse(asset.exists())
            edit("undo")
            self.assertEqual(open_record(studio, "conditional-link")["overrides"], before)
            self.assertEqual(main_strings(asset.read_bytes(), western=False)[1], {keys[0]:"Local startup", keys[1]:"Shared English"})
            edit("redo")
            edit("undo")
            detached = edit("shared-detach", element=label)
            for owner in [label, early, late]:
                self.assertNotIn(owner, detached["sharedLinks"])
            for i,key in enumerate((early,late)):
                self.assertEqual(detached["localizedCaptions"][key]["key"], keys[i])
            edit("undo")
            self.assertEqual(open_record(studio, "conditional-link")["overrides"], before)
            edit("redo")

    def test_previous_source_style_link_preserves_resource_baselines_across_history(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            studio = root / ".vice-city-studio"
            studio.mkdir()
            text = root / "TEXT"
            text.mkdir()
            stock = {"FEP_STG": "Start Game", "ACCURA": "Accuracy"}
            (text / "american.gxt").write_bytes(authored_main(stock))
            self.enterContext(patch("authoring.verified_english", return_value=(None, stock)))
            owner = "MENUPAGE_NEW_GAME/heading"
            revision = 0

            def edit(command, **values):
                nonlocal revision
                state = apply(root, dict(command=command, identity="source-style", revision=revision, **values))
                revision = state["revision"]
                return state

            design = edit("shared-create", element=HEADING, value="Source style")["history"][-1]["element"]
            edit("shared-set", design=design, field="text.key", value="ACCURA")
            edit("shared-set", design=design, field="text.fallback", value="Shared fallback")
            edit("shared-apply", element=owner, design=design)
            edit("set", element=owner, field="text.size", value=36)
            path = studio / "installation.json"
            # Before these source captions were editable, a valid style link
            # affected their typography but never changed their stock GXT key.
            primary = json.loads(path.read_bytes())
            for fields in primary["originals"].values():
                if fields.get("text.mode") == "gxt" and "text.proportional" not in fields:
                    for field in ("text.mode", "text.key", "text.literal", "text.formatted", "text.fallback"):
                        fields.pop(field, None)
            old_bytes = json.dumps(primary, ensure_ascii=False).encode()
            path.write_bytes(old_bytes)
            explicit = root / "explicit-upgrade"
            explicit.mkdir()
            (explicit / "installation.json").write_bytes(old_bytes)
            manifest = dict(entries=[], projectIdentity="source-style", sha256="source-style")
            inventory = discover(root)
            self.assertEqual(upgrade_records(explicit, manifest, inventory, set()), 1)
            self.assertEqual((explicit / "installation.json").read_bytes(), old_bytes)
            self.assertEqual(upgrade_records(explicit, manifest, inventory, set(), apply=True), 1)
            self.assertEqual(upgrade_records(explicit, manifest, inventory, set(), apply=True), 0)
            self.assertEqual(next(explicit.glob("before-upgrade-*.json")).read_bytes(), old_bytes)
            reopened = open_record(studio, "source-style")
            self.assertEqual(open_record(explicit, "source-style"), reopened)
            self.assertEqual(reopened["revision"], revision)
            self.assertEqual(reopened["overrides"][owner]["core.sharedBaseline"], ["text.fallback", "text.key"])
            copies = list(studio.glob("installation.json.pre-destination-caption-resources-*.json"))
            self.assertEqual([copy.read_bytes() for copy in copies], [old_bytes])
            after = path.read_bytes()
            open_record(studio, "source-style")
            self.assertEqual(path.read_bytes(), after)
            for command in ("undo", "undo", "redo", "redo"):
                state = edit(command)
                self.assertNotIn("text.key", state["captionOverrides"].get(owner, {}))
                self.assertNotIn("text.fallback", state["captionOverrides"].get(owner, {}))
                self.assertEqual(state["captionOriginals"][owner]["text.key"], "FEP_STG")
            linked = edit("reset", element=owner, field="text.key", resetTarget="shared")
            self.assertEqual(linked["captionOverrides"][owner]["text.key"], "ACCURA")
            self.assertNotIn("text.fallback", linked["captionOverrides"][owner])
            old_again = edit("undo")
            self.assertNotIn("text.key", old_again["captionOverrides"].get(owner, {}))

    def test_reset_wording_for_measurement_uses_creation_shared_and_fallback_text(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root/".vice-city-studio").mkdir()
            (root/"TEXT").mkdir()
            stock = {"FEP_STG":"Start Game"}
            for locale in ("american","french"):
                (root/"TEXT"/(locale+".gxt")).write_bytes(authored_main(stock))
            self.enterContext(patch("authoring.verified_english",return_value=(None,stock)))
            revision = 0
            def edit(command,**fields):
                nonlocal revision
                result = apply(root,dict(command=command,identity="reset-wording",revision=revision,**fields))
                revision = result["revision"]
                return result

            row = ROW_IDS[0]
            edit("set",element=row,field="text.mode",value="formatted")
            edit("set",element=row,field="text.formatted",value="~g~English wording~s~")
            edit("language",value="french")
            edit("set",element=row,field="text.mode",value="literal")
            changed=edit("set",element=row,field="text.literal",value="Première version")
            self.assertEqual(changed["captionWordingResets"][row]["baseline"],
                             {"field":"text.formatted","value":"~g~English wording~s~","source":"english"})
            key = changed["localizedCaptions"][row]["key"]
            local_modes = changed["captionOverrides"][row]["text.languageModes"]
            restored = edit("reset", element=row, field="text.literal", resetTarget="baseline")
            self.assertEqual(restored["captionOverrides"][row]["text.languageModes"], local_modes)
            self.assertEqual(restored["localizedCaptions"][row]["key"], key)
            self.assertNotIn("french", restored["localizedCaptions"][row]["translations"])
            stored = open_record(root/".vice-city-studio", "reset-wording")
            self.assertEqual(caption_signature(stored, {}, row, stored["overrides"][row], stored["originals"][row]),
                             ("text.formatted", "~g~English wording~s~"))
            edit("undo")
            copy=edit("duplicate",element=row)["history"][-1]["element"]
            design=edit("shared-create",element=row,value="Reusable caption")["history"][-1]["element"]
            edit("shared-apply",element=copy,design=design)
            edit("shared-set",design=design,field="text.literal",value="Version partagée")
            changed=edit("set",element=copy,field="text.literal",value="Version locale")
            self.assertEqual(changed["captionWordingResets"][copy],{
                "baseline":{"value":"Première version"},
                "shared":{"value":"Version partagée"}})
            for target,expected in (("baseline","Première version"),("shared","Version partagée")):
                restored=edit("reset",element=copy,field="text.literal",resetTarget=target)
                words=restored["localizedCaptions"][copy]["translations"]["french"]["values"]
                self.assertEqual(words["text.literal"],expected)
                self.assertEqual(restored["captionOverrides"][copy].get("text.languageModes"),
                                 changed["captionOverrides"][copy].get("text.languageModes"))
                edit("undo")

            button=edit("insert",parent=MAIN,preset="button")["history"][-1]["element"]
            edit("set",element=button,field="layout.sizing",value=1)
            edit("set",element=button,field="text.mode",value="gxt")
            reusable=edit("shared-create",element=button,value="Fallback caption")["history"][-1]["element"]
            edit("shared-apply",element=button,design=reusable)
            edit("shared-set",design=reusable,field="text.fallback",value="A")
            edit("set",element=button,field="text.fallback",value="Much wider local wording")
            wide=dict(width=180,height=16,originalWidth=160,originalHeight=24)
            edit("set",element=button,field="layout.sizing",value=0,measurement=wide)
            edit("set",element=button,field="input.hitBounds",value=2,measurement=wide)
            edit("set",element=button,field="input.insetLeft",value=90,measurement=wide)
            with self.assertRaisesRegex(ValueError,"positive hit width"):
                edit("reset",element=button,field="text.fallback",resetTarget="shared",
                     measurement={**wide,"width":12})

    def test_local_mode_and_shared_wording_keep_per_language_keys_and_publication(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            studio, text = root/".vice-city-studio", root/"TEXT"
            studio.mkdir()
            text.mkdir()
            stock = {"FEM_MM":"Main Menu", "FEP_STG":"Start Game"}
            for language in ("american", "french", "german"):
                (text/(language+".gxt")).write_bytes(authored_main(stock))
            self.enterContext(patch("authoring.verified_english",return_value=(None,stock)))
            revision = 0

            def edit(command, **fields):
                nonlocal revision
                result = apply(root,dict(command=command,identity="mode-reset",revision=revision,**fields))
                revision = result["revision"]
                return result

            def wording(state, owner, locale):
                key = state["localizedCaptions"][owner]["key"]
                return main_strings((studio/"assets"/"TEXT"/(locale+".gxt")).read_bytes(),western=False)[1][key]

            other = edit("insert",parent=MAIN,preset="text")["history"][-1]["element"]
            design = edit("shared-create",element=HEADING,value="Common wording")["history"][-1]["element"]
            for owner in (HEADING, other):
                edit("shared-apply",element=owner,design=design)
            edit("language",value="french")
            edit("set",element=HEADING,field="text.mode",value="formatted")
            edit("set",element=other,field="text.mode",value="literal")
            edit("shared-set",design=design,field="text.literal",value="Rouge")
            state=edit("shared-set",design=design,field="text.formatted",value="~r~Rouge~s~")
            keys = {owner:state["localizedCaptions"][owner]["key"] for owner in (HEADING,other)}
            self.assertNotEqual(keys[HEADING],keys[other])
            self.assertEqual(wording(state,HEADING,"french"),"~r~Rouge~s~")
            self.assertEqual(wording(state,other,"french"),"Rouge")
            self.assertEqual(state["captionModeBaselines"][HEADING],"gxt")
            restored=edit("reset",element=HEADING,field="text.mode")
            self.assertNotIn(HEADING,restored["captionModeBaselines"])
            self.assertEqual(wording(restored,other,"french"),"Rouge")
            self.assertEqual(wording(edit("undo"),HEADING,"french"),"~r~Rouge~s~")
            edit("redo")
            lane=edit("set",element=HEADING,field="text.mode",value="literal")
            self.assertEqual(wording(lane,HEADING,"french"),"Rouge")
            copy=edit("duplicate",element=HEADING)["history"][-1]["element"]
            saved=edit("shared-detach",element=HEADING)
            self.assertEqual(wording(saved,HEADING,"french"),"Rouge")
            self.assertEqual(wording(saved,copy,"french"),"Rouge")
            self.assertEqual(open_record(studio,"mode-reset")["overrides"][HEADING]["text.languageModes"]["french"],"literal")
            edit("language",value="american")
            changed=edit("set",element=other,field="text.mode",value="formatted")
            self.assertEqual(changed["captionModeBaselines"][other],"literal")
            edited=edit("shared-set",design=design,field="text.formatted",value="~g~Green~s~")
            self.assertEqual(wording(edited,other,"american"),"~g~Green~s~")
            edit("language",value="german")
            changed=edit("set",element=other,field="text.mode",value="literal")
            self.assertEqual(changed["captionOverrides"][other]["text.languageModes"]["german"],"literal")
            project=open_record(studio,"mode-reset")
            local=project["overrides"][other]
            fallback=caption_signature(project,project["sharedDesigns"],other,local,creation_defaults(local["core.instance"]))
            self.assertEqual(fallback,("text.formatted","~g~Green~s~"))
            self.assertFalse((studio/"assets/TEXT/german.gxt").exists())
            dictionary=(studio/"assets/TEXT/french.gxt").read_bytes()
            j=studio/"installation.json"
            before=j.read_bytes()
            for command, target in (("shared-set",{"design":design,"value":"formatted"}),("shared-reset",{"design":design}),
                                    ("reset",{"element":other,"resetTarget":"shared"})):
                with self.assertRaises(ValueError):
                    edit(command,field="text.mode",**target)
                self.assertEqual(j.read_bytes(),before)
                self.assertEqual((studio/"assets/TEXT/french.gxt").read_bytes(),dictionary)

    def test_implicit_created_mode_preserves_last_published_wording_across_migration(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp).resolve()
            folder=root/".vice-city-studio"
            folder.mkdir()
            (root/"TEXT").mkdir()
            for language in ("american","french"):
                (root/"TEXT"/(language+".gxt")).write_bytes(authored_main({"FEM_MM":"Main Menu"}))
            self.enterContext(patch("authoring.verified_english",return_value=(None,{"FEM_MM":"Main Menu"})))
            identity="implicit-caption-mode"
            revision=0

            def edit(command, **fields):
                nonlocal revision
                updated=apply(root, dict(identity=identity, revision=revision, command=command, **fields))
                revision=updated["revision"]
                return updated

            design=edit("shared-create",element=HEADING,value="Two wording channels")["history"][-1]["element"]
            donor=edit("insert",parent=MAIN,preset="text")["history"][-1]["element"]
            edit("shared-apply",element=donor,design=design)
            literal, formatted = "Literal English", "~g~Formatted English~s~"
            edit("shared-set",design=design,field="text.literal",value=literal)
            edit("set",element=donor,field="text.mode",value="formatted")
            edit("shared-set",design=design,field="text.formatted",value=formatted)
            peer=edit("insert",parent=MAIN,preset="text")["history"][-1]["element"]
            state=edit("shared-apply",element=peer,design=design)
            donor_key,peer_key=(state["localizedCaptions"][owner]["key"] for owner in (donor,peer))
            expected=authored_main({donor_key:formatted,peer_key:formatted})
            american=folder/"assets/TEXT/american.gxt"
            self.assertEqual(american.read_bytes(),expected)
            # This history contains only local mode edits and has the schema-1 shape.
            journal=folder/"installation.json"
            record=json.loads(journal.read_bytes())
            record["schema"]=1
            save(journal,record)
            migrated=open_record(folder,identity)
            local=migrated["overrides"][peer]
            self.assertNotIn("text.mode",local)
            self.assertNotIn("text.languageModes",local)
            baseline=creation_defaults(local["core.instance"])
            self.assertEqual(baseline["text.mode"],"literal")
            self.assertEqual(caption_signature(migrated,migrated["sharedDesigns"],peer,local,baseline),("literal",literal))
            self.assertEqual(american.read_bytes(),expected)
            # A new publication of the migrated state must preserve the exact two keys and bytes.
            self.assertEqual(authored_dictionary_payloads(migrated,discover(root),set())["american.gxt"],expected)
            edit("set",element=peer,field="text.mode",value="literal")
            explicit=authored_main({donor_key:formatted,peer_key:literal})
            self.assertEqual(american.read_bytes(),explicit)
            edit("reset",element=peer,field="text.mode")
            self.assertEqual(american.read_bytes(),expected)
            edit("undo")
            self.assertEqual(american.read_bytes(),explicit)
            edit("redo")
            self.assertEqual(american.read_bytes(),expected)
            edit("language",value="french")
            edit("set",element=peer,field="text.mode",value="literal")
            edit("shared-set",design=design,field="text.literal",value="Bonjour")
            edit("shared-set",design=design,field="text.formatted",value="~g~Bonjour~s~")
            self.assertEqual((folder/"assets/TEXT/french.gxt").read_bytes(),
                             authored_main({peer_key:"Bonjour",donor_key:"~g~Bonjour~s~"}))
            self.assertEqual(american.read_bytes(),expected)

            unlinked=edit("insert",parent=MAIN,preset="text")["history"][-1]["element"]
            for locale in ("french","american"):
                edit("language",value=locale)
                edit("set",element=unlinked,field="text.mode",value="literal")
                local=open_record(folder,identity)["overrides"][unlinked]
                self.assertEqual(local.get("text.mode") if locale=="american" else local["text.languageModes"][locale],"literal")
                edit("reset",element=unlinked,field="text.mode")
                local=open_record(folder,identity)["overrides"][unlinked]
                self.assertNotIn("text.mode",local)
                self.assertNotIn(locale,local.get("text.languageModes",{}))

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
                    with self.subTest(target=target, command=prefix+command), self.assertRaisesRegex(ValueError, "does not support" if prefix else "available Language"):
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
                        with self.assertRaisesRegex(ValueError, "Text Mode resets"):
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
            for fields in (dict(elements=[first, MAIN + "/cursor"], target=None),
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
            installed = {"american": stock, "french": {**stock, "FEP_STG": "Jouer"}}
            for lang, strings in installed.items():
                (root / "TEXT" / (lang + ".gxt")).write_bytes(authored_main(strings))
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
            with patch("authoring.save", side_effect=fail_journal), self.assertRaises(JournalWriteFailed) as failed:
                edit("duplicate", element=group)
            self.assertEqual(open_record(folder, "copy"), before)
            for lang in dictionaries:
                self.assertEqual(published(lang), dictionaries[lang])
            with self.assertRaises(JournalRecoveryRequired):
                edit("duplicate", element=group)
            ui = repair_write(root, dict(identity="copy", revision=revision, token=failed.exception.prepared),
                              discard=False, on_write=None)
            revision = ui["revision"]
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
                expected[row_key] = installed[lang]["FEP_STG"]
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

    def test_language_choice_revalidates_dictionary_and_preserves_casefolded_identity(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source, studio = root / "TEXT", root / ".vice-city-studio"
            source.mkdir()
            studio.mkdir()
            stock = authored_main({"FEM_MM": "Main Menu"})
            (source / "american.gxt").write_bytes(stock)
            original, renamed = source / "Straße.GXT", source / "STRASSE.GxT"
            original.write_bytes(stock)
            revision = 0

            def edit(command, **details):
                nonlocal revision
                result = apply(root, dict(command=command, identity="fixture", revision=revision, **details))
                revision = result["revision"]
                return result

            selected = edit("language", value="Straße")
            self.assertEqual((selected["language"], selected["languageId"]), ("Straße", "strasse"))
            original.rename(renamed)
            entry = next(item for item in discover(root)["languages"] if item["filename"] == renamed.name)
            self.assertEqual(selected["languageId"], entry["normalizedId"])
            reset = edit("language", value=None)
            self.assertEqual(reset["languageId"], "american")
            journal = studio / "installation.json"
            before = journal.read_bytes()
            renamed.write_bytes(b"TABL")
            self.assertEqual(discover(root)["diagnostics"][0]["normalizedId"], "strasse")
            with self.assertRaisesRegex(ValueError, "unavailable"):
                edit("language", value="STRASSE")
            self.assertEqual(journal.read_bytes(), before)
            renamed.unlink()
            with self.assertRaisesRegex(ValueError, "unavailable"):
                edit("language", value="STRASSE")
            self.assertEqual(journal.read_bytes(), before)
            restored = edit("undo")
            self.assertEqual((restored["language"], restored["languageId"]), ("Straße", "strasse"))
            self.assertEqual(edit("redo")["languageId"], "american")



class SavedCaptionMigration(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.studio = self.root / ".vice-city-studio"
        self.studio.mkdir()
        self.journal = self.studio / "installation.json"
        self.backup = self.studio / "installation.previous.json"
        text = self.root / "TEXT"
        text.mkdir()
        stock = {"FEP_STG": "Start Game", "FEP_OPT": "Options"}
        for language in ("american", "french"):
            (text / (language + ".gxt")).write_bytes(authored_main(stock))
        self.enterContext(patch("authoring.verified_english", return_value=(None, stock)))
        fragment = json.loads((ROOT / "tests/fixtures/linked-caption-schema-1.json").read_text())
        self.legacy = dict(schema=1, base="migration", originals=source_originals(), **fragment)
        self.design, = self.legacy["sharedDesigns"]
        self.first, self.second = list(self.legacy["overrides"])

    def append(self, scope, command, owner, after, **attrs):
        state = self.legacy
        store = state[{"runtime": "overrides", "shared": "sharedDesigns", "project": "project"}[scope]]
        state["revision"] += 1
        state["runtimeRevision"] = state["revision"]
        state["cursor"] += 1
        state["history"].append(dict(element=owner, before=store.get(owner, {}), after=after,
                                     command=command, scope=scope, revision=state["revision"], **attrs))
        store[owner] = after

    def test_french_inherited_literal_english_local_gxt_and_retained_redo(self):
        from copy import deepcopy
        from authoring import (PROJECT_SCHEMA, TEXT_MODE, TEXT_LANGUAGE_MODES, authored_dictionary_payloads,
                               saved_caption_mode, verify_record)
        state, owner, design = self.legacy, self.first, self.design
        local = {**state["overrides"][owner], TEXT_MODE: "gxt"}
        self.append("runtime", "set", owner, local, field=TEXT_MODE, language="american")
        self.append("project", "language", "game", {"game.language": "french"})
        shared = deepcopy(state["sharedDesigns"][design])
        del shared["content"][TEXT_LANGUAGE_MODES]
        self.append("shared", "shared-reset", design, shared, field=TEXT_MODE, language="french")
        wording = deepcopy(shared)
        french = wording["content"][TEXT_CAPTION]["translations"]["french"]
        french["values"]["text.literal"] = "Acheter un billet"
        french["field"] = "text.literal"
        self.append("shared", "shared-set", design, wording, field="text.literal", language="french")
        self.append("runtime", "set", owner, {**local, TEXT_LANGUAGE_MODES: {"french": "formatted"}},
                    field=TEXT_MODE, language="french")
        self.append("runtime", "reset", owner, {**local, "text.sharedModeLanguages": ["french"]},
                    field=TEXT_MODE, language="french", resetTarget="shared")
        saved = deepcopy(state)
        changed = deepcopy(wording)
        changed["content"][TEXT_LANGUAGE_MODES] = {"french": "formatted"}
        self.append("shared", "shared-set", design, changed, field=TEXT_MODE, language="french")
        unused = "shared:" + "0"*32
        self.append("shared", "shared-duplicate", unused, {**changed, "name": "Unused"})
        self.append("shared", "shared-reset", unused, {**wording, "name": "Unused"},
                    field=TEXT_MODE, language="french")
        # The user saved with the next three entries still on the Redo branch.
        saved.update(history=state["history"], revision=state["revision"]+3, runtimeRevision=state["revision"]+3)
        self.journal.write_text(json.dumps(saved), encoding="utf-8")
        self.backup.write_text(json.dumps(state), encoding="utf-8")
        originals = {path: path.read_bytes() for path in (self.journal, self.backup)}
        current = open_record(self.studio, "migration")
        self.assertEqual(current["schema"], PROJECT_SCHEMA)
        for key in ("cursor", "revision", "runtimeRevision", "originals", "project"):
            self.assertEqual(current[key], saved[key])
        for path, raw in originals.items():
            archive = self.studio / f"{path.name}.pre-local-caption-mode-{hashlib.sha256(raw).hexdigest()}.json"
            self.assertEqual(archive.read_bytes(), raw)
            self.assertEqual(json.loads(path.read_text())["schema"], PROJECT_SCHEMA)
        once = self.journal.read_bytes()
        self.assertEqual(open_record(self.studio, "migration"), current)
        self.assertEqual(self.journal.read_bytes(), once)
        self.assertEqual(current["history"][-1]["command"], "checkpoint")
        self.assertEqual(current["history"][-4]["command"], "set")
        self.assertNotIn("resetTarget", current["history"][-4])
        self.assertEqual(current["history"][-3]["owners"], [self.first, self.second])
        self.assertNotIn("text.sharedModeLanguages", json.dumps(current))
        self.assertEqual(current["sharedDesigns"][design]["content"], {TEXT_CAPTION: wording["content"][TEXT_CAPTION]})
        self.assertEqual([edge["revision"] for edge in current["history"]], [edge["revision"] for edge in saved["history"]])
        keys = {saved["overrides"][row]["text.sharedCaptionKey"] for row in (self.first, self.second)}
        def french_output(record):
            payloads = authored_dictionary_payloads(record, discover(self.root), set())
            return main_strings(payloads["french.gxt"], western=False)[1]
        def edit(command, **args):
            nonlocal current
            apply(self.root, dict(identity="migration", revision=current["revision"], command=command, **args))
            current = open_record(self.studio, "migration")
        def modes(record, row):
            return [saved_caption_mode(record["overrides"][row], record["originals"][row],
                    {**record, "project": {"game": {"game.language": language}}})
                    for language in ("american", "french", "undiscovered")]
        self.assertEqual(modes(current, self.first), ["gxt", "literal", "gxt"])
        self.assertEqual(modes(current, self.second), ["literal", "literal", "literal"])
        self.assertEqual(french_output(current), dict.fromkeys(keys, "Acheter un billet"))
        edit("redo")
        self.assertEqual(modes(current, self.first), ["gxt", "formatted", "gxt"])
        self.assertEqual(french_output(current), dict.fromkeys(keys, "~g~Billetterie~s~"))
        self.assertEqual(main_strings((self.studio/"assets/TEXT/french.gxt").read_bytes(), western=False)[1], french_output(current))
        for command in ("redo", "redo", "undo", "undo", "undo"):
            edit(command)
        self.assertEqual(current["cursor"], saved["cursor"])
        self.assertEqual(french_output(current), dict.fromkeys(keys, "Acheter un billet"))
        edit("reset", element=self.first, field=TEXT_MODE, resetTarget="baseline", language="french")
        self.assertEqual(modes(current, self.first), ["gxt", "gxt", "gxt"])
        self.assertEqual(modes(current, self.second), ["literal", "literal", "literal"])
        verify_record(current, "migration")

    def test_mode_only_definition_materializes_which_local_translation_was_published(self):
        from authoring import TEXT_MODE, authored_dictionary_payloads
        state = self.legacy
        design = self.design
        initial = state["history"][:3]
        state.update(history=initial, revision=3, runtimeRevision=3, cursor=3,
                     overrides={edge["element"]: edge["after"] for edge in initial[1:]},
                     sharedDesigns={design: initial[0]["after"]})
        keys = {self.first:"STEST1", self.second:"STEST2"}
        variants = {"text.literal":"plain", "text.formatted":"~g~green~s~"}
        for row, key in keys.items():
            caption = dict(key=key, original=dict(language="american", field="text.literal", value="plain"),
                           translations={"american":{"field":"text.formatted", "values":variants}})
            self.append("runtime", "set", row, {**state["overrides"][row], TEXT_CAPTION:caption, TEXT_MODE:"formatted"},
                        field="text.formatted", language="american")
        definition = {**initial[0]["after"], "content": {TEXT_MODE:"literal"}}
        self.append("shared", "shared-set", design, definition, field=TEXT_MODE, language="american")
        for row in keys:
            self.append("runtime", "reset", row, {k:v for k,v in state["overrides"][row].items() if k != TEXT_MODE},
                        field=TEXT_MODE, language="american", resetTarget="shared")
        self.append("shared", "shared-set", design, {**definition, "content":{TEXT_MODE:"formatted"}},
                    field=TEXT_MODE, language="american")
        self.journal.write_text(json.dumps(state))
        current = open_record(self.studio, "migration")
        self.assertNotIn("content", current["sharedDesigns"][design])
        self.assertEqual(set(current["history"][-1]["owners"]), set(keys))
        for command, expected in (("undo","text.literal"), ("redo","text.formatted")):
            apply(self.root, dict(identity="migration",revision=current["revision"],command=command))
            current = open_record(self.studio, "migration")
            payloads = authored_dictionary_payloads(current, discover(self.root), set())
            self.assertEqual(main_strings(payloads["american.gxt"], western=False)[1], dict.fromkeys(keys.values(), variants[expected]))
            for row, key in keys.items():
                caption = current["overrides"][row][TEXT_CAPTION]
                self.assertEqual(caption["key"], key)
                self.assertEqual(caption["translations"]["american"], {"field":expected, "values":variants})

    def test_deleted_linked_descendant_preserves_creation_reset_and_detached_copy(self):
        from authoring import INSTANCE, TEXT_LANGUAGE_MODES, TEXT_MODE
        self.journal.write_text(json.dumps(self.legacy))
        current = open_record(self.studio, "migration")
        def edit(command, **args):
            nonlocal current
            ui = apply(self.root, dict(identity="migration", revision=current["revision"], command=command, **args))
            current = open_record(self.studio, "migration")
            return ui
        group = edit("insert", parent=MAIN, preset="container")["history"][-1]["element"]
        child = edit("insert", parent=group, preset="menu-text-button", sharedDesign=self.design)["history"][-1]["element"]
        copied = edit("duplicate", element=group)["history"][-1]["element"]
        detached, = current["history"][-1]["subtree"]["children"]
        edit("delete", elements=[group], expectedRevision=current["revision"])
        detached_record = current["overrides"][detached]
        self.assertNotIn("core.shared", detached_record)
        # Attach the actual subtree records to the schema-1 design. The old
        # caption uses shared French Formatted, but its French creation Reset is GXT.
        current.update(schema=1, sharedDesigns=self.legacy["sharedDesigns"])
        current["history"][:self.legacy["cursor"]] = self.legacy["history"]
        current["overrides"].update(self.legacy["overrides"])
        inserted = current["history"][-3]["after"]
        deleted = current["history"][-1]["subtree"]["runtime"][child]["before"]
        for edge in (inserted, deleted):
            edge[INSTANCE]["modes"]["french"] = "gxt"
        creation = json.loads(json.dumps(deleted[INSTANCE]))
        self.journal.write_text(json.dumps(current))
        current = open_record(self.studio, "migration")
        self.assertEqual(current["overrides"][detached], detached_record)
        self.assertEqual(current["overrides"][detached][INSTANCE]["parent"], copied)
        for edge in (current["history"][-3]["after"], current["history"][-1]["subtree"]["runtime"][child]["before"]):
            self.assertEqual(edge[INSTANCE], creation)
            self.assertEqual(edge[TEXT_LANGUAGE_MODES]["french"], "formatted")
        edit("undo")
        self.assertEqual(current["overrides"][child][INSTANCE], creation)
        self.assertEqual(current["overrides"][child][TEXT_LANGUAGE_MODES]["french"], "formatted")
        edit("redo")
        self.assertNotIn(child, current["overrides"])
        edit("undo")
        edit("language", value="french")
        edit("reset", element=child, field=TEXT_MODE, resetTarget="baseline", language="french",
             measurement=dict(width=80, height=20))
        self.assertEqual(current["overrides"][child][TEXT_LANGUAGE_MODES]["french"], "gxt")
        self.assertEqual(current["overrides"][detached], detached_record)

    def test_current_journal_rejects_a_foreign_mode_reset_target(self):
        self.journal.write_bytes(json.dumps(self.legacy).encode())
        migrated = open_record(self.studio, "migration")
        entry = next(e for e in migrated["history"] if e.get("field") == "text.mode" and e.get("scope") == "runtime")
        entry.update(command="reset", resetTarget="shared")
        raw = json.dumps(migrated).encode()
        self.journal.write_bytes(raw)
        with self.assertRaisesRegex(ValueError, "own baseline"):
            open_record(self.studio, "migration")
        self.assertEqual(self.journal.read_bytes(), raw)

    def test_recovery_from_an_unreadable_primary_migrates_backup_and_preserves_both_inputs(self):
        from authoring import PROJECT_SCHEMA
        self.journal.write_bytes(b"{broken")
        raw = json.dumps(self.legacy).encode()
        self.backup.write_bytes(raw)
        recovered = open_record(self.studio, "migration")
        self.assertEqual(recovered["schema"], PROJECT_SCHEMA)
        self.assertEqual(recovered["revision"], self.legacy["revision"])
        self.assertEqual(self.backup.read_bytes(), self.journal.read_bytes())
        self.assertEqual(next(self.studio.glob("unreadable-*.json")).read_bytes(), b"{broken")
        self.assertEqual(next(self.studio.glob("*.pre-local-caption-mode-*.json")).read_bytes(), raw)


if __name__ == "__main__":
    unittest.main()
