"""Atomic, installation-owned Main Menu authoring transactions."""
import json
import msvcrt
import hashlib
import os
import re
import sys
import tempfile
import unicodedata
from copy import deepcopy
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from contextlib import contextmanager, nullcontext
from pathlib import Path
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
from storage import linked, save
from installation import verified_english
from gxt import authored_main, discover, is_dictionary_name, main_strings
from image_resources import (MASK_FIELD, OWNERS as IMAGE_OWNERS, RESOURCE_FIELDS, resource_baseline,
                             resolve_image, validate_reference, verify_dictionary)

CATALOGUE = Path(__file__).resolve().parents[2] / "resources/catalogue"
FIELDS = json.loads((CATALOGUE / "main-menu-fields.json").read_text())
HUD_CAPTIONS = json.loads((CATALOGUE / "hud-bank-captions.json").read_text())
FIELDS.update({element: {"text.size": HUD_CAPTIONS["fontSize"]} for element in HUD_CAPTIONS["owners"]})
SOURCE_MOVABLE = {element for element, specs in FIELDS.items() if "layout.x" in specs}
PRESETS = json.loads((CATALOGUE / "element-presets.json").read_text())
MAIN = "MENUPAGE_START_MENU"
GAME = "game"
LANGUAGE = "game.language"
DEFAULT_LANGUAGE = "american"
SCOPE_STORES = {"runtime": "overrides", "editor": "editor", "project": "project"}
MENU = next(screen for screen in json.loads((CATALOGUE / "wasm-menus.json").read_text())["screens"] if screen["id"] == MAIN)
ROW_IDS = [entry["id"] for entry in MENU["entries"]]
HEADING = MAIN + "/heading"
CAPTION_KEYS = {HEADING: MENU["titleKey"], **{entry["id"]: entry["captionKey"] for entry in MENU["entries"]}}
FONT_OWNERS = CAPTION_KEYS.keys() | HUD_CAPTIONS["owners"].keys()
TEXT_MODE, TEXT_KEY, TEXT_LITERAL, TEXT_FORMATTED, TEXT_FALLBACK = (
    "text.mode", "text.key", "text.literal", "text.formatted", "text.fallback")
TEXT_FIELDS = {TEXT_MODE, TEXT_KEY, TEXT_LITERAL, TEXT_FORMATTED, TEXT_FALLBACK}
TEXT_CAPTION = "text.caption"
TEXT_LANGUAGE_MODES = "text.languageModes"
INSTANCE = "core.instance"
ACTION, TRIGGER, TARGET = "behavior.action", "behavior.trigger", "behavior.target"
BEHAVIOR_FIELDS = {ACTION, TRIGGER, TARGET}
CHANGE_MENU = "MENUACTION_CHANGEMENU"
MENU_TARGETS = {entry["target"] for entry in MENU["entries"] if entry["action"] == CHANGE_MENU}
TRANSLATABLE_FIELDS = {TEXT_LITERAL, TEXT_FORMATTED}
CAPTION_CONTENT = {"literal": TEXT_LITERAL, "formatted": TEXT_FORMATTED}
APPEARANCE = json.loads((CATALOGUE / "main-menu-appearance.json").read_text())
TEXT_COLOUR = APPEARANCE["baseField"]
IMAGE_TINT = APPEARANCE["imageTint"]["field"]
OPACITY = "surface.opacity"
TEXTURE_FILTER = "image.filter"
TEXTURE_ADDRESS = "image.address"
ADDRESS_WRAP = 1
IMAGE_FIT = "image.fit"
IMAGE_ALIGNMENT_FIELDS = ("image.alignX", "image.alignY")
IMAGE_CROP_X, IMAGE_CROP_Y, IMAGE_CROP_WIDTH, IMAGE_CROP_HEIGHT = (
    "image.cropX", "image.cropY", "image.cropWidth", "image.cropHeight")
IMAGE_CROP_FIELDS = (IMAGE_CROP_X, IMAGE_CROP_Y, IMAGE_CROP_WIDTH, IMAGE_CROP_HEIGHT)
IMAGE_STRETCH = 0
IMAGE_TILE = 4
STATE_COLOURS = {f'state.{state["id"]}.{TEXT_COLOUR}' for state in APPEARANCE["states"]}
APPEARANCE_FIELDS = {TEXT_COLOUR, IMAGE_TINT, *STATE_COLOURS}
CAPTION_FORMAT = json.loads((CATALOGUE / "menu-caption-format.json").read_text())
CAPTION_TOKENS = {*CAPTION_FORMAT["colours"], CAPTION_FORMAT["lineBreak"], CAPTION_FORMAT["resetColour"]}
PLACEMENT, X, Y = "layout.placement", "layout.x", "layout.y"
AUTOMATIC, EXPLICIT, AUTOMATIC_Y = 0, 1, 2
SIZING, WIDTH, HEIGHT = "layout.sizing", "layout.width", "layout.height"
CONTENT, FIXED = 0, 1
HIT_AREA = "input.hitBounds"
SOURCE_HIT, ELEMENT_BOUNDS, INSET_HIT = 0, 1, 2
INSET_LEFT, INSET_TOP, INSET_RIGHT, INSET_BOTTOM = (
    "input.insetLeft", "input.insetTop", "input.insetRight", "input.insetBottom")
INSETS = (INSET_LEFT, INSET_TOP, INSET_RIGHT, INSET_BOTTOM)
PAD_LEFT, PAD_TOP, PAD_RIGHT, PAD_BOTTOM = (
    "layout.paddingLeft", "layout.paddingTop", "layout.paddingRight", "layout.paddingBottom")
PADDING = (PAD_LEFT, PAD_TOP, PAD_RIGHT, PAD_BOTTOM)
FONT_SIZE = "text.size"
FONT_FACE = "text.face"
FONT_STATES = tuple(state["id"] for state in APPEARANCE["states"])
STATE_FONT_SIZES = {f"state.{state}.{FONT_SIZE}": state for state in FONT_STATES}
STATE_FONT_FACES = {f"state.{state}.{FONT_FACE}": state for state in FONT_STATES}
STATE_FONT_FIELDS = STATE_FONT_SIZES.keys() | STATE_FONT_FACES.keys()
SAVED_FONT_LIBRARY = "studio.fonts"
FONT_FACE_ID = re.compile(r"font:[0-9a-f]{64}:(?:0|[1-9][0-9]{0,2})")
HIT_DEPENDENCIES = {HIT_AREA, *INSETS, *PADDING, WIDTH, HEIGHT, SIZING, "text.scaleX", FONT_SIZE, FONT_FACE}
# Main Menu has no custom page layout. These are the pinned Frontend.h
# MENU_DEFAULT_CONTENT_X/Y and MENU_DEFAULT_LINE_HEIGHT source values.
SOURCE_LAYOUT = {"menu.startX": 320, "menu.startY": 100, "menu.lineHeight": 29}
PARENTS={MAIN:None, **{entry["id"]:MAIN for entry in MENU["entries"]}}
PARENTS.update({element: HUD_CAPTIONS["screen"]["id"] for element in HUD_CAPTIONS["owners"]})
for part in json.loads((CATALOGUE / "main-menu-parts.json").read_text()):
    PARENTS[MAIN+"/"+part["path"]]=MAIN+"/"+part["parent"] if part["parent"] else MAIN
PRESET_NUMBERS = {preset: {field: spec for field, spec in FIELDS[ROW_IDS[0]].items()
                          if field in descriptor["defaults"]} for preset, descriptor in PRESETS.items()}


def authored_instance(element):
    return isinstance(element, str) and re.fullmatch(r"MENUPAGE_START_MENU/instance/[a-f0-9]{32}", element) is not None


def numeric_fields(element, preset=None):
    return PRESET_NUMBERS.get(preset, {}) if authored_instance(element) else FIELDS.get(element, {})

def creation_defaults(item):
    # Existing snapshots predate Font Size. Resolve their effective default
    # without changing the snapshots embedded in their undo history.
    return {FONT_SIZE: PRESETS[item["preset"]]["defaults"][FONT_SIZE], **item["creation"]}


def valid_font_face(value):
    return isinstance(value, str) and FONT_FACE_ID.fullmatch(value) is not None


def menu_button(preset):
    return preset is not None and PRESETS[preset]["type"] == "ButtonElement"


