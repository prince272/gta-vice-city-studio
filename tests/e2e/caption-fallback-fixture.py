"""Lease read-only QA stock inputs with an independent seeded authoring journal."""
import ctypes
import hashlib
from ctypes import wintypes
from contextlib import ExitStack
import json
import os
from pathlib import Path
import shutil
import stat
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src/services"))
from authoring import apply, BACKDROP_MOTION, CAPTION_KEYS, HEADING, HEADING_SHADOW_COLOUR, MAIN, PROJECT_SCHEMA, hierarchy_projection, source_originals, verify_record
from gxt import authored_main, main_strings
from installation import digest, direct_dictionary, resource_fingerprint, verified_english
from storage import linked, save, windows_io_path

QA = ROOT / "out/qa-installation"
MISSING_KEY = "ZQATEST"
FALLBACK = "Café ~n~ unavailable"
RESOURCE_CAPTIONS = {
    "ZRIDGE": "Cobalt Ridge Lantern Festival~n~Lanterns guide the way",
    "ZCEDAR": "CEDAR STUDIO AFTER DARK",
    "ZTRAIL": "FOLLOW THE LANTERN PATH",
    "ZLOFT": "~g~NORTH LOFT EXHIBITION~s~~n~A cedar trail",
    "ZSTAGE": "CEDAR STUDIO PRESENTS~n~Lanterns at dusk",
    "ZVISIT": "FOLLOW THE LANTERN TRAIL~n~A campus walk",
}


def release_alias(path, original):
    if not path.samefile(original) or linked(path.lstat()):
        raise ValueError(f"Unexpected replacement of a temporary QA alias: {path}")
    # Unlink this filename without clearing the shared read-only attribute.
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateFileW.argtypes = (
        wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, wintypes.LPVOID,
        wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE,
    )
    kernel.CreateFileW.restype = wintypes.HANDLE
    kernel.SetFileInformationByHandle.argtypes = (
        wintypes.HANDLE, ctypes.c_int, wintypes.LPVOID, wintypes.DWORD,
    )
    handle = kernel.CreateFileW(str(windows_io_path(path)), 0x10000, 7, None, 3, 0, None)
    if handle == wintypes.HANDLE(-1).value:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        disposition = wintypes.DWORD(0x13)  # Delete, POSIX semantics, ignore read-only.
        if not kernel.SetFileInformationByHandle(handle, 21, ctypes.byref(disposition), ctypes.sizeof(disposition)):
            raise ctypes.WinError(ctypes.get_last_error())
    finally:
        kernel.CloseHandle(wintypes.HANDLE(handle))


def seed_caption():
    overrides = {}
    history = []
    for element in CAPTION_KEYS:
        index = len(overrides) + 1
        missing = {"text.key": MISSING_KEY}
        selected = {**missing, "text.fallback": f"{FALLBACK} {index}"}
        overrides[element] = selected
        history.extend([
            dict(element=element, before={}, after=missing, command="set", revision=index * 2 - 1),
            dict(element=element, before=missing, after=selected, command="set", revision=index * 2),
        ])
    return overrides, history


def seed_language():
    logo = MAIN + "/image/vc_logo"
    values = {"layout.x": 42.5}
    return {logo: values}, [dict(element=logo, before={}, after=values, command="set", revision=1)]


def seed_image_precision():
    owner = MAIN + "/backdrop/image"
    values = {"layout.x": 22.12345, "layout.y": 14.25467, "layout.width": 520.98765, "layout.height": 312.34567, "layout.sizing": 1}
    return {owner: values}, [dict(element=owner, before={}, after=values, command="set", revision=1)]


def seed_preview_state():
    owner = MAIN + "/entry/1"
    values = {"state.selected.text.color": [8, 236, 90, 255]}
    return {owner: values}, [dict(element=owner, before={}, after=values, command="set", revision=1)]

def seed_font_size():
    owner = MAIN + "/entry/1"
    values = {"text.scaleX": 0.82}
    return {owner: values}, [dict(element=owner, before={}, after=values, command="set", revision=1)]


