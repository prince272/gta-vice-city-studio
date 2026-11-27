"""Account for the development checkout without traversing reparse points."""
import ctypes
from itertools import batched
import json
import os
import shutil
import stat
import struct
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / "docs/local-state"
GIB = 1024**3


def windows_io_path(path):
    """Address an absolute local or UNC file through the Windows long-path API."""
    if os.name != "nt":
        return path
    name = os.path.abspath(path)
    if name.startswith("\\\\?\\"):
        return Path(name)
    if name.startswith("\\\\"):
        return Path("\\\\?\\UNC\\" + name[2:])
    return Path("\\\\?\\" + name)


def allocated_bytes(path, size):
    if os.name != "nt":
        return path.stat().st_blocks * 512
    import msvcrt
    from ctypes import wintypes

    class StandardInfo(ctypes.Structure):
        _fields_ = [("allocation", ctypes.c_int64), ("end", ctypes.c_int64),
                    ("links", wintypes.DWORD), ("deletePending", ctypes.c_ubyte),
                    ("directory", ctypes.c_ubyte)]

    with path.open("rb") as stream:
        data = StandardInfo()
        handle = wintypes.HANDLE(msvcrt.get_osfhandle(stream.fileno()))
        if not ctypes.windll.kernel32.GetFileInformationByHandleEx(
                handle, 1, ctypes.byref(data), ctypes.sizeof(data)):
            raise ctypes.WinError()
    return data.allocation


def replace_file(source, target):
    # Windows can briefly deny replacement while another process has the
    # destination open. Keep the flushed file and retry only the rename.
    for delay in (0.025, 0.05, 0.1, 0.2, 0.4, None):
        try:
            os.replace(source, target)
            return
        except OSError as error:
            if delay is None or os.name != "nt" or getattr(error, "winerror", None) not in (5, 32, 33):
                raise
            time.sleep(delay)


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = tempfile.NamedTemporaryFile("w",encoding="utf-8",dir=path.parent,prefix=path.name+".",delete=False)
    try:
        with tmp:
            encoder = json.JSONEncoder(ensure_ascii=True, indent=2, allow_nan=False)
            # Coalesce token-sized writes while keeping large reports streamed.
            for chunks in batched(encoder.iterencode(value), 1024):
                tmp.write("".join(chunks))
            tmp.write("\n")
            tmp.flush()
            os.fsync(tmp.fileno())
        replace_file(tmp.name, path)
    finally:
        Path(tmp.name).unlink(missing_ok=True)


def linked(info):
    return stat.S_ISLNK(info.st_mode) or bool(getattr(info, "st_file_attributes", 0) & 1024)


def nt_tree(path, seen, result):
    # FILE_ID_BOTH_DIR_INFO retrieves sizes and file IDs in batches without
    # opening every SDK header and node module (or reading their contents).
    from ctypes import wintypes
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateFileW.restype = wintypes.HANDLE
    volume = path.stat().st_dev
    buffer = ctypes.create_string_buffer(65536)
    pending = [path]
    while pending:
        directory = pending.pop()
        raw = kernel.CreateFileW(str(directory), 1, 7, None, 3, 0x02200000, None)
        if raw == wintypes.HANDLE(-1).value:
            raise ctypes.WinError(ctypes.get_last_error())
        handle = wintypes.HANDLE(raw)
        try:
            while kernel.GetFileInformationByHandleEx(handle, 10, buffer, len(buffer)):
                offset = 0
                while True:
                    step, = struct.unpack_from("<I", buffer, offset)
                    logical, allocated, flags, length = struct.unpack_from("<QQII", buffer, offset + 40)
                    identity, = struct.unpack_from("<Q", buffer, offset + 96)
                    name = buffer[offset+104:offset+104+length].decode("utf-16le")
                    if name not in (".", ".."):
                        if flags & 1024:
                            result["skipped"].append((directory / name).relative_to(path).as_posix())
                        elif flags & 16:
                            pending.append(directory / name)
                        else:
                            result["files"] += 1
                            result["logical"] += logical
                            key = volume, identity
                            if key not in seen:
                                seen.add(key)
                                result["uniqueAllocated"] += allocated
                    if not step:
                        break
                    offset += step
            error = ctypes.get_last_error()
            if error != 18:  # ERROR_NO_MORE_FILES
                raise ctypes.WinError(error)
        finally:
            kernel.CloseHandle(handle)
    return result


def measure(path, seen):
    result = dict(files=0, logical=0, uniqueAllocated=0, skipped=[])
    if not path.exists():
        return result
    if os.name == "nt" and path.is_dir() and not linked(path.lstat()):
        return nt_tree(path, seen, result)
    pending = [path]
    while pending:
        item = pending.pop()
        info = item.lstat()
        if linked(info):
            result["skipped"].append(item.name)
        elif item.is_dir():
            pending.extend(item.iterdir())
        elif item.is_file():
            result["files"] += 1
            result["logical"] += info.st_size
            key = info.st_dev, info.st_ino
            if key in seen:
                continue
            seen.add(key)
            result["uniqueAllocated"] += allocated_bytes(item, info.st_size)
    return result


def preflight():
    # Both paths are fixed across runs. A refresh never deletes an ambiguous tree.
    paths = {
        "game-data": "protected connected retail inputs",
        ".git": "protected version history",
        ".vs": "existing IDE metadata, ownership deferred",
        "engine/revc": "protected upstream source and adaptations",
        "vendors": "protected dependencies and toolchain",
        "out/game-builds": "incremental reVC build, retained for next compile",
        "out/ports": "Emscripten port sources for the pinned compiler",
        "out/asset-bases": "verified independently materialized runtime inputs, reused across sessions",
        "out/qa-installation": "isolated authoring fixture, read-only resource aliases into the independent base",
        "node_modules": "local Studio build and runtime dependencies",
        "out/test-runs": "isolated test profile and evidence",
        "out/studio-build": "Studio dependencies and build",
    }
    seen = set()
    roots = {name: dict(policy=policy, **measure(ROOT / name, seen))
             for name, policy in paths.items()}
    temp = Path(tempfile.gettempdir())
    ambiguous = {p.name: measure(p, seen) for p in temp.iterdir()
                 if any(k in p.name.lower() for k in ("vice-city", "revc", "emsdk"))}
    free = shutil.disk_usage(ROOT).free
    estimate = 16 * GIB
    reserve = 8 * GIB
    save(STATE / "storage.json", dict(roots=roots, deferredTemp=ambiguous,
         freeBytes=free, tempFreeBytes=shutil.disk_usage(temp).free,
         capacityEstimateBytes=estimate, reserveBytes=reserve,
         estimateBasis="Conservative initial aggregate ceiling for one SDK, dependency set and Release build; refine from measured peaks.",
         exclusions="Directory metadata unmeasured. No registered prior jobs or disposable fixtures on initial inventory."))
    if free < estimate + reserve:
        raise RuntimeError("Insufficient free space for the initial source and build allocation")


if __name__ == "__main__":
    preflight()