def validate_font_owner(element, field, preset):
    eligible = (preset is not None or element in FONT_OWNERS) if field == FONT_FACE else (
        element in ROW_IDS or menu_button(preset))
    if not eligible:
        raise ValueError("This element has no editable font for this scope.")


def font_edit(request, before, original, preset):
    element, field = request["element"], request["field"]
    validate_font_owner(element, field, preset)
    values = dict(before)
    if request["command"] == "reset":
        values.pop(field, None)
    else:
        value = request.get("value")
        if field in STATE_FONT_SIZES:
            value = authored_number(element, FONT_SIZE, value, preset)
        elif not valid_font_face(value):
            raise ValueError("Choose a registered font face.")
        if value == original.get(field):
            values.pop(field, None)
        else:
            values[field] = value
    return values


def sample_font_value(values, original, field, sample):
    value = values.get(field, original.get(field))
    for state in APPEARANCE["previewLayers"][sample]:
        scoped = f"state.{state}.{field}"
        value = values.get(scoped, original.get(scoped, value))
    return value


def can_assign_menu_navigation(preset):
    return "registered-navigation" in PRESETS.get(preset, {}).get("capabilities", ())


def validate_binding(binding, preset):
    if (not can_assign_menu_navigation(preset) or not isinstance(binding, dict) or binding.keys() != BEHAVIOR_FIELDS
            or binding[ACTION] != CHANGE_MENU
            or binding[TRIGGER] != "activate" or not isinstance(binding[TARGET], str)
            or binding[TARGET] not in MENU_TARGETS):
        raise ValueError("Choose a compatible Main Menu navigation Action and Target Screen.")


def element_parent(element):
    return MAIN if authored_instance(element) else PARENTS.get(element)


def lock_owner(element, editor):
    while element:
        if editor.get(element,{}).get("editor.lock"):
            return element
        element=element_parent(element)
    return None


def valid_name(value):
    return (isinstance(value, str) and bool(value.strip()) and len(value) <= 128
            and not any(unicodedata.category(char) in {"Cc", "Cs"} for char in value))


def placement_choices(element):
    if element not in ROW_IDS:
        return (EXPLICIT,)
    return (AUTOMATIC, EXPLICIT) if element == ROW_IDS[0] else (AUTOMATIC, EXPLICIT, AUTOMATIC_Y)


def source_originals():
    originals = {MAIN: dict(SOURCE_LAYOUT)}
    for element, specs in FIELDS.items():
        originals[element] = {field: spec["original"] for field, spec in specs.items() if "original" in spec}
        if element in SOURCE_MOVABLE:
            originals[element][PLACEMENT] = EXPLICIT
            originals[element][SIZING] = CONTENT if element in ROW_IDS else FIXED
        if element in ROW_IDS:
            originals[element][HIT_AREA] = SOURCE_HIT
    previous = None
    for entry in MENU["entries"]:
        x, y = entry["x"], entry["y"]
        mode = EXPLICIT
        if (x, y) == (0, 0):
            mode = AUTOMATIC
            x = previous[X] if previous else SOURCE_LAYOUT["menu.startX"]
            y = previous[Y] + SOURCE_LAYOUT["menu.lineHeight"] if previous else SOURCE_LAYOUT["menu.startY"]
        elif y == 0 and previous:
            mode = AUTOMATIC_Y
            y = previous[Y] + SOURCE_LAYOUT["menu.lineHeight"]
        previous = originals[entry["id"]]
        previous.update({X: x, Y: y, PLACEMENT: mode})
    include_caption_baselines(originals)
    include_appearance_baselines(originals)
    for element in IMAGE_OWNERS:
        originals[element].update(resource_baseline(element))
    return originals


def include_caption_baselines(originals):
    # Schema-1 records predate caption editing. The source key comes from the
    # pinned occurrence, while the verified installation supplies its text.
    for element, key in CAPTION_KEYS.items():
        baseline = originals.setdefault(element, {})
        for field, value in ((TEXT_MODE, "gxt"), (TEXT_KEY, key), (TEXT_LITERAL, ""),
                             (TEXT_FORMATTED, ""), (TEXT_FALLBACK, "")):
            baseline.setdefault(field, value)


def include_appearance_baselines(originals):
    for element in CAPTION_KEYS:
        originals[element].setdefault(TEXT_COLOUR, APPEARANCE["sourceColour"].copy())
    for element in IMAGE_OWNERS:
        originals.setdefault(element, {}).setdefault(IMAGE_TINT, APPEARANCE["imageTint"]["sourceColour"].copy())


def validate_appearance_field(element, field, value, preset=None):
    if field == IMAGE_TINT:
        eligible = element in IMAGE_OWNERS
    elif field in STATE_COLOURS:
        eligible = element in ROW_IDS or menu_button(preset)
    else:
        eligible = element in CAPTION_KEYS or authored_instance(element)
    if not eligible:
        raise ValueError("This appearance field is unavailable for the selected element.")
    if (not isinstance(value, list) or len(value) != 4
            or any(type(channel) is not int or not 0 <= channel <= 255 for channel in value)):
        raise ValueError("Enter four sRGB colour channels from 0 to 255.")


def appearance_edit(request, before, original):
    element, field = request["element"], request["field"]
    preset = before.get(INSTANCE, {}).get("preset")
    values = dict(before)
    if request["command"] == "set":
        value = request["value"]
        validate_appearance_field(element, field, value, preset)
        if field in STATE_COLOURS:
            values[field] = value
        else:
            store_field(values, original, field, value)
    else:
        baseline_field = TEXT_COLOUR if field in STATE_COLOURS else field
        validate_appearance_field(element, field, original.get(baseline_field), preset)
        values.pop(field, None)
    return values


def validate_caption_text(value, formatted=False):
    if not isinstance(value, str) or any(
        unicodedata.category(char) in {"Cc", "Cs"} and char != "\n" for char in value
    ):
        raise ValueError("Enter text without unsupported control characters.")
    if len(value.encode("utf-8")) > CAPTION_FORMAT["maxBytes"]:
        raise ValueError(f'Enter at most {CAPTION_FORMAT["maxBytes"]} UTF-8 bytes.')
    if not formatted:
        return
    index = 0
    while (start := value.find("~", index)) >= 0:
        if value[start:start + 2] == "~~":
            index = start + 2
        elif value[start + 1:start + 2] in CAPTION_TOKENS and value[start + 2:start + 3] == "~":
            index = start + 3
        else:
            raise ValueError("Use a supported formatting code or enter ~~ for a literal tilde.")


def valid_caption_key(value):
    return isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9_]{1,7}", value)


def validate_caption_field(field, value):
    if field == TEXT_MODE:
        if value not in CAPTION_FORMAT["modes"]:
            raise ValueError("Unsupported Text Mode for this element.")
    elif field == TEXT_KEY:
        if not valid_caption_key(value):
            raise ValueError("Choose a key from the connected English text resource.")
    else:
        validate_caption_text(value, field == TEXT_FORMATTED)


def caption_key(state, element, occupied):
    known = {}
    occupied.update(key.upper() for key in CAPTION_KEYS.values() if key)
    for owner, values in state["overrides"].items():
        if TEXT_CAPTION in values:
            known[values[TEXT_CAPTION]["key"]] = owner
    for event in state.get("history", []):
        for edge in ("before", "after"):
            if TEXT_CAPTION in event[edge]:
                known[event[edge][TEXT_CAPTION]["key"]] = event["element"]
            if TEXT_KEY in event[edge] and event[edge][TEXT_KEY]:
                occupied.add(event[edge][TEXT_KEY].upper())
    occupied.update(values[TEXT_KEY].upper() for values in state["overrides"].values() if values.get(TEXT_KEY))
    for key, owner in known.items():
        if owner == element and key not in occupied:
            return key
    for salt in range(1 << 24):
        key = "S" + hashlib.sha256(f"{element}:{salt}".encode("utf-8")).hexdigest()[:6].upper()
        if key not in occupied and key not in known:
            return key
    raise ValueError("No unused caption key could be allocated.")


def active_caption_language(state, inventory, captured=None):
    saved = state.get("project", {}).get(GAME, {}).get(LANGUAGE, DEFAULT_LANGUAGE)
    selected = next((item for item in inventory["languages"] if item["id"].casefold() == saved.casefold()), None)
    if not selected or captured is not None and (not isinstance(captured, str) or captured.casefold() != saved.casefold()):
        raise ValueError("Choose an available Language before editing this caption.")
    return selected["id"].casefold()