def prepare_linked_reset(root, state):
    revision = state["revision"]
    dictionary = digest(root / "models/fronten1.txd")

    def edit(command, **request):
        nonlocal revision
        saved = apply(root,dict(command=command,revision=revision,identity=state["base"],
                                imageDictionary=dictionary,**request))
        revision = saved["revision"]
        return saved["history"][-1]["element"]

    design = edit("shared-create",element=MAIN+"/image/vc_logo",value="Reset fixture style")
    owner = edit("insert",parent=MAIN,preset="image",language="american",sharedDesign=design)
    edit("rename",element=owner,value="Reset fixture")
    edit("set",element=owner,field="image.source",value="FRONTEN1/background")


def lease(parent, scenario, checkpoint=None):
    output = ROOT / "out/test-runs"
    if scenario == "embedded-shared":
        correct_parent = output / "shared-gate-a" == parent.parent
    elif scenario == "embedded-screen":
        correct_parent = output / "embedded-play" == parent.parent.parent
    else:
        correct_parent = output / "editor-only" in (parent.parent, parent.parent.parent)
    if (not correct_parent or parent.resolve(strict=True) != parent
            or (scenario == "embedded-screen") != (checkpoint is not None)):
        raise ValueError("The QA fixture requires a matching evidence directory and checkpoint.")
    manifest = json.loads((ROOT / "docs/local-state/installation.json").read_text(encoding="utf-8"))
    _, english = verified_english(QA)
    if MISSING_KEY in english:
        raise ValueError("The seeded compatibility key must be absent from the verified dictionary.")
    root = Path(tempfile.mkdtemp(prefix=scenario+"-", dir=parent))
    # The same verified QA inputs stay read-only. Only the lease's own journal is writable.
    with ExitStack() as aliases:
        try:
            for entry in manifest["entries"]:
                relative = Path(entry["path"])
                if relative.is_absolute() or ".." in relative.parts or not relative.parts:
                    raise ValueError("Unsafe fixture resource path.")
                source = QA / relative
                info = source.lstat()
                if linked(info) or not stat.S_ISREG(info.st_mode) or info.st_mode & stat.S_IWRITE:
                    raise ValueError(f"Expected an existing read-only QA input: {relative}")
                target = root / relative
                target.parent.mkdir(exist_ok=True, parents=True)
                if scenario == "splash-assets" and relative.as_posix().casefold() == "txd/loadsc0.txd":
                    shutil.copyfile(source, target)
                    if target.stat().st_nlink != 1 or os.path.samefile(source, target):
                        raise ValueError("The live reload fixture needs a separate writable texture file.")
                else:
                    os.link(source, target)
                    aliases.callback(release_alias, target, source)
            overrides, history = {"unavailable-caption": seed_caption, "game-language": seed_language,
                                  "embedded-shared": lambda: ({}, []),
                                  "embedded-screen": lambda: ({}, []),
                                  "caption-translations": seed_language,
                                  "caption-upgrade": lambda: ({}, []),
                                  "linked-caption-upgrade": lambda: ({}, []),
                                  "main-menu-text": lambda: ({}, []),
                                  "main-menu-image-geometry": lambda: ({}, []),
                                  "main-menu-appearance": lambda: ({}, []),
                                  "main-menu-placement": lambda: ({}, []),
                                  "previous-screen-language": lambda: ({}, []),
                                  "linked-image-precision": seed_image_precision,
                                  "splash-assets": lambda: ({}, []),
                                  "main-menu-layout": lambda: ({}, []),
                                  "main-menu-button": lambda: ({}, []),
                                  "main-menu-sizing": lambda: ({}, []),
                                  "main-menu-padding": lambda: ({}, []),
                                  "main-menu-hit-area": lambda: ({}, []),
                                  "element-search": lambda: ({}, []),
                                  "element-tree-insertion": lambda: ({}, []),
                                  "selection-nudge": lambda: ({}, []),
                                  "main-menu-containers": lambda: ({}, []),
                                  "main-menu-container-surface": lambda: ({}, []),
                                  "main-menu-hierarchy": lambda: ({}, []),
                                  "main-menu-interaction": lambda: ({}, []),
                                  "number-format": lambda: ({}, []),
                                  "main-menu-logo-appearance": seed_language,
                                  "main-menu-backdrop-opacity": seed_language,
                                  "main-menu-backdrop-tints": seed_language,
                                  "main-menu-backdrop-motion": seed_language,
                                  "main-menu-heading": seed_language,
                                  "main-menu-heading-typography": lambda: ({}, []),
                                  "main-menu-heading-resource-typography": lambda: ({}, []),
                                  "main-menu-resource-typography": lambda: ({}, []),
                                  "authored-caption-typography": lambda: ({}, []),
                                  "shared-caption-typography": lambda: ({}, []),
                                  "selection-typography": lambda: ({}, []),
                                  "shared-image-design": lambda: ({}, []),
                                  "shared-image-layout": lambda: ({}, []),
                                  "parent-reset": lambda: ({}, []),
                                  "stroke-reset": lambda: ({}, []),
                                  "main-menu-stock-font-scale": lambda: ({}, []),
                                  "authored-row-typography": lambda: ({}, []),
                                  "main-menu-highlight": seed_language,
                                  "main-menu-cursor": seed_language,
                                  "main-menu-frames": seed_language,
                                  "main-menu-image-resources": seed_language,
                                  "main-menu-imported-images": seed_language,
                                  "main-menu-image-tint": seed_language,
                                  "main-menu-font-family": seed_font_size,
                                  "main-menu-font-size": seed_font_size,
                                  "main-menu-state-typography": seed_font_size,
                                  "studio-font-recovery": lambda: ({}, []),
                                  "hud-bank-font": seed_language,
                                  "main-menu-preview-state": seed_preview_state}[scenario]()
            base = resource_fingerprint([entry for entry in manifest["entries"] if not direct_dictionary(entry["path"])])
            state = dict(schema=PROJECT_SCHEMA, base=base, revision=len(history), runtimeRevision=len(history),
                         originals=source_originals(), overrides=overrides, cursor=len(history), history=history)
            verify_record(state, base)
            if scenario == "linked-caption-upgrade":
                # Nine actual schema-1 transactions captured with the previous authoring service.
                legacy = ROOT / "tests/fixtures/linked-caption-schema-1.json"
                state.update(json.loads(legacy.read_text(encoding="utf-8")), schema=1)
                # Start with the published files present as well as the old on-disk journal.
                words = {"american": "Ticket counter", "french": "~g~Billetterie~s~"}
                keys = [state["overrides"][MAIN + "/entry/" + str(i)]["text.sharedCaptionKey"] for i in (0, 1)]
                target = root / ".vice-city-studio/assets/TEXT"
                target.mkdir(parents=True)
                hashes = {}
                for locale, value in words.items():
                    original = next(file for file in (root / "TEXT").iterdir() if file.name.casefold() == locale + ".gxt")
                    dictionary = target / original.name
                    dictionary.write_bytes(authored_main(dict.fromkeys(keys, value)))
                    hashes[original.name] = digest(dictionary)
                save(target.parent / "text-publication.json", {"before": {}, "after": hashes})
            if scenario == "caption-upgrade":
                # This is the shape saved before per-language captions. Keep the
                # first generated Heading key occupied in an installed dictionary.
                legacy = {"text.mode": "literal", "text.literal": "Saved Studio title",
                          "text.formatted": "~g~Dormant title~s~"}
                state.update(schema=1, revision=1, runtimeRevision=1, cursor=1, overrides={HEADING: legacy},
                             history=[dict(command="set", revision=1, element=HEADING, before={}, after=legacy)])
                with (root / "TEXT/Occupied.GxT").open("xb") as dictionary:
                    dictionary.write(authored_main({"S985BA9": "Installed key"}))
            if scenario in {"main-menu-heading-resource-typography", "main-menu-resource-typography"}:
                if RESOURCE_CAPTIONS.keys() & english.keys():
                    raise ValueError("Synthetic typography keys must be distinct from the original English keys.")
                text = root / "TEXT" / "StudioCaptions.gxt"
                with text.open("xb") as dictionary:
                    dictionary.write(authored_main(RESOURCE_CAPTIONS))
            if scenario == "main-menu-logo-appearance":
                # Exercise a prior record without the new source appearance baselines.
                originals = state["originals"][MAIN + "/image/vc_logo"]
                originals.pop("surface.opacity")
                originals.pop("image.filter")
            if scenario == "main-menu-backdrop-opacity":
                # Reopen an older source baseline without the backdrop paint owners.
                for element in list(state["originals"]):
                    if element == MAIN + "/backdrop" or element.startswith(MAIN + "/backdrop/"):
                        del state["originals"][element]
            if scenario == "main-menu-backdrop-tints":
                original = state["originals"][MAIN + "/backdrop"]
                original.pop("sp.backdrop.frameTint")
                original.pop("sp.backdrop.textureTint")
            if scenario == "main-menu-backdrop-motion":
                for field in BACKDROP_MOTION:
                    state["originals"][MAIN + "/backdrop"].pop(field)
            if scenario == "main-menu-heading":
                for field in ("header.passX", "header.passY", HEADING_SHADOW_COLOUR, "text.scaleX", "text.scaleY"):
                    state["originals"][HEADING].pop(field)
                for field in tuple(state["originals"][HEADING]):
                    if field.startswith("layout."):
                        state["originals"][HEADING].pop(field)
            if scenario == "main-menu-highlight":
                for path in ("/highlight", "/highlight/shadow"):
                    del state["originals"][MAIN + path]
            if scenario == "main-menu-cursor":
                for path in ("/cursor", "/cursor/sprite", "/cursor/shadow"):
                    del state["originals"][MAIN + path]
            if scenario == "main-menu-frames":
                for owner, fields in state["originals"].items():
                    if owner.startswith(MAIN + "/backdrop/frame/"):
                        state["originals"][owner] = {"surface.opacity": fields["surface.opacity"]}
            if scenario == "main-menu-image-resources":
                # Connect must accept a prior journal without resource baselines.
                for element in (MAIN + "/backdrop/image", MAIN + "/image/vc_logo"):
                    original = state["originals"][element]
                    original.pop("image.mask")
                    original.pop("sp.backdrop.image.texture" if element.endswith("backdrop/image") else "sp.menu.logo.texture")
            if scenario == "main-menu-image-tint":
                for element in (MAIN + "/backdrop/image", MAIN + "/image/vc_logo"):
                    state["originals"][element].pop("image.tint")
            if scenario == "main-menu-font-size":
                for original in state["originals"].values():
                    original.pop("text.size", None)
            journal = root / ".vice-city-studio/installation.json"
            if checkpoint is None:
                save(journal, state)
            else:
                accepted = checkpoint.resolve(strict=True)
                if (accepted != checkpoint or not accepted.is_relative_to(output / "editor-only")
                        or accepted.name not in ("authored-edited.json", "authored-restored.json")):
                    raise ValueError("The runtime fixture requires a retained editor acceptance journal.")
                data = accepted.read_bytes()
                verify_record(json.loads(data), base)
                journal.parent.mkdir()
                journal.write_bytes(data)
            if scenario == "caption-upgrade":
                with (parent / "legacy-journal.json").open("xb") as evidence:
                    evidence.write((root / ".vice-city-studio/installation.json").read_bytes())
            if scenario == "linked-caption-upgrade":
                with (parent / "linked-caption-before-connect.json").open("xb") as evidence:
                    evidence.write((root / ".vice-city-studio/installation.json").read_bytes())
            if scenario == "main-menu-hierarchy":
                revision = state["revision"]
                for slot, colour in enumerate(([255, 40, 30, 255], [20, 200, 255, 255])):
                    owner = MAIN + "/entry/" + str(slot)
                    for command in (dict(command="move", position=dict(x=320, y=160)),
                                    dict(command="set", field="text.color", value=colour)):
                        revision = apply(root, dict(identity=base, revision=revision, element=owner, **command))["revision"]
            if scenario in {"linked-image-precision", "element-tree-insertion", "selection-nudge", "parent-reset", "shared-image-layout", "stroke-reset", "selection-typography"}:
                def change(command, **fields):
                    return apply(root, dict(command=command, identity=base, revision=current["revision"], **fields))
                current = state
            if scenario == "linked-image-precision":
                owner = MAIN + "/backdrop/image"
                current = change("shared-create", element=owner, value="Historical image geometry")
                design, = current["sharedDesigns"]
                current = change("shared-apply", element=owner, design=design)
                for field in overrides[owner]:
                    if field in current["overrides"].get(owner, {}):
                        current = change("reset", element=owner, field=field, resetTarget="shared")
            if scenario == "element-tree-insertion":
                container = MAIN
                for _ in range(15):
                    current = change("insert", parent=container, preset="container")
                    container = current["history"][-1]["element"]
                for name in ("Screen upper sibling", "Screen lower sibling"):
                    current = change("insert", parent=container, preset="button")
                    current = change("rename", element=current["history"][-1]["element"], value=name)
                journal = json.loads((root / ".vice-city-studio/installation.json").read_bytes())
                hierarchy = hierarchy_projection(journal)
                save(parent / "expected-hierarchy.json", dict(revision=journal["revision"],
                                                              children={**hierarchy["children"], **hierarchy["parts"]}))
            if scenario == "selection-typography":
                current = change("insert", parent=MAIN, preset="menu-text-button")
                first, = current["instances"]
                current = change("shared-create", element=first, value="Studio Lettering")
                design, = current["sharedDesigns"]
                current = change("shared-apply", element=first, design=design)
                current = change("insert", parent=MAIN, preset="menu-text-button", sharedDesign=design)
                current = change("shared-set", design=design, field="text.size", value=27.46)
            if scenario == "stroke-reset":
                logo = MAIN + "/image/vc_logo"
                for field, value in (("image.fit", 3), ("surface.color", [8, 194, 73, 150]),
                                     ("surface.backImage", "FRONTEN1/background"), ("surface.fill", 2),
                                     ("surface.corner", 1), ("surface.radius", 12.35), ("surface.border", 1),
                                     ("surface.borderWidth", 4.57), ("surface.borderColor", [235, 41, 192, 222]),
                                     ("surface.borderStyle", 2), ("surface.strokePosition", 2)):
                    if field == "surface.color":
                        current = change("set", element=logo, field="surface.fill", value=1)
                    current = change("set", element=logo, field=field, value=value,
                                     imageDictionary=digest(root / "models/fronten1.txd"))
            if scenario == "parent-reset":
                rows = [MAIN+"/entry/0", MAIN+"/entry/1"]
                measurements = {owner: dict(width=width, originalWidth=width,
                                             height=11.199999643961588, originalHeight=11.199999643961588)
                                for owner, width in zip(rows, [81.8738671875, 51.89189208984375])}
                current = change("set", field="layout.sizing", value=1, elements=rows, measurements=measurements,
                                 expectedRevision=current["revision"])
                current = change("undo")
                current = change("insert", parent=MAIN, preset="container")
                group = current["history"][-1]["element"]
                current = change("hierarchy", elements=rows[:1], parent=group, index=0,
                                 expectedRevision=current["revision"])
            if scenario == "shared-image-layout":
                logo = MAIN + "/image/vc_logo"
                current = change("shared-create", element=logo, value="Artwork Style")
                design, = current["sharedDesigns"]
                current = change("shared-apply", element=logo, design=design)
                current = change("insert", parent=MAIN, preset="image", sharedDesign=design)
                image = current["history"][-1]["element"]
                current = change("set", element=image, field="image.source", value="FRONTEN1/background",
                                 imageDictionary=digest(root / "models/fronten1.txd"))
                current = change("shared-set", design=design, field="transform.rotation", value=123.456)
            if scenario == "selection-nudge":
                current = change("insert", parent=MAIN, preset="container")
                owner = current["history"][-1]["element"]
                current = change("set", element=owner, field="layout.x", value=123.456)
                current = change("hierarchy", elements=[MAIN+"/image/vc_logo"], parent=owner,
                                 index=0, expectedRevision=current["revision"])
            if scenario == "main-menu-imported-images":
                prepare_linked_reset(root,state)
            if scenario == "previous-screen-language":
                expected = {}
                for locale in ("american", "french"):
                    _, strings = main_strings((root / "TEXT" / (locale + ".gxt")).read_bytes())
                    expected[locale] = {key: hashlib.sha256(strings[key].encode()).hexdigest()
                                        for key in ("FEQ_SRW", "FEQ_SRE")}
                save(parent / "expected-prompts.json", expected)
            print(json.dumps(dict(path=str(root), overrides=overrides)), flush=True)
            sys.stdin.read()
        finally:
            aliases.close()
            shutil.rmtree(windows_io_path(root))


if __name__ == "__main__":
    lease(Path(sys.argv[1]), sys.argv[2] if len(sys.argv)>2 else "unavailable-caption",
          Path(sys.argv[3]) if len(sys.argv)>3 else None)
