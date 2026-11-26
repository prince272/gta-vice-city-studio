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
    return subprocess.check_output(["git", "--no-optional-locks", "-C", directory, *args])


def live_patch(engine, patch, *, canonical_text=False):
    # Older build checkouts have intent-to-add entries. Fresh builds leave patch additions untracked.
    # The retained diff uses seven hexadecimal digits regardless of the local object database size.
    args = ("diff", "--binary", "--abbrev=7", "--no-ext-diff", "--no-textconv")
    config = ("-c", "core.autocrlf=input" if canonical_text else "core.autocrlf=false", "-c", "core.safecrlf=false")
    unknown = {os.fsdecode(name) for name in git(engine, "ls-files", "-z", "--others", "--exclude-standard").split(b"\0")
               if name and name != b"vendor/rmlui/"}
    if not unknown:
        return git(engine, *config, *args, "HEAD", "--")
    declared = {os.fsdecode(row.split(b"\t", 2)[2]) for row in git(engine, "apply", "--numstat", "-z", patch).split(b"\0") if row}
    if unknown - declared:
        raise ValueError("The live engine contains source outside the retained patch")
    tracked = {os.fsdecode(name) for name in git(engine, *config, "diff", "--name-only", "-z", "HEAD", "--").split(b"\0") if name}
    if tracked - declared:
        raise ValueError("The live engine contains source outside the retained patch")
    parts = []
    for name in sorted(tracked | unknown):
        if name in tracked:
            parts.append(git(engine, *config, *args, "HEAD", "--", name))
        else:
            diff = subprocess.run(["git", "--no-optional-locks", *config, *args,
                                   "--no-index", "--", "/dev/null", name], cwd=engine, stdout=subprocess.PIPE)
            if diff.returncode != 1:
                raise ValueError(f"Cannot fingerprint the added engine source {name}")
            parts.append(diff.stdout)
    return b"".join(parts)


def patch_identity(engine, patch, *, legacy=False):
    retained = digest(patch)
    canonical = hashlib.sha256(live_patch(engine, patch, canonical_text=not legacy)).hexdigest()
    if canonical != retained:
        raise ValueError("The live reVC checkout differs from the retained patch")
    if legacy:
        return {"patch": retained}
    # Bind the physical build inputs independently of Git's clean filters and stat cache.
    # Nested repositories have their own pinned identity and cleanliness checks.
    tracked = git(engine, "ls-files", "--stage", "-z").split(b"\0")
    names = {entry.split(b"\t", 1)[1] for entry in tracked if entry and not entry.startswith(b"160000 ")}
    added = git(engine, "ls-files", "--others", "--exclude-standard", "-z").split(b"\0")
    names.update(name for name in added if name and name != b"vendor/rmlui/")
    physical = hashlib.sha256()
    for name in sorted(names):
        physical.update(name + b"\0")
        physical.update(bytes.fromhex(digest(engine / os.fsdecode(name))))
    return {"patch": retained, "workingSources": physical.hexdigest()}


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
    live = patch_identity(engine, patch, legacy="workingSources" not in built)
    if (git(engine, "rev-parse", "HEAD").decode().strip()!=built["upstream"] or live["patch"]!=built["patch"]
            or live.get("workingSources")!=built.get("workingSources") or digest(flags)!=built["compileCommands"]):
        raise ValueError("The live reVC checkout, retained patch or build flags differ from the compiled candidate")
    return dict(**live, compileCommands=built["compileCommands"], upstream=built["upstream"], nested=dependencies)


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
