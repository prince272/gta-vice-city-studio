"""Lease read-only QA stock inputs with an independent seeded authoring journal."""
import ctypes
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
from authoring import CAPTION_KEYS, MAIN, source_originals, verify_record
from installation import direct_dictionary, resource_fingerprint, verified_english
from storage import linked, save

QA = ROOT / "out/qa-installation"
MISSING_KEY = "ZQATEST"
FALLBACK = "Café ~n~ unavailable"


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
    handle = kernel.CreateFileW(str(path), 0x10000, 7, None, 3, 0, None)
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


def seed_translation():
    overrides, history = seed_language()
    owner = MAIN + "/entry/1"
    previous = {"text.mode": "formatted", "text.formatted": "~r~Dormant~s~"}
    overrides[owner] = {**previous, "text.mode": "literal", "text.literal": "Keep ~n~ verbatim"}
    history.extend([
        dict(element=owner, before={}, after=previous, command="set", revision=2),
        dict(element=owner, before=previous, after=overrides[owner], command="set", revision=3),
    ])
    return overrides, history


def seed_preview_state():
    owner = MAIN + "/entry/1"
    values = {"state.selected.text.color": [8, 236, 90, 255]}
    return {owner: values}, [dict(element=owner, before={}, after=values, command="set", revision=1)]

def seed_font_size():
    owner = MAIN + "/entry/1"
    values = {"text.scaleX": 0.82}
    return {owner: values}, [dict(element=owner, before={}, after=values, command="set", revision=1)]


def lease(parent, scenario):
    output = ROOT / "out/test-runs/editor-only"
    if parent.parent != output or parent.resolve(strict=True) != parent:
        raise ValueError("The caption fixture belongs in its editor-only evidence directory.")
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
                os.link(source, target)
                aliases.callback(release_alias, target, source)
            overrides, history = {"unavailable-caption": seed_caption, "game-language": seed_language,
                                  "caption-translations": seed_translation,
                                  "main-menu-logo-appearance": seed_language,
                                  "main-menu-backdrop-opacity": seed_language,
                                  "main-menu-image-resources": seed_language,
                                  "main-menu-image-tint": seed_language,
                                  "main-menu-font-family": seed_font_size,
                                  "main-menu-font-size": seed_font_size,
                                  "main-menu-state-typography": seed_font_size,
                                  "hud-bank-font": seed_language,
                                  "main-menu-preview-state": seed_preview_state}[scenario]()
            base = manifest["sha256"]
            if scenario.startswith("main-menu-") and scenario != "main-menu-preview-state":
                base = resource_fingerprint([entry for entry in manifest["entries"]
                                             if not direct_dictionary(entry["path"])])
            state = dict(schema=1, base=base, revision=len(history), runtimeRevision=len(history),
                         originals=source_originals(), overrides=overrides, cursor=len(history), history=history)
            verify_record(state, base)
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
            save(root / ".vice-city-studio/installation.json", state)
            print(json.dumps(dict(path=str(root), overrides=overrides)), flush=True)
            sys.stdin.read()
        finally:
            aliases.close()
            shutil.rmtree(root)


if __name__ == "__main__":
    lease(Path(sys.argv[1]), sys.argv[2] if len(sys.argv)>2 else "unavailable-caption")
