"""Verify the Windows icon image resources in a locally built EXE or NSIS installer."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import struct

import pefile


def icon_frames(icon):
    data = icon.read_bytes()
    reserved, kind, count = struct.unpack_from("<HHH", data)
    if reserved or kind != 1 or not count:
        raise ValueError(f"Invalid Windows icon: {icon}")
    frames = {}
    for index in range(count):
        w, h, _, _, _, _, length, start = struct.unpack_from("<BBBBHHII", data, 6 + 16 * index)
        if w != h or start + length > len(data):
            raise ValueError(f"Invalid frame {index} in {icon}")
        frames[w or 256] = data[start:start + length]
    return frames


def check(path, expected):
    def payload(resource):
        info = resource.directory.entries[0].data.struct
        return executable.get_data(info.OffsetToData, info.Size)
    with pefile.PE(str(path), fast_load=True) as executable:
        executable.parse_data_directories(directories=[pefile.DIRECTORY_ENTRY["IMAGE_DIRECTORY_ENTRY_RESOURCE"]])
        resources = {entry.id: entry for entry in executable.DIRECTORY_ENTRY_RESOURCE.entries}
        images = {entry.id: payload(entry) for entry in resources[3].directory.entries}
        groups = []
        for entry in resources[14].directory.entries:
            group = payload(entry)
            _, kind, count = struct.unpack_from("<HHH", group)
            if kind != 1 or len(group) != 6 + 14 * count:
                raise ValueError(f"Invalid icon group in {path}")
            matches = []
            for offset in range(6, len(group), 14):
                w, h, _, _, _, _, size, image = struct.unpack_from("<BBBBHHIH", group, offset)
                if w == h and size == len(images[image]) and images[image] == expected.get(w or 256):
                    matches.append(w or 256)
            groups.append({"id": entry.id, "matchedSizes": sorted(matches)})
    if not any(group["matchedSizes"] == sorted(expected) for group in groups):
        raise ValueError(f"No icon group in {path} contains every exact Studio frame")
    return {"file": path.name, "sha256": sha256(path.read_bytes()).hexdigest(), "groups": groups}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--icon", type=Path, default=Path("build/icon.ico"))
    cli.add_argument("executables", type=Path, nargs="+")
    args = cli.parse_args()
    print(json.dumps([check(path, icon_frames(args.icon)) for path in args.executables], indent=2))
