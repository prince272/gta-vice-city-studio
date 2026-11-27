"""Materialize a single content-identified, independent base for the game host."""
import json
import os
import re
import shutil
import stat
import sys
from pathlib import Path

from installation import digest
from storage import ROOT, GIB, linked


def runtime_resource(relative):
    return (relative.parts[0].lower() in ("anim", "audio", "data", "models", "skins", "text", "txd")
            and relative.suffix.lower() not in (".exe", ".dll", ".asi", ".ini", ".nfo"))


def ensure_directory(path, parent):
    path.mkdir(exist_ok=True)
    if path.parent != parent or linked(path.lstat()) or path.resolve() != path:
        raise ValueError(f"Unsafe asset cache directory: {path}")


def active_embedded_fixture(root):
    """Recognize the authorized runner's active private QA source directory."""
    from delivery_receipts import ATTEMPT, Decisions

    runs = ROOT / "out/test-runs"
    if not root.is_relative_to(runs):
        return False
    parts = root.relative_to(runs).parts
    if len(parts) == 3 and parts[0] == "shared-gate-a" and parts[-1].startswith("embedded-shared-"):
        stage, screen, attempt = "A", None, parts[1]
    elif len(parts) == 4 and parts[0] == "embedded-play" and parts[-1].startswith("embedded-screen-"):
        stage = "play"
        screen, attempt = parts[1:3]
    else:
        return False
    if not ATTEMPT.fullmatch(attempt):
        return False
    decision = Decisions(ROOT, ROOT / "docs/local-state").read(stage, screen)
    return decision.get("attempt") == attempt and decision["status"] == "In Progress"


def prepare(root, manifest):
    fingerprint = manifest["sha256"]
    if not re.fullmatch("[0-9a-f]{64}", fingerprint):
        raise ValueError("Invalid asset manifest identity")
    cache = ROOT / "out/asset-bases" / fingerprint
    for directory in (ROOT / "out", cache.parent, cache):
        ensure_directory(directory, directory.parent)
    fixture = active_embedded_fixture(root)
    copied = reused = 0
    for row in manifest["entries"]:
        rel = Path(row["path"])
        if rel.is_absolute() or ".." in rel.parts or any(":" in p for p in rel.parts):
            raise ValueError("Unsafe asset path")
        if not runtime_resource(rel):
            continue
        file = cache / rel
        source = root / rel
        if source.resolve() != source or linked(source.lstat()):
            raise ValueError("Game input path changed")
        parent = cache
        for part in rel.parts[:-1]:
            ensure_directory(parent / part, parent)
            parent /= part
        if not file.exists():
            if shutil.disk_usage(cache).free < row["size"] + 8 * GIB:
                raise ValueError("Insufficient space for the read-only runtime base")
            # Publish with a no-overwrite rename on Windows; a failed copy never becomes a valid base entry.
            import tempfile
            with tempfile.NamedTemporaryFile(dir=parent, delete=False) as handle:
                pending = Path(handle.name)
                try:
                    with source.open("rb") as input_file:
                        shutil.copyfileobj(input_file, handle, 1024 * 1024)
                    handle.flush()
                    os.fsync(handle.fileno())
                except BaseException:
                    handle.close()
                    pending.unlink()
                    raise
            try:
                # Count bytes actually copied even when another publisher wins the rename.
                copied += pending.stat().st_size
                if digest(pending) != row["sha256"]:
                    raise ValueError(f"Connected resource changed: {rel}")
                try:
                    os.rename(pending, file)
                    file.chmod(stat.S_IREAD)
                except FileExistsError:
                    pass
            finally:
                pending.unlink(missing_ok=True)
        else:
            reused += row["size"]
        info = file.stat()
        if info.st_nlink > 1:
            alias = ROOT / "out/qa-installation" / rel
            # A native attempt can attach one isolated journal to the same
            # read-only inputs. Require both known aliases and no extra link.
            links = 3 if fixture and source.samefile(file) else 2
            if (info.st_nlink != links or info.st_mode & stat.S_IWRITE or not alias.is_file()
                    or alias.resolve() != alias or not file.samefile(alias)):
                raise ValueError(f"Unexpected alias in runtime base: {rel}")
        if linked(file.lstat()) or digest(file) != row["sha256"]:
            raise ValueError(f"Invalid retained runtime base: {rel}")
    return dict(base=str(cache), copied=copied, reused=reused)


if __name__ == "__main__":
    print(json.dumps(prepare(Path(sys.argv[1]), json.load(sys.stdin))))
