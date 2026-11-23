"""Lease a disposable QA journal containing a formerly valid English key."""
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
from authoring import CAPTION_KEYS, source_originals, verify_record
from installation import verified_english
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


def lease(parent):
    output = ROOT / "out/test-runs/editor-only"
    if parent.parent != output or parent.resolve(strict=True) != parent:
        raise ValueError("The caption fixture belongs in its editor-only evidence directory.")
    manifest = json.loads((ROOT / "docs/local-state/installation.json").read_text(encoding="utf-8"))
    _, english = verified_english(QA)
    if MISSING_KEY in english:
        raise ValueError("The seeded compatibility key must be absent from the verified dictionary.")
    root = Path(tempfile.mkdtemp(prefix="unavailable-caption-", dir=parent))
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
            base = manifest["sha256"]
            state = dict(schema=1, base=base, revision=len(history), runtimeRevision=len(history),
                         originals=source_originals(), overrides=overrides, cursor=len(history), history=history)
            verify_record(state, base)
            save(root / ".vice-city-studio/installation.json", state)
            print(json.dumps(dict(path=str(root), overrides=overrides)), flush=True)
            sys.stdin.read()
        finally:
            aliases.close()
            shutil.rmtree(root)


if __name__ == "__main__":
    lease(Path(sys.argv[1]))
