"""Match a real embedded Windows observation to its current sources, inputs and retained files."""
import ctypes
import hashlib
import json
import os
import platform
from pathlib import Path
import subprocess
import sys

from installation import digest, inventory
from storage import ROOT, STATE


def git(directory, *args):
    return subprocess.check_output(["git", "-C", directory, "-c", "core.autocrlf=false", *args])


def source_identity(built):
    engine = ROOT / "engine/revc"
    flags = ROOT / "out/game-builds/wasm-release/compile_commands.json"
    patch = ROOT / "tools/patches/studio-diagnostics.patch"
    submodules = git(engine, "submodule", "status", "--recursive").decode().splitlines()
    dependencies = {}
    if any(not row.startswith(" ") for row in submodules):
        raise ValueError("The engine's checked-out submodule revision differs from its pin")
    for row in submodules:
        commit, name, *_ = row.split()
        dependencies[name] = commit
    dependencies["vendor/rmlui"] = built["rmlui"]
    for name, expected in dependencies.items():
        checkout = engine / name
        if git(checkout, "rev-parse", "HEAD").decode().strip()!=expected or git(checkout,"status","--porcelain"):
            raise ValueError("Unmatched nested source: " + name)
    live = hashlib.sha256(git(engine, "diff", "--binary", "HEAD", "--")).hexdigest()
    untracked = set(git(engine, "ls-files", "--others", "--exclude-standard", "--directory").decode().splitlines())
    if untracked - {"vendor/rmlui/"}:
        raise ValueError("The live engine contains source outside the retained patch")
    if (git(engine, "rev-parse", "HEAD").decode().strip()!=built["upstream"] or live!=built["patch"]
            or live!=digest(patch) or digest(flags)!=built["compileCommands"]):
        raise ValueError("The live reVC checkout, retained patch or build flags differ from the compiled candidate")
    return dict(patch=live, compileCommands=built["compileCommands"], upstream=built["upstream"], nested=dependencies)


def run_context(candidate, source):
    return dict(candidate=candidate,source=source,windows=platform.version(),python=sys.version,
                node=subprocess.check_output(["node","--version"],text=True).strip(),
                electron=digest(ROOT/"node_modules/electron/dist/electron.exe"),
                display=[ctypes.windll.user32.GetSystemMetrics(n) for n in (0,1,76,77,78,79,80)],
                dpi=ctypes.windll.user32.GetDpiForSystem(),override=os.environ.get("STUDIO_TEST_INSTALL"))


def records():
    names = ("game-data", "out/qa-installation")
    return {name:digest(file) if (file:=ROOT/name/".vice-city-studio/installation.json").is_file() else None for name in names}


def receipt_valid(receipt, context, files_root):
    if not isinstance(receipt,dict) or receipt.get("context")!=context or not receipt.get("nonce"):
        return False
    files=receipt.get("files",{})
    if not isinstance(files,dict) or "observations.json" not in files:
        return False
    for name,expected in files.items():
        if not isinstance(name,str) or Path(name).name!=name:
            return False
        file=files_root/name
        if not file.is_file() or file.resolve()!=file or digest(file)!=expected:
            return False
    return True


def can_reuse(receipt, context, root, baseline):
    if context["override"] or not receipt_valid(receipt,context,root) or records()!=receipt.get("records"):
        return False
    if inventory(ROOT/"out/qa-installation")["sha256"]!=baseline:
        return False
    warm=subprocess.run([sys.executable,ROOT/"tests/e2e/warm_inputs.py"],cwd=ROOT,capture_output=True,text=True)
    return warm.returncode==0 and json.loads(warm.stdout)==receipt.get("warm")
