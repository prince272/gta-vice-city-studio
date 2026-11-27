"""Canonical references to decoded, installation-owned frontend image resources."""
from collections import ChainMap
from contextvars import ContextVar
import hashlib
import json
from pathlib import Path

from installation import textures
from storage import linked

CATALOGUE = json.loads((Path(__file__).resolve().parents[2] /
                        "resources/catalogue/frontend-image-resources.json").read_text(encoding="utf-8"))
DICTIONARY = CATALOGUE["dictionary"]
RADIO_DICTIONARY = CATALOGUE["radioDictionary"]
HUD_DICTIONARY = CATALOGUE["hudDictionary"]
IMAGES = CATALOGUE["images"]
imported_catalogue = ContextVar("imported_images", default={})


def images():
    return ChainMap(imported_catalogue.get(), IMAGES)


MASKS = CATALOGUE["masks"]
OWNERS = {owner: entry for owner, entry in CATALOGUE["owners"].items() if entry["field"] is not None}
MASK_FIELD = "image.mask"
IMAGE_SOURCE = "image.source"
RESOURCE_FIELDS = {IMAGE_SOURCE, MASK_FIELD, *(entry["field"] for entry in OWNERS.values())}


def resource_baseline(owner):
    stock = OWNERS[owner]
    return {stock["field"]: stock["image"], MASK_FIELD: IMAGES[stock["image"]]["embeddedMask"]}


def validate_reference(owner, field, value, *, authored=False):
    stock = OWNERS.get(owner)
    if authored and field == IMAGE_SOURCE and (value is None or isinstance(value, str) and value in images()):
        return
    if stock and field == stock["field"] and isinstance(value, str) and value in images():
        return
    if (stock or authored) and field == MASK_FIELD and (value is None or isinstance(value, str) and value in MASKS):
        return
    raise ValueError("Choose a compatible image or mask from the connected installation.")


def resolve_image(owner, values, original):
    field = IMAGE_SOURCE if IMAGE_SOURCE in original else OWNERS[owner]["field"]
    image = images().get(values.get(field, original[field]))
    mask_id = values.get(MASK_FIELD, original[MASK_FIELD])
    if mask_id is not None:
        carrier = IMAGES[MASKS[mask_id]["carrier"]]
        if image is None or (carrier["width"], carrier["height"]) != (image["width"], image["height"]):
            raise ValueError("The mask must match the source raster dimensions.")
    return image


def validate_dictionary(entries, dictionary=DICTIONARY):
    by_name = {entry["name"].lower(): entry for entry in entries}
    for reference, image in IMAGES.items():
        if reference.split("/")[0].lower() != Path(dictionary).stem:
            continue
        actual = by_name.get(image["entry"])
        mask = MASKS[image["embeddedMask"]]["entry"] if image["embeddedMask"] else ""
        if (not actual or actual["mask"].lower() != mask
                or any(actual[key] != image[key] for key in ("width", "height", "compression"))
                or mask and not actual["hasAlpha"]):
            raise ValueError("The installed frontend artwork differs from the supported raster catalogue.")


def verify_dictionary(root, expected, references=()):
    needs_hud = any(isinstance(ref,str) and ref.startswith("HUD/") for ref in references)
    if isinstance(expected,str) and not needs_hud and not any(isinstance(ref,str) and ref.startswith("FRONTEN2/") for ref in references):
        expected = {DICTIONARY:expected}
    elif not isinstance(expected,dict) or set(expected) not in ({DICTIONARY,RADIO_DICTIONARY,HUD_DICTIONARY}, {DICTIONARY,RADIO_DICTIONARY}) or needs_hud and HUD_DICTIONARY not in expected:
        raise ValueError("Reconnect to validate the installation’s frontend artwork.")
    for dictionary, digest in expected.items():
        path = root / dictionary
        if any(linked(part.lstat()) for part in (path, path.parent)) or path.resolve() != path:
            raise ValueError("The frontend texture path changed. Reconnect to refresh it.")
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError("The frontend texture dictionary changed. Reconnect to refresh it.")
        validate_dictionary(textures(data), dictionary)