def translation_edit(request, state, values, inventory, occupied):
    captured = request.get("language", state.get("project", {}).get(GAME, {}).get(LANGUAGE, DEFAULT_LANGUAGE))
    if not isinstance(captured, str):
        raise ValueError("Choose an available Language before editing this caption.")
    language = active_caption_language(state, inventory, captured)
    field = request["field"]
    caption = deepcopy(values.get(TEXT_CAPTION))
    if request["command"] == "reset":
        baseline = values.get(INSTANCE, {}).get("caption", {}).get("translations", {}).get(language)
        if caption and (language in caption["translations"] or baseline and field in baseline["values"]):
            variant = caption["translations"].setdefault(language, {"field": field, "values": {}})
            variant["values"].pop(field, None)
            if baseline and field in baseline["values"]:
                variant["values"][field] = baseline["values"][field]
                variant["field"] = field
            elif not variant["values"]:
                del caption["translations"][language]
            elif variant["field"] == field:
                variant["field"] = next(iter(variant["values"]))
            if caption["translations"]:
                values[TEXT_CAPTION] = caption
            else:
                values.pop(TEXT_CAPTION)
        if language == DEFAULT_LANGUAGE:
            values.pop(field, None)
        return values

    value = request["value"]
    legacy = {field: values.pop(field) for field in CAPTION_CONTENT.values() if field in values}
    legacy_field = CAPTION_CONTENT.get(values.get(TEXT_MODE))
    if legacy and legacy_field not in legacy:
        legacy_field = next(iter(legacy))
    if caption is None:
        original = (dict(language=DEFAULT_LANGUAGE, field=legacy_field, value=legacy[legacy_field])
                    if legacy else dict(language=language, field=field, value=value))
        caption = dict(key=caption_key(state, request["element"], occupied),
                       original=original, translations={})
    if legacy:
        english = caption["translations"].setdefault(DEFAULT_LANGUAGE, {"field": legacy_field, "values": {}})
        english["values"] = {**legacy, **english["values"]}
    variant = caption["translations"].setdefault(language, {"field": field, "values": {}})
    variant["field"] = field
    variant["values"][field] = value
    values[TEXT_CAPTION] = caption
    return values


def validate_authored_caption(caption):
    if (not isinstance(caption, dict) or caption.keys() != {"key", "original", "translations"}
            or not isinstance(caption["key"], str) or not re.fullmatch(r"[A-Z0-9_]{1,7}", caption["key"])):
        raise ValueError("Invalid saved caption key.")
    original = caption["original"]
    if (not isinstance(original, dict) or original.keys() != {"language", "field", "value"}
            or original["field"] not in (TEXT_LITERAL, TEXT_FORMATTED) or not valid_language(original["language"])):
        raise ValueError("Invalid original caption wording.")
    validate_caption_field(original["field"], original["value"])
    translations = caption["translations"]
    if not isinstance(translations, dict) or not translations:
        raise ValueError("Missing saved caption values.")
    for language, variant in translations.items():
        if (not valid_language(language) or language != language.casefold() or not isinstance(variant, dict)
                or variant.keys() != {"field", "values"} or not isinstance(variant["values"], dict)
                or variant["field"] not in (TEXT_LITERAL, TEXT_FORMATTED) or variant["field"] not in variant["values"]
                or not variant["values"].keys() <= TRANSLATABLE_FIELDS):
            raise ValueError("Invalid saved caption translation.")
        for field, value in variant["values"].items():
            validate_caption_field(field, value)


def create_instance(request, state, inventory, occupied):
    binding = {}
    if request["command"] == "insert":
        parent = request.get("parent")
        preset = request.get("preset")
        descriptor = PRESETS.get(preset) if isinstance(preset, str) else None
        if not descriptor or descriptor["policy"] != "public" or parent not in descriptor["parents"]:
            raise ValueError("Choose a compatible Screen for this element type.")
        creation = deepcopy(descriptor["defaults"])
        language = active_caption_language(state, inventory, request.get("language"))
        field = CAPTION_CONTENT[creation[TEXT_MODE]]
        wording = creation[field]
        caption = dict(original=dict(language=language, field=field, value=wording),
                       translations={language: dict(field=field, values={field: wording})})
        name = descriptor["label"]
        modes = {}
    else:
        source = request.get("element")
        existing = state["overrides"].get(source, {}) if authored_instance(source) else {}
        metadata = existing.get(INSTANCE)
        if not metadata or lock_owner(source, state.get("editor", {})):
            raise ValueError("Select an unlocked authored element to duplicate.")
        parent, preset = metadata["parent"], metadata["preset"]
        creation = {field: existing.get(field, value) for field, value in creation_defaults(metadata).items()}
        if FONT_FACE in existing:
            creation[FONT_FACE] = existing[FONT_FACE]
        creation.update({field: value for field, value in existing.items() if field in STATE_FONT_FIELDS})
        # Offset the default placement so the copy can be selected in Design.
        for axis in (X, Y):
            if creation[axis] <= PRESET_NUMBERS[preset][axis]["max"] - 16:
                creation[axis] += 16
        name = state.get("editor", {}).get(source, {}).get("core.name", metadata["name"])
        caption = deepcopy(existing[TEXT_CAPTION])
        modes = deepcopy(existing.get(TEXT_LANGUAGE_MODES, {}))
        binding = {field: existing[field] for field in BEHAVIOR_FIELDS if field in existing}
    element = parent + "/instance/" + uuid4().hex
    caption["key"] = caption_key(state, element, occupied)
    metadata = dict(parent=parent, preset=preset, name=name, creation=creation, caption=deepcopy(caption), modes=modes)
    if binding:
        metadata["binding"] = binding
    values = {INSTANCE: metadata, TEXT_CAPTION: caption, **binding}
    if modes:
        values[TEXT_LANGUAGE_MODES] = modes
    return element, values


def caption_edit(request, before, original, english, state, dictionaries):
    field = request["field"]
    language = state.get("project", {}).get(GAME, {}).get(LANGUAGE, DEFAULT_LANGUAGE).casefold()
    default = before.get(TEXT_MODE, original[TEXT_MODE])
    modes = before.get(TEXT_LANGUAGE_MODES, {})
    selected = modes.get(language, default)
    required = {TEXT_KEY: "gxt", TEXT_LITERAL: "literal", TEXT_FORMATTED: "formatted", TEXT_FALLBACK: "gxt"}
    if field in required and selected != required[field]:
        raise ValueError("Switch Text Mode before editing this field.")
    value = original[field] if request["command"] == "reset" else request["value"]
    if request["command"] == "reset" and field == TEXT_MODE and INSTANCE in before:
        value = before[INSTANCE]["modes"].get(language, value)
    clear_key = INSTANCE in before and field == TEXT_KEY and request["command"] == "reset" and not value
    if not clear_key:
        validate_caption_field(field, value)
    if field == TEXT_KEY or field == TEXT_MODE and value == "gxt":
        key = value if field == TEXT_KEY else before.get(TEXT_KEY, original[TEXT_KEY])
        if key or INSTANCE not in before:
            if key not in english:
                raise ValueError("Choose a key from the connected English text resource.")
            validate_caption_text(english[key], formatted=True)
    values = dict(before)
    if field in TRANSLATABLE_FIELDS:
        inventory, occupied = dictionaries()
        values = translation_edit(request, state, values, inventory, occupied)
        if language != DEFAULT_LANGUAGE and values != before and request["command"] == "set":
            values[TEXT_LANGUAGE_MODES] = {**modes, language: selected}
            # A first caption replaces the inherited stock interpretation. A
            # language's explicit choice and any existing wording keep their mode.
            if (default == "gxt" and TEXT_MODE not in before and TEXT_CAPTION not in before
                    and not (TRANSLATABLE_FIELDS & before.keys())):
                store_field(values, original, TEXT_MODE, selected)
        return values
    if field == TEXT_MODE and language != DEFAULT_LANGUAGE:
        if value == selected:
            return values
        values[TEXT_LANGUAGE_MODES] = {**modes, language: value}
    else:
        store_field(values, original, field, value)
    if field == TEXT_MODE and TEXT_CAPTION in values:
        content = CAPTION_CONTENT.get(value)
        variant = values[TEXT_CAPTION]["translations"].get(language)
        if variant and content in variant["values"] and content != variant["field"]:
            values[TEXT_CAPTION] = deepcopy(values[TEXT_CAPTION])
            values[TEXT_CAPTION]["translations"][language]["field"] = content
    return values


