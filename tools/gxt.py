"""Validate classic PC Vice City dictionaries and encode Studio-owned text."""
import hashlib
import re
import stat
import struct

from storage import linked


_CHUNK = struct.Struct("<4sI")
_TABLE = struct.Struct("<8sI")
_KEY = struct.Struct("<I8s")
_LANGUAGE_NAMES = {name.lower(): name for name in ("French", "German", "Italian", "Spanish")}
_LANGUAGE_NAMES["american"] = "English"

# Classic PC dictionaries store the game's Western character set in 16-bit
# code units. These ranges follow UnicodeToAscii in reVC's src/text/Text.cpp.
_WESTERN = {code: code + delta for start, stop, delta in (
    (128, 131, 64), (132, 141, 66), (142, 145, 68), (146, 149, 71),
    (150, 154, 73), (155, 164, 75), (165, 168, 77), (169, 204, 80),
) for code in range(start, stop + 1)}
_WESTERN.update({205: 209, 206: 241, 207: 191})


def is_dictionary_name(name):
    return len(name) > 4 and name[-4:].casefold() == ".gxt"


def _chunk(data, offset, limit, expected):
    if offset + _CHUNK.size > limit:
        raise ValueError(f"Missing {expected.decode()} chunk")
    tag, size = _CHUNK.unpack_from(data, offset)
    start = offset + _CHUNK.size
    end = start + size
    if tag != expected or end > limit:
        raise ValueError(f"Invalid {expected.decode()} chunk")
    return data[start:end], end


def _ascii_name(field):
    # Some original files contain leftover bytes after a key's NUL.
    name = field.partition(b"\0")[0]
    if not name or any(not 32 <= byte < 127 for byte in name):
        raise ValueError("Invalid table or text key")
    return name.decode("ascii")


def _strings(keys, data, western):
    if not keys or len(keys) % _KEY.size or len(data) % 2:
        raise ValueError("Invalid text key or data length")
    units = data.decode("utf-16le")
    # Index in UTF-16 units, including any surrogate pairs, as the key offsets
    # are in bytes. A key may refer into a previously stored string.
    if len(units) * 2 == len(data):
        offsets = {start: start // 2 for start, _ in _KEY.iter_unpack(keys)}
    else:
        offsets = {}
        position = 0
        for index, char in enumerate(units):
            offsets[position] = index
            position += 4 if ord(char) > 0xffff else 2
    result = {}
    for start, field in _KEY.iter_unpack(keys):
        key = _ascii_name(field)
        index = offsets.get(start)
        if start % 2 or index is None or (end := units.find("\0", index)) < 0:
            raise ValueError("Invalid or unterminated text offset")
        if key in result:
            raise ValueError("Duplicate text key")
        text = units[index:end]
        result[key] = text.translate(_WESTERN) if western else text
    return result


def main_strings(data, *, western=True, occupied=None, missions=None):
    """Validate all tables and retain scoped mission strings when requested."""
    index, table_end = _chunk(data, 0, len(data), b"TABL")
    if not index or len(index) % _TABLE.size:
        raise ValueError("Invalid table index length")
    tables = sorted((offset, raw, _ascii_name(raw)) for raw, offset in _TABLE.iter_unpack(index))
    seen = set()
    strings = None
    for i, (offset, raw, name) in enumerate(tables):
        limit = tables[i + 1][0] if i + 1 < len(tables) else len(data)
        if not table_end <= offset < limit <= len(data) or name in seen:
            raise ValueError("Invalid or duplicate table entry")
        if any(data[table_end:offset]):
            raise ValueError("Unexpected data before table")
        seen.add(name)
        if name != "MAIN":
            if data[offset:offset + 8] != raw:
                raise ValueError(f"Invalid mission table header: {name}")
            offset += 8
        keys, key_end = _chunk(data, offset, limit, b"TKEY")
        values, table_end = _chunk(data, key_end, limit, b"TDAT")
        resolved = _strings(keys, values, western)
        if occupied is not None:
            occupied.update(key.upper() for key in resolved)
        if name == "MAIN":
            strings = resolved
        elif missions is not None:
            missions[name] = resolved
    if strings is None or any(data[table_end:]):
        raise ValueError("Missing MAIN or unexpected data after the final table")
    return len(tables), strings


def authored_main(strings):
    """Encode a MAIN-only Vice City dictionary with Studio's UTF-16LE text."""
    if not strings:
        raise ValueError("An authored dictionary requires at least one caption")
    keys = bytearray()
    data = bytearray()
    for key in sorted(strings):
        if not re.fullmatch(r"[A-Z0-9_]{1,7}", key):
            raise ValueError(f"Invalid authored GXT key: {key!r}")
        text = strings[key]
        if not isinstance(text, str) or "\0" in text:
            raise ValueError(f"Invalid authored GXT value for {key}")
        keys.extend(_KEY.pack(len(data), key.encode("ascii")))
        data.extend(text.encode("utf-16le"))
        data.extend(b"\0\0")
    offset = _CHUNK.size + _TABLE.size
    return b"".join((_CHUNK.pack(b"TABL", _TABLE.size), _TABLE.pack(b"MAIN", offset),
                     _CHUNK.pack(b"TKEY", len(keys)), keys, _CHUNK.pack(b"TDAT", len(data)), data))


def discover(root, *, occupied=None, include_missions=False):
    """Return validated direct TEXT dictionaries and filename-specific diagnostics."""
    folder = root / "TEXT"
    try:
        info = folder.lstat()
        if linked(info) or not stat.S_ISDIR(info.st_mode):
            raise ValueError("TEXT must be an unlinked directory")
        paths = sorted((p for p in folder.iterdir() if is_dictionary_name(p.name)),
                       key=lambda p: (p.name.casefold(), p.name))
    except OSError as error:
        raise ValueError("Cannot read the installation's TEXT directory") from error
    languages = []
    diagnostics = []
    names = {}
    for path in paths:
        folded = path.stem.casefold()
        names[folded] = names.get(folded, 0) + 1
    for path in paths:
        try:
            folded = path.stem.casefold()
            if names[folded] > 1:
                raise ValueError("Conflicting language basenames")
            before = path.lstat()
            if linked(before) or not stat.S_ISREG(before.st_mode):
                raise ValueError("Expected an unlinked file")
            data = path.read_bytes()
            after = path.lstat()
            attributes = ("st_dev", "st_ino", "st_mode", "st_size", "st_mtime_ns", "st_ctime_ns")
            if (linked(after) or len(data) != before.st_size or
                    any(getattr(before, key) != getattr(after, key) for key in attributes)):
                raise ValueError("Dictionary changed while reading")
            keys = set() if occupied is not None else None
            missions = {} if include_missions else None
            tables, strings = main_strings(data, occupied=keys, missions=missions)
            if keys is not None:
                occupied.update(keys)
            languages.append(dict(id=path.stem, normalizedId=folded, filename=path.name,
                                  name=_LANGUAGE_NAMES.get(path.stem.casefold(), path.stem),
                                  size=len(data), sha256=hashlib.sha256(data).hexdigest(),
                                  tables=tables, strings=strings, **({"missionTables": missions} if include_missions else {})))
        except (OSError, ValueError) as error:
            if isinstance(error, OSError):
                diagnostics.append(dict(filename=path.name, normalizedId=folded, message="Cannot read dictionary", retryRead=True))
            else:
                diagnostics.append(dict(filename=path.name, normalizedId=folded, message=str(error)))
    return dict(languages=languages, diagnostics=diagnostics)
