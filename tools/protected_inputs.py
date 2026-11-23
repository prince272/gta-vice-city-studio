"""Fingerprint ordinary player saves and settings without creating a user directory."""
import ctypes
import hashlib
import json
from pathlib import Path

from installation import digest
from storage import linked


def player_state():
    documents = ctypes.create_unicode_buffer(32768)
    # CSIDL_PERSONAL | CSIDL_FLAG_DONT_VERIFY. Never pass CSIDL_FLAG_CREATE.
    result = ctypes.windll.shell32.SHGetFolderPathW(None, 0x4005, None, 0, documents)
    if result or not documents.value:
        raise OSError(f"Windows Documents path lookup failed ({result})")
    root = Path(documents.value) / "GTA Vice City User Files"
    rows = []
    existed = root.exists()
    if existed:
        if linked(root.lstat()):
            raise ValueError("Player directory is linked and cannot be verified")
        for directory, folders, files in root.walk(follow_symlinks=False):
            for name in sorted(folders + files):
                item = directory / name
                if linked(item.lstat()):
                    raise ValueError("Cannot fingerprint a linked player file")
                row = [item.relative_to(root).as_posix()]
                if item.is_file():
                    row.extend([item.stat().st_size, item.stat().st_mtime_ns, digest(item)])
                rows.append(row)
    checksum = hashlib.sha256(json.dumps(sorted(rows), ensure_ascii=True).encode()).hexdigest()
    return dict(directory=root.name, existed=existed, entries=len(rows), sha256=checksum)