def placement_mode(values, original):
    # The pre-selector journal assigned absolute coordinates directly.
    if PLACEMENT not in values and (X in values or Y in values):
        return EXPLICIT
    return values.get(PLACEMENT, original[PLACEMENT])


def geometry(element, overrides, originals):
    original = originals[element]
    values = overrides.get(element, {})
    mode = placement_mode(values, original)
    x, y = values.get(X, original[X]), values.get(Y, original[Y])
    if mode == EXPLICIT:
        return mode, x, y
    index = ROW_IDS.index(element)
    layout = originals[MAIN]
    auto_x, auto_y = layout["menu.startX"], layout["menu.startY"]
    if index:
        _, auto_x, previous_y = geometry(ROW_IDS[index-1], overrides, originals)
        auto_y = previous_y + layout["menu.lineHeight"]
    return mode, auto_x if mode == AUTOMATIC else x, auto_y


class NumericAuthoringError(ValueError):
    """Preserve diagnostic numbers for formatting in the Studio presentation."""
    def __init__(self, *parts):
        self.parts = parts
        super().__init__("".join(str(part) for part in parts))


def validate_number(element, field, value, preset=None):
    spec = numeric_fields(element, preset).get(field)
    if not spec:
        raise ValueError("Unknown field for this element")
    if "choices" in spec:
        if type(value) is not int or value not in spec["choices"]:
            raise ValueError("Choose a supported property option.")
        return
    if type(value) not in (int, float) or not spec["min"] <= value <= spec["max"]:
        raise NumericAuthoringError("Enter a number between ", spec["min"], " and ", spec["max"])
    if spec.get("integer") and value != int(value):
        raise ValueError("Enter a whole number.")


def authored_number(element, field, value, preset=None):
    # Validate the entered number before rounding: a value outside the
    # field domain must not become valid just because it rounds to the limit.
    validate_number(element, field, value, preset)
    rounded = Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return int(rounded) if rounded == rounded.to_integral_value() else float(rounded)


def store_field(values, original, field, value):
    if value == original[field]:
        values.pop(field, None)
    else:
        values[field] = value


def crop_baseline(element, values, original):
    source = resolve_image(element, values, original)
    original_source = resolve_image(element, {}, original)
    crop = {field: original[field] for field in IMAGE_CROP_FIELDS}
    if source != original_source:
        crop.update({IMAGE_CROP_X: 0, IMAGE_CROP_Y: 0,
                     IMAGE_CROP_WIDTH: source["width"], IMAGE_CROP_HEIGHT: source["height"]})
    return source, crop


def validate_image_layout(element, values, original):
    source, baseline = crop_baseline(element, values, original)
    x, y, width, height = (values.get(field, baseline[field]) for field in IMAGE_CROP_FIELDS)
    if x + width > source["width"]:
        raise ValueError("Crop X and Crop Width must fit within the source width.")
    if y + height > source["height"]:
        raise ValueError("Crop Y and Crop Height must fit within the source height.")
    repeatable = source["repeatable"] and values.get(MASK_FIELD, original[MASK_FIELD]) is None
    if not repeatable:
        if values.get(IMAGE_FIT, original[IMAGE_FIT]) == IMAGE_TILE:
            raise ValueError("Tile requires a repeatable image without a mask.")
        if values.get(TEXTURE_ADDRESS, original[TEXTURE_ADDRESS]) == ADDRESS_WRAP:
            raise ValueError("Wrap requires a repeatable image without a mask.")


def image_edit(request, before, original):
    element, field = request["element"], request["field"]
    if element not in IMAGE_OWNERS or field not in original:
        raise ValueError("This image property is unavailable for the selected element.")
    values = dict(before)
    value = original[field] if request["command"] == "reset" else request["value"]
    if field in RESOURCE_FIELDS:
        validate_reference(element, field, value)
        store_field(values, original, field, value)
    elif field in (IMAGE_FIT, TEXTURE_ADDRESS):
        validate_number(element, field, value)
        if field == TEXTURE_ADDRESS and request["command"] == "set" and value == original[field]:
            raise ValueError("Use Reset to restore the original texture addressing.")
        store_field(values, original, field, value)
    else:
        validate_number(element, field, value)
        _, baseline = crop_baseline(element, values, original)
        store_field(values, baseline, field, value)
    validate_image_layout(element, values, original)
    return values


def store_mode(values, original, mode):
    # Preserve an explicit stock-mode tag when dormant saved axes would
    # otherwise look like absolute coordinates in a pre-selector journal.
    ambiguous = mode != EXPLICIT and (X in values or Y in values)
    if mode == original[PLACEMENT] and not ambiguous:
        values.pop(PLACEMENT, None)
    else:
        values[PLACEMENT] = mode


def padded_measurement(measurement, values, original, *, stock=False):
    # The presenter supplies glyph bounds, exclusive of layout padding.
    # The candidate's four canonical fields supply the outer Content box.
    w, h = ("originalWidth", "originalHeight") if stock else ("width", "height")
    if (not isinstance(measurement, dict) or
            any(type(measurement.get(key)) not in (int, float) or not 0 <= measurement[key] < float("inf")
                for key in (w, h))):
        raise ValueError("Wait for Design to measure the row.")
    left, top, right, bottom = (values.get(field, original[field]) for field in PADDING)
    return measurement[w] + left + right, measurement[h] + top + bottom


def size_edit(request, values, original):
    element, field = request["element"], request["field"]
    mode = values.get(SIZING, original[SIZING])
    if field != SIZING:
        if mode != FIXED:
            raise ValueError("Switch Sizing to Fixed before editing a measured dimension.")
        if request["command"] == "reset":
            values.pop(field, None)
        else:
            if request["value"] == values.get(field, original[field]):
                return values
            store_field(values, original, field, request["value"])
        return values
    selected = original[SIZING] if request["command"] == "reset" else request["value"]
    if type(selected) is not int or selected not in (CONTENT, FIXED):
        raise ValueError("Unsupported Sizing for this element")
    if selected == mode:
        return values
    has_fixed_axes = WIDTH in values or HEIGHT in values
    if element in ROW_IDS and selected == FIXED and not has_fixed_axes:
        # Content rows have no fixed dimensions in the source table. The
        # isolated presenter measures both untouched and active typography,
        # under the command's installation and optimistic revision guard.
        measured = request.get("measurement")
        if not isinstance(measured, dict) or not {"width","height","originalWidth","originalHeight"} <= measured.keys():
            raise ValueError("Wait for Design to measure this element before switching to Fixed.")
        active_size = padded_measurement(measured, values, original)
        stock_size = padded_measurement(measured, {}, original, stock=True)
        for dimension, active, stock in zip((WIDTH, HEIGHT), active_size, stock_size):
            validate_number(element, dimension, stock)
            original.setdefault(dimension, stock)
            values[dimension] = authored_number(element, dimension, active)
    elif element in ROW_IDS and selected == CONTENT and not has_fixed_axes and request["command"] != "reset":
        # Both axes may have been independently reset while Fixed. Preserve
        # that box as the dormant Fixed choice when explicitly selecting Content.
        for dimension in (WIDTH, HEIGHT):
            values[dimension] = authored_number(element, dimension, original[dimension])
    store_field(values, original, SIZING, selected)
    return values


