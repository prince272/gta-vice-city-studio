"""Canonical references to decoded, installation-owned frontend image resources."""
import hashlib
import json
from pathlib import Path

from installation import textures
from storage import linked

CATALOGUE = json.loads((Path(__file__).resolve().parents[2] /
                        "resources/catalogue/frontend-image-resources.json").read_text(encoding="utf-8"))
DICTIONARY = CATALOGUE["dictionary"]
IMAGES = CATALOGUE["images"]
MASKS = CATALOGUE["masks"]
OWNERS = {owner: entry for owner, entry in CATALOGUE["owners"].items() if entry["field"] is not None}
MASK_FIELD = "image.mask"
RESOURCE_FIELDS = {MASK_FIELD, *(entry["field"] for entry in OWNERS.values())}


def resource_baseline(owner):
    stock = OWNERS[owner]
    return {stock["field"]: stock["image"], MASK_FIELD: IMAGES[stock["image"]]["embeddedMask"]}


def validate_reference(owner, field, value):
    stock = OWNERS.get(owner)
    if stock and field == stock["field"] and isinstance(value, str) and value in IMAGES:
        return
    if stock and field == MASK_FIELD and (value is None or isinstance(value, str) and value in MASKS):
        return
    raise ValueError("Choose a compatible image or mask from the connected installation.")


def resolve_image(owner, values, original):
    field = OWNERS[owner]["field"]
    image = IMAGES[values.get(field, original[field])]
    mask_id = values.get(MASK_FIELD, original[MASK_FIELD])
    if mask_id is not None:
        carrier = IMAGES[MASKS[mask_id]["carrier"]]
        if (carrier["width"], carrier["height"]) != (image["width"], image["height"]):
            raise ValueError("The mask must match the source raster dimensions.")
    return image


def validate_dictionary(entries):
    by_name = {entry["name"].lower(): entry for entry in entries}
    for image in IMAGES.values():
        actual = by_name.get(image["entry"])
        mask = MASKS[image["embeddedMask"]]["entry"] if image["embeddedMask"] else ""
        if (not actual or actual["mask"].lower() != mask
                or any(actual[key] != image[key] for key in ("width", "height", "compression"))
                or mask and not actual["hasAlpha"]):
            raise ValueError("The installed frontend artwork differs from the supported raster catalogue.")


def verify_dictionary(root, expected):
    path = root / DICTIONARY
    if any(linked(part.lstat()) for part in (path, path.parent)) or path.resolve() != path:
        raise ValueError("The frontend texture path changed. Reconnect to refresh it.")
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("The frontend texture dictionary changed. Reconnect to refresh it.")
    validate_dictionary(textures(data))
