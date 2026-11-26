"""Prepare one reusable authoring fixture backed by verified read-only *independent* bytes."""
import json
import os
from pathlib import Path
import shutil
import stat
import sys

from asset_base import ensure_directory, prepare as prepare_base
from installation import digest
from storage import ROOT, STATE, linked, preflight, save

DEST = ROOT / "out/qa-installation"


def prepare():
    preflight()
    manifest = json.loads((STATE / "installation.json").read_text())
    retail = ROOT / "game-data"
    prepare_base(retail, manifest)
    base = ROOT / "out/asset-bases" / manifest["sha256"]
    if not base.is_dir() or base.resolve() != base:
        raise ValueError("Prepare the independent runtime base before the authoring fixture")
    ensure_directory(DEST, ROOT / "out")
    copied = reused = 0
    for row in manifest["entries"]:
        relative = Path(row["path"])
        if relative.is_absolute() or ".." in relative.parts:
            raise ValueError("Unsafe manifest path")
        file = DEST / relative
        if file.exists():
            if (file.resolve() != file or linked(file.lstat()) or file.stat().st_mode & stat.S_IWRITE
                    or file.samefile(retail / relative) or digest(file) != row["sha256"]):
                raise ValueError(f"Unexpected QA input: {relative}")
            reused += row["size"]
            continue
        parent = DEST
        for part in relative.parts[:-1]:
            ensure_directory(parent / part,parent)
            parent /= part
        independent = base / relative
        if independent.is_file():
            if (independent.resolve() != independent or linked(independent.lstat()) or
                    independent.stat().st_mode & stat.S_IWRITE or digest(independent) != row["sha256"]):
                raise ValueError(f"Unverified base file: {relative}")
            os.link(independent,file)
            reused += row["size"]
        else:
            source = ROOT / "game-data" / relative
            if source.resolve() != source or digest(source) != row["sha256"]:
                raise ValueError(f"Changed game file: {relative}")
            with source.open("rb") as original, file.open("xb") as out:
                shutil.copyfileobj(original,out,1024*1024)
            file.chmod(stat.S_IREAD)
            copied += row["size"]
    # A private desktop lease checks its parent journal before and after each run.
    # Initialize a fresh parent by the same service used by Connect Game.
    sys.path.insert(0, str(ROOT / "src/services"))
    from connect import initialize, validate
    candidate = validate(DEST)
    if candidate["sha256"] != manifest["sha256"]:
        raise ValueError("QA installation differs from the protected retail inventory")
    journal = DEST / ".vice-city-studio/installation.json"
    if not journal.exists():
        initialize(DEST, candidate)
    save(STATE / "qa-installation.json", dict(base=manifest["sha256"], root=DEST.relative_to(ROOT).as_posix(),
         copied=copied,reused=reused, policy="Only the .vice-city-studio store is writable. Retail files are never linked to the fixture."))
    print(str(DEST))


if __name__=="__main__":
    prepare()