def validate_hit_region(values, original, measurement, field=None):
    mode = values.get(HIT_AREA, original[HIT_AREA])
    if mode == SOURCE_HIT:
        return
    if values.get(SIZING, original[SIZING]) == FIXED:
        width = values.get(WIDTH, original[WIDTH])
        height = values.get(HEIGHT, original[HEIGHT])
    else:
        width, height = padded_measurement(measurement, values, original)
        if field == "text.scaleX":
            scale = values.get(field, original[field])
            if type(measurement.get("scale")) not in (float, int) or measurement["scale"] != scale:
                raise ValueError("Wait for Design to measure the row at the selected font scale.")
        sample = STATE_FONT_SIZES.get(field) or STATE_FONT_FACES.get(field)
        if field == FONT_SIZE or sample:
            size = sample_font_value(values, original, FONT_SIZE, sample) if sample else values.get(FONT_SIZE, original[FONT_SIZE])
            if type(measurement.get("size")) not in (float, int) or measurement["size"] != size:
                raise ValueError("Wait for Design to measure the row at the selected Font Size.")
        if field == FONT_FACE or sample:
            face = sample_font_value(values, original, FONT_FACE, sample) if sample else values.get(FONT_FACE, original.get(FONT_FACE))
            if measurement.get("face") != face:
                raise ValueError("Wait for Design to measure the row with the selected font face.")
    if not 0 < width < float("inf") or not 0 < height < float("inf"):
        raise ValueError("Hit Area requires a positive Width and Height.")
    if mode == INSET_HIT:
        left, top, right, bottom = (values.get(field, original[field]) for field in INSETS)
        if width <= left + right:
            raise ValueError("Left and Right insets must leave a positive hit width.")
        if height <= top + bottom:
            raise ValueError("Top and Bottom insets must leave a positive hit height.")


def hit_edit(request, values, original):
    if HIT_AREA not in original:
        raise ValueError("This element has no row Hit Area.")
    field = request["field"]
    value = original[field] if request["command"] == "reset" else request["value"]
    if field == HIT_AREA:
        choices = (ELEMENT_BOUNDS, INSET_HIT) if INSTANCE in values else (SOURCE_HIT, ELEMENT_BOUNDS, INSET_HIT)
        if type(value) is not int or value not in choices:
            raise ValueError("Unsupported Hit Area for this element")
    else:
        if values.get(HIT_AREA, original[HIT_AREA]) != INSET_HIT:
            raise ValueError("Switch Hit Area to Insets before editing an edge.")
    store_field(values, original, field, value)
    return values


def runtime_edit(request, before, overrides, originals):
    element = request["element"]
    original = originals[element]
    values = dict(before)
    command, field = request["command"], request.get("field")
    preset = before.get(INSTANCE, {}).get("preset")
    specs = numeric_fields(element, preset)
    if command == "set" and field in specs:
        if field in IMAGE_ALIGNMENT_FIELDS and before.get(IMAGE_FIT, original[IMAGE_FIT]) == IMAGE_STRETCH:
            raise ValueError("Choose Fit, Fill/Crop or Center before editing image alignment.")
        request = {**request, "value": authored_number(element, field, request["value"], preset)}
    if X not in specs:
        if command == "reset" and field is None:
            return {}
        if command == "reset" and field in specs:
            values.pop(field, None)
        elif command == "set" and field in specs:
            store_field(values, original, field, request["value"])
        else:
            raise ValueError("This property or operation is unavailable for the selected element.")
        return values
    mode, x, y = geometry(element, overrides, originals)
    if command in ("reset", "set") and field in (SIZING, WIDTH, HEIGHT):
        return size_edit(request, values, original)
    if command in ("reset", "set") and field in (HIT_AREA, *INSETS):
        return hit_edit(request, values, original)
    if command == "reset":
        if field is None:
            return {}
        if field == PLACEMENT:
            store_mode(values, original, original[field])
        elif field in specs:
            if (field == X and mode == AUTOMATIC) or (field == Y and mode != EXPLICIT):
                raise ValueError("Switch Placement before editing a calculated coordinate.")
            values.pop(field, None)
            if field in (X, Y):
                store_mode(values, original, mode)
        else:
            raise ValueError("Unknown field for this element")
        return values
    if command == "set" and field == PLACEMENT:
        selected = request["value"]
        if type(selected) is not int or selected not in placement_choices(element):
            raise ValueError("Unsupported Placement for this element")
        if mode == selected:
            return values
        # Seed each newly writable axis only once. A later switch back to
        # a mode retains its dormant authored coordinates, including zero.
        for axis, position in ((X, x), (Y, y)):
            was_writable = mode == EXPLICIT or mode == AUTOMATIC_Y and axis == X
            writable = selected == EXPLICIT or selected == AUTOMATIC_Y and axis == X
            if axis not in before and writable and not was_writable:
                try:
                    coordinate = authored_number(element, axis, position, preset)
                except ValueError as error:
                    label = "X" if axis == X else "Y"
                    raise NumericAuthoringError(f"Cannot change Placement. Calculated {label} is ", position,
                                                f" px. Adjust the preceding row to bring {label} into range.") from error
                store_field(values, original, axis, coordinate)
        store_mode(values, original, selected)
        return values
    if command == "move":
        current = {X:x, Y:y}
        changes = {}
        for axis, value in ((X, request["position"]["x"]), (Y, request["position"]["y"])):
            if type(value) not in (int, float):
                raise ValueError("Enter numeric coordinates for Location.")
            if value != current[axis]:
                coordinate = authored_number(element, axis, value, preset)
                if coordinate != current[axis]:
                    changes[axis] = coordinate
        if not changes:
            return values
        # Release automatic placement only when an actual gesture authored a
        # calculated axis. Freeze its derived sibling in the same transaction.
        # A previously explicit, untouched axis keeps its exact historical value.
        if mode == AUTOMATIC:
            for axis in (X, Y):
                if axis not in changes:
                    changes[axis] = authored_number(element, axis, current[axis], preset)
            mode = EXPLICIT
        elif mode == AUTOMATIC_Y and Y in changes:
            mode = EXPLICIT
    else:
        if (field == X and mode == AUTOMATIC) or (field == Y and mode != EXPLICIT):
            raise ValueError("Switch Placement before editing a calculated coordinate.")
        if field not in specs:
            raise ValueError("Unknown field for this element")
        if request["value"] == before.get(field, original[field]):
            return values
        changes = {field: request["value"]}
    for changed, value in changes.items():
        store_field(values, original, changed, value)
    if command == "move" or field in (X, Y):
        store_mode(values, original, mode)
    return values


def plain(path):
    if linked(path.lstat()) or not path.is_file() or path.stat().st_nlink != 1:
        raise ValueError("Unsafe Studio metadata path")


def authored_dictionary_payloads(state, inventory, occupied):
    captions = [values[TEXT_CAPTION] for values in state["overrides"].values() if TEXT_CAPTION in values]
    keys = set()
    for caption in captions:
        key = caption["key"]
        if key in occupied or key in keys:
            raise ValueError(f"Caption key {key} conflicts with another game text key.")
        keys.add(key)
    payloads = {}
    for language in inventory["languages"]:
        strings = {}
        for caption in captions:
            variant = caption["translations"].get(language["id"].casefold())
            if variant:
                strings[caption["key"]] = variant["values"][variant["field"]]
        if strings:
            encoded = authored_main(strings)
            if main_strings(encoded, western=False)[1] != strings:
                raise ValueError(f"Cannot validate authored dictionary {language['filename']}.")
            payloads[language["filename"]] = encoded
    return payloads


def safe_asset_directory(folder):
    folder.mkdir(exist_ok=True)
    if linked(folder.lstat()) or not folder.is_dir():
        raise ValueError("Unsafe Studio asset directory")


def write_dictionary(path, data):
    temporary = tempfile.NamedTemporaryFile(dir=path.parent, prefix=path.name + ".", delete=False)
    try:
        with temporary:
            temporary.write(data)
            temporary.flush()
            os.fsync(temporary.fileno())
        os.replace(temporary.name, path)
    finally:
        Path(temporary.name).unlink(missing_ok=True)


def refresh_dictionary_files(folder, before, after):
    for name in before.keys() - after.keys():
        (folder / name).unlink(missing_ok=True)
    for name, data in after.items():
        if before.get(name) != data:
            write_dictionary(folder / name, data)


