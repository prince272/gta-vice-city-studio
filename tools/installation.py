"""Read-only PC Vice City resource inventory. Reports contain no asset contents."""
import hashlib
import json
import struct
from pathlib import Path

from gxt import is_dictionary_name, main_strings
from storage import ROOT, STATE, linked, save


def digest(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def archive(directory, image):
    records = directory.read_bytes()
    length = image.stat().st_size
    if not records or len(records) % 32:
        raise ValueError(f"Invalid DIR length: {directory.name}")
    for sector, count, name in struct.iter_unpack("<II24s", records):
        if not count or not name[0] or (sector + count) * 2048 > length:
            raise ValueError(f"Invalid IMG extent in {directory.name}: {name!r}")
    return len(records) // 32


# Whole-file fingerprints of the inspected classic PC dictionaries in this
# installation. The English digest covers mission tables as well as MAIN.
ENGLISH_GXT = "5a779f819502afa6b5d1d820bda212518df8e930194912a8e93012a08ae3e41b"
TRANSLATED_GXT = {
    "794c1b20ab77ba6fa9e0d24e8b0413776a950bced7dc974917b332976326ec9f": "French",
    "97e5b2b2136381767ea32fb2e81a1242d3475a5816601615fc5cadd41f8f8b9c": "German",
    "7300bdfe42b5f68352114a353b4b5c2e0bb714c878c6ff868629d0baf355f7a1": "Italian",
    "24304c1fdd710260d0c9e985f1197997628bcac8fb9b5a45001f8d0ae622718a": "Spanish",
}


def direct_dictionary(path):
    parts = path.split("/")
    return len(parts) == 2 and parts[0].casefold() == "text" and is_dictionary_name(parts[1])


def resource_fingerprint(entries):
    return hashlib.sha256(json.dumps(entries, separators=(",", ":")).encode()).hexdigest()


def verified_english(root):
    folder = root / "text"
    path = folder / "american.gxt"
    if not path.is_file():
        raise ValueError("Choose a classic PC installation containing TEXT/AMERICAN.GXT")
    if linked(folder.lstat()) or linked(path.lstat()):
        raise ValueError("Choose an installation with an unlinked English text resource")
    data = path.read_bytes()
    identity = hashlib.sha256(data).hexdigest()
    language = TRANSLATED_GXT.get(identity)
    if language:
        raise ValueError(f"TEXT/AMERICAN.GXT contains {language} text. Choose an installation with the original English text.")
    try:
        _, strings = main_strings(data)
    except (ValueError, KeyError, struct.error) as error:
        raise ValueError("Cannot read TEXT/AMERICAN.GXT. Choose an installation with intact English text.") from error
    if identity != ENGLISH_GXT:
        raise ValueError("Unverified TEXT/AMERICAN.GXT. Choose an installation with the original English text for the supported PC edition.")
    return identity, strings


def validate_raster_levels(data, offset, limit, fmt, width, height, levels, compression):
    if not width or not height or not levels:
        raise ValueError(f"Invalid native texture dimensions or level count at byte {offset - 8}")
    # The D3D8 reader consumes a BGRA palette before the length-prefixed levels.
    palette_entries = 32 if fmt & 0x4000 else 256 if fmt & 0x2000 else 0
    palette_size = 4 * palette_entries
    if offset + palette_size > limit:
        raise ValueError(f"Texture palette at byte {offset} requires {palette_size} bytes, {limit - offset} available")
    offset += palette_size
    for level in range(levels):
        if offset + 4 > limit:
            raise ValueError(f"Missing texture level {level} size at byte {offset}")
        size, = struct.unpack_from("<I", data, offset)
        offset += 4
        if size == 0 or offset + size > limit:
            raise ValueError(f"Texture level {level} at byte {offset} declares {size} bytes, {limit - offset} available")
        # Compare indexed and DXT payloads with the pinned D3D8 level sizes.
        expected = None
        if compression in (1, 2, 3, 4, 5):
            expected = ((width + 3) // 4) * ((height + 3) // 4) * (8 if compression == 1 else 16)
        elif not compression and palette_entries:
            expected = width * height
        if expected is not None and size != expected:
            raise ValueError(f"Texture level {level} at byte {offset} requires {expected} bytes, declared {size}")
        offset += size
        width, height = max(1, width // 2), max(1, height // 2)


def textures(data):
    def chunks(start, end):
        while start < end:
            if start + 12 > end:
                raise ValueError("Truncated RenderWare chunk header")
            kind, length, _version = struct.unpack_from("<III", data, start)
            first = start + 12
            start = first + length
            if start > end:
                raise ValueError("Truncated RenderWare chunk")
            yield kind, first, start

    kind, first, end = next(chunks(0, len(data)), (None, 0, 0))
    if kind != 0x16:
        raise ValueError("Expected a RenderWare TXD dictionary")
    items = []
    for kind, first, end in chunks(first, end):
        if kind != 0x15:
            continue
        kind, start, limit = next(chunks(first, end), (None, 0, 0))
        if kind != 1 or limit - start < 88:
            raise ValueError("Malformed native texture")
        platform, = struct.unpack_from("<I", data, start)
        if platform != 8:
            raise ValueError(f"Unsupported native texture platform {platform}")
        def name(position):
            return data[position:position+32].split(b"\0", 1)[0].decode("cp1252")
        fmt, alpha, w, h, depth, mip, _, compression = struct.unpack_from("<IIHHBBBB", data, start+72)
        validate_raster_levels(data, start + 88, limit, fmt, w, h, mip, compression)
        items.append(dict(name=name(start+8), mask=name(start+40), width=w, height=h,
                          rasterFormat=fmt, hasAlpha=bool(alpha), depth=depth, mips=mip, compression=compression))
    if not items:
        raise ValueError("Empty texture dictionary")
    return items


def inventory(root, dictionaries=None):
    from concurrent.futures import ThreadPoolExecutor

    if linked(root.lstat()):
        raise ValueError("Installation root is a link")
    for known in ("data/gta_vc.dat", "models/gta3.img", "text/american.gxt"):
        if not (root / known).is_file():
            raise ValueError(f"Choose a classic PC Vice City installation containing {known}")
    entries = []
    by_name = {}
    resources = []
    for directory, folders, files in root.walk():
        if directory == root:
            folders[:] = [n for n in folders if n.lower() != ".vice-city-studio"]
        if dictionaries is not None and directory.parent == root and directory.name.casefold() == "text":
            folders[:] = [name for name in folders if not is_dictionary_name(name)]
            files = [name for name in files if not is_dictionary_name(name)]
            for language in dictionaries:
                name = language["filename"]
                relative = f"{directory.name}/{name}"
                by_name[relative.lower()] = directory / name
                entries.append(dict(path=relative, size=language["size"], sha256=language["sha256"]))
        for name in folders + files:
            if linked((directory / name).lstat()):
                raise ValueError(f"Unexpected link: {(directory / name).relative_to(root)}")
        for name in files:
            path = directory / name
            relative = path.relative_to(root).as_posix()
            if relative.lower() in by_name:
                raise ValueError(f"Ambiguous game path: {relative}")
            by_name[relative.lower()] = path
            entry = dict(path=relative, size=path.stat().st_size)
            entries.append(entry)
            resources.append((entry, path))
    # Start long reads first. The canonical manifest order is independent of I/O order.
    resources.sort(key=lambda item: item[0]["size"], reverse=True)
    with ThreadPoolExecutor(max_workers=4) as readers:
        hashes = readers.map(digest, (path for _, path in resources))
        for (entry, _), checksum in zip(resources, hashes):
            entry["sha256"] = checksum
    entries.sort(key=lambda entry: entry["path"].casefold())
    required = ("gta-vc.exe", "data/main.scm", "anim/ped.ifp", "models/hud.txd",
                "models/fronten1.txd", "models/fronten2.txd", "models/fonts.txd",
                "audio/sfx.raw", "audio/sfx.sdt")
    for name in required:
        if name not in by_name or not by_name[name].stat().st_size:
            raise ValueError(f"Missing or empty installed resource: {name}")
    refs = []
    for dat in ("data/default.dat", "data/gta_vc.dat"):
        for line in by_name[dat].read_text(encoding="cp1252").splitlines():
            parts = line.partition("#")[0].split()
            if parts and parts[0] in ("IDE", "IPL", "COLFILE", "TEXDICTION", "MODELFILE"):
                name = parts[-1].lower().replace("\\", "/")
                if name not in by_name:
                    raise ValueError(f"{dat}: unresolved {name}")
                refs.append(name)
    archives = {k: archive(by_name[k + ".dir"], by_name[k + ".img"])
                for k in ("models/gta3", "anim/cuts")}
    if dictionaries is None:
        tables, english = main_strings(by_name["text/american.gxt"].read_bytes())
    else:
        english_dictionary = next(item for item in dictionaries if item["id"].casefold() == "american")
        tables, english = english_dictionary["tables"], english_dictionary["strings"]
    fingerprint = resource_fingerprint(entries)
    project_entries = [entry for entry in entries if not direct_dictionary(entry["path"])]
    artwork = {}
    for name in ("fronten1", "fronten2", "fonts", "hud"):
        resource = f"models/{name}.txd"
        try:
            artwork[name] = textures(by_name[resource].read_bytes())
        except ValueError as error:
            raise ValueError(f"{resource}: {error}") from error
    return dict(schema=1, sha256=fingerprint, projectIdentity=resource_fingerprint(project_entries),
                files=len(entries), bytes=sum(x["size"] for x in entries),
                operations=["read"], authoredStorePresent=(root / ".vice-city-studio").exists(),
                datReferences=refs, archiveEntries=archives, englishTables=tables,
                frontendTextures=artwork,
                englishMainKeys=len(english), menuRow=english["FEP_OPT"], menuTitle=english["FET_OPT"],
                entries=entries)


