"""Read compatible player clumps from the connected classic PC model archive."""
import base64
import hashlib
import json
import math
import re
import struct
import sys
from pathlib import Path


MODEL_PREFIX = "models/gta3.img#"
MODEL_NAME = re.compile(r"player[\w-]*\.dff", re.ASCII)


def regular(root, relative):
    path = root / relative
    if path.resolve() != path or not path.is_file():
        raise ValueError("The connected skin resource is missing or its path changed.")
    return path


def chunk(data, start, end, kind):
    while start + 12 <= end:
        code, length, version = struct.unpack_from("<III", data, start)
        limit = start + 12 + length
        if limit > end:
            break
        if code == kind:
            return start+12, limit, version
        start = limit
    raise ValueError("Incomplete or unsupported player model chunk.")


def geometry(data, mesh):
    start, end, _ = chunk(data, 0, len(data), 16)
    def child(bounds, code):
        return chunk(data, bounds[0], bounds[1], code)
    def number(offset):
        return struct.unpack_from("<I", data, offset)[0]
    clump = start, end
    geometries = child(clump, 0x1a)
    geom = child(geometries, 15)
    header = child(geom, 1)
    frames = child(child(clump, 14), 1)
    attachment = child(child(clump, 0x14), 1)
    materials = child(child(geom, 8), 1)
    if (number(child(clump, 1)[0]) != 1 or number(child(geometries, 1)[0]) != 1
            or number(materials[0]) != 1 or number(frames[0]) < 1
            or struct.unpack_from("<II", data, attachment[0]) != (0, 0)):
        raise ValueError("Choose a single-atomic, single-material player clump attached to its root.")
    root = struct.unpack_from("<12fi", data, frames[0]+4)
    if root != (1,0,0,0,1,0,0,0,1,0,0,0,-1):
        raise ValueError("The player model root is incompatible with the preview camera.")
    off, limit, version = header
    flags, triangles, vertices, morphs = struct.unpack_from("<IIII", data, off)
    if flags != 0x10037 or morphs != 1 or not 1 <= vertices <= 65535 or not 1 <= triangles <= 200000:
        raise ValueError("The preview needs a player mesh with positions, normals and one texture coordinate set.")
    library = 0x30000 + ((version >> 14) & 0x3ff00) + ((version >> 16) & 0x3f)
    uv = off + (28 if library < 0x34000 else 16)
    faces = uv + vertices*8
    target = faces + triangles*8
    position = target + 24
    if position + vertices*24 > limit or struct.unpack_from("<II",data,target+16) != (1,1):
        raise ValueError("Incomplete player model vertices.")
    attributes = bytearray(vertices*32) if mesh else None
    for i in range(vertices):
        p = position+i*12
        values = (*struct.unpack_from("<3f",data,p), *struct.unpack_from("<3f",data,p+vertices*12),
                  *struct.unpack_from("<2f",data,uv+i*8))
        if not all(map(math.isfinite, values)):
            raise ValueError("Invalid player model vertex.")
        if mesh:
            struct.pack_into("<8f",attributes,i*32,*values)
    indices = bytearray(triangles*6) if mesh else None
    for i in range(triangles):
        c,b,material,a = struct.unpack_from("<4H",data,faces+i*8)
        if material or max(a,b,c) >= vertices:
            raise ValueError("Invalid player model triangle or material.")
        if mesh:
            struct.pack_into("<3H",indices,i*6,a,b,c)
    result = {"sha256":hashlib.sha256(data[:end]).hexdigest()}
    if mesh:
        result.update(attributes=base64.b64encode(attributes).decode("ascii"), indices=base64.b64encode(indices).decode("ascii"))
    return result


def read_models(root, selected=None, *, mesh=False, directory_hash=None, archive_hash=None):
    if selected and (not selected.startswith(MODEL_PREFIX) or not MODEL_NAME.fullmatch(selected[len(MODEL_PREFIX):])):
        raise ValueError("Choose a compatible model from the connected player archive.")
    path = regular(root, "models/gta3.dir")
    if path.stat().st_size > 8*1024*1024:
        raise ValueError("Unsupported model archive directory.")
    directory = path.read_bytes()
    if len(directory)%32 or directory_hash and hashlib.sha256(directory).hexdigest() != directory_hash:
        raise ValueError("The model archive directory changed. Reconnect to refresh it.")
    results = []
    with regular(root,"models/gta3.img").open("rb") as archive:
        if archive_hash and hashlib.file_digest(archive,"sha256").hexdigest() != archive_hash:
            raise ValueError("The connected player model archive changed. Reconnect to refresh it.")
        for sector, count, name_bytes in struct.iter_unpack("<II24s",directory):
            name = name_bytes.split(b"\0")[0].decode("latin1").lower()
            ref = MODEL_PREFIX + name
            if not MODEL_NAME.fullmatch(name) or selected and selected != ref:
                continue
            try:
                if not 1 <= count <= 8192:
                    raise ValueError("Unsupported size for this player clump.")
                archive.seek(sector*2048)
                data=archive.read(count*2048)
                if len(data) != count*2048:
                    raise ValueError("The player archive is incomplete.")
                result = {"name":name,"id":ref,**geometry(data,mesh)}
                if selected:
                    return result
            except (ValueError,struct.error) as error:
                if selected:
                    raise ValueError(str(error)) from error
                result={"name":name,"id":ref,"error":str(error)}
            results.append(result)
    if selected:
        raise ValueError("The selected player clump is missing from the model archive.")
    return results


if __name__ == "__main__":
    request=json.load(sys.stdin)
    try:
        result = read_models(Path(sys.argv[1]).resolve(), request.get("selected"), mesh=bool(request.get("selected")),
                             directory_hash=request["directoryHash"], archive_hash=request["archiveHash"])
    except (OSError, ValueError, struct.error) as error:
        raise SystemExit(str(error)) from None
    print(json.dumps(result))