@contextmanager
def caption_publication(folder, state, inventory, occupied):
    """Materialize journal-owned files. The journal decides recovery after an interrupted write."""
    expected = authored_dictionary_payloads(state, inventory, occupied)
    assets = folder / "assets"
    marker = assets / "text-publication.json"
    if not expected and not os.path.lexists(marker):
        yield
        return
    target = assets / "TEXT"
    safe_asset_directory(assets)
    safe_asset_directory(target)
    known = {}
    if os.path.lexists(marker):
        plain(marker)
        publication = json.loads(marker.read_text(encoding="utf-8"))
        for edge in ("before", "after"):
            for name, digest in publication[edge].items():
                if (not isinstance(name, str) or not is_dictionary_name(name)
                        or not valid_language(name[:-4]) or not re.fullmatch(r"[0-9a-f]{64}", digest)):
                    raise ValueError("Invalid Studio text publication record.")
                known.setdefault(name.casefold(), set()).add(digest)
    current = {}
    expected_names = {name.casefold() for name in expected}
    for path in target.iterdir():
        name = path.name.casefold()
        if name not in known and name not in expected_names:
            continue
        plain(path)
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() not in known.get(name, set()):
            raise ValueError(f"Studio dictionary {path.name} differs from its publication record.")
        current[path.name] = data
    if current == expected:
        yield
        return

    def hashes(files):
        return {name: hashlib.sha256(data).hexdigest() for name, data in files.items()}

    # Keep hashes for both edges until a later publication supersedes them.
    save(marker, {"before": hashes(current), "after": hashes(expected)})
    try:
        refresh_dictionary_files(target, current, expected)
        yield
    except Exception:
        # Rewrite even paths with equal name and content in the plan. A failed
        # write may have occurred midway through a case-only filename change.
        for name in expected.keys() - current.keys():
            (target / name).unlink(missing_ok=True)
        refresh_dictionary_files(target, {}, current)
        raise


@contextmanager
def transaction(folder, *, wait=False):
    if folder.resolve() != folder or any(linked(p.lstat()) for p in (folder, *folder.parents)):
        raise ValueError("Unsafe authoring root")
    lock = folder / "authoring.lock"
    if lock.exists():
        plain(lock)
    with lock.open("a+b") as stream:
        plain(lock)
        stream.seek(0)
        msvcrt.locking(stream.fileno(), msvcrt.LK_LOCK if wait else msvcrt.LK_NBLCK, 1)
        try:
            yield
        finally:
            stream.seek(0)
            msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)


def valid_language(value):
    return (isinstance(value, str) and 0 < len(value) <= 251 and
            not any(char in '<>:"/\\|?*' or unicodedata.category(char) in ("Cc", "Cs") for char in value))


def state_for_ui(state):
    def project(store, include):
        projection = {}
        for element, values in store.items():
            fields = {field: value for field, value in values.items() if include(field)}
            if fields:
                projection[element] = fields
        return projection

    history = state.get("history", [])
    cursor = state.get("cursor", 0)
    entries=[]
    for index,event in enumerate(history):
        keys=sorted(set(event["before"]) | set(event["after"]))
        changed = [key for key in keys if (key in event["before"]) != (key in event["after"])
                   or event["before"].get(key)!=event["after"].get(key)]
        if TEXT_CAPTION in changed and event.get("field") in (TEXT_MODE, TEXT_LITERAL, TEXT_FORMATTED):
            changed = sorted({*changed, event["field"]} - {TEXT_CAPTION})
        if TEXT_LANGUAGE_MODES in changed:
            changed = sorted({*changed, TEXT_MODE} - {TEXT_LANGUAGE_MODES})
        entries.append(dict(element=event["element"],command=event.get("command","set"),
            fields=changed,
            revision=event.get("revision"),time=event.get("time"),applied=index<cursor))
    instances = {element: values[INSTANCE] for element, values in state["overrides"].items() if INSTANCE in values}
    originals = {**state["originals"], **{element: creation_defaults(item) for element, item in instances.items()}}
    caption_originals = project(originals, TEXT_FIELDS.__contains__)
    for element in instances:
        for field in TRANSLATABLE_FIELDS:
            caption_originals[element].pop(field, None)
    geometry=lambda field: field not in TEXT_FIELDS and field not in (INSTANCE, TEXT_CAPTION, TEXT_LANGUAGE_MODES, FONT_FACE) and field not in STATE_FONT_FACES and field not in APPEARANCE_FIELDS and field not in BEHAVIOR_FIELDS and field not in RESOURCE_FIELDS
    return dict(revision=state["revision"], runtimeRevision=state.get("runtimeRevision",state["revision"]),
                editor=state.get("editor",{}),
                instances={element: {key: item[key] for key in ("parent", "preset", "name")}
                           for element, item in instances.items()},
                language=state.get("project",{}).get(GAME,{}).get(LANGUAGE,DEFAULT_LANGUAGE),
                overrides=project(state["overrides"], geometry), originals=project(originals, geometry),
                captionOverrides=project(state["overrides"], lambda field: field in TEXT_FIELDS or field == TEXT_LANGUAGE_MODES),
                localizedCaptions={element: values[TEXT_CAPTION] for element, values in state["overrides"].items()
                                   if TEXT_CAPTION in values},
                captionOriginals=caption_originals,
                appearanceOverrides=project(state["overrides"], APPEARANCE_FIELDS.__contains__),
                appearanceOriginals=project(originals, APPEARANCE_FIELDS.__contains__),
                imageOverrides=project(state["overrides"], RESOURCE_FIELDS.__contains__),
                fontOverrides={element: values[FONT_FACE] for element,values in state["overrides"].items() if FONT_FACE in values},
                fontOriginals={element: values[FONT_FACE] for element,values in originals.items() if FONT_FACE in values},
                stateFontOverrides=project(state["overrides"], STATE_FONT_FACES.__contains__),
                stateFontOriginals=project(originals, STATE_FONT_FACES.__contains__),
                bindings=project(state["overrides"], BEHAVIOR_FIELDS.__contains__),
                bindingOriginals={element: item["binding"] for element, item in instances.items() if "binding" in item},
                history=entries,
                canUndo=cursor>0, canRedo=cursor<len(history))


