"""Read-only signatures for the installed assets, independent runtime base and Ninja build."""
import hashlib
import json
from pathlib import Path
import stat
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
from asset_base import runtime_resource
from installation import digest, inventory
from protected_inputs import player_state
from storage import ROOT, STATE, linked


def snapshot():
    retail = inventory(ROOT / "game-data")
    base = ROOT / "out/asset-bases" / retail["sha256"]
    expected = {r["path"]: r for r in retail["entries"] if runtime_resource(Path(r["path"]))}
    assert base.is_dir() and base.resolve() == base
    entries = []
    for directory, folders, files in base.walk():
        for name in folders + files:
            path = directory / name
            assert not linked(path.lstat()), path
        for name in files:
            path = directory / name
            key = path.relative_to(base).as_posix()
            row = expected.pop(key)
            info = path.stat()
            assert not info.st_mode & stat.S_IWRITE and not path.samefile(ROOT / "game-data" / key)
            checksum = digest(path)
            assert checksum == row["sha256"] and info.st_size == row["size"], key
            entries.append([key, checksum, info.st_size, info.st_ino, info.st_mtime_ns])
    assert not expected
    signature = hashlib.sha256(json.dumps(sorted(entries)).encode()).hexdigest()
    build = ROOT / "out/game-builds/wasm-release"
    record = json.loads((STATE / "engine-build.json").read_text())
    products = {**record["artifacts"], "studio-design.wasm": record["design"], "studio-design.mjs": record["designLoader"]}
    built = {}
    for name, wanted in products.items():
        path = build / "src" / name
        actual = digest(path)
        assert actual == wanted, name
        built[name] = [actual, str(path.stat().st_mtime_ns)]
    return dict(retail=retail["sha256"], player=player_state(), base=signature, files=len(entries),
                bytes=sum(row[2] for row in entries), artifacts=built, ninjaLog=digest(build / ".ninja_log"))


if __name__ == "__main__":
    print(json.dumps(snapshot()))