def verify_record(state, identity):
    if not isinstance(state,dict) or state.get("schema")!=1 or state.get("base")!=identity:
        raise ValueError("Installed resources or Studio schema changed. Existing edits are preserved.")
    history=state.get("history",[])
    cursor=state.get("cursor",0)
    if (type(state.get("revision")) is not int or not 0<=state["revision"]<=2147483647 or
        not isinstance(state.get("overrides"),dict) or not isinstance(history,list) or
        type(cursor) is not int or not 0<=cursor<=len(history)):
        raise ValueError("Invalid authoring journal header")

    def language_modes(modes):
        if (not isinstance(modes, dict)
                or any(not valid_language(language) or language == DEFAULT_LANGUAGE or language != language.casefold()
                       for language in modes)):
            raise ValueError("Invalid saved caption language modes.")
        for mode in modes.values():
            validate_caption_field(TEXT_MODE, mode)

    def creation_fields(element, item, caption):
        required = {"parent", "preset", "name", "creation", "caption", "modes"}
        if (not isinstance(item, dict) or not required <= item.keys() <= required | {"binding"}
                or not isinstance(item["preset"], str) or item["preset"] not in PRESETS
                or item["parent"] != element_parent(element) or item["parent"] not in PRESETS[item["preset"]]["parents"]
                or not valid_name(item["name"])):
            raise ValueError("Invalid saved element placement.")
        baseline = item["creation"]
        defaults = PRESETS[item["preset"]]["defaults"].keys()
        if not isinstance(baseline, dict) or not defaults - {FONT_SIZE} <= baseline.keys() <= defaults | {FONT_FACE} | STATE_FONT_FIELDS:
            raise ValueError("Invalid element creation defaults.")
        fields(element, {key: value for key, value in baseline.items() if key != TEXT_KEY or value}, "runtime",
               preset=item["preset"], snapshot=True)
        if "binding" in item:
            validate_binding(item["binding"], item["preset"])
        validate_authored_caption(item["caption"])
        language_modes(item["modes"])
        if not caption or caption["key"] != item["caption"]["key"]:
            raise ValueError("The element's caption key differs from its creation key.")

    def fields(element, values, scope, *, preset=None, snapshot=False):
        if scope == "project":
            # Keep historical font library records readable for Undo and Redo.
            if element == SAVED_FONT_LIBRARY and isinstance(values, dict) and all(
                    valid_font_face(key) and value is True for key, value in values.items()):
                return
            if (element != GAME or not isinstance(values, dict) or
                    any(key != LANGUAGE or not valid_language(value) for key, value in values.items())):
                raise ValueError("Invalid saved shared game property")
            return
        if scope == "editor":
            if (element not in PARENTS and not authored_instance(element) or not isinstance(values,dict)
                    or any(not (k=="core.name" and valid_name(v) or
                                k=="editor.lock" and element!=MAIN and v is True) for k,v in values.items())):
                raise ValueError("Invalid saved editor property")
            return
        if scope != "runtime":
            raise ValueError("Unknown journal scope")
        instance = authored_instance(element)
        if element not in FIELDS and element != HEADING and not instance or not isinstance(values,dict):
            raise ValueError("Unrecognized authored element")
        if instance and not snapshot and values and INSTANCE not in values:
            raise ValueError("Missing authored element creation record.")
        if instance and not snapshot and values:
            item = values[INSTANCE]
            creation_fields(element, item, values.get(TEXT_CAPTION))
            preset = item["preset"]
        binding = {field: values[field] for field in BEHAVIOR_FIELDS if field in values}
        if binding:
            validate_binding(binding, preset)
        caption_owner = instance or element in CAPTION_KEYS
        for key, value in values.items():
            if key == TEXT_CAPTION:
                if not caption_owner:
                    raise ValueError("This element has no editable caption.")
                validate_authored_caption(value)
            elif key == INSTANCE and instance and not snapshot:
                continue
            elif key in BEHAVIOR_FIELDS:
                continue
            elif key == TEXT_LANGUAGE_MODES:
                if not caption_owner or not value:
                    raise ValueError("Invalid saved caption language modes.")
                language_modes(value)
            elif key in TEXT_FIELDS:
                if not caption_owner:
                    raise ValueError("This element has no editable caption.")
                validate_caption_field(key, value)
            elif key == FONT_FACE or key in STATE_FONT_FACES:
                validate_font_owner(element, key, preset)
                if not valid_font_face(value):
                    raise ValueError("Invalid font face for this element.")
            elif key in STATE_FONT_SIZES:
                validate_font_owner(element, key, preset)
                validate_number(element, FONT_SIZE, value, preset)
            elif key in APPEARANCE_FIELDS:
                validate_appearance_field(element, key, value, preset)
            elif key in RESOURCE_FIELDS:
                validate_reference(element, key, value)
            elif element not in FIELDS and not instance:
                raise ValueError("Unknown field for this element")
            elif key == PLACEMENT:
                if (element not in SOURCE_MOVABLE and not instance
                        or type(value) is not int or value not in placement_choices(element)):
                    raise ValueError("Invalid saved Placement")
            elif key == SIZING:
                if (element not in SOURCE_MOVABLE and not instance
                        or type(value) is not int or value not in (CONTENT, FIXED)):
                    raise ValueError("Invalid saved Sizing")
            elif key == HIT_AREA:
                choices = (ELEMENT_BOUNDS, INSET_HIT) if menu_button(preset) else (
                    (SOURCE_HIT, ELEMENT_BOUNDS, INSET_HIT) if element in ROW_IDS else ())
                if type(value) is not int or value not in choices:
                    raise ValueError("Invalid saved Hit Area")
            else:
                validate_number(element, key, value, preset)

    if "originals" in state:
        originals = state["originals"]
        if (not isinstance(originals, dict) or not {MAIN, *SOURCE_MOVABLE} <= set(originals) <= {MAIN, *FIELDS, HEADING}
                or any(not isinstance(original, dict) for original in originals.values())):
            raise ValueError("Invalid recorded source baseline")
        include_caption_baselines(originals)
        include_appearance_baselines(originals)
        for element, specs in FIELDS.items():
            original = originals.setdefault(element, {})
            # Existing records need the source baselines for newly editable paint.
            known = set(specs)
            if element in IMAGE_OWNERS:
                known.add(IMAGE_TINT)
                for field, value in resource_baseline(element).items():
                    if original.setdefault(field, value) != value:
                        raise ValueError("Invalid captured image or mask reference.")
                    known.add(field)
            if element in SOURCE_MOVABLE:
                original.setdefault(SIZING, CONTENT if element in ROW_IDS else FIXED)
                known.update({PLACEMENT, SIZING})
            for field in (WIDTH, HEIGHT, OPACITY, TEXTURE_ADDRESS, TEXTURE_FILTER, IMAGE_FIT,
                          *IMAGE_ALIGNMENT_FIELDS, *IMAGE_CROP_FIELDS, FONT_SIZE):
                spec = specs.get(field, {})
                if "original" in spec:
                    original.setdefault(field, spec["original"])
            if element in ROW_IDS:
                original.setdefault(HIT_AREA, SOURCE_HIT)
                for field in (*INSETS, *PADDING):
                    original.setdefault(field, specs[field]["original"])
                known.add(HIT_AREA)
            if element in CAPTION_KEYS:
                known.update({*TEXT_FIELDS, TEXT_COLOUR})
            required = known - {WIDTH, HEIGHT} if element in ROW_IDS else known
            if not required <= original.keys() <= known or (WIDTH in original) != (HEIGHT in original):
                raise ValueError("Incomplete recorded source baseline")
            fields(element, original, "runtime")
            if IMAGE_CROP_WIDTH in specs:
                validate_image_layout(element, original, original)
            if original.get(SIZING) == FIXED and WIDTH not in original:
                raise ValueError("Missing recorded source dimensions")
        layout = originals[MAIN]
        if (not isinstance(layout, dict) or set(layout) != set(SOURCE_LAYOUT)
                or any(type(v) is not int for v in layout.values())
                or not 0 <= layout["menu.startX"] <= 65535 or not 0 <= layout["menu.startY"] <= 65535
                or not 1 <= layout["menu.lineHeight"] <= 16384):
            raise ValueError("Invalid recorded source layout")
    else:
        # Earlier schema-1 records have no captured layout. Connect remains
        # read-only; the first accepted transaction persists this baseline.
        state["originals"] = source_originals()

    stores={scope:state.get(key,{}) for scope,key in SCOPE_STORES.items()}
    runtime_revision=state.get("runtimeRevision",state["revision"])
    if (any(not isinstance(store,dict) for store in stores.values()) or type(runtime_revision) is not int
            or not 0<=runtime_revision<=state["revision"]):
        raise ValueError("Invalid saved editor metadata or runtime revision")
    def saved_fields(element, values, scope):
        fields(element, values, scope)
        if scope == "runtime" and authored_instance(element):
            if values:
                instance = values[INSTANCE]
                original = instance["creation"]
                if menu_button(instance["preset"]) and values.get(SIZING, original[SIZING]) == FIXED:
                    validate_hit_region(values, original, None)
            return
        if scope == "runtime" and (values.get(SIZING) == FIXED or WIDTH in values or HEIGHT in values):
            if WIDTH not in state["originals"][element]:
                raise ValueError("Missing recorded source dimensions")
        if scope == "runtime" and element in ROW_IDS and values.get(SIZING) == FIXED:
            validate_hit_region(values, state["originals"][element], None)
        if scope == "runtime" and element in IMAGE_OWNERS:
            validate_image_layout(element, values, state["originals"][element])
    for scope,store in stores.items():
        for element,values in store.items():
            saved_fields(element,values,scope)
    end,at_cursor={},{}
    for index,event in enumerate(history):
        if not isinstance(event,dict) or not {"element","before","after"}<=event.keys():
            raise ValueError("Incomplete authoring journal entry")
        element,before,after=event["element"],event["before"],event["after"]
        scope=event.get("scope","runtime")
        saved_fields(element,before,scope); saved_fields(element,after,scope)
        key=(scope,element)
        if scope == "runtime" and authored_instance(element) and before.get(INSTANCE) and after.get(INSTANCE) != before[INSTANCE]:
            raise ValueError("An authored element's creation defaults cannot change.")
        if key in end and end[key]!=before:
            raise ValueError("Inconsistent authoring journal chain")
        at_cursor.setdefault(key,before)
        end[key]=after
        if index<cursor:
            at_cursor[key]=after
    if any(stores[scope].get(element,{})!=value for (scope,element),value in at_cursor.items()):
        raise ValueError("Saved properties and undo history disagree")
    return state


def open_record(folder,identity,legacy_bases=()):
    path=folder/"installation.json"
    backup=folder/"installation.previous.json"

    def read(target):
        plain(target)
        stored = json.loads(target.read_text(encoding="utf-8"))
        base = stored.get("base") if isinstance(stored, dict) else None
        if base == identity or base not in legacy_bases:
            return verify_record(stored, identity), None
        migrated = {**stored, "base": identity}
        return verify_record(deepcopy(stored), base), migrated

    if path.exists():
        try:
            stored, migrated = read(path)
        except (json.JSONDecodeError,UnicodeDecodeError):
            if not backup.exists():
                raise ValueError("Unreadable Studio record. The existing file was preserved.")
        else:
            if legacy_bases and backup.exists():
                try:
                    _, migrated_backup = read(backup)
                except (OSError, ValueError):
                    # Keep an unreadable or unrelated backup untouched.
                    migrated_backup = None
                if migrated_backup is not None:
                    save(backup, migrated_backup)
            if migrated is not None:
                save(path, migrated)
                stored["base"] = identity
            return stored
    if backup.exists():
        restored, migrated_backup = read(backup)
        if path.exists():
            # Keep the exact damaged bytes for inspection before recovering.
            data=path.read_bytes()
            archive=folder/("unreadable-"+hashlib.sha256(data).hexdigest()+".json")
            if not archive.exists():
                with archive.open("xb") as handle:
                    handle.write(data)
            plain(archive)
            if archive.read_bytes()!=data:
                raise ValueError("The retained recovery copy differs")
        if migrated_backup is not None:
            save(backup, migrated_backup)
            restored["base"] = identity
        save(path,restored)
        return restored
    if any(item.name!="authoring.lock" for item in folder.iterdir()):
        raise ValueError("The installation record is missing from an existing Studio data folder")
    initial=dict(schema=1,base=identity,revision=0,overrides={},originals=source_originals())
    save(path,initial)
    return initial


def apply(root, request):
    folder = root / ".vice-city-studio"
    path = folder / "installation.json"
    with transaction(folder):
        state = open_record(folder,request["identity"])
        if state["revision"] != request["revision"]:
            raise ValueError("A newer revision exists. Reconnect to review it.")
        if state["revision"]==2147483647:
            raise ValueError("The installation reached its supported revision limit")
        history = state.setdefault("history", [])
        cursor = state.setdefault("cursor", 0)
        command = request["command"]
        inventory = None
        occupied = set()

        def dictionaries():
            nonlocal inventory
            if inventory is None:
                inventory = discover(root, occupied=occupied)
            return inventory, occupied.copy()

        scope="runtime"
        if command in ("undo","redo"):
            if command == "undo" and cursor > 0:
                cursor -= 1
                element, values = history[cursor]["element"], history[cursor]["before"]
            elif command == "redo" and cursor < len(history):
                element, values = history[cursor]["element"], history[cursor]["after"]
                cursor += 1
            else:
                raise ValueError("History command is unavailable")
            scope = history[cursor if command=="undo" else cursor-1].get("scope","runtime")
        elif command=="language":
            scope="project"
            element=GAME
            before=state.get("project",{}).get(element,{})
            value=request["value"]
            if value is not None and not valid_language(value):
                raise ValueError("Choose a validated game language.")
            values={} if value in (None,DEFAULT_LANGUAGE) else {LANGUAGE:value}
        elif command in ("insert", "duplicate"):
            element, values = create_instance(request, state, *dictionaries())
            before = {}
        elif command in {"rename","lock"}:
            element = request["element"]
            value = request["value"]
            if element not in PARENTS and INSTANCE not in state["overrides"].get(element, {}):
                raise ValueError("Unknown editor element")
            scope="editor"
            before=state.get("editor",{}).get(element,{})
            values=dict(before)
            if command=="rename":
                if value is not None and not valid_name(value):
                    raise ValueError("Enter a name with 1 to 128 characters and no control characters.")
                field,default="core.name",None
            else:
                if element==MAIN or type(value) is not bool:
                    raise ValueError("Select a placed element to change its lock.")
                field,default="editor.lock",False
            if value is default:
                values.pop(field,None)
            else:
                values[field]=value
        elif command in ("set","move","reset","behavior"):
            element = request["element"]
            field = request.get("field")
            is_caption = field in TEXT_FIELDS and command in ("set", "reset")
            is_appearance = field in APPEARANCE_FIELDS and command in ("set", "reset")
            is_font_edit = (field == FONT_FACE or field in STATE_FONT_FIELDS) and command in ("set", "reset")
            before = state["overrides"].get(element, {})
            instance = before.get(INSTANCE)
            if (not instance and element not in FIELDS
                    and not (element == HEADING and (is_caption or is_appearance or is_font_edit or command == "reset" and field is None))):
                raise ValueError("Unknown element instance")
            originals = {**state["originals"], element: creation_defaults(instance)} if instance else state["originals"]
            original = originals[element]
            if command == "behavior" or command == "reset" and field == ACTION:
                if not instance or not can_assign_menu_navigation(instance["preset"]):
                    raise ValueError("This element's Action is unavailable for assignment.")
                target = request.get("target")
                if command == "reset":
                    binding = instance.get("binding", {})
                elif target is None:
                    binding = {}
                else:
                    binding = {ACTION: CHANGE_MENU, TRIGGER: "activate", TARGET: target}
                    validate_binding(binding, instance["preset"])
                values = {**{key: value for key, value in before.items() if key not in BEHAVIOR_FIELDS}, **binding}
            elif is_caption:
                if not instance and element not in CAPTION_KEYS:
                    raise ValueError("This element has no editable caption.")
                _, english = verified_english(root)
                values = caption_edit(request, before, original, english, state, dictionaries)
            elif is_appearance:
                values = appearance_edit(request, before, original)
            elif is_font_edit:
                values = font_edit(request, before, original, instance and instance["preset"])
            elif command in ("set", "reset") and (field in RESOURCE_FIELDS or field in IMAGE_CROP_FIELDS
                                                  or field in (IMAGE_FIT, TEXTURE_ADDRESS)):
                values = image_edit(request, before, original)
            elif instance and command == "reset" and field is None:
                values = {INSTANCE: instance, TEXT_CAPTION: deepcopy(instance["caption"]), **instance.get("binding", {})}
                if instance["modes"]:
                    values[TEXT_LANGUAGE_MODES] = deepcopy(instance["modes"])
            else:
                values = runtime_edit(request, before, state["overrides"], originals)
            has_hit_area = HIT_AREA in original
            affects_hit_area = field in HIT_DEPENDENCIES or is_font_edit or is_caption
            if has_hit_area and affects_hit_area and before != values:
                validate_hit_region(values, original, request.get("measurement"), field)
        else:
            raise ValueError("Unknown authoring command")
        if command not in ("undo","redo"):
            protection=lock_owner(element_parent(element) if command=="lock" else element,state.get("editor",{}))
            if protection:
                raise ValueError("Unlock the element or its owner before editing.")
            if before == values:
                return state_for_ui(state)
            event = dict(element=element,before=before,after=values,command=command,scope=scope,
                         revision=state["revision"]+1,time=datetime.now(timezone.utc).isoformat(timespec="milliseconds"))
            if command in ("set", "reset") and field in TRANSLATABLE_FIELDS | {TEXT_MODE}:
                event.update(field=field,language=state.get("project", {}).get(GAME, {}).get(LANGUAGE, DEFAULT_LANGUAGE))
            history[cursor:] = [event]
            cursor += 1
        overrides=state.setdefault(SCOPE_STORES[scope],{})
        previous = overrides.get(element, {})
        if scope == "runtime" and element in IMAGE_OWNERS and (
                {k: previous[k] for k in RESOURCE_FIELDS & previous.keys()} !=
                {k: values[k] for k in RESOURCE_FIELDS & values.keys()}):
            verify_dictionary(root, request.get("imageDictionary"))
        caption_changed = scope == "runtime" and overrides.get(element, {}).get(TEXT_CAPTION) != values.get(TEXT_CAPTION)
        state["runtimeRevision"]=state.get("runtimeRevision",state["revision"]) if scope=="editor" else state["revision"]+1
        if values:
            overrides[element] = values
        else:
            overrides.pop(element, None)
        state["cursor"] = cursor
        state["revision"] += 1
        plain(path)
        backup=folder/"installation.previous.json"
        if backup.exists():
            plain(backup)
        publication = caption_publication(folder, state, *dictionaries()) if caption_changed else nullcontext()
        with publication:
            save(backup, json.loads(path.read_text(encoding="utf-8")))
            save(path, state)
        return state_for_ui(state)


if __name__ == "__main__":
    try:
        print(json.dumps(apply(Path(sys.argv[1]), json.load(sys.stdin))))
    except NumericAuthoringError as error:
        print(json.dumps({"numericDiagnostic": error.parts}))
        sys.exit(str(error))
    except (OSError, ValueError, KeyError) as error:
        sys.exit(str(error))
