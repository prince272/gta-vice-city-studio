"""Atomic, installation-owned Main Menu authoring transactions."""
import json
import base64
import math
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
from fractions import Fraction
from contextlib import contextmanager, ExitStack, nullcontext
from pathlib import Path
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
from storage import linked, replace_file, save, windows_io_path
from installation import textures, verified_english
from gxt import authored_main, discover, is_dictionary_name, main_strings
import visual_hierarchy as visual
from skin_resources import MODEL_PREFIX, MODEL_NAME, read_models, regular as skin_file
from caption_mode_migration import local_caption_modes
from layout_constraints_migration import (CONSTRAINTS_SCHEMA, PREVIOUS_SCHEMA, PROJECT_SCHEMA,
                                          migrate_constraint_defaults, migrate_layout_constraints)
from standard_positions import AUTOMATIC, EXPLICIT, catalogue_rows, source_row_position
from imported_images import MAX_BYTES, decode as decode_image, new_id, publish_image, stage, validate_asset
from image_resources import (IMAGE_SOURCE, MASK_FIELD, OWNERS as STOCK_IMAGE_OWNERS, RESOURCE_FIELDS, resource_baseline,
                             IMAGES, MASKS, images, imported_catalogue, resolve_image, validate_reference, verify_dictionary)

CATALOGUE = Path(__file__).resolve().parents[2] / "resources/catalogue"
FIELDS = json.loads((CATALOGUE / "main-menu-fields.json").read_text())
AUDIO_SETTINGS = json.loads((CATALOGUE / "audio-settings.json").read_bytes())
MOUSE_SETTINGS = json.loads((CATALOGUE / "mouse-settings.json").read_bytes())
SETTING_FIELD = "behavior.setting"

RADIO = AUDIO_SETTINGS["radio"]
RADIO_OWNER = AUDIO_SETTINGS["screen"] + "/entry/6"
RADIO_IMAGES = {key for key in STOCK_IMAGE_OWNERS if key.startswith(RADIO_OWNER + "/")}
MAP = json.loads((CATALOGUE / "game-map.json").read_bytes())
MAP_SCREEN = MAP["screen"]
MAP_OWNER = MAP_SCREEN + "/map"
MAP_TILES = {MAP_OWNER + "/" + tile for tile in MAP["tiles"]}
MAP_FIELDS = {MAP_SCREEN+"/"+path:specs for path,specs in MAP["fields"].items()}
MAP_HEADING = MAP_OWNER + "/legend/heading"
MAP_HEADING_FIELDS = MAP_FIELDS[MAP_HEADING]
MAP_COLOURS = {owner:{} for owner in MAP_FIELDS}
for field, spec in MAP["colours"].items():
    MAP_COLOURS[MAP_SCREEN+"/"+spec["owner"]][field] = spec["original"]
FIELDS.update({owner: dict(specs) for owner, specs in MAP_FIELDS.items()})
for owner in MAP_TILES:
    FIELDS[owner] = {key:spec for key,spec in FIELDS["MENUPAGE_START_MENU/image/vc_logo"].items() if not key.startswith("layout.")}
RADIO_SELECTED_ART = "state.selected.image.source"
STATION_TINTS = ("image.tint","state.selected.image.tint")
RADIO_POLYGONS = {}
for part, descriptor in RADIO["polygons"].items():
    owner = RADIO_OWNER + "/" + part
    RADIO_POLYGONS[owner] = {
        f"polygon.{corner}{axis}":{"label":f"Vertex {i+1} {axis}","min":-16384,"max":16384,"original":value}
        for i,(corner,point) in enumerate(zip(("topLeft","topRight","bottomLeft","bottomRight"),descriptor["points"]))
        for axis,value in zip("XY",point)}
FIELDS.update(RADIO_POLYGONS)
IMAGE_OWNERS = {key:entry for key,entry in STOCK_IMAGE_OWNERS.items() if key not in RADIO_IMAGES}
FIELDS.update({owner:{} for owner in RADIO_IMAGES})
BRIEFS = json.loads((CATALOGUE / "briefs-layout.json").read_bytes())
FIELDS[BRIEFS["owner"]] = BRIEFS["fields"]
STATS = json.loads((CATALOGUE / "statistics-layout.json").read_bytes())
FIELDS[STATS["owner"]] = STATS["fields"]
SETTING_BARS = json.loads((CATALOGUE / "setting-bars.json").read_bytes())
BAR_OWNERS = set(SETTING_BARS["owners"])
FIELDS.update({owner: SETTING_BARS["fields"] for owner in BAR_OWNERS})
SKIN = json.loads((CATALOGUE / "skin-setup.json").read_bytes())
SKIN_COLOURS = {}
for key, descriptor in SKIN["colours"].items():
    owner = SKIN["screen"] + "/" + descriptor["owner"]
    SKIN_COLOURS.setdefault(owner, {})[key] = descriptor["original"]
    FIELDS.setdefault(owner, {})
FIELDS[SKIN["list"]] = SKIN["fields"]
FIELDS[SKIN["preview"]] = SKIN["camera"]
SKIN_RESOURCES = {}
for key, descriptor in SKIN["resources"].items():
    owner = SKIN["screen"]+"/"+descriptor["owner"]
    SKIN_RESOURCES.setdefault(owner, {})[key] = descriptor["original"]
    FIELDS.setdefault(owner,{})
SKIN_SPRITES = {spec["original"] for key,spec in SKIN["resources"].items() if key != "sp.skin.model"}
KEYBOARD = json.loads((CATALOGUE / "keyboard-controls.json").read_bytes())
KEY_TABLE = KEYBOARD["owner"]
FIELDS[KEY_TABLE] = KEYBOARD["fields"]
KEYBOARD_COLOURS = {key:spec["original"] for key,spec in KEYBOARD["colours"].items()}
PROVIDER_COLOURS = {**SKIN_COLOURS, **MAP_COLOURS, KEY_TABLE:KEYBOARD_COLOURS}
HUD_CAPTIONS = json.loads((CATALOGUE / "hud-bank-captions.json").read_text())
STANDARD_PRESENTATION = json.loads((CATALOGUE / "standard-menu-text.json").read_text())
STANDARD_MENU_TEXT = STANDARD_PRESENTATION["owners"]
STANDARD_MENU_TEXT.update({MAP_SCREEN+"/"+path:role for path,role in MAP["roles"].items()})
STANDARD_MENU_TEXT.update({KEYBOARD["screen"]+"/"+part["path"]:part["face"] for part in KEYBOARD["parts"] if "face" in part})
KEY_CELLS = {owner for owner, role in STANDARD_MENU_TEXT.items() if role == "binding-cell"}
KEY_CELL_STATES = {"state.selected.text.color", "state.disabled.text.color"}
HELPER_KEYS = STANDARD_PRESENTATION["helperKeys"]
HELPER_KEYS[MAP_SCREEN+"/helper"] = MAP["wording"]["helper"]
HELPER_LAYOUT = json.loads((CATALOGUE / "menu-helper-layout.json").read_bytes())
HELPER_FIELDS = HELPER_LAYOUT["fields"]
FILE_STATUS_PANELS = {owner.rsplit("/", 1)[0] for owner, role in STANDARD_MENU_TEXT.items() if role == "message"}
PANEL_COLOURS = {owner: STANDARD_PRESENTATION["statusPanelColour"] for owner in FILE_STATUS_PANELS}
PANEL_COLOURS[STATS["owner"] + "/background"] = [49, 101, 148, 130]
FIELDS.update({owner: {} for owner in PANEL_COLOURS})
SLOT_LAYOUT = json.loads((CATALOGUE / "file-slot-layout.json").read_bytes())
SLOT_PANELS = {screen + "/slot-panel" for screen in SLOT_LAYOUT["screens"]}
for panel in SLOT_PANELS:
    PANEL_COLOURS[panel] = SLOT_LAYOUT["fill"]
    FIELDS[panel] = SLOT_LAYOUT["fields"]
OUTRO_PAINT = json.loads((CATALOGUE / "outro-paint.json").read_text())
FIELDS.update({owner: {} for owner in OUTRO_PAINT["owners"]})
OUTRO_ART = "MENUPAGE_OUTRO/image/outro"
OUTRO_IMAGE = "sp.loading.outroImage"
STOCK_OUTRO_IMAGE = "splash:outro"
SPLASH_REFERENCE = re.compile(r"splash:(outro|loadsc(?:[0-9]|1[0-3])|splash[1-3])")
SOURCE_FONT_OWNERS = set(STANDARD_MENU_TEXT) | HUD_CAPTIONS["owners"].keys()
for owner in STANDARD_MENU_TEXT:
    FIELDS.setdefault(owner, {})["text.size"] = FIELDS["MENUPAGE_START_MENU/entry/1"]["text.size"]
FIELDS[RADIO_OWNER].update(RADIO["fields"])
for owner in HELPER_KEYS:
    FIELDS[owner].update(HELPER_FIELDS)
FIELDS.update({element: {"text.size": HUD_CAPTIONS["fontSize"]} for element in HUD_CAPTIONS["owners"]})
SOURCE_MOVABLE = {element for element, specs in FIELDS.items() if "layout.x" in specs and element not in (SKIN["preview"],MAP_OWNER)}
PRESETS = json.loads((CATALOGUE / "element-presets.json").read_text())
CAPTION_PRESETS = {preset for preset, descriptor in PRESETS.items() if descriptor["type"] in ("TextElement", "ButtonElement")}
MAIN = "MENUPAGE_START_MENU"
LOGO = MAIN + "/image/vc_logo"
GAME = "game"
LANGUAGE = "game.language"
DEFAULT_LANGUAGE = "american"
SCOPE_STORES = {"runtime": "overrides", "editor": "editor", "project": "project", "shared": "sharedDesigns", "asset": "imageAssets", "hierarchy": "hierarchy"}
MENU_CATALOGUE = json.loads((CATALOGUE / "wasm-menus.json").read_text())
MENU_SCREENS = MENU_CATALOGUE["screens"]
DOCUMENT_SCREENS = frozenset(page["id"] for page in [*MENU_SCREENS, HUD_CAPTIONS["screen"]])
ENGLISH_EXTENSIONS = MENU_CATALOGUE["englishExtensions"]
MENU = next(screen for screen in MENU_SCREENS if screen["id"] == MAIN)
# A Studio alias can address every registered screen and source occurrence.
# Other editor and gameplay fields retain their own capability checks.
SOURCE_NAME_OWNERS = {screen["id"] for screen in MENU_SCREENS} | {
    entry["id"] for screen in MENU_SCREENS for entry in screen["entries"]
} | {HUD_CAPTIONS["screen"]["id"], BRIEFS["owner"], STATS["owner"]} | STANDARD_MENU_TEXT.keys() | {
    "MENUPAGE_STATS/" + part["path"] for part in STATS["parts"]} | SLOT_PANELS | BAR_OWNERS
ROW_IDS = [entry["id"] for entry in MENU["entries"]]
SOURCE_NAME_OWNERS.update(SKIN_COLOURS)
SOURCE_NAME_OWNERS.update(MAP_TILES | {MAP_SCREEN+"/"+part["path"] for part in MAP["parts"]})
SOURCE_NAME_OWNERS.update(KEYBOARD["screen"]+"/"+part["path"] for part in KEYBOARD["parts"])
SOURCE_NAME_OWNERS.update(SKIN["screen"] + "/skin-list/scrollbar/" + part for part in ("up", "down", "thumb"))
HEADING = MAIN + "/heading"
CONTENT_SIZED = {*ROW_IDS, HEADING}
CAPTION_KEYS = {HEADING: MENU["titleKey"], **{entry["id"]: entry["captionKey"] for entry in MENU["entries"]}}
FONT_OWNERS = CAPTION_KEYS.keys() | SOURCE_FONT_OWNERS
# DrawStandardMenus draws first labels and save slots in Standard. Ordinary
# menu options request Heading before CFont maps the legacy atlas coordinates.
NUMBERED_SAVE_SLOTS = {f"SAVESLOT_{slot}" for slot in range(1, 9)}
ENTRY_FONT_ROLES = {
    entry["id"]: "Standard" if entry["action"] == "MENUACTION_LABEL" or entry["saveSlot"] in NUMBERED_SAVE_SLOTS else "Heading"
    for screen in MENU_SCREENS for entry in screen["entries"] if entry["id"] in FONT_OWNERS
}
TEXT_MODE, TEXT_KEY, TEXT_LITERAL, TEXT_FORMATTED, TEXT_FALLBACK = (
    "text.mode", "text.key", "text.literal", "text.formatted", "text.fallback")
TEXT_FIELDS = {TEXT_MODE, TEXT_KEY, TEXT_LITERAL, TEXT_FORMATTED, TEXT_FALLBACK}
TEXT_CAPTION = "text.caption"
TEXT_LANGUAGE_MODES = "text.languageModes"
INSTANCE = "core.instance"
ACTION, TRIGGER, TARGET = "behavior.action", "behavior.trigger", "behavior.target"
BEHAVIOR_FIELDS = {ACTION, TRIGGER, TARGET}
CHANGE_MENU = "MENUACTION_CHANGEMENU"
VISUAL_COMMANDS = json.loads((CATALOGUE / "menu-commands.json").read_text())
SOURCE_BINDINGS = {entry["id"]: {ACTION: CHANGE_MENU, TRIGGER: "activate", TARGET: entry["target"]}
                   for page in MENU_SCREENS for entry in page["entries"] if entry["action"] == CHANGE_MENU}
MENU_TARGETS = {page["id"]: {row["target"] for row in page["entries"] if row["action"] == CHANGE_MENU}
                for page in MENU_SCREENS}
FOCUS_ROWS = {page["id"]: [entry["id"] for entry in page["entries"] if entry.get("captionKey") and
                           entry["action"] not in ("MENUACTION_LABEL", "MENUACTION_NOTHING")]
              for page in MENU_SCREENS}
FOCUS_SOURCE_ACTIONS = {entry["id"]: entry["action"] for page in MENU_SCREENS for entry in page["entries"]
                        if entry["id"] in FOCUS_ROWS[page["id"]]}

# One occurrence owns the static wording everywhere that screen is drawn.
# Dynamic headings and labels split by the actual GXT resource the provider chose.
STANDARD_WORDING_KEYS = {page + "/small-message/text": key for page, key in STANDARD_PRESENTATION["fileMessages"].items()}
STANDARD_WORDING_KEYS["MENUPAGE_STATS/statistics/rating-heading"] = "CRIMRA"
STANDARD_WORDING_KEYS.update(HELPER_KEYS)
STANDARD_WORDING_KEYS.update({MAP_SCREEN+"/"+path:key for path,key in MAP["wording"].items()})
STANDARD_WORDING_KEYS.update({KEYBOARD["screen"]+"/"+part["path"]:part["wording"] for part in KEYBOARD["parts"] if "wording" in part})
STANDARD_WORDING_KEYS.update({SKIN["screen"] + "/" + owner: key for owner, key in {
    "skin-list/name-heading": "FES_SKN", "skin-list/date-heading": "FES_DAT",
    "use-skin": "FES_SET", "apply-cue": "FET_APP", "entry/0": "FEDS_TB",
}.items()})
CONDITIONAL_CAPTIONS = STANDARD_PRESENTATION["conditionalCaptionKeys"]
for page in MENU_SCREENS:
    heading = page["id"] + "/heading"
    if heading in STANDARD_MENU_TEXT:
        if heading not in CONDITIONAL_CAPTIONS:
            STANDARD_WORDING_KEYS[heading] = page["titleKey"]
        STANDARD_WORDING_KEYS.update({row["id"]: row["captionKey"] for row in page["entries"]
                                     if row["captionKey"] and row["id"] not in CONDITIONAL_CAPTIONS})
PROMPT_RESOURCES = {f"{owner}/caption/{key}": (owner, key)
                    for owner, states in CONDITIONAL_CAPTIONS.items() for key in states.values()}
SETTING_LABELS = json.loads((CATALOGUE / "setting-value-captions.json").read_bytes())
VALUE_LAYOUT = SETTING_LABELS["layout"]
VALUE_ALIGN, VALUE_GAP = "value.align", "value.gap"
for owner, role in STANDARD_MENU_TEXT.items():
    if role in ("setting-value", "slot-date"):
        FIELDS[owner][VALUE_ALIGN] = VALUE_LAYOUT[VALUE_ALIGN]
    if role == "setting-value":
        FIELDS[owner][VALUE_GAP] = VALUE_LAYOUT[VALUE_GAP]
TOGGLE_PRESENTATION = "toggle.presentation"
TOGGLE_IMAGES = SETTING_LABELS["images"].keys()
TOGGLE_FIELDS = {TOGGLE_PRESENTATION, *TOGGLE_IMAGES}
TOGGLE_ROWS = {owner.rsplit("/", 1)[0] for owner in SETTING_LABELS["toggleOwners"] if STANDARD_MENU_TEXT.get(owner) == "setting-value"}
for owner in TOGGLE_ROWS:
    FIELDS[owner][TOGGLE_PRESENTATION] = SETTING_LABELS["presentation"]
SETTING_VALUE_OWNERS = {owner for owner in (*SETTING_LABELS["toggleOwners"], *SETTING_LABELS["choices"])
                        if STANDARD_MENU_TEXT.get(owner) == "setting-value"}
SETTING_CAPTIONS = {owner + "/caption/" + part["key"]: (owner, part["key"])
                    for owner in SETTING_VALUE_OWNERS for part in SETTING_LABELS["choices"].get(owner, SETTING_LABELS["toggle"])}
HELPER_CAPTIONS = {owner + "/caption/" + key: (owner, key) for owner, messages in HELPER_LAYOUT["messages"].items() for key in messages}
CONDITIONAL_WORDING_PARTS = {**SETTING_CAPTIONS, **HELPER_CAPTIONS}
CAPTION_PARTS = {**PROMPT_RESOURCES, **CONDITIONAL_WORDING_PARTS}
CAPTION_RESET_CHILDREN = {}
for child, (parent, _) in CAPTION_PARTS.items():
    CAPTION_RESET_CHILDREN.setdefault(parent, set()).add(child)
for value_owner in SETTING_VALUE_OWNERS:
    CAPTION_RESET_CHILDREN[value_owner.rsplit("/", 1)[0]] = {value_owner, *CAPTION_RESET_CHILDREN.get(value_owner, ())}
STANDARD_WORDING_KEYS.update({resource: key for resource, (_, key) in CONDITIONAL_WORDING_PARTS.items()})
FIELDS.update({resource: {} for resource in CAPTION_PARTS})
SOURCE_NAME_OWNERS.update(CONDITIONAL_WORDING_PARTS)
SOURCE_WORDING_KEYS = {**CAPTION_KEYS, **STANDARD_WORDING_KEYS, **{resource: key for resource, (_, key) in PROMPT_RESOURCES.items()}}
STYLE_ONLY_CAPTIONS = SOURCE_FONT_OWNERS - STANDARD_WORDING_KEYS.keys()
TRANSLATABLE_FIELDS = {TEXT_LITERAL, TEXT_FORMATTED}
RESOURCE_CAPTION_FIELDS = {TEXT_KEY, TEXT_FALLBACK}
LOCALIZED_FIELDS = TRANSLATABLE_FIELDS | {TEXT_MODE}
SHARED_CAPTION_KEY = "text.sharedCaptionKey"
LOCAL_WORDING = "text.localWording"
CAPTION_CONTENT = {"literal": TEXT_LITERAL, "formatted": TEXT_FORMATTED}
APPEARANCE = json.loads((CATALOGUE / "main-menu-appearance.json").read_text())
INTERACTION = APPEARANCE["interaction"]
INTERACTION_NUMBERS = INTERACTION["numbers"]
RUNTIME_VISIBLE, RUNTIME_ENABLED, FOCUSABLE = "runtime.visible", "runtime.enabled", "focus.eligible"
RUNTIME_CONDITION = "runtime.condition"
FOCUS_ORDER, DEFAULT_FOCUS = "focus.order", "focus.initial"
FOCUS_DIRECTIONS = set(INTERACTION["directions"].values())
FOCUS_REFERENCES = {DEFAULT_FOCUS, *FOCUS_DIRECTIONS}
INTERACTION_FIELDS = {FOCUS_ORDER, RUNTIME_CONDITION, *FOCUS_REFERENCES, RUNTIME_ENABLED, FOCUSABLE}
TEXT_COLOUR = APPEARANCE["baseField"]
HEADING_SHADOW_COLOUR = "header.passColor"
HEADING_OFFSETS = {"header.passX", "header.passY"}
CAPTION_EFFECT_COLOURS = APPEARANCE["heading"]["captionColours"]
IMAGE_TINT = APPEARANCE["imageTint"]["field"]
BACKDROP_OWNER = APPEARANCE["backdrop"]["owner"]
BACKGROUND_IMAGE = BACKDROP_OWNER + "/image"
BACKDROP_COLOURS = APPEARANCE["backdrop"]["colours"]
MOTION_STYLE = "motion.style"
BACKDROP_MOTION = {
    MOTION_STYLE: dict(original=0, choices=[option["value"] for option in APPEARANCE["backdrop"]["motionStyles"]]),
    **APPEARANCE["backdrop"]["motionNumbers"],
}
FIELDS[BACKDROP_OWNER].update(BACKDROP_MOTION)
FRAME = APPEARANCE["frames"]
FRAME_OWNERS = {f"{BACKDROP_OWNER}/frame/{side}": points for side, points in FRAME["sample"].items()}
FRAME_AXES = [f"polygon.{corner['id']}{axis}" for corner in FRAME["corners"] for axis in "XY"]
FRAME_VERTEX_COLOURS = {f"color.{corner['id']}" for corner in FRAME["corners"]}
FRAME_UVS = [f"uv.{corner['id']}{axis}" for corner in FRAME["corners"] for axis in "UV"]
FRAME_TEXTURE = FRAME["texture"]
HIGHLIGHT = APPEARANCE["highlight"]
HIGHLIGHT_OWNER, HIGHLIGHT_SHADOW = HIGHLIGHT["owner"], HIGHLIGHT["shadowOwner"]
HIGHLIGHT_OWNERS = {HIGHLIGHT_OWNER} | {owner.split("/", 1)[0] + "/highlight" for owner, role in STANDARD_MENU_TEXT.items()
                                       if role in ("row", "slot") and "/entry/" in owner}
HIGHLIGHT_SHADOWS = {owner + "/shadow" for owner in HIGHLIGHT_OWNERS}
def has_menu_editor_flags(owner):
    return authored_instance(owner) or owner.startswith(MAIN+"/") or owner in HIGHLIGHT_OWNERS or owner in HIGHLIGHT_SHADOWS or owner in RADIO_IMAGES or owner in RADIO_POLYGONS


SOURCE_NAME_OWNERS.update(HIGHLIGHT_OWNERS | HIGHLIGHT_SHADOWS)
HIGHLIGHT_GEOMETRY = "sp.highlight.geometry"
HIGHLIGHT_AXES = [f"sp.highlight.{corner['id']}.delta{axis}"
                  for corner in FRAME["corners"] for axis in "XY"]
HIGHLIGHT_INSETS = [f"sp.highlight.inset{edge}" for edge in ("Left", "Top", "Right", "Bottom")]
HIGHLIGHT_DELTA = dict(original=0, min=-FRAME["coordinateLimit"], max=FRAME["coordinateLimit"])
HIGHLIGHT_COLOURS = {**HIGHLIGHT["colours"], **HIGHLIGHT["shadowColours"]}
HIGHLIGHT_BORDER = "surface.borderColor"
TEXTURED_POLYGONS = {*FRAME_OWNERS, *HIGHLIGHT_OWNERS}
HIGHLIGHT_FIELDS = {
    **FRAME["numbers"], **HIGHLIGHT["numbers"], **HIGHLIGHT["motionNumbers"],
    MOTION_STYLE: BACKDROP_MOTION[MOTION_STYLE],
    HIGHLIGHT_GEOMETRY: dict(original=0, choices=[item["value"] for item in HIGHLIGHT["geometry"]]),
    **{field: HIGHLIGHT_DELTA for field in (*HIGHLIGHT_AXES, *HIGHLIGHT_INSETS)},
}
FIELDS.update({owner: HIGHLIGHT_FIELDS.copy() for owner in HIGHLIGHT_OWNERS})
FIELDS.update({owner: HIGHLIGHT["shadowNumbers"].copy() for owner in HIGHLIGHT_SHADOWS})
CURSOR = APPEARANCE["cursor"]
CURSOR_OWNER, CURSOR_SPRITE, CURSOR_SHADOW = (CURSOR[key] for key in ("owner", "sprite", "shadow"))
CURSOR_NUMBERS = {
    CURSOR_OWNER: CURSOR["numbers"],
    CURSOR_SPRITE: CURSOR["spriteNumbers"],
    CURSOR_SHADOW: CURSOR["shadowNumbers"],
}
FIELDS.update(CURSOR_NUMBERS)
IMAGE_GEOMETRY = APPEARANCE["imageGeometry"]
STATION_FIELDS = {**RADIO["stationLayout"], **IMAGE_GEOMETRY["transform"]}
STATION_STYLE_FIELDS = {*STATION_FIELDS,*STATION_TINTS,RADIO_SELECTED_ART,IMAGE_SOURCE,MASK_FIELD}
FIELDS.update({owner:STATION_FIELDS for owner in RADIO_IMAGES})
SPRITE_UV_BIAS = IMAGE_GEOMETRY["spriteUvBias"]
SPRITE_UVS = {
    f"uv.{corner['id']}{axis}": {"original": coordinate + SPRITE_UV_BIAS,
                                "min": -FRAME["uvLimit"], "max": FRAME["uvLimit"]}
    for index, corner in enumerate(FRAME["corners"])
    for axis, coordinate in (("U", index % 2), ("V", index // 2))
}
ASPECT_LOCK = "layout.aspectLock"
IMAGE_SIZE_LIMITS = IMAGE_GEOMETRY["sizeLimits"]
SHARED_IMAGE_FIELDS = IMAGE_GEOMETRY["sharedFields"].keys()
CORNER_RADII = {field for field, spec in IMAGE_GEOMETRY["rectangleAppearance"].items() if "uniform" in spec}
RADIUS_FIELDS = {"surface.radius", *CORNER_RADII}
IMAGE_LIMIT_DEFAULTS = {field: spec["original"] for field, spec in IMAGE_SIZE_LIMITS.items()}
FREE_IMAGE_LAYOUT = IMAGE_SIZE_LIMITS.keys() | IMAGE_GEOMETRY["layoutConstraints"].keys()
IMAGE_LIMIT_OWNERS = (BACKDROP_OWNER, BACKGROUND_IMAGE, LOGO, CURSOR_OWNER)
IMAGE_LIMIT_AXES = (("layout.minWidth", "layout.maxWidth", "Width"), ("layout.minHeight", "layout.maxHeight", "Height"))
EDITOR_VISIBLE = "editor.visible"
IMAGE_PARTS = {*IMAGE_OWNERS, CURSOR_SHADOW, *FRAME_OWNERS}
RECTANGLE_SURFACE = {
    **IMAGE_GEOMETRY["rectangleAppearance"],
    **{field: FRAME["numbers"][field] for field in ("surface.border", "surface.strokePosition",
                                                   "surface.borderStyle", "surface.borderWidth")},
}
RECTANGLE_COLOURS = {"surface.color": [255, 255, 255, 255], "surface.borderColor": [0, 0, 0, 255]}
IMAGE_SURFACE_FIELDS = RECTANGLE_SURFACE.keys() | RECTANGLE_COLOURS.keys() | {FRAME_TEXTURE}
for element in IMAGE_PARTS:
    FIELDS[element].update({**IMAGE_GEOMETRY["transform"], **IMAGE_GEOMETRY["visibility"]})
for element in IMAGE_OWNERS:
    FIELDS[element].update({**IMAGE_GEOMETRY["overflow"], **RECTANGLE_SURFACE, **SPRITE_UVS})
for element in (*IMAGE_LIMIT_OWNERS, *CONTENT_SIZED):
    FIELDS[element].update({**IMAGE_GEOMETRY["aspectLock"], **IMAGE_SIZE_LIMITS})
CAPTION_OVERFLOW = "layout.overflow"
CAPTION_TRANSFORMS = IMAGE_GEOMETRY["transform"]
FIELDS[BACKDROP_OWNER].update({**IMAGE_GEOMETRY["transform"], **IMAGE_GEOMETRY["overflow"]})
for element in CONTENT_SIZED:
    FIELDS[element].update({**IMAGE_GEOMETRY["overflow"], **CAPTION_TRANSFORMS})
LAYOUT_CONSTRAINTS = IMAGE_GEOMETRY["layoutConstraints"]
CONSTRAINT_START = 0
CONSTRAINT_BASIS = {
    "layout.constraintX": ("layout.constraintReferenceWidth", "layout.constraintOffsetX", "layout.constraintSizeOffsetX"),
    "layout.constraintY": ("layout.constraintReferenceHeight", "layout.constraintOffsetY", "layout.constraintSizeOffsetY"),
}
CONSTRAINT_BASIS_FIELDS = {key for axis in CONSTRAINT_BASIS.values() for key in axis}
for element in (BACKDROP_OWNER, BACKDROP_OWNER + "/image", LOGO, *CONTENT_SIZED):
    FIELDS[element].update(LAYOUT_CONSTRAINTS)
CURSOR_COLOURS = {
    "sp.cursor.tint": CURSOR_SPRITE,
    "sp.cursor.shadow": CURSOR_SHADOW,
}
CURSOR_TINT_FIELDS = {owner: field for field, owner in CURSOR_COLOURS.items()}
SHADOW_OFFSETS = {"sp.cursor.shadowX", "sp.cursor.shadowY"}
SHADOW_IMAGE_FIELDS = {IMAGE_TINT, "surface.opacity", *IMAGE_GEOMETRY["transform"], *SHADOW_OFFSETS}
RESOURCE_FIELDS = RESOURCE_FIELDS | {FRAME_TEXTURE, RADIO_SELECTED_ART, *SETTING_BARS["images"], *TOGGLE_IMAGES}
for element, points in FRAME_OWNERS.items():
    FIELDS[element].update(FRAME["numbers"])
    FIELDS[element].update({
        field: dict(original=value, min=-FRAME["coordinateLimit"], max=FRAME["coordinateLimit"])
        for field, value in zip(FRAME_AXES, (coordinate for point in points for coordinate in point), strict=True)
    })
for element in TEXTURED_POLYGONS:
    FIELDS[element].update({
        field: dict(original=uv, min=-FRAME["uvLimit"], max=FRAME["uvLimit"])
        for field, uv in zip(FRAME_UVS, (0, 0, 1, 0, 0, 1, 1, 1), strict=True)
    })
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
BUTTON = APPEARANCE["button"]
BUTTON_ART, BUTTON_ARRANGE, BUTTON_GAP = "button.art", "button.arrange", "button.gap"
BUTTON_TREATMENT, TRANSITION, DURATION, EASING = "button.treatment", "state.transition", "state.time", "state.easing"
BUTTON_RESOURCES = set(BUTTON["resources"])
BUTTON_COLOURS = BUTTON["colours"].keys()
BUTTON_NUMBERS = BUTTON["numbers"]
BUTTON_STATES = tuple(state["id"] for state in APPEARANCE["states"])
BUTTON_STATE_BASE = {f"state.{state}.{field}": field for state in BUTTON_STATES for field in BUTTON["stateFields"]}
VISUAL_STATE_FIELDS = {kind: {key for key, base in BUTTON_STATE_BASE.items() if base in bases}
                       for kind, bases in APPEARANCE["interactiveVisualFields"].items()}
STATE_COLOURS = {field for field, base in BUTTON_STATE_BASE.items()
                 if base in {TEXT_COLOUR, *CAPTION_EFFECT_COLOURS, *BUTTON_COLOURS}}
STATE_BUTTON_NUMBERS = {field: BUTTON_NUMBERS[base] for field, base in BUTTON_STATE_BASE.items()
                        if base in BUTTON_NUMBERS}
STATE_BUTTON_RESOURCES = {field for field, base in BUTTON_STATE_BASE.items() if base in BUTTON_RESOURCES}
RESOURCE_FIELDS = RESOURCE_FIELDS | BUTTON_RESOURCES | STATE_BUTTON_RESOURCES
BUTTON_DERIVED = {"surface.fill", "surface.border"}
BUTTON_DEFAULTS = {**{field: spec["original"] for field, spec in BUTTON_NUMBERS.items() if field not in BUTTON_DERIVED},
                   **BUTTON["colours"], **dict.fromkeys(BUTTON_RESOURCES - {MASK_FIELD})}
APPEARANCE_FIELDS = {
    *MAP["colours"],
    TEXT_COLOUR, IMAGE_TINT, HEADING_SHADOW_COLOUR, *BACKDROP_COLOURS, *FRAME["colours"], *HIGHLIGHT_COLOURS,
    *CURSOR_COLOURS, *STATE_COLOURS, *CAPTION_EFFECT_COLOURS, *OUTRO_PAINT["fields"], *SETTING_BARS["colours"], *SKIN["colours"], *RADIO["colours"], *KEYBOARD_COLOURS
}
CAPTION_FORMAT = json.loads((CATALOGUE / "menu-caption-format.json").read_text())
CAPTION_TOKENS = {*CAPTION_FORMAT["colours"], CAPTION_FORMAT["lineBreak"], CAPTION_FORMAT["resetColour"]}
PLACEMENT, X, Y = "layout.placement", "layout.x", "layout.y"
ROW_FLOW_X, ROW_FLOW_Y, ROW_FLOW_AUTO = "layout.flowX", "layout.flowY", "layout.flowAuto"
ROW_FLOW_FIELDS = {ROW_FLOW_X, ROW_FLOW_Y, ROW_FLOW_AUTO}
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
CONTAINER_LAYOUT = APPEARANCE["containerLayout"]
FLOW = "layout.flow"
FREE, COLUMN, ROW, GRID = range(4)
WRAP, WRAP_GAP = "layout.wrap", "layout.wrapGap"
ABSOLUTE = "layout.absolute"
AXIS_POLICIES = CONTAINER_LAYOUT["axis"]
SIZE_POLICY = {WIDTH: "layout.widthPolicy", HEIGHT: "layout.heightPolicy"}
HUG, FILL_PARENT = CONTENT, 2
CONTAINER_NUMBERS = {**CONTAINER_LAYOUT["container"], **AXIS_POLICIES,
                     **{key: FIELDS[ROW_IDS[0]][key] for key in PADDING},
                     **IMAGE_GEOMETRY["overflow"]}
CHILD_NUMBERS = CONTAINER_LAYOUT["child"]
CONTAINERS = {"container"}
for element in (LOGO, *CONTENT_SIZED):
    FIELDS[element].update(CHILD_NUMBERS)

IMAGE_SELECTION_FIELDS = {*IMAGE_SIZE_LIMITS, *IMAGE_GEOMETRY["transform"], *IMAGE_GEOMETRY["overflow"],
                          *IMAGE_GEOMETRY["layoutConstraints"], IMAGE_FIT, *IMAGE_ALIGNMENT_FIELDS, TEXTURE_FILTER,
                          TEXTURE_ADDRESS, *SPRITE_UVS, *IMAGE_CROP_FIELDS, *IMAGE_SURFACE_FIELDS, OPACITY, RUNTIME_VISIBLE}
SELECTION_LAYOUT_FIELDS = {X, Y, PLACEMENT, SIZING, WIDTH, HEIGHT, HIT_AREA, *INSETS, *CONTAINER_NUMBERS, *CHILD_NUMBERS, *IMAGE_SELECTION_FIELDS,
                           *FRAME_AXES, RUNTIME_ENABLED, FOCUSABLE}
FONT_SIZE = "text.size"
FONT_SCALE_X = "text.scaleX"
FONT_SCALE_Y = "text.scaleY"
CAPTION_SLANT_REFERENCES = ("text.slantRefX", "text.slantRefY")
CAPTION_WRAP_BOUNDS = ("text.wrapLeftPath", "text.wrapCenter", "text.wrapRightPath")
CAPTION_WRAP_FIELDS = {"text.align", "text.wrapRule", *CAPTION_WRAP_BOUNDS}
CAPTION_POSITION = {PLACEMENT, X, Y}
CAPTION_SIZE = {SIZING, WIDTH, HEIGHT}
SHARED_CAPTION_LAYOUT_FIELDS = {*CAPTION_WRAP_FIELDS, "text.proportional", FONT_SCALE_Y, "text.charSpace", "text.lineHeight", "text.lineSpace", "text.slant", *CAPTION_SLANT_REFERENCES}
SELECTION_CAPTION_LAYOUT_FIELDS = {FONT_SIZE, FONT_SCALE_X, *SHARED_CAPTION_LAYOUT_FIELDS}
FONT_FACE = "text.face"
ROLE_FACES = json.loads((CATALOGUE / "font-roles.json").read_bytes())
SELECTION_CAPTION_COLOURS = {TEXT_COLOUR, *(key for key, base in BUTTON_STATE_BASE.items() if base == TEXT_COLOUR)}
STATE_OPACITIES = {key for key, base in BUTTON_STATE_BASE.items() if base == OPACITY}
BUTTON_STROKE_FIELDS = {"surface.strokePosition", "surface.border", "surface.borderColor", "surface.borderWidth", "surface.borderStyle",
                        *(key for key, base in BUTTON_STATE_BASE.items() if base == "surface.borderColor")}
BUTTON_STYLE_FIELDS = {BUTTON_TREATMENT, TRANSITION, DURATION, EASING, "surface.fill", "surface.color", FRAME_TEXTURE,
                       *(key for key, base in BUTTON_STATE_BASE.items() if base in {"surface.fill", "surface.color", FRAME_TEXTURE})}
SELECTION_FIELDS = BUTTON_STYLE_FIELDS | BUTTON_STROKE_FIELDS | SELECTION_LAYOUT_FIELDS | SELECTION_CAPTION_LAYOUT_FIELDS | SELECTION_CAPTION_COLOURS | TEXT_FIELDS | STATE_OPACITIES | FRAME_VERTEX_COLOURS | {RUNTIME_CONDITION, FOCUS_ORDER, *FOCUS_DIRECTIONS}
CAPTION_LINE_SPACING = {"text.lineHeight", "text.lineSpace", "text.scaleY", FONT_SIZE}
CAPTION_LAYOUT_FIELDS = {
    "text.align", "text.wrapRule", *CAPTION_WRAP_BOUNDS, "text.charSpace", "text.proportional", "text.lineHeight", "text.lineSpace",
    "text.slant", *CAPTION_SLANT_REFERENCES,
}
CAPTION_TYPOGRAPHY = CAPTION_LAYOUT_FIELDS | {"text.background", "text.shadowOffset", "text.outlineWidth"}
CAPTION_EFFECT_DEPENDENCIES = {
    "text.backgroundColor": "text.background", "text.backgroundOnly": "text.background",
    "text.shadowColor": "text.shadowOffset", "text.outlineColor": "text.outlineWidth",
}
CAPTION_EFFECT_NUMBERS = {"text.background", "text.backgroundOnly", "text.shadowOffset", "text.outlineWidth"}
CAPTION_EFFECT_FIELDS = CAPTION_EFFECT_NUMBERS | CAPTION_EFFECT_COLOURS.keys()
HEADING_PASS = HEADING_OFFSETS | {HEADING_SHADOW_COLOUR}
SELECTION_EFFECT_FIELDS = (CAPTION_EFFECT_FIELDS | HEADING_PASS |
                           {field for field, base in BUTTON_STATE_BASE.items() if base in CAPTION_EFFECT_COLOURS})
SELECTION_FIELDS.update(SELECTION_EFFECT_FIELDS)
CAPTION_PRESET_NUMBERS = {
    field: spec for field, spec in FIELDS[HEADING].items()
    if field in CAPTION_TRANSFORMS or field in CAPTION_TYPOGRAPHY or field in IMAGE_SIZE_LIMITS or field in CHILD_NUMBERS or field in {"text.backgroundOnly", "text.scaleY", OPACITY, ASPECT_LOCK, CAPTION_OVERFLOW}
}
CAPTION_PRESET_DEFAULTS = {
    **dict.fromkeys(LAYOUT_CONSTRAINTS, CONSTRAINT_START),
    **{field: spec["original"] for field, spec in CAPTION_PRESET_NUMBERS.items()},
    RUNTIME_VISIBLE: IMAGE_GEOMETRY["visibility"][RUNTIME_VISIBLE]["original"],
    **CAPTION_EFFECT_COLOURS, "text.align": 1, "text.scaleY": 1, "text.shadowOffset": 2,
}
FONT_STATES = tuple(state["id"] for state in APPEARANCE["states"])
STATE_FONT_SIZES = {f"state.{state}.{FONT_SIZE}": state for state in FONT_STATES}
STATE_FONT_FACES = {f"state.{state}.{FONT_FACE}": state for state in FONT_STATES}
STATE_FONT_FIELDS = STATE_FONT_SIZES.keys() | STATE_FONT_FACES.keys()
BUTTON_MASK_FIELDS = {MASK_FIELD, *(field for field, base in BUTTON_STATE_BASE.items() if base == MASK_FIELD)}
BUTTON_ART_SELECTION = {BUTTON_ART, BUTTON_ARRANGE, BUTTON_GAP, IMAGE_TINT, *BUTTON_MASK_FIELDS,
                        *(field for field, base in BUTTON_STATE_BASE.items() if base in (BUTTON_ART, IMAGE_TINT))}
SELECTION_FIELDS.update({FONT_FACE, *STATE_FONT_FIELDS, *BUTTON_ART_SELECTION})
SELECTION_FIELDS.update(STATION_STYLE_FIELDS)
SHARED_LINK = "core.shared"
SHARED_BASELINE = "core.sharedBaseline"
SHARED_FIXED_SIZE = "core.sharedFixedSize"
SHARED_CONSTRAINT_BASIS = "core.sharedConstraintBasis"
SHARED_FIELDS = {FONT_FACE, FONT_SIZE, FONT_SCALE_X, *STATE_FONT_FIELDS}
SHARED_BUTTON_FIELDS = (BUTTON_NUMBERS.keys() | BUTTON_RESOURCES | BUTTON_COLOURS |
                        BUTTON_STATE_BASE.keys() | {TEXT_COLOUR, *CAPTION_EFFECT_COLOURS})
BUTTON_SAMPLING = {
    **{field: FIELDS[LOGO][field] for field in (IMAGE_FIT, *IMAGE_ALIGNMENT_FIELDS, *IMAGE_CROP_FIELDS)},
    **SPRITE_UVS,
    TEXTURE_FILTER: FIELDS[LOGO][TEXTURE_FILTER],
    TEXTURE_ADDRESS: {**FIELDS[LOGO][TEXTURE_ADDRESS], "original": 3, "choices": [ADDRESS_WRAP, 3]},
}
SHARED_BUTTON_FIELDS.update(BUTTON_SAMPLING)
BUTTON_ARTWORK_FIELDS = {BUTTON_ART, MASK_FIELD, BUTTON_ARRANGE, BUTTON_GAP, IMAGE_TINT, *BUTTON_SAMPLING}
SHARED_CONTAINER_FIELDS = {field for field in PRESETS["container"]["defaults"] if field.startswith("surface.") or field == IMAGE_FIT or field in IMAGE_SIZE_LIMITS}
SHARED_CONTAINER_FIELDS.update(CONTAINER_NUMBERS, LAYOUT_CONSTRAINTS)
SHARED_ID = re.compile(r"shared:[a-f0-9]{32}")
SHARED_COMMANDS = {"shared-create", "shared-duplicate", "shared-rename", "shared-set", "shared-reset", "shared-delete",
                   "shared-apply", "shared-detach", "shared-set-fields", "shared-replace-colour"}
FONT_FACE_ID = re.compile(r"font:[0-9a-f]{64}:(?:0|[1-9][0-9]{0,2})")
HIT_DEPENDENCIES = {HIT_AREA, *INSETS, *PADDING, WIDTH, HEIGHT, SIZING, FONT_SCALE_X, FONT_SCALE_Y, FONT_SIZE, FONT_FACE}
# Main Menu has no custom page layout. These are the pinned Frontend.h
# defaults. START_MENU has no adjustable actions or helper branch to author.
SOURCE_LAYOUT = {field: spec["original"] for field, spec in FIELDS[MAIN].items()}
STANDARD_ROW_ORIGIN = SOURCE_LAYOUT["menu.startX"], SOURCE_LAYOUT["menu.startY"]
DISPLAY_SETTINGS = json.loads((CATALOGUE / "display-settings.json").read_bytes())
GRAPHICS_SETTINGS = json.loads((CATALOGUE / "graphics-settings.json").read_bytes())
CONTROLLER_SETTINGS = json.loads((CATALOGUE / "controller-settings.json").read_bytes())
SETTING_ROWS = {}
for setting_page in (MOUSE_SETTINGS, DISPLAY_SETTINGS, AUDIO_SETTINGS, CONTROLLER_SETTINGS, GRAPHICS_SETTINGS):
    compiled_rows = next(page["entries"] for page in MENU_SCREENS if page["id"] == setting_page["screen"])
    for descriptor, entry in zip(setting_page["rows"], compiled_rows):
        if descriptor.get("id") and (descriptor["key"], descriptor["action"]) == (entry["captionKey"], entry["action"]):
            SETTING_ROWS[entry["id"]] = descriptor
SETTING_TYPES = {record["id"]:record["type"] for record in SETTING_ROWS.values()}
SELECTION_FIELDS.add(SETTING_FIELD)


def validate_setting_assignment(owner, value):
    row = SETTING_ROWS.get(owner)
    if row is None or not isinstance(value, str) or SETTING_TYPES.get(value) != row["type"]:
        raise ValueError("Choose a registered setting compatible with this control.")

SETTING_SLIDERS = {f'{page["screen"]}/entry/{slot}' for page in (DISPLAY_SETTINGS, AUDIO_SETTINGS)
                   for slot, entry in enumerate(page["rows"]) if entry["type"] == "Slider"}
STANDARD_LAYOUT = json.loads((CATALOGUE / "standard-screen-layouts.json").read_bytes())
STANDARD_SCREENS = {page["id"] for page in MENU_SCREENS if page["id"] not in STANDARD_LAYOUT["dedicatedScreens"]
                    and any(row["action"] not in ("MENUACTION_LABEL", "MENUACTION_NOTHING") for row in page["entries"])}
for screen_id in STANDARD_SCREENS:
    layout = STANDARD_LAYOUT["custom"].get(screen_id, STANDARD_LAYOUT["default"])
    specs = {field: {**FIELDS[MAIN][field], "original": layout[key]} for field, key in (
        ("menu.startX", "x"), ("menu.startY", "y"), ("menu.lineHeight", "spacing"), ("menu.xMargin", "margin"))}
    if screen_id not in STANDARD_LAYOUT["fixedBorderScreens"]:
        specs["menu.borderPolicy"] = {**FIELDS[MAIN]["menu.borderPolicy"], "original": int(screen_id in STANDARD_LAYOUT["clearBorderScreens"])}
    if screen_id in STANDARD_LAYOUT["leftRightHelperScreens"]:
        specs["menu.leftRightHelp"] = {**FIELDS[MAIN]["menu.borderPolicy"], "original": 1}
    FIELDS.setdefault(screen_id, {}).update(specs)
STANDARD_ROWS = catalogue_rows(MENU_SCREENS, STANDARD_MENU_TEXT, STANDARD_ROW_ORIGIN, SOURCE_LAYOUT["menu.lineHeight"],
                               STANDARD_LAYOUT["custom"])
for row_owner, source_position in STANDARD_ROWS.items():
    FIELDS[row_owner].update({X: {**FIELDS[ROW_IDS[0]][X], "original": source_position.x},
                              Y: {**FIELDS[ROW_IDS[0]][Y], "original": source_position.y}})
    if row_owner in SETTING_SLIDERS:
        FIELDS[row_owner].update({axis: FIELDS[ROW_IDS[0]][axis] for axis in (WIDTH, HEIGHT)})
        FIELDS[row_owner][CAPTION_OVERFLOW] = IMAGE_GEOMETRY["overflow"][CAPTION_OVERFLOW]
PARENTS={MAIN:None, **{entry["id"]:MAIN for entry in MENU["entries"]}}
PARENTS.update({owner: owner.rsplit("/", 1)[0] for owner in HIGHLIGHT_OWNERS | HIGHLIGHT_SHADOWS})
for owner in HIGHLIGHT_OWNERS | HIGHLIGHT_SHADOWS:
    FIELDS[owner][RUNTIME_VISIBLE] = IMAGE_GEOMETRY["visibility"][RUNTIME_VISIBLE]
PARENTS.update({element: HUD_CAPTIONS["screen"]["id"] for element in HUD_CAPTIONS["owners"]})
PARENTS.update(dict.fromkeys(RADIO_IMAGES | RADIO_POLYGONS.keys(), RADIO_OWNER))
PARENTS.update({MAP_SCREEN+"/"+part["path"]:MAP_SCREEN+("/"+part["parent"] if part["parent"] else "") for part in MAP["parts"]})
PARENTS.update(dict.fromkeys(MAP_TILES, MAP_OWNER))
PARENTS.update({MAP_SCREEN+"/heading":MAP_SCREEN, MAP_SCREEN+"/entry/0":MAP_SCREEN})
for value_owner in SETTING_VALUE_OWNERS:
    row = value_owner.rsplit("/", 1)[0]
    PARENTS.update({row: row.split("/")[0], value_owner: row})
PARENTS.update({child: parent for child, (parent, _) in CONDITIONAL_WORDING_PARTS.items()})
PARENTS.update({owner: owner.split("/")[0] for owner in HELPER_LAYOUT["messages"]})
for owner in BAR_OWNERS:
    row = owner.rsplit("/",1)[0]
    page = owner.split("/",1)[0]
    PARENTS.update({page:None, row:page, owner:row})
PARENTS.update({SKIN["screen"]+"/"+part["path"]: SKIN["screen"]+("/"+part["parent"] if part["parent"] else "")
                for part in SKIN["parts"]})
PARENTS.update({SKIN["screen"]+"/heading":SKIN["screen"], SKIN["screen"]+"/entry/0":SKIN["screen"]})
PARENTS.update({KEYBOARD["screen"]+"/"+part["path"]: KEYBOARD["screen"]+("/"+part["parent"] if part["parent"] else "") for part in KEYBOARD["parts"]})
PARENTS[KEYBOARD["screen"]+"/heading"] = KEYBOARD["screen"]
for part in json.loads((CATALOGUE / "main-menu-parts.json").read_text()):
    owner = MAIN + "/" + part["path"]
    PARENTS[owner] = MAIN + "/" + part["parent"] if part["parent"] else MAIN
    FIELDS[owner].setdefault(RUNTIME_VISIBLE, IMAGE_GEOMETRY["visibility"][RUNTIME_VISIBLE])
PRESET_NUMBERS = {preset: {**{field: spec for field, spec in FIELDS[ROW_IDS[0]].items()
                             if field in descriptor["defaults"]}, **CAPTION_PRESET_NUMBERS}
                  for preset, descriptor in PRESETS.items()}
for preset in CAPTION_PRESETS:
    PRESET_NUMBERS[preset].update(LAYOUT_CONSTRAINTS)
PRESET_NUMBERS["image"] = FIELDS[LOGO]
PRESET_NUMBERS["container"] = {field: spec for field, spec in FIELDS[LOGO].items()
                                if field in PRESETS["container"]["defaults"]}
PRESET_NUMBERS["container"].update({PLACEMENT: {"choices": [EXPLICIT]}, SIZING: {"choices": [CONTENT, FIXED]}})
PRESET_NUMBERS["text"][RUNTIME_VISIBLE] = IMAGE_GEOMETRY["visibility"][RUNTIME_VISIBLE]
VISUAL_HIT_SPECS = {HIT_AREA: {"original": ELEMENT_BOUNDS, "choices": [ELEMENT_BOUNDS, INSET_HIT]},
                    **{field: FIELDS[ROW_IDS[0]][field] for field in INSETS}}
for owner in (LOGO, HEADING):
    FIELDS[owner].update(VISUAL_HIT_SPECS)
PRESET_NUMBERS["text"].update(VISUAL_HIT_SPECS)
VISUAL_HIT_DEFAULTS = {key: spec["original"] for key, spec in VISUAL_HIT_SPECS.items()}
for preset in CONTAINERS:
    PRESET_NUMBERS[preset].update({**CHILD_NUMBERS, **CONTAINER_NUMBERS})
IMAGE_CREATION = {
    **{field: spec["original"] for field, spec in FIELDS[LOGO].items() if "original" in spec},
    **{field: spec["original"] - SPRITE_UV_BIAS for field, spec in SPRITE_UVS.items()},
    **PRESETS["image"]["defaults"],
}
for element in ROW_IDS:
    FIELDS[element].update({field: {**spec, "original": CAPTION_PRESET_DEFAULTS[field]}
                            for field, spec in CAPTION_PRESET_NUMBERS.items()})
    FIELDS[element][CAPTION_OVERFLOW] = {**FIELDS[element][CAPTION_OVERFLOW], "original": 0}
    FIELDS[element].update(INTERACTION_NUMBERS)
    FIELDS[element].update(BUTTON_NUMBERS)
BUTTON_INTERACTION_DEFAULTS = {field: spec["original"] for field, spec in INTERACTION_NUMBERS.items()}
for preset, descriptor in PRESETS.items():
    if descriptor["type"] == "ButtonElement":
        PRESET_NUMBERS[preset].update({**INTERACTION_NUMBERS, **BUTTON_NUMBERS})
        PRESET_NUMBERS[preset].update(BUTTON_SAMPLING)


def authored_instance(element):
    if not isinstance(element, str):
        return False
    screen, separator, suffix = element.partition("/instance/")
    return bool(separator and screen in DOCUMENT_SCREENS and re.fullmatch("[a-f0-9]{32}", suffix))


def owner_screen(element):
    screen = element.partition("/")[0] if isinstance(element, str) else None
    if screen not in DOCUMENT_SCREENS:
        raise ValueError("Choose an element or Screen in the connected document inventory.")
    return screen


def selection_screen(request):
    owners = request.get("elements", [request.get("element")])
    if not isinstance(owners, list) or not owners:
        raise ValueError("Select elements on one Screen.")
    screen = owner_screen(owners[0])
    if any(owner_screen(owner) != screen for owner in owners[1:]):
        raise ValueError("Select elements on the same Screen.")
    return screen


def numeric_fields(element, preset=None):
    specs = PRESET_NUMBERS.get(preset, {}) if authored_instance(element) else FIELDS.get(element, {})
    if element in ROW_IDS:
        return {**specs, **BUTTON_SAMPLING}
    if element in (HEADING, LOGO) or preset in ("image", "text"):
        return {**specs, RUNTIME_ENABLED: INTERACTION_NUMBERS[RUNTIME_ENABLED], FOCUSABLE: INTERACTION_NUMBERS[FOCUSABLE]}
    return specs

def creation_defaults(item):
    # Older snapshots can omit recently introduced defaults. Resolve those
    # without rewriting the snapshots embedded in their undo history.
    preset = item["preset"]
    if preset == "container":
        return {**PRESETS[preset]["defaults"], **item["creation"]}
    if preset == "image":
        return {**IMAGE_CREATION, **item["creation"]}
    interaction = VISUAL_HIT_DEFAULTS if preset == "text" else button_creation_defaults(preset)
    return {**CAPTION_PRESET_DEFAULTS, **interaction, FONT_SIZE: PRESETS[preset]["defaults"][FONT_SIZE], **item["creation"]}


def valid_font_face(value):
    return isinstance(value, str) and FONT_FACE_ID.fullmatch(value) is not None


def menu_button(preset, element=None):
    return element in ROW_IDS or preset is not None and PRESETS[preset]["type"] == "ButtonElement"


def visual_state_kind(owner, preset=None):
    if owner == LOGO or preset == "image":
        return "image"
    if owner == HEADING or preset == "text":
        return "caption"
    return None


def visual_state_field(owner, preset, field):
    return field in VISUAL_STATE_FIELDS.get(visual_state_kind(owner, preset), ())


def button_creation_defaults(preset):
    if not menu_button(preset):
        return {}
    sampling = {field: spec["original"] for field, spec in BUTTON_SAMPLING.items() if field not in IMAGE_CROP_FIELDS}
    if preset == "menu-text-button":
        sampling.update({field: spec["original"] - SPRITE_UV_BIAS for field, spec in SPRITE_UVS.items()})
    return {**sampling, **BUTTON_INTERACTION_DEFAULTS, **BUTTON_DEFAULTS}


def button_sample_value(values, original, field, sample="normal", fallback=None):
    result = values.get(field, original.get(field, fallback))
    for state in APPEARANCE["previewLayers"][sample]:
        scoped = f"state.{state}.{field}"
        result = values.get(scoped, original.get(scoped, result))
    return result


def button_layout_artwork(values, original):
    return {image for sample in APPEARANCE["previewLayers"]
            if (image := button_sample_value(values, original, BUTTON_ART, sample))}


def validate_button_owner(element, preset):
    if not menu_button(preset, element):
        raise ValueError("This property requires a Button.")


def button_surface_edit_problem(field, value, values, original):
    base = BUTTON_STATE_BASE.get(field, field)
    sample = field.split(".")[1] if field in BUTTON_STATE_BASE else "normal"
    treatment = values.get(BUTTON_TREATMENT, original.get(BUTTON_TREATMENT, 0))
    if base in (DURATION, EASING) and not values.get(TRANSITION, original.get(TRANSITION, 0)):
        return "Choose a timed Transition first."
    if base.startswith("surface.") and base != OPACITY and not treatment:
        return "Choose Flat or Filled before editing the Button surface."
    if base == "surface.fill" and value == 2 and not button_sample_value(values, original, FRAME_TEXTURE, sample):
        return "Assign a Background Image before selecting Image fill."
    if base == "surface.color" and not button_sample_value(values, original, "surface.fill", sample, int(treatment == 2)):
        return "Choose a visible fill before editing its colour."
    if base in ("surface.borderColor", "surface.strokePosition", "surface.borderWidth", "surface.borderStyle") and not (
            values.get("surface.border", original.get("surface.border", treatment == 1))):
        return "Show the border before editing its settings."
    if base in RADIUS_FIELDS and not values.get("surface.corner", original.get("surface.corner", 0)):
        return "Choose Rounded corners before editing Corner Radius."
    return None


def validate_shared_button_edit(state, design, definition, field, value):
    base = BUTTON_STATE_BASE.get(field, field)
    artwork = base in (BUTTON_ARRANGE, BUTTON_GAP, IMAGE_TINT, MASK_FIELD) or base in BUTTON_SAMPLING
    surface_problem = button_surface_edit_problem(field, value, definition["fields"], BUTTON_DEFAULTS)
    if not artwork and not surface_problem:
        return
    contexts = [(definition["fields"], {})]
    for owner, local in state["overrides"].items():
        item = local.get(INSTANCE)
        if local.get(SHARED_LINK) == design and menu_button(item and item["preset"], owner) and field not in local and field not in local.get(SHARED_BASELINE, ()):
            original = creation_defaults(item) if item else state["originals"][owner]
            contexts.append(({**inherited_fields(state["sharedDesigns"], local, owner), **local}, original))
    if surface_problem and all(button_surface_edit_problem(field, value, fields, original) for fields, original in contexts[1:]):
        raise ValueError(surface_problem)
    if artwork:
        sample = field.split(".")[1] if field in BUTTON_STATE_BASE else "normal"
        samples = [sample] if base in (IMAGE_TINT, MASK_FIELD) else APPEARANCE["previewLayers"]
        arrangements = [fields.get(BUTTON_ARRANGE, original.get(BUTTON_ARRANGE, 0)) for fields, original in contexts
                        if any(button_sample_value(fields, original, BUTTON_ART, state_id) for state_id in samples)]
        if not arrangements:
            raise ValueError("Assign a Button Image first.")
        if base == BUTTON_GAP and 4 in arrangements:
            raise ValueError("Choose a separated Text and Image Layout before editing spacing.")


def validate_button_resource(field, value):
    if field == MASK_FIELD:
        validate_reference("", MASK_FIELD, value, authored=True)
        return
    if value is not None and (not isinstance(value, str) or value not in images()):
        raise ValueError("Choose a compatible image from the connected installation.")


def button_edit(request, before, original, preset, inherited, *, retain_override=False):
    element, field = request["element"], request["field"]
    validate_button_owner(element, preset)
    base = BUTTON_STATE_BASE.get(field, field)
    sample = field.split(".")[1] if field in BUTTON_STATE_BASE else "normal"
    effective = {**inherited, **before}
    value_at = lambda name: button_sample_value(effective, original, name, sample)
    values = dict(before)
    if request["command"] == "reset":
        values.pop(field, None)
        return values
    value = request["value"]
    has_artwork = any(button_sample_value(effective, original, BUTTON_ART, state) for state in APPEARANCE["previewLayers"])
    if base == MASK_FIELD and not value_at(BUTTON_ART):
        raise ValueError("Assign a Button Image before editing its mask.")
    if (base == BUTTON_ARRANGE or base in BUTTON_SAMPLING) and not has_artwork or base == IMAGE_TINT and not value_at(BUTTON_ART):
        raise ValueError("Assign a Button Image first.")
    if base == BUTTON_GAP and (not has_artwork or value_at(BUTTON_ARRANGE) == 4):
        raise ValueError("Choose a separated Text and Image Layout before editing spacing.")
    problem = button_surface_edit_problem(field, value, effective, original)
    if problem:
        raise ValueError(problem)
    if field in IMAGE_ALIGNMENT_FIELDS and value_at(IMAGE_FIT) == IMAGE_STRETCH:
        raise ValueError("Choose a fitting mode other than Stretch before editing image alignment.")
    if field in SPRITE_UVS and value_at(TEXTURE_ADDRESS) != ADDRESS_WRAP:
        validate_number_spec({"min":0,"max":1}, value)
    if field in STATE_BUTTON_NUMBERS or field in BUTTON_NUMBERS or field in BUTTON_SAMPLING:
        value = authored_number(element, base, value, preset)
    elif base in BUTTON_RESOURCES:
        validate_button_resource(base, value)
    else:
        validate_appearance_field(element, field, value, preset)
    # Equal state values can intentionally override lower-priority states.
    # Equal treatment-derived values can also be explicit choices.
    if field in BUTTON_STATE_BASE or field in BUTTON_DERIVED or field in IMAGE_CROP_FIELDS or field == MASK_FIELD or retain_override:
        values[field] = value
    else:
        store_field(values, original, field, value)
    return values


def maximum_radius(values, original):
    uniform = values.get("surface.radius", original["surface.radius"])
    radii = [values.get(field, original.get(field, -1)) for field in CORNER_RADII]
    return max(uniform, *radii)


def validate_button_sampling(values, original):
    wrap = values.get(TEXTURE_ADDRESS, original.get(TEXTURE_ADDRESS)) == ADDRESS_WRAP
    tile = values.get(IMAGE_FIT, original.get(IMAGE_FIT)) == IMAGE_TILE
    if not wrap:
        for field, spec in SPRITE_UVS.items():
            uv = values.get(field, original.get(field))
            if uv is not None and not 0 <= uv <= 1 and not (field not in values and uv == spec["original"]):
                raise ValueError("Set all edited texture coordinates between 0 and 1 before choosing Clamp.")
    crop = {field:values.get(field, original.get(field)) for field in IMAGE_CROP_FIELDS if field in original or field in values}
    if not wrap and not tile and not crop and BUTTON_MASK_FIELDS.isdisjoint(values) and BUTTON_MASK_FIELDS.isdisjoint(original):
        return
    # The Button has one sampler and a sparse stack of state images.
    assigned = set()
    for sample in APPEARANCE["previewLayers"]:
        image = button_sample_value(values, original, BUTTON_ART, sample)
        mask = button_sample_value(values, original, MASK_FIELD, sample, images()[image].get("embeddedMask") if image else None)
        if image:
            assigned.add((image, mask))
        elif mask and TEXTURE_ADDRESS in original and (sample == "normal" or f"state.{sample}.{MASK_FIELD}" in values or f"state.{sample}.{MASK_FIELD}" in original):
            raise ValueError("Clear the mask before removing its Button Image.")
    if not assigned and TEXTURE_ADDRESS in original:
        if wrap:
            raise ValueError("Choose Clamp before clearing the last Button Image used by Wrap.")
        if tile:
            raise ValueError("Choose another Image Fit before clearing the last Button Image used by Tile.")
    for image, mask in assigned:
        resource = images()[image]
        if mask:
            carrier = IMAGES[MASKS[mask]["carrier"]]
            if (carrier["width"], carrier["height"]) != (resource["width"], resource["height"]):
                raise ValueError("The mask must match the source raster dimensions.")
        if crop:
            validate_crop(resource, crop, {IMAGE_CROP_X:0, IMAGE_CROP_Y:0, IMAGE_CROP_WIDTH:resource["width"], IMAGE_CROP_HEIGHT:resource["height"]})
        if (wrap or tile) and (not resource["repeatable"] or mask):
            raise ValueError(("Wrap" if wrap else "Tile") + " requires a repeatable, unmasked Button Image in every state.")


def validate_button_surface(values, original, measurement=None, *, radius=False, font_sample=None):
    validate_button_sampling(values, original)
    treatment = values.get(BUTTON_TREATMENT, original[BUTTON_TREATMENT])
    if not treatment:
        return
    for sample in APPEARANCE["previewLayers"]:
        fill = button_sample_value(values, original, "surface.fill", sample, int(treatment == 2))
        if fill == 2 and not button_sample_value(values, original, FRAME_TEXTURE, sample):
            raise ValueError("Assign a Background Image before selecting Image fill.")
    if radius and values.get("surface.corner", original["surface.corner"]):
        dimensions = ([values[axis] if axis in values else original[axis] for axis in (WIDTH, HEIGHT)]
                      if values.get(SIZING, original[SIZING]) == FIXED else padded_measurement(measurement, values, original))
        if font_sample is not None and values.get(SIZING, original[SIZING]) != FIXED:
            validate_measured_font(values, original, measurement, font_sample=font_sample)
        if maximum_radius(values, original) > min(dimensions) / 2:
            raise ValueError("Corner Radius must fit within half the shorter side.")


def validate_font_owner(element, field, preset):
    eligible = (preset in CAPTION_PRESETS or element in FONT_OWNERS) if field == FONT_FACE else (
        element in ROW_IDS or menu_button(preset))
    if not eligible:
        raise ValueError("This element has no editable font for this scope.")


SHARED_POLYGON_FIELDS = {*FRAME_AXES, *FRAME_UVS, *FRAME["numbers"], *FRAME["colours"], FRAME_TEXTURE,
                         OPACITY, *IMAGE_GEOMETRY["transform"]}


SOURCE_STYLE = {**APPEARANCE["sharedSourceStyles"], "slider": {
    "owner": SETTING_BARS["owners"][0], "fields": [*SETTING_BARS["fields"], *SETTING_BARS["colours"], *SETTING_BARS["images"]]}}
for kind, owner in (("skin-list", SKIN["list"]), ("player-preview", SKIN["preview"]), ("skin-scrollbar", SKIN["list"] + "/scrollbar")):
    SOURCE_STYLE[kind] = {"owner": owner, "fields": [*FIELDS[owner], *SKIN_COLOURS[owner], *SKIN_RESOURCES.get(owner,{})]}
SOURCE_STYLE["key-binding-table"] = {"owner": KEY_TABLE, "fields":[*KEYBOARD["fields"],*KEYBOARD_COLOURS]}
for kind, part in MAP["styles"].items():
    owner = MAP_SCREEN + "/" + part
    SOURCE_STYLE[kind] = {"owner":owner,"fields":[*MAP_FIELDS[owner],*MAP_COLOURS[owner]]}
for direction in ("up","down"):
    owner = SKIN["list"]+"/scrollbar/"+direction
    SOURCE_STYLE["skin-scroll-"+direction] = {"owner":owner, "fields":list(SKIN_RESOURCES[owner])}
SOURCE_STYLE_KIND = {descriptor["owner"]:kind for kind,descriptor in SOURCE_STYLE.items()}
SOURCE_STYLE_KIND.update(dict.fromkeys(HIGHLIGHT_OWNERS, "highlight"))
SOURCE_STYLE_KIND.update(dict.fromkeys(HIGHLIGHT_SHADOWS, "highlight-shadow"))
SOURCE_STYLE["radio-station"] = {"owner": RADIO_OWNER + "/" + RADIO["textures"][0], "fields": sorted(STATION_STYLE_FIELDS)}
SOURCE_STYLE_KIND.update(dict.fromkeys(RADIO_IMAGES, "radio-station"))
SOURCE_STYLE_KIND.update(dict.fromkeys(BAR_OWNERS, "slider"))


def shared_kind(element, preset):
    if element in SOURCE_STYLE_KIND:
        return SOURCE_STYLE_KIND[element]
    if element in FRAME_OWNERS:
        return "polygon"
    if preset in CONTAINERS:
        return "container"
    if preset == "image" or element in IMAGE_OWNERS or element == CURSOR_SHADOW:
        return "image"
    if element in ROW_IDS or menu_button(preset):
        return "button-caption"
    if element in FONT_OWNERS or element in CAPTION_PARTS or preset is not None:
        return "caption"
    return None


def shared_fields(kind):
    if kind in SOURCE_STYLE:
        return set(SOURCE_STYLE[kind]["fields"])
    if kind == "polygon":
        return SHARED_POLYGON_FIELDS
    if kind == "container":
        return CONTAINER_NUMBERS.keys() | SHARED_CONTAINER_FIELDS
    if kind == "image":
        return SHARED_IMAGE_FIELDS | VISUAL_STATE_FIELDS["image"]
    if kind == "button-caption":
        return SHARED_FIELDS | (TEXT_FIELDS - {TEXT_MODE}) | CAPTION_POSITION | CAPTION_SIZE | CAPTION_TRANSFORMS.keys() | SHARED_CAPTION_LAYOUT_FIELDS | SHARED_BUTTON_FIELDS | CAPTION_EFFECT_NUMBERS | IMAGE_SIZE_LIMITS.keys() | LAYOUT_CONSTRAINTS.keys() | {CAPTION_OVERFLOW, *PADDING}
    return {FONT_FACE, FONT_SIZE, FONT_SCALE_X, *TRANSLATABLE_FIELDS, *RESOURCE_CAPTION_FIELDS, *CAPTION_POSITION, *CAPTION_SIZE, *CAPTION_TRANSFORMS, *SHARED_CAPTION_LAYOUT_FIELDS, *CAPTION_EFFECT_FIELDS, *HEADING_PASS,
            TEXT_COLOUR, OPACITY, *IMAGE_SIZE_LIMITS, *LAYOUT_CONSTRAINTS, CAPTION_OVERFLOW, *PADDING,
            *VISUAL_STATE_FIELDS["caption"], *HELPER_FIELDS, *TOGGLE_FIELDS, *VALUE_LAYOUT, *MAP_HEADING_FIELDS, *RADIO["fields"], *RADIO["colours"]}


def heading_pass_owner(owner, local):
    return owner == HEADING or local.get(INSTANCE, {}).get("source") == HEADING


def image_source_field(owner):
    return STOCK_IMAGE_OWNERS.get(owner, {}).get("field", IMAGE_SOURCE)


def shared_image_target(owner, field):
    if field in VISUAL_STATE_FIELDS["image"] and owner != LOGO and not authored_instance(owner):
        return None
    if field in (X, Y, SIZING, WIDTH, HEIGHT) and owner not in (BACKGROUND_IMAGE, LOGO) and not authored_instance(owner):
        return None
    if field in SHADOW_OFFSETS and owner != CURSOR_SHADOW:
        return None
    if owner == CURSOR_SHADOW and field not in SHADOW_IMAGE_FIELDS:
        return None
    if field == IMAGE_SOURCE:
        return image_source_field(owner)
    if field == IMAGE_TINT:
        return CURSOR_TINT_FIELDS.get(owner, IMAGE_TINT)
    return field


def shared_image_key(owner, field):
    if field == image_source_field(owner):
        key = IMAGE_SOURCE
    elif field in CURSOR_COLOURS:
        key = IMAGE_TINT
    else:
        key = field
    return key if shared_image_target(owner, key) == field else None


def inherited_fields(definitions, local, owner):
    definition = definitions.get(local.get(SHARED_LINK), {})
    fields = definition.get("fields", {})
    if definition.get("kind") == "image":
        fields = {target: value for key, value in fields.items()
                  if (target := shared_image_target(owner, key)) is not None}
    if definition.get("kind") in ("caption", "button-caption"):
        if local.get(SIZING,fields.get(SIZING)) == FIXED:
            fields = {**local.get(SHARED_FIXED_SIZE, {}), **fields}
        elif local.get(SIZING,fields.get(SIZING)) == CONTENT:
            fields = {key: value for key, value in fields.items() if key not in (WIDTH,HEIGHT)}
    pinned = local.get(SHARED_BASELINE, ())
    if definition.get("kind") == "slider":
        suppressed = set(local) | set(pinned)
        if "sp.bars.width" in suppressed:
            suppressed.add("meter.gap")
        if "meter.gap" in suppressed:
            suppressed.add("sp.bars.width")
        return {key:value for key,value in fields.items() if key not in suppressed}
    if definition.get("kind") == "radio-station":
        targets = {(image_source_field(owner) if key == IMAGE_SOURCE else key): value for key,value in fields.items()}
        return {key:value for key,value in targets.items() if key not in local and key not in pinned}
    if owner != MAP_HEADING and definition.get("kind") == "caption":
        fields = {key:value for key,value in fields.items() if key not in MAP_HEADING_FIELDS}
    if owner != RADIO_OWNER:
        fields = {key:value for key,value in fields.items() if key not in RADIO["fields"] and key not in RADIO["colours"]}
    numbers = numeric_fields(owner, local.get(INSTANCE, {}).get("preset"))
    if owner in CAPTION_PARTS:
        return {key: value for key, value in fields.items() if key in RESOURCE_CAPTION_FIELDS and key not in local and key not in pinned}
    if owner in STANDARD_MENU_TEXT:
        eligible = {FONT_FACE, FONT_SIZE, TEXT_COLOUR}
        if owner in KEY_CELLS:
            eligible.update(KEY_CELL_STATES)
        if owner == MAP_HEADING:
            eligible.update(MAP_HEADING_FIELDS)
        if owner == RADIO_OWNER:
            eligible.update(RADIO["fields"])
            eligible.update(RADIO["colours"])
        if owner in STANDARD_ROWS:
            eligible.update(CAPTION_POSITION)
        if owner in SETTING_SLIDERS:
            eligible.update(CAPTION_SIZE)
            eligible.add(CAPTION_OVERFLOW)
        if owner in HELPER_KEYS:
            eligible.update(HELPER_FIELDS)
        if owner in TOGGLE_ROWS:
            eligible.update(TOGGLE_FIELDS)
        eligible.update(VALUE_LAYOUT.keys() & numbers.keys())
        if owner in STANDARD_WORDING_KEYS:
            eligible.update(RESOURCE_CAPTION_FIELDS)
        return {field: value for field, value in fields.items()
                if field in eligible and field not in local and field not in pinned}
    inherited = {field: value for field, value in fields.items() if field not in local and field not in pinned and field not in HELPER_FIELDS and field not in TOGGLE_FIELDS and field not in VALUE_LAYOUT
            and (definition.get("kind") not in VISUAL_STATE_FIELDS or field not in VISUAL_STATE_FIELDS[definition["kind"]]
                 or visual_state_field(owner, local.get(INSTANCE, {}).get("preset"), field))
            and (field not in FREE_IMAGE_LAYOUT or field in numbers)
            and (field not in {*PADDING, CAPTION_OVERFLOW, *CAPTION_TRANSFORMS} or field in numbers)
            and (owner not in SOURCE_FONT_OWNERS or field not in TEXT_FIELDS | CAPTION_POSITION | CAPTION_SIZE | SHARED_CAPTION_LAYOUT_FIELDS | CAPTION_EFFECT_FIELDS | {TEXT_COLOUR, OPACITY, FONT_SCALE_X})
            and (field not in HEADING_PASS or heading_pass_owner(owner, local))}
    for field, basis in local.get(SHARED_CONSTRAINT_BASIS, {}).items():
        if field in inherited:
            inherited.update(constraint_reference_values(field, basis))
    return inherited


def shared_font_value(element, field, value, preset, *, authored=False):
    if field == FONT_FACE or field in STATE_FONT_FACES:
        if not valid_font_face(value):
            raise ValueError("Choose a registered font face.")
        return value
    validator = authored_number if authored else validate_number
    validated = validator(element, FONT_SIZE, value, preset)
    return validated if authored else value


def shared_value(kind, field, value, *, authored=False):
    if field in LAYOUT_CONSTRAINTS:
        validate_number_spec(LAYOUT_CONSTRAINTS[field], value)
        return value
    if kind == "caption" and field in MAP_HEADING_FIELDS:
        validate_number_spec(MAP_HEADING_FIELDS[field], value)
        return round_authored_number(value) if authored else value
    if kind == "caption" and field in RADIO["fields"]:
        validate_number_spec(RADIO["fields"][field], value)
        return round_authored_number(value) if authored else value
    if kind == "caption" and field in RADIO["colours"]:
        validate_appearance_field(RADIO_OWNER, field, value)
        return value
    if kind == "radio-station" and field in (IMAGE_SOURCE,MASK_FIELD,RADIO_SELECTED_ART):
        if field == IMAGE_SOURCE and value is None:
            raise ValueError("Choose a station image from the connected installation.")
        validate_reference("",MASK_FIELD if field == MASK_FIELD else IMAGE_SOURCE,value,authored=True)
        return value
    if kind == "caption" and field in VALUE_LAYOUT:
        validate_number_spec(VALUE_LAYOUT[field], value)
        return round_authored_number(value) if authored else value
    if kind == "caption" and field in TOGGLE_FIELDS:
        if field == TOGGLE_PRESENTATION:
            validate_number_spec(SETTING_LABELS["presentation"], value)
        else:
            validate_reference("", IMAGE_SOURCE, value, authored=True)
        return value
    if field in SKIN["resources"] and kind in SOURCE_STYLE:
        validate_skin_reference(SOURCE_STYLE[kind]["owner"],field,value)
        return value
    if kind == "slider" and field in SETTING_BARS["images"]:
        validate_reference("",IMAGE_SOURCE,value,authored=True)
        return value
    if kind == "caption" and field in HELPER_FIELDS:
        validate_number_spec(HELPER_FIELDS[field], value)
        return round_authored_number(value) if authored else value
    if field in VISUAL_STATE_FIELDS.get(kind, ()):
        base = BUTTON_STATE_BASE[field]
        if base == OPACITY:
            validate_number_spec(BUTTON_NUMBERS[OPACITY], value)
            return round_authored_number(value) if authored else value
        validate_appearance_field(LOGO if kind == "image" else HEADING, field, value)
        return value
    if kind in SOURCE_STYLE:
        owner = SOURCE_STYLE[kind]["owner"]
        if kind == "highlight" and field == FRAME_TEXTURE:
            validate_frame_texture(owner,value)
            return value
        if kind == "backdrop" and field == SIZING:
            if type(value) is not int or value not in (CONTENT,FIXED):
                raise ValueError("Choose Content or Fixed sizing.")
            return value
        if field in APPEARANCE_FIELDS:
            validate_appearance_field(owner,field,value)
            return value
        if authored:
            return authored_number(owner,field,value)
        if field == MOTION_STYLE and type(value) is int and value >= 0:
            return value
        validate_number(owner,field,value)
        return value
    if kind in ("caption", "button-caption") and field in RESOURCE_CAPTION_FIELDS:
        validate_caption_field(field, value)
        return value
    if kind == "polygon":
        owner = next(iter(FRAME_OWNERS))
        if field == FRAME_TEXTURE:
            validate_frame_texture(owner, value)
        elif field in FRAME["colours"]:
            validate_appearance_field(owner, field, value)
        else:
            validate_number(owner, field, value)
            return authored_number(owner, field, value) if authored else value
        return value
    if kind in ("caption", "button-caption") and field in CAPTION_SIZE:
        if field == SIZING:
            if type(value) is not int or value not in (CONTENT,FIXED):
                raise ValueError("Choose Content or Fixed sizing.")
            return value
        validate_number(HEADING,field,value)
        return authored_number(HEADING,field,value) if authored else value
    if kind in ("caption", "button-caption") and field in CAPTION_POSITION:
        if field == PLACEMENT:
            if type(value) is not int or value not in (AUTOMATIC, EXPLICIT):
                raise ValueError("Choose an available caption placement.")
            return value
        validate_number(HEADING, field, value)
        return authored_number(HEADING, field, value) if authored else value
    if kind in ("caption", "button-caption") and field in CAPTION_EFFECT_NUMBERS | HEADING_OFFSETS | CAPTION_TRANSFORMS.keys():
        validator = authored_number if authored else validate_number
        validated = validator(HEADING, field, value)
        return validated if authored else value
    if kind == "caption" and field in CAPTION_EFFECT_COLOURS.keys() | {HEADING_SHADOW_COLOUR}:
        validate_appearance_field(HEADING, field, value)
        return value
    if kind in CONTAINERS and field in CONTAINER_NUMBERS:
        validate_number_spec(CONTAINER_NUMBERS[field], value)
        return round_authored_number(value) if authored else value
    if field in IMAGE_SIZE_LIMITS:
        validate_number_spec(IMAGE_SIZE_LIMITS[field], value)
        return round_authored_number(value) if authored else value
    if kind == "button-caption" and field in SHARED_BUTTON_FIELDS:
        if authored and field in CORNER_RADII and value == -1:
            raise ValueError("Reset this corner to inherit the uniform radius.")
        base = BUTTON_STATE_BASE.get(field, field)
        if base in BUTTON_SAMPLING:
            validate_number_spec(BUTTON_SAMPLING[base], value)
            if authored and base in SPRITE_UVS:
                return round_authored_number(value)
        elif base in BUTTON_RESOURCES:
            validate_button_resource(base, value)
        elif base in BUTTON_NUMBERS:
            validate_number_spec(BUTTON_NUMBERS[base], value)
            return round_authored_number(value) if authored else value
        else:
            validate_appearance_field(ROW_IDS[0], field, value, preset="button")
        return value
    if (kind in ("caption", "button-caption") and field in SHARED_CAPTION_LAYOUT_FIELDS | {FONT_SCALE_X, CAPTION_OVERFLOW, *PADDING}
            or kind == "caption" and field == OPACITY):
        validator = authored_number if authored else validate_number
        validated = validator(HEADING, field, value)
        return validated if authored else value
    if kind == "caption" and field == TEXT_COLOUR:
        validate_appearance_field(HEADING, field, value)
        return value
    if kind == "image" and field == SIZING:
        if type(value) is not int or value not in (CONTENT, FIXED):
            raise ValueError("Choose Content or Fixed sizing.")
        return value
    if kind == "image" and field in (IMAGE_SOURCE, MASK_FIELD):
        validate_reference("",field,value,authored=True)
        return value
    if kind not in ("image", "container"):
        return shared_font_value(ROW_IDS[0], field, value, None, authored=authored)
    if field == FRAME_TEXTURE:
        validate_frame_texture(LOGO, value)
        return value
    if field == IMAGE_TINT or field in RECTANGLE_COLOURS:
        validate_appearance_field(LOGO, field, value)
        return value
    validator = authored_number if authored else validate_number
    owner = CURSOR_SHADOW if field in SHADOW_OFFSETS else LOGO
    validated = validator(owner, field, value)
    return validated if authored else value


BACKDROP_LAYOUT_FIELDS = {X, Y, WIDTH, HEIGHT, SIZING, *IMAGE_SIZE_LIMITS, *PADDING,
                         CAPTION_OVERFLOW, *LAYOUT_CONSTRAINTS, *IMAGE_GEOMETRY["transform"]}


def validate_source_style_change(kind,state,previous,following,request,*,linked=False):
    owner = SOURCE_STYLE[kind]["owner"]
    original = state["originals"][owner]
    if kind == "slider" or owner in PROVIDER_COLOURS:
        validate_provider_layout(owner,following)
        return
    if kind == "highlight":
        field = request.get("field")
        if request["command"] in ("shared-set","set") and (not linked or previous.get(field,original.get(field)) != following.get(field,original.get(field))):
            validate_highlight_edit(field,request.get("value"),{**original,**previous})
        validate_polygon_paint(following,original)
    if kind == "backdrop":
        field = request.get("field")
        if (not linked and request["command"] in ("shared-set","set") and field in (WIDTH, HEIGHT, *IMAGE_SIZE_LIMITS)
                and previous.get(SIZING, original[SIZING]) != FIXED):
            raise ValueError("Select Fixed sizing before editing dimensions or size limits.")
        validate_image_limits(following,original)
        validate_visible_image_size(original,previous,following)
        if linked and any(previous.get(key, original.get(key)) != following.get(key, original.get(key)) for key in BACKDROP_LAYOUT_FIELDS):
            if owner not in hierarchy_projection(state)["available"]:
                raise ValueError("Unlock the Menu Backdrop and its parts before transforming it.")
    if kind == "cursor":
        validate_cursor_geometry(following,original)
        validate_image_limits(following,original,previous,("sp.cursor.width","sp.cursor.height"))
    if (kind == "highlight-shadow" and request["command"] == "shared-set"
            and request.get("field") != "highlight.shadow" and not following.get("highlight.shadow",original["highlight.shadow"])):
        raise ValueError("Enable Shadow Visible before editing its colour and offsets.")


def reusable_definition(definition):
    if definition["kind"] != "button-caption" or "insertionPreset" in definition:
        return definition
    # Older definitions recorded appearance only. Artwork fields require a Button with an image part.
    fields = definition["fields"].keys() | definition["baseline"].keys()
    artwork = any(BUTTON_STATE_BASE.get(key,key) in BUTTON_ARTWORK_FIELDS for key in fields)
    return {**definition,"insertionPreset":"button" if artwork else "menu-text-button"}


def validate_shared_definition(element, definition):
    if not isinstance(element, str) or not SHARED_ID.fullmatch(element) or not isinstance(definition, dict):
        raise ValueError("Invalid Shared Design identity.")
    if not definition:
        return
    keys = {"name", "kind", "fields", "baseline"}
    if "insertionPreset" in definition:
        preset = definition["insertionPreset"]
        if (definition.get("kind") != "button-caption" or not isinstance(preset, str) or
                PRESETS.get(preset, {}).get("type") != "ButtonElement"):
            raise ValueError("Invalid reusable Button preset.")
        keys.add("insertionPreset")
    if definition.get("kind") in ("caption","button-caption"):
        for slot in ("content","baselineContent"):
            if slot in definition:
                keys.add(slot)
                validate_definition_content(definition[slot])
    if definition.get("kind") == "polygon":
        keys.add("source")
        if not isinstance(definition.get("source"), str) or definition["source"] not in FRAME_OWNERS:
            raise ValueError("Choose a source framing polygon for this definition.")
    if (set(definition) != keys or not valid_name(definition["name"])
            or definition["kind"] not in ("caption", "button-caption", "image", "container", "polygon", *SOURCE_STYLE)):
        raise ValueError("Invalid Shared Design.")
    for values in (definition["fields"], definition["baseline"]):
        if not isinstance(values, dict) or not values.keys() <= shared_fields(definition["kind"]) - TRANSLATABLE_FIELDS:
            raise ValueError("Unsupported Shared Design property.")
        for field, value in values.items():
            shared_value(definition["kind"], field, value)
        if definition["kind"] == "radio-station" and values.get(IMAGE_SOURCE) is not None and values.get(MASK_FIELD) is not None:
            resolve_image("",values,{IMAGE_SOURCE:None,MASK_FIELD:None})
        if definition["kind"] == "slider":
            validate_provider_layout(SETTING_BARS["owners"][0],values)
        if definition["kind"] == "caption":
            validate_toggle_images(values)
        if definition["kind"] == "skin-list":
            validate_provider_layout(SKIN["list"],values)
        if definition["kind"] in MAP["styles"]:
            validate_provider_layout(SOURCE_STYLE[definition["kind"]]["owner"], values)
        if definition["kind"] == "key-binding-table":
            validate_provider_layout(KEY_TABLE,values)
        if definition["kind"] in ("caption", "button-caption") and CAPTION_LINE_SPACING & values.keys():
            button = definition["kind"] == "button-caption"
            preset = "button" if button else "text"
            validate_caption_baselines(values, {**CAPTION_PRESET_DEFAULTS, **PRESETS[preset]["defaults"]}, button)
        if definition["kind"] == "button-caption":
            validate_button_sampling(values, BUTTON_DEFAULTS)
        if definition["kind"] in ("polygon","highlight"):
            frame = definition["kind"] == "polygon"
            owner = definition["source"] if frame else HIGHLIGHT_OWNER
            original = {field:spec["original"] for field,spec in FIELDS[owner].items() if "original" in spec}
            original[FRAME_TEXTURE] = None
            if frame:
                validate_frame_geometry(values,original)
            validate_polygon_paint(values,original)
        if definition["kind"] == "container":
            validate_container_backing(values, PRESETS["container"]["defaults"])
        validate_image_limits(values, IMAGE_LIMIT_DEFAULTS)
        if definition["kind"] == "image":
            resource = resolve_image("", values, {IMAGE_SOURCE: None, MASK_FIELD: None}) if values.get(IMAGE_SOURCE) else None
            if resource:
                validate_crop(resource, values, {IMAGE_CROP_X:0, IMAGE_CROP_Y:0,
                              IMAGE_CROP_WIDTH:resource["width"], IMAGE_CROP_HEIGHT:resource["height"]})
            if values.get("surface.fill") == 2:
                validate_image_backing(values.get(FRAME_TEXTURE), values.get(IMAGE_FIT), values.get(TEXTURE_ADDRESS))
            if values.get(MASK_FIELD) or resource and not resource["repeatable"]:
                if values.get(IMAGE_FIT) == IMAGE_TILE:
                    raise ValueError("Tile requires a repeatable image without a mask.")
                if values.get(TEXTURE_ADDRESS) == ADDRESS_WRAP:
                    raise ValueError("Wrap requires a repeatable image without a mask.")
            if values.get(TEXTURE_ADDRESS) != ADDRESS_WRAP and any(
                    not 0 <= values[field] <= 1 for field in SPRITE_UVS.keys() & values.keys()):
                raise ValueError("Set all edited texture coordinates between 0 and 1 before choosing Clamp.")


def validate_shared_links(state, changed_wrap_design=None):
    for resource,(parent, _) in PROMPT_RESOURCES.items():
        link = state["overrides"].get(resource, {}).get(SHARED_LINK)
        if link and link != state["overrides"].get(parent, {}).get(SHARED_LINK):
            raise ValueError("The prompt caption must use its owner's Shared Design.")
    definitions = state.get("sharedDesigns", {})
    for element, local in state["overrides"].items():
        if SHARED_LINK not in local:
            continue
        definition = definitions.get(local[SHARED_LINK])
        preset = local.get(INSTANCE, {}).get("preset")
        if not definition or definition["kind"] != shared_kind(element, preset):
            raise ValueError("Choose a compatible Shared Design.")
        original = creation_defaults(local[INSTANCE]) if preset else state["originals"][element]
        effective = {**inherited_fields(definitions, local, element), **local}
        if element in TOGGLE_ROWS:
            validate_toggle_images(effective)
        if definition["kind"] == "slider" or element in PROVIDER_COLOURS:
            validate_provider_layout(element,effective)
        for field, value in effective.items():
            if field == FONT_SIZE or field in STATE_FONT_SIZES:
                validate_number(element, FONT_SIZE, value, preset)
        if definition["kind"] in ("caption", "button-caption") and X in original:
            mode = (effective.get(PLACEMENT) if element in STANDARD_ROWS else definition["fields"].get(PLACEMENT))
            if mode is not None and mode not in placement_choices(element):
                raise ValueError("The Shared Design placement is unavailable for this caption.")
        if definition["kind"] == "polygon":
            validate_frame_geometry(effective, original)
        if definition["kind"] in ("polygon","highlight"):
            validate_polygon_paint(effective,original)
        if definition["kind"] == "image" and element != CURSOR_SHADOW:
            source_field = image_source_field(element)
            if source_field in effective:
                validate_reference(element,source_field,effective[source_field],authored=preset=="image")
            if WIDTH in original:
                validate_image_limits(effective, original)
            validate_image_layout(element,effective,original)
            validate_image_radius(element,effective,{**state["originals"],element:original},state["overrides"],definitions)
        if definition["kind"] == "cursor":
            validate_cursor_geometry(effective,original)
            validate_image_limits(effective,original)
            sprite = state["overrides"].get(CURSOR_SPRITE,{})
            sprite_values = {**inherited_fields(definitions,sprite,CURSOR_SPRITE),**sprite}
            validate_image_radius(CURSOR_SPRITE,sprite_values,state["originals"],{**state["overrides"],element:effective})
        if definition["kind"] == "button-caption":
            validate_button_surface(effective, original)
        if definition["kind"] == "container":
            validate_container_surface(element, effective, original)
        if element in CAPTION_KEYS or preset in CAPTION_PRESETS:
            validate_image_limits(effective, original)
            validate_caption_typography(dict(element=element, command="shared", field=FONT_SIZE),
                                        effective, effective, state["overrides"], {element: original}, state)
            if local[SHARED_LINK] == changed_wrap_design or CAPTION_WRAP_FIELDS & definition["fields"].keys():
                validate_caption_wrap_edge(element, effective, original, state)


def caption_signature(state,definitions,owner,local,original):
    # A new link can be measured before it receives its publication key.
    projected = resolved_caption_content({**state,"sharedDesigns":definitions},owner,{SHARED_CAPTION_KEY:None,**local})
    values = {**original,**inherited_fields(definitions,local,owner),**local,**projected}
    language = state.get("project",{}).get(GAME,{}).get(LANGUAGE,DEFAULT_LANGUAGE).casefold()
    mode = values.get(TEXT_LANGUAGE_MODES,{}).get(language,values[TEXT_MODE])
    if mode == "gxt":
        return mode,values[TEXT_KEY],values[TEXT_FALLBACK]
    wording = active_caption_wording(values, mode, language, projected.get(TEXT_CAPTION, {}))
    return wording.get("field", mode), wording["value"]


def active_caption_wording(values, mode, language, caption):
    field = CAPTION_CONTENT[mode]
    translations = caption.get("translations",{})
    current = translations.get(language,{}).get("values",{})
    if field in current:
        return {"value":current[field]}
    english = translations.get(DEFAULT_LANGUAGE)
    if language != DEFAULT_LANGUAGE and english:
        fallback = CAPTION_CONTENT.get(values[TEXT_MODE],english["field"])
        if fallback in english["values"]:
            return {"value":english["values"][fallback], "field":fallback, "source":"english"}
    first = caption.get("original",{})
    if first and first["language"] != language:
        return {"value":first["value"], "field":first["field"], "source":"original"}
    return {"value":values.get(field,"")}


def validate_linked_caption_hit(state, owner, previous, changed, definitions, request):
    original = creation_defaults(changed[INSTANCE]) if INSTANCE in changed else state["originals"][owner]
    if HIT_AREA not in original:
        return
    old = {**inherited_fields(state.get("sharedDesigns", {}), previous, owner), **previous}
    new = {**inherited_fields(definitions, changed, owner), **changed}
    if visual_state_kind(owner, changed.get(INSTANCE, {}).get("preset")):
        if not changed.get(ACTION):
            return
        fixed = new.get(SIZING, original[SIZING]) == FIXED
        dependencies = {SIZING, WIDTH, HEIGHT} if fixed else (
            HIT_DEPENDENCIES | SHARED_CAPTION_LAYOUT_FIELDS | {X, PLACEMENT})
        different = any(old.get(key, original.get(key)) != new.get(key, original.get(key)) for key in dependencies)
        if different or not fixed and caption_signature(state, state.get("sharedDesigns", {}), owner, previous, original) != (
                caption_signature(state, definitions, owner, changed, original)):
            validate_visual_hit(owner, new, original, request.get("measurements", {}).get(owner))
        return
    wording_changed = (new.get(SIZING,original[SIZING]) != FIXED and
                      caption_signature(state,state.get("sharedDesigns",{}),owner,previous,original) !=
                      caption_signature(state,definitions,owner,changed,original))
    by_owner = request.get("sampleMeasurements", {})
    samples = by_owner.get(owner, {}) if isinstance(by_owner, dict) else {}
    if not isinstance(samples, dict):
        samples = {}
    measured = request.get("measurements", {})
    normal = measured.get(owner) if isinstance(measured, dict) else None
    artwork_changed = button_layout_artwork(old, original) != button_layout_artwork(new, original)
    scale_axes = {axis for axis in (FONT_SCALE_X, FONT_SCALE_Y) if old.get(axis, original[axis]) != new.get(axis, original[axis])}
    if wording_changed or artwork_changed and new.get(SIZING, original[SIZING]) != FIXED:
        for sample in APPEARANCE["previewLayers"]:
            measurement = samples.get(sample, normal if sample == "normal" else None)
            if maximum_radius(new, original):
                validate_button_surface(new, original, measurement, radius=True)
            validate_hit_region(new, original, measurement, font_sample=sample)
    # Shared geometry belongs to the definition, but each linked Button has
    # its own size and may keep a local radius, treatment or corner shape.
    padding_changed = any(old.get(key, original[key]) != new.get(key, original[key]) for key in PADDING)
    artwork_layout_changed = any(old.get(key, original.get(key)) != new.get(key, original.get(key)) for key in (BUTTON_ARRANGE, BUTTON_GAP))
    radius_fields = (*RADIUS_FIELDS, "surface.corner", BUTTON_TREATMENT)
    if maximum_radius(new, original) and (scale_axes or padding_changed or artwork_layout_changed or any(
            old.get(key, original[key]) != new.get(key, original[key]) for key in radius_fields)):
        supplied = request.get("measurements", {})
        validate_button_surface(new, original, supplied.get(owner) if isinstance(supplied,dict) else None, radius=True)
    fields = (SHARED_CAPTION_LAYOUT_FIELDS | {FONT_SCALE_X}) & original.keys()
    different = {key for key in fields if old.get(key, original[key]) != new.get(key, original[key])}
    source_hit = new.get(HIT_AREA, original[HIT_AREA]) == SOURCE_HIT
    if different and not source_hit:
        validate_hit_region(new, original, samples.get("normal", normal), FONT_SCALE_X if FONT_SCALE_X in different else None,
                            check_vertical_scale=FONT_SCALE_Y in different)
    if new.get(SIZING, original[SIZING]) == FIXED:
        return
    rounded = (new.get(BUTTON_TREATMENT, original[BUTTON_TREATMENT]) and new.get("surface.corner", original["surface.corner"])
               and maximum_radius(new, original))
    if source_hit and not rounded:
        return
    wrapped_move = False
    if request.get("gesture") and new.get("text.wrapRule", original.get("text.wrapRule")):
        originals = {**state["originals"], owner: original}
        frames = layout_frames(state)
        candidate = {**state, "sharedDesigns": definitions}
        start_x = geometry(owner, effective_geometry_overrides(state), originals, frames)[1]
        end_x = geometry(owner, effective_geometry_overrides(candidate), originals, frames)[1]
        wrapped_move = start_x != end_x
    for sample in APPEARANCE["previewLayers"]:
        different_font = any(sample_font_value(new, original, key, sample) != sample_font_value(new, original, key, "normal")
                             for key in (FONT_SIZE, FONT_FACE))
        measurement = samples.get(sample)
        if rounded and (wrapped_move or different_font and (scale_axes or padding_changed or artwork_layout_changed)):
            validate_button_surface(new, original, measurement, radius=True, font_sample=sample)
        if not source_hit and (wrapped_move or padding_changed or artwork_layout_changed or scale_axes and different_font or
                any(sample_font_value(old, original, key, sample) != sample_font_value(new, original, key, sample)
                    for key in (FONT_SIZE, FONT_FACE))):
            validate_hit_region(new, original, measurement, font_sample=sample, check_vertical_scale=FONT_SCALE_Y in scale_axes)


def padding_axis(fields):
    if not isinstance(fields, (list, dict)) or len(fields) != 2 or not all(isinstance(key, str) for key in fields):
        raise ValueError("Choose two opposite padding edges.")
    keys = set(fields)
    if keys not in ({PAD_LEFT, PAD_RIGHT}, {PAD_TOP, PAD_BOTTOM}):
        raise ValueError("Choose two opposite padding edges.")
    return keys


def padding_axis_edit(request, state, root, dictionaries):
    fields = request.get("fields")
    if not isinstance(fields, dict):
        raise ValueError("Supply both padding edges.")
    padding_axis(fields)
    owners = request.get("elements", [request.get("element")])
    if "elements" in request:
        selection_roots({**request, "command": "set", "field": next(iter(fields))}, state)
    elif not isinstance(request.get("element"), str):
        raise ValueError("Choose a container to edit its padding.")
    changes = {}
    for owner in owners:
        before = state["overrides"].get(owner, {})
        if before.get(INSTANCE, {}).get("preset") not in CONTAINERS:
            raise ValueError("Choose arranging containers to edit paired padding.")
        after = before
        for key, value in fields.items():
            draft = {**state, "overrides": {**state["overrides"], owner: after}}
            _, after = edit_element(dict(command="set", element=owner, field=key, value=value), draft, root, dictionaries)
        if after != before:
            changes[owner] = dict(before=before, after=after)
    return changes


def reset_element_constraints(request, state, root, dictionaries):
    owners = request.get("elements", [request.get("element")])
    if "elements" in request:
        selection_roots({**request, "command": "set", "field": next(iter(LAYOUT_CONSTRAINTS))}, state)
    changes = {}
    overrides = state["overrides"]
    definitions = state.get("sharedDesigns", {})
    owner_captures = request.get("constraintBases", {})
    for owner in owners:
        before = overrides.get(owner, {})
        instance = before.get(INSTANCE)
        original = creation_defaults(instance) if instance else state["originals"].get(owner, {})
        effective = {**original, **inherited_fields(definitions, before, owner), **before}
        changed = any(effective.get(field) != CONSTRAINT_START for field in LAYOUT_CONSTRAINTS)
        captures = owner_captures.get(owner) if changed else None
        after = before
        for field in LAYOUT_CONSTRAINTS:
            draft = {**state, "overrides": {**overrides, owner: after}}
            edit = dict(command="set", element=owner, field=field, value=CONSTRAINT_START)
            if captures is not None:
                edit["constraintBasis"] = {owner: captures[field]}
            _, after = edit_element(edit, draft, root, dictionaries, refresh_constraint_reference=captures is not None)
        if after != before:
            changes[owner] = dict(before=before, after=after)
    return changes


def freeze_shared_caption_size(request, state, owner, local):
    if owner in SOURCE_FONT_OWNERS - SETTING_SLIDERS or owner in CAPTION_PARTS or SHARED_FIXED_SIZE in local:
        return local
    instance = local.get(INSTANCE)
    original = creation_defaults(instance) if instance else state["originals"][owner]
    if SIZING not in original:
        return local
    prior = state["overrides"].get(owner, {})
    effective = {**inherited_fields(state.get("sharedDesigns",{}),prior,owner), **prior}
    if effective.get(SIZING,original[SIZING]) == FIXED or instance and not prior:
        box = [effective.get(axis,original.get(axis)) for axis in (WIDTH,HEIGHT)]
    else:
        supplied = request.get("measurements", {})
        measurement = supplied.get(owner) if isinstance(supplied,dict) else None
        box = padded_measurement(measurement,effective,original)
        stock = padded_measurement(measurement,{},original,stock=True)
        for axis,value in zip((WIDTH,HEIGHT),stock):
            validate_number(owner,axis,value,instance and instance["preset"])
            if not instance:
                original.setdefault(axis,value)
    size = {axis:authored_number(owner,axis,value,instance and instance["preset"])
            for axis,value in zip((WIDTH,HEIGHT),box)}
    return {**local,SHARED_FIXED_SIZE:size}


def validate_shared_caption_size(state, owner, prior, old_definitions, request):
    local = state["overrides"][owner]
    definition = state["sharedDesigns"][local[SHARED_LINK]]
    if definition["kind"] not in ("caption","button-caption") or owner in SOURCE_FONT_OWNERS or owner in CAPTION_PARTS:
        return
    original = creation_defaults(local[INSTANCE]) if INSTANCE in local else state["originals"][owner]
    active = {**inherited_fields(state["sharedDesigns"],local,owner),**local}
    old = {**inherited_fields(old_definitions,prior,owner),**prior}
    if active.get(SIZING,original[SIZING]) == FIXED:
        validate_visible_image_size(original,old,active)
        if visual_state_kind(owner, local.get(INSTANCE, {}).get("preset")) and local.get(ACTION):
            validate_visual_hit(owner, active, original, None)
        elif menu_button(local.get(INSTANCE, {}).get("preset"), owner):
            validate_button_surface(active,original,radius=True)
            validate_hit_region(active,original,None)
    elif menu_button(local.get(INSTANCE, {}).get("preset"), owner) and old.get(SIZING,original[SIZING]) == FIXED:
        samples = request.get("sampleMeasurements", {}).get(owner,{})
        for sample in APPEARANCE["previewLayers"]:
            measurement = samples.get(sample)
            validate_button_surface(active,original,measurement,radius=bool(maximum_radius(active,original)),font_sample=sample)
            validate_hit_region(active,original,measurement,font_sample=sample)


def linked_image_sizes(state, design):
    for owner, local in state["overrides"].items():
        if local.get(SHARED_LINK) != design or shared_image_target(owner, SIZING) is None:
            continue
        original = creation_defaults(local[INSTANCE]) if INSTANCE in local else state["originals"][owner]
        effective = {**original, **inherited_fields(state["sharedDesigns"], local, owner), **local}
        yield owner, original, local, effective


def validate_visible_image_size(original, prior, updated):
    if "layout.minWidth" not in original:
        return
    if updated.get(SIZING, original[SIZING]) == FIXED:
        previous = prior if prior.get(SIZING, original[SIZING]) == FIXED else {WIDTH: -1, HEIGHT: -1}
        validate_image_limits(updated, original, previous, (WIDTH, HEIGHT))


SHARED_GESTURE_FIELDS = {
    "move": {X, Y, PLACEMENT},
    "resize": {X, Y, PLACEMENT, WIDTH, HEIGHT},
    "rotate": {X, Y, PLACEMENT, "transform.rotation"},
}


def shared_gesture_keys(gesture, fields, kind):
    if (not isinstance(gesture, str) or gesture not in SHARED_GESTURE_FIELDS
            or not isinstance(fields, (list, dict)) or not fields
            or not all(isinstance(key, str) for key in fields) or len(set(fields)) != len(fields)
            or not set(fields) <= SHARED_GESTURE_FIELDS[gesture] & shared_fields(kind)):
        raise ValueError("This geometry is unavailable for the Shared Design.")
    return set(fields)


def set_shared_geometry(request, state, definition, root, dictionaries):
    fields, gesture, owner = request.get("fields"), request.get("gesture"), request.get("element")
    if not isinstance(fields, dict) or request.get("expectedRevision") != state["revision"]:
        raise ValueError("The Shared Design changed. Start the gesture again.")
    if fields == {} and isinstance(gesture, str) and gesture in SHARED_GESTURE_FIELDS and state["overrides"].get(owner, {}).get(SHARED_LINK) == request["design"]:
        return
    keys = shared_gesture_keys(gesture, fields, definition["kind"])
    local = state["overrides"].get(owner, {})
    if local.get(SHARED_LINK) != request["design"] or keys & (local.keys() | set(local.get(SHARED_BASELINE, ()))):
        raise ValueError("Choose a use which inherits the geometry from this Shared Design.")
    view = hierarchy_projection(state, owner_screen(owner))
    if lock_owner(owner, state.get("editor", {}), view["parents"]):
        raise ValueError("Unlock this use before editing shared geometry.")
    original = creation_defaults(local[INSTANCE]) if INSTANCE in local else state["originals"][owner]
    previous = {**original, **inherited_fields(state["sharedDesigns"], local, owner), **local}
    if not keys <= original.keys():
        raise ValueError("Choose a use with these editable geometry fields.")
    # Exercise the same position, box, rotation, parent-flow and aspect rules
    # as a local gesture without retaining any local override.
    if gesture == "rotate" and "transform.rotation" in keys:
        edit_element(dict(command="set", element=owner, field="transform.rotation", value=fields["transform.rotation"]),
                     state, root, dictionaries)
    if keys & {X, Y, PLACEMENT, WIDTH, HEIGHT}:
        placement, x, y = (geometry(owner, effective_geometry_overrides(state), state["originals"], layout_frames(state))
                           if owner in (HEADING, *ROW_IDS) or owner in STANDARD_ROWS else (EXPLICIT, previous[X], previous[Y]))
        position = dict(x=fields.get(X, x), y=fields.get(Y, y))
        required_mode = EXPLICIT if placement == AUTOMATIC and position != dict(x=x, y=y) else placement
        if fields.get(PLACEMENT, placement) != required_mode or required_mode != placement and not {X, Y} <= keys:
            raise ValueError("The gesture must preserve or release the source placement of this use.")
        if gesture == "resize" and keys & {WIDTH, HEIGHT}:
            if previous.get(SIZING) != FIXED:
                raise ValueError("Choose Fixed sizing before resizing this use.")
            box = {**position, "width": fields.get(WIDTH, previous[WIDTH]), "height": fields.get(HEIGHT, previous[HEIGHT])}
            staged = dict(command="resize", element=owner, box=box)
        else:
            staged = dict(command="move", element=owner, position=position)
        staged["measurement"] = request.get("measurements", {}).get(owner)
        edit_element(staged, state, root, dictionaries)
    for key in keys:
        definition["fields"][key] = shared_value(definition["kind"], key, fields[key], authored=True)


SLIDER_SPAN_FIELDS = {"sp.bars.width": "meter.gap", "meter.gap": "sp.bars.width"}


def reconcile_slider_span(fields, baseline, field, *, reset):
    peer = SLIDER_SPAN_FIELDS[field]
    if field in fields:
        fields.pop(peer, None)
    elif reset and peer in baseline:
        fields[peer] = baseline[peer]


def shared_edit(request, state, root, dictionaries):
    definitions = state.get("sharedDesigns", {})
    command = request["command"]
    field = request.get("field")
    if command in {"shared-create", "shared-duplicate", "shared-rename"}:
        validate_name_input(request.get("value"))
    if command in {"shared-create", "shared-apply", "shared-detach"}:
        owner = request["element"]
        local = state["overrides"].get(owner, {})
        instance = local.get(INSTANCE)
        kind = shared_kind(owner, instance and instance["preset"])
        if not kind or lock_owner(owner, state.get("editor", {}), hierarchy_projection(state, owner_screen(owner))["parents"]):
            raise ValueError("Select and unlock a compatible element to change its Shared Design.")
        if command == "shared-detach":
            detached = {**inherited_fields(definitions, local, owner), **local}
            detached.pop(SHARED_FIXED_SIZE, None)
            detached.pop(SHARED_CONSTRAINT_BASIS, None)
            if kind in ("caption","button-caption"):
                detached.update(resolved_caption_content(state,owner,local))
                detached.pop(SHARED_CAPTION_KEY,None)
                detached.pop(LOCAL_WORDING,None)
            detached.pop(SHARED_LINK, None)
            detached.pop(SHARED_BASELINE, None)
            if owner in STANDARD_MENU_TEXT and TEXT_COLOUR not in local and detached.get(TEXT_COLOUR) == state["originals"][owner][TEXT_COLOUR]:
                detached.pop(TEXT_COLOUR)
            if owner in ROW_IDS and (X in detached or Y in detached):
                original = state["originals"][owner]
                store_mode(detached, original, detached.get(PLACEMENT, original[PLACEMENT]))
            return "runtime", owner, local, detached
        if command == "shared-apply":
            design = request.get("design")
            if not isinstance(design, str) or definitions.get(design, {}).get("kind") != kind:
                raise ValueError("Choose a compatible Shared Design.")
            linked = {**local, SHARED_LINK: design}
            if TEXT_CAPTION in definitions[design].get("content",{}):
                linked = reserve_caption_key(state,owner,linked,definitions[design],dictionaries()[1])
            if local.get(SHARED_LINK) != design:
                linked.pop(SHARED_FIXED_SIZE, None)
                linked.pop(SHARED_CONSTRAINT_BASIS, None)
            if kind in ("caption","button-caption") and definitions[design]["fields"].get(SIZING) == FIXED:
                linked = freeze_shared_caption_size(request,state,owner,linked)
            if kind == "image" and shared_image_target(owner, SIZING):
                original = creation_defaults(instance) if instance else state["originals"][owner]
                prior = {**inherited_fields(definitions, local, owner), **local}
                updated = {**inherited_fields(definitions, linked, owner), **linked}
                validate_visible_image_size(original, prior, updated)
                if local.get(ACTION) and visual_state_kind(owner, local.get(INSTANCE, {}).get("preset")) == "image":
                    validate_visual_hit(owner, updated, original, None)
            if kind in SOURCE_STYLE:
                prior = {**inherited_fields(definitions,local,owner),**local}
                updated = {**inherited_fields(definitions,linked,owner),**linked}
                validate_source_style_change(kind,state,prior,updated,request,linked=True)
                if kind == "radio-station":
                    resolve_image(owner,updated,state["originals"][owner])
            if kind in ("caption", "button-caption"):
                validate_linked_caption_hit(state, owner, local, linked, definitions, request)
            return "runtime", owner, local, linked
        original = creation_defaults(instance) if instance else state["originals"][owner]
        overrides = {**inherited_fields(definitions, local, owner), **local}
        effective = {**original, **overrides}
        fields = {key: effective[key] for key in shared_fields(kind) if key in effective}
        if kind == "caption":
            for key in (MAP_HEADING_FIELDS.keys() | RADIO["fields"].keys() | RADIO["colours"].keys()) - overrides.keys():
                fields.pop(key,None)
        if kind in SOURCE_STYLE:
            fields = {key:overrides[key] for key in shared_fields(kind) if key in overrides}
            if kind == "radio-station" and image_source_field(owner) in overrides:
                fields[IMAGE_SOURCE] = overrides[image_source_field(owner)]
        if kind in ("caption", "button-caption"):
            for key in (CAPTION_POSITION | CAPTION_SIZE | RESOURCE_CAPTION_FIELDS | VALUE_LAYOUT.keys()) - overrides.keys():
                fields.pop(key, None)
            for key in TRANSLATABLE_FIELDS:
                fields.pop(key, None)
            if CAPTION_OVERFLOW not in overrides:
                fields.pop(CAPTION_OVERFLOW, None)
            for key in PADDING:
                if key not in overrides and not original.get(key):
                    fields.pop(key, None)
            # Keep newly shareable stock metrics sparse. An explicit metric or an
            # authored creation value is part of the captured treatment.
            for key in (SHARED_CAPTION_LAYOUT_FIELDS | CAPTION_EFFECT_FIELDS) - overrides.keys():
                if (key != FONT_SCALE_Y or kind == "button-caption") and original.get(key) == CAPTION_PRESET_DEFAULTS[key]:
                    fields.pop(key, None)
        for key in CORNER_RADII:
            if fields.get(key) == -1:
                fields.pop(key)
        explicit_limits = local.get(INSTANCE, {}).get("explicitSizeLimits", ())
        for key in CAPTION_TRANSFORMS.keys() - overrides.keys():
            if kind in ("button-caption", "caption") and fields.get(key) == CAPTION_TRANSFORMS[key]["original"]:
                fields.pop(key, None)
        for key in IMAGE_SIZE_LIMITS.keys() - overrides.keys():
            if original.get(key) == IMAGE_LIMIT_DEFAULTS[key] and key not in explicit_limits:
                fields.pop(key, None)
        for key in LAYOUT_CONSTRAINTS.keys() - overrides.keys():
            if original.get(key) == CONSTRAINT_START:
                fields.pop(key, None)
        if kind == "image":
            selected = image_source_field(owner)
            captured_image = effective.get(selected) if instance or selected in overrides else None
            capture_defaults = IMAGE_CREATION
            if instance and original.get(selected):
                raster = images().get(original[selected])
                if raster is None:
                    raise ValueError("Restore the image used by this element's Creation Defaults.")
                capture_defaults = {**IMAGE_CREATION, IMAGE_CROP_X: 0, IMAGE_CROP_Y: 0,
                                    IMAGE_CROP_WIDTH: raster["width"], IMAGE_CROP_HEIGHT: raster["height"]}
            # A new position belongs to the instance until the author edits it.
            for field in (X, Y, SIZING, WIDTH, HEIGHT, TEXTURE_ADDRESS, *SPRITE_UVS, *IMAGE_CROP_FIELDS):
                captured_style = instance and field not in (X, Y) and original.get(field) != capture_defaults.get(field)
                if (field not in overrides and not captured_style) or (field == TEXTURE_ADDRESS and effective.get(field) == 4):
                    fields.pop(field, None)
                elif field in SPRITE_UVS and not 0 <= effective[field] <= 1 and effective[TEXTURE_ADDRESS] != ADDRESS_WRAP:
                    fields.pop(field, None)
            # An untouched stock image keeps its instance-specific source and mask.
            if FRAME_TEXTURE not in overrides and original.get(FRAME_TEXTURE) is None:
                fields.pop(FRAME_TEXTURE, None)
            fields.pop(IMAGE_SOURCE,None)
            fields.pop(MASK_FIELD,None)
            if captured_image:
                fields[IMAGE_SOURCE] = captured_image
            if MASK_FIELD in overrides or instance and captured_image:
                fields[MASK_FIELD] = effective[MASK_FIELD]
        if kind == "image" and not instance and "surface.borderWidth" not in overrides:
            # The stock draw has no stroke. Enabling one starts at one unit.
            fields.pop("surface.borderWidth", None)
        if kind == "button-caption":
            # A duplicate or independent insertion can own a complete authored
            # treatment in its creation snapshot, with no later local edits.
            plain = {**CAPTION_PRESET_DEFAULTS, **button_creation_defaults("menu-text-button"),
                     **PRESETS["menu-text-button"]["defaults"]}
            for key in SHARED_BUTTON_FIELDS - overrides.keys():
                if instance and key in original and (key not in plain or original[key] != plain[key]):
                    continue
                fields.pop(key, None)
        if kind == "image":
            for key in SHARED_BUTTON_FIELDS - overrides.keys() - IMAGE_SURFACE_FIELDS - BUTTON_SAMPLING.keys() - VISUAL_STATE_FIELDS["image"]:
                fields.pop(key, None)
        if kind == "image" and owner in CURSOR_TINT_FIELDS:
            tint = CURSOR_TINT_FIELDS[owner]
            if tint in overrides:
                fields[IMAGE_TINT] = overrides[tint]
        definition = dict(name=request.get("value"), kind=kind, baseline=deepcopy(fields), fields=fields)
        if kind == "button-caption":
            definition["insertionPreset"] = instance["preset"] if instance else "menu-text-button"
        resource = request.get("captionOwner", owner)
        if resource != owner and (not isinstance(resource, str) or PROMPT_RESOURCES.get(resource, (None,))[0] != owner):
            raise ValueError("Select a caption resource on this source prompt.")
        if kind in ("caption","button-caption") and (TEXT_MODE in original or resource != owner):
            resource_local = local if resource == owner else state["overrides"].get(resource, {})
            if resource != owner:
                effective_caption = {**inherited_fields(definitions, resource_local, resource), **resource_local}
                for key in RESOURCE_CAPTION_FIELDS:
                    if key in effective_caption:
                        definition["fields"][key] = definition["baseline"][key] = effective_caption[key]
            wording = resolved_caption_content(state,resource,resource_local).get(TEXT_CAPTION)
            if wording:
                content = {TEXT_CAPTION:wording}
                definition.update(content=content,baselineContent=deepcopy(content))
        if kind == "polygon":
            # Untouched geometry, tint, UVs and border width still come from each source draw.
            definition["source"] = owner
            fields = {key: effective[key] for key in shared_fields(kind) if key in overrides}
            definition.update(fields=fields, baseline=deepcopy(fields))
        design = f"shared:{uuid4().hex}"
        validate_shared_definition(design, definition)
        return "shared", design, {}, definition

    design = request.get("design")
    if not isinstance(design, str) or design not in definitions:
        raise ValueError("Choose a saved Shared Design.")
    before = definitions[design]
    values = deepcopy(before)
    if command == "shared-delete":
        if any(local.get(SHARED_LINK) == design for local in state["overrides"].values()):
            raise ValueError("Detach this Shared Design from its elements before deleting it.")
        values = {}
    elif command == "shared-duplicate":
        values["name"] = request.get("value")
        values["baseline"] = deepcopy(values["fields"])
        if "content" in values:
            values["baselineContent"] = deepcopy(values["content"])
        else:
            values.pop("baselineContent",None)
        design = f"shared:{uuid4().hex}"
        before = {}
    elif command == "shared-rename":
        values["name"] = request.get("value")
    elif command == "reset-constraints":
        if not LAYOUT_CONSTRAINTS.keys() <= shared_fields(before["kind"]):
            raise ValueError("This Shared Design has no editable constraints.")
        if any(values["fields"].get(field, CONSTRAINT_START) != CONSTRAINT_START for field in LAYOUT_CONSTRAINTS):
            values["fields"].update(dict.fromkeys(LAYOUT_CONSTRAINTS, CONSTRAINT_START))
    elif command == "shared-replace-colour":
        sample, source = request.get("sample"), request.get("source")
        fields = request.get("fields")
        if not isinstance(sample, str) or sample not in APPEARANCE["previewLayers"] or not valid_rgba(source):
            raise ValueError("Choose a colour from this Shared Design.")
        matches = sorted(key for key, value in shared_colour_fields(state, design, sample).items() if value == source)
        if not matches or not isinstance(fields, list) or not all(isinstance(key,str) for key in fields) or sorted(fields) != matches:
            raise ValueError("The fields using this colour changed. Review the Shared Design.")
        reset = "resetTarget" in request
        if reset and ("value" in request or request["resetTarget"] != "baseline") or not reset and not valid_rgba(request.get("value")):
            raise ValueError("Choose an RGBA colour or Reset to Creation Defaults.")
        if not reset and request["value"] == source:
            return "shared", design, before, values
        for key in matches:
            staged = {**state, "sharedDesigns": {**definitions, design: values}}
            _, _, _, values = shared_edit({**request, "command": "shared-reset" if reset else "shared-set", "field": key}, staged, root, dictionaries)
    elif command in ("shared-set","shared-reset") and field in TRANSLATABLE_FIELDS:
        if before["kind"] not in ("caption","button-caption"):
            raise ValueError("This Shared Design has no editable caption.")
        content = edit_definition_content(request, state, design, before, dictionaries)
        if content:
            values["content"] = content
        else:
            values.pop("content",None)
    elif command == "shared-set-fields" and "gesture" in request:
        set_shared_geometry(request, state, values, root, dictionaries)
    elif command == "shared-set-fields":
        fields = request.get("fields")
        if before["kind"] not in {"container", "caption", "button-caption", "backdrop"} or not isinstance(fields, dict):
            raise ValueError("Choose a Shared Design with padding and supply both edges.")
        padding_axis(fields)
        for key, value in fields.items():
            values["fields"][key] = shared_value(before["kind"], key, value, authored=True)
    else:
        if field not in shared_fields(before["kind"]):
            raise ValueError("This Shared Design does not support that property.")
        if command == "shared-set" and field in RESOURCE_CAPTION_FIELDS:
            language = active_caption_language(state, dictionaries()[0], request)
            if field == TEXT_KEY:
                validate_resource_caption(request.get("value"), language, verified_english(root)[1], dictionaries, state)
        if command == "shared-set" and before["kind"] in ("caption","button-caption") and field in (WIDTH,HEIGHT):
            mode = before["fields"].get(SIZING)
            if mode is None:
                modes = {local.get(SIZING, creation_defaults(local[INSTANCE])[SIZING] if INSTANCE in local else state["originals"][owner][SIZING])
                         for owner,local in state["overrides"].items() if local.get(SHARED_LINK) == design and owner not in SOURCE_FONT_OWNERS - SETTING_SLIDERS and owner not in CAPTION_PARTS}
                mode = FIXED if modes == {FIXED} else None
            if mode != FIXED:
                raise ValueError("Select Fixed sizing before editing shared dimensions.")
        if command == "shared-set" and before["kind"] == "image" and field in (WIDTH, HEIGHT):
            mode = before["fields"].get(SIZING)
            if mode is None:
                modes = {effective[SIZING] for _, _, _, effective in linked_image_sizes(state, design)}
                mode = FIXED if modes == {FIXED} else None
            if mode != FIXED:
                raise ValueError("Select Fixed sizing before editing shared dimensions.")
        if command == "shared-set" and before["kind"] in ("caption", "button-caption") and field in (X, Y):
            mode = before["fields"].get(PLACEMENT)
            if mode is None:
                resolved = effective_geometry_overrides(state)
                frames = layout_frames(state)
                modes = {geometry(owner, resolved, state["originals"], frames)[0]
                         for owner, local in state["overrides"].items() if local.get(SHARED_LINK) == design
                         and (owner in (HEADING, *ROW_IDS) or owner in STANDARD_ROWS)}
                if any(local.get(SHARED_LINK) == design and INSTANCE in local for local in state["overrides"].values()):
                    modes.add(EXPLICIT)
            else:
                modes = {mode}
            if modes != {EXPLICIT}:
                raise ValueError("Select a writable Placement before editing this shared coordinate.")
        if field in SHADOW_OFFSETS and not (SHADOW_OFFSETS & (before["baseline"].keys() | before["fields"].keys()) or
                                            state["overrides"].get(CURSOR_SHADOW, {}).get(SHARED_LINK) == design):
            raise ValueError("Apply this design to the Cursor Shadow before editing its offset.")
        if field in MAP_HEADING_FIELDS and not (state["overrides"].get(MAP_HEADING, {}).get(SHARED_LINK) == design or
                (before["fields"].keys() | before["baseline"].keys()) & MAP_HEADING_FIELDS.keys()):
            raise ValueError("Apply this design to the Legend Heading before editing its position.")
        if field in RADIO["fields"].keys() | RADIO["colours"].keys() and not (
                before.get("source") == RADIO_OWNER or state["overrides"].get(RADIO_OWNER, {}).get(SHARED_LINK) == design
                or (before["fields"].keys() | before["baseline"].keys()) & (RADIO["fields"].keys() | RADIO["colours"].keys())):
            raise ValueError("Apply this design to the Radio Selector before editing its carousel.")
        if field in HEADING_PASS and not (HEADING_PASS & (before["baseline"].keys() | before["fields"].keys()) or
                any(local.get(SHARED_LINK) == design and heading_pass_owner(owner, local)
                    for owner, local in state["overrides"].items())):
            raise ValueError("Apply this definition to a Heading before editing its second shadow pass.")
        if command == "shared-set":
            validate_caption_effect_dependency(field, before["fields"], CAPTION_PRESET_DEFAULTS)
            if before["kind"] == "button-caption":
                validate_shared_button_edit(state, design, before, field, request.get("value"))
        if command == "shared-set" and field in CAPTION_WRAP_BOUNDS and field != active_wrap_edge(before["fields"], CAPTION_PRESET_DEFAULTS):
            raise ValueError("Choose the wrapping and text alignment for this edge.")
        if command == "shared-set" and field in CAPTION_SLANT_REFERENCES and not before["fields"].get("text.slant"):
            raise ValueError("Enter a nonzero Slant to edit its reference point.")
        if (command == "shared-set" and field in IMAGE_ALIGNMENT_FIELDS and
                before["fields"].get(IMAGE_FIT) == IMAGE_STRETCH):
            raise ValueError("Choose a fitting mode other than Stretch before editing image alignment.")
        if command == "shared-set" and before["kind"] == "image":
            validate_image_surface_edit(BUTTON_STATE_BASE.get(field, field), before["fields"])
        if command == "shared-set" and before["kind"] in CONTAINERS:
            validate_flow_edit(field, {**PRESETS["container"]["defaults"], **before["fields"]})
        if command == "shared-set" and before["kind"] == "polygon":
            source = state["originals"][before["source"]]
            effective = {**source, **before["fields"]}
            validate_polygon_material_edit(field, request["value"], effective)
            for element, local in state["overrides"].items():
                if local.get(SHARED_LINK) == design and field not in local and field not in local.get(SHARED_BASELINE, []):
                    effective = {**state["originals"][element], **inherited_fields(definitions, local, element), **local}
                    validate_polygon_material_edit(field, request["value"], effective)
        if command == "shared-set" and before["kind"] == "container":
            validate_container_edit(field, {**PRESETS["container"]["defaults"], **before["fields"]})
        if command == "shared-set" and before["kind"] == "button-caption" and field in SPRITE_UVS:
            wrapped = before["fields"].get(TEXTURE_ADDRESS) == ADDRESS_WRAP
            if wrapped:
                for owner, local in state["overrides"].items():
                    item = local.get(INSTANCE)
                    if not menu_button(item and item["preset"], owner) or local.get(SHARED_LINK) != design or field in local or field in local.get(SHARED_BASELINE, ()):
                        continue
                    inherited = inherited_fields(definitions, local, owner)
                    original = creation_defaults(item) if item else state["originals"][owner]
                    if local.get(TEXTURE_ADDRESS, inherited.get(TEXTURE_ADDRESS, original[TEXTURE_ADDRESS])) != ADDRESS_WRAP:
                        wrapped = False
                        break
            if not wrapped:
                validate_number_spec({"min": 0, "max": 1}, request.get("value"))
        if command == "shared-set" and field == TEXTURE_ADDRESS and request.get("value") == 4:
            raise ValueError("Use Reset to restore the original texture addressing.")
        if command == "shared-set" and before["kind"] in ("image","radio-station") and field==IMAGE_SOURCE and request.get("value") is None:
            values["fields"].pop(field,None)
        elif command == "shared-set":
            values["fields"][field] = shared_value(before["kind"], field, request.get("value"), authored=True)
        elif field in values["baseline"]:
            values["fields"][field] = values["baseline"][field]
        else:
            values["fields"].pop(field, None)
    if values and values["kind"] == "slider" and command in ("shared-set","shared-reset"):
        fields = values["fields"]
        if (command == "shared-set" and before["fields"].get("meter.presentation") == 1
                and field in ("sp.bars.smallHeight","sp.bars.barWidth","sp.bars.count","meter.gap")):
            raise ValueError("Choose Segments to edit segment geometry.")
        if field in SLIDER_SPAN_FIELDS:
            reconcile_slider_span(fields, values["baseline"], field, reset=command == "shared-reset")
    validate_shared_definition(design, values)
    if values and values["kind"] == "radio-station" and field in (IMAGE_SOURCE,MASK_FIELD):
        resulting = {**definitions,design:values}
        for owner,local in state["overrides"].items():
            if owner in RADIO_IMAGES and local.get(SHARED_LINK) == design:
                resolve_image(owner,{**inherited_fields(resulting,local,owner),**local},state["originals"][owner])
    if values and values["kind"] in SOURCE_STYLE and command in ("shared-set","shared-set-fields","shared-reset","shared-replace-colour","reset-constraints"):
        kind = values["kind"]
        validate_source_style_change(kind,state,before["fields"],values["fields"],request)
        owner = SOURCE_STYLE[kind]["owner"]
        local = state["overrides"].get(owner,{})
        if local.get(SHARED_LINK) == design:
            updated = {**inherited_fields({**definitions,design:values},local,owner),**local}
            prior = {**inherited_fields(definitions,local,owner),**local}
            validate_source_style_change(kind,state,prior,updated,request,linked=True)
    if values and values["kind"] == "image" and (field in (WIDTH, HEIGHT, SIZING, IMAGE_SOURCE, *IMAGE_SIZE_LIMITS)
                                                 or request.get("gesture") == "resize"):
        resulting = {**definitions, design: values}
        for owner, original, local, prior in linked_image_sizes(state, design):
            updated = {**inherited_fields(resulting, local, owner), **local}
            validate_visible_image_size(original, prior, updated)
            if local.get(ACTION) and visual_state_kind(owner, local.get(INSTANCE, {}).get("preset")) == "image":
                validate_visual_hit(owner, updated, original, None)
    if values and values["kind"] in ("caption", "button-caption"):
        if values["kind"] == "button-caption":
            validate_button_surface(values["fields"], BUTTON_DEFAULTS)
        visual_size_changed = values["kind"] == "caption" and field in CAPTION_SIZE
        if visual_size_changed or command == "shared-set-fields" or BUTTON_STATE_BASE.get(field, field) == BUTTON_ART or field in TEXT_FIELDS or field in SHARED_CAPTION_LAYOUT_FIELDS or field in (FONT_SCALE_X, FONT_SIZE, FONT_FACE, *RADIUS_FIELDS, "surface.corner", BUTTON_TREATMENT, BUTTON_ARRANGE, BUTTON_GAP, *PADDING) or field in STATE_FONT_FIELDS:
            resulting = {**definitions, design:values}
            for owner, local in state["overrides"].items():
                if local.get(SHARED_LINK) == design:
                    validate_linked_caption_hit(state, owner, local, local, resulting, request)
    return "shared", design, before, values


def reset_shared_field(request, before, original):
    field = request["field"]
    reset_target = request.get("resetTarget", "baseline")
    if reset_target not in ("baseline", "shared"):
        raise ValueError("Choose a supported reset scope.")
    values = dict(before)
    pinned = set(before.get(SHARED_BASELINE, ()))
    if reset_target == "shared":
        values.pop(field, None)
        pinned.discard(field)
    elif field in original and field not in SPRITE_UVS and field != VALUE_GAP and not (
            field == CAPTION_OVERFLOW and request.get("element") in ROW_IDS) and not (
            request.get("element") in FRAME_OWNERS and field in {*FRAME_VERTEX_COLOURS, "surface.color"}) and not (
            field == "surface.borderWidth" and INSTANCE not in before and original[field] == 0) and not (
            field in IMAGE_SIZE_LIMITS and original[field] == IMAGE_LIMIT_DEFAULTS[field] and
            field not in before.get(INSTANCE, {}).get("explicitSizeLimits", ())) and not (
            field in IMAGE_CROP_FIELDS and IMAGE_SOURCE in original and original[IMAGE_SOURCE] is None):
        values[field] = original[field]
        pinned.discard(field)
    else:
        values.pop(field, None)
        pinned.add(field)
    if pinned:
        values[SHARED_BASELINE] = sorted(pinned)
    else:
        values.pop(SHARED_BASELINE, None)
    return values


def validate_constraint_basis(basis):
    if not isinstance(basis, dict) or basis.keys() != {"parent", "offset", "sizeOffset"}:
        raise ValueError("Supply a complete parent reference for the constraint.")
    for key, (minimum, maximum) in {"parent": (0, 16384), "offset": (-32768, 32768), "sizeOffset": (-32768, 32768)}.items():
        value = basis[key]
        if type(value) not in (float, int) or not minimum <= value <= maximum:
            raise ValueError("The constraint parent or box offset is outside its supported range.")


def constraint_reference_values(field, basis):
    return dict(zip(CONSTRAINT_BASIS[field], (basis["parent"], basis["offset"], basis["sizeOffset"]), strict=True))


def validate_constraint_axes(axes, fields):
    if not isinstance(axes, dict) or not axes or not axes.keys() <= fields:
        raise ValueError("Supply one constraint reference per edited axis.")
    for basis in axes.values():
        validate_constraint_basis(basis)


def shared_constraint_placements(request, state, design, before, after):
    captures = request.get("constraintBases")
    if captures is None:
        return {}
    if request.get("expectedRevision") != state["revision"]:
        raise ValueError("The Shared Design changed. Review its active uses before editing constraints.")
    axes = LAYOUT_CONSTRAINTS.keys() if request["command"] == "reset-constraints" else {request["field"]}
    definitions = state["sharedDesigns"]
    prior_definitions, next_definitions = {**definitions, design: before}, {**definitions, design: after}
    changes, views = {}, {}
    for owner, references in captures.items():
        local = state["overrides"].get(owner, {})
        if local.get(SHARED_LINK) != design:
            raise ValueError("Choose uses linked to this Shared Design.")
        screen = owner_screen(owner)
        if screen not in views:
            views[screen] = hierarchy_projection(state, screen)
        parents = views[screen]["parents"]
        if lock_owner(owner, state.get("editor", {}), parents):
            raise ValueError("Unlock the use before preserving its constraint geometry.")
        instance = local.get(INSTANCE)
        original = creation_defaults(instance) if instance else state["originals"].get(owner, {})
        inherited_before = inherited_fields(prior_definitions, local, owner)
        inherited_after = inherited_fields(next_definitions, local, owner)
        effective_before = {**original, **inherited_before, **local}
        if (container_layout(state, parents.get(owner)).get(FLOW, FREE) != FREE
                and effective_before.get(ABSOLUTE) != 1):
            raise ValueError("Use Ignore Auto Layout before preserving this use's constraint geometry.")
        affected = {field for field in axes if field in inherited_after
                    and effective_before.get(field, CONSTRAINT_START) != inherited_after[field]}
        if references.keys() != affected:
            raise ValueError("Supply references for exactly the changed inherited constraints.")
        updated = {**local, SHARED_CONSTRAINT_BASIS: {**local.get(SHARED_CONSTRAINT_BASIS, {}), **references}}
        if updated != local:
            changes[owner] = dict(before=local, after=updated)
    return changes


def constraint_edit(request, before, original, inherited, *, linked, preset, refresh_constraint_reference):
    element, field, command = request["element"], request["field"], request["command"]
    if field not in numeric_fields(element, preset):
        raise ValueError("This element has no editable constraint on that axis.")
    basis_fields = CONSTRAINT_BASIS[field]
    if command == "reset":
        if request.get("resetTarget") == "shared" and not linked:
            raise ValueError("Link a compatible Shared Design before resetting to Shared.")
        values = reset_shared_field(request, before, original) if linked else dict(before)
        if not linked:
            values.pop(field, None)
        for key in basis_fields:
            values.pop(key, None)
        return values

    mode = request["value"]
    validate_number_spec(LAYOUT_CONSTRAINTS[field], mode)
    active_mode = before.get(field, inherited.get(field, original.get(field)))
    if mode == active_mode and not refresh_constraint_reference:
        return dict(before)

    values = reset_shared_field({**request, "resetTarget": "shared"}, before, original) if linked else dict(before)
    for key in basis_fields:
        values.pop(key, None)
    capture = request.get("constraintBasis", {}).get(element)
    if capture is not None:
        validate_constraint_basis(capture)
        values.update(constraint_reference_values(field, capture))
    if linked or capture is not None or mode != original.get(field):
        values[field] = mode
    else:
        values.pop(field, None)
    return values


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


def can_assign_menu_navigation(preset, element=None, capability="registered-navigation"):
    if not preset:
        preset = "menu-text-button" if element in SOURCE_BINDINGS else {LOGO:"image", HEADING:"text"}.get(element)
    return capability in PRESETS.get(preset, {}).get("capabilities", ())


def validate_binding(binding, preset, element=None):
    if element in SOURCE_BINDINGS and binding == {ACTION: None}:
        return
    if isinstance(binding, dict) and binding.keys() == {ACTION, TRIGGER}:
        command = VISUAL_COMMANDS.get(binding[ACTION]) if isinstance(binding[ACTION], str) else None
        if command and binding[TRIGGER] == command["trigger"] and can_assign_menu_navigation(preset, element, "registered-command"):
            return
        raise ValueError("Choose an installed command compatible with this element.")
    if (not can_assign_menu_navigation(preset, element) or not isinstance(binding, dict) or binding.keys() != BEHAVIOR_FIELDS
            or binding[ACTION] != CHANGE_MENU
            or binding[TRIGGER] != "activate" or not isinstance(binding[TARGET], str)
            or binding[TARGET] not in MENU_TARGETS.get(element.split("/", 1)[0] if element else MAIN, ())):
        raise ValueError("Choose a navigation Action and Target Screen supported by this source screen.")


def interaction_owner(element, preset=None):
    return can_assign_menu_navigation(preset, element)


def focus_reference(value, screen=MAIN):
    return isinstance(value, str) and value.partition("/")[0] == screen and (
        value in FOCUS_SOURCE_ACTIONS or value in (LOGO, HEADING) or authored_instance(value))


def focus_positions(overrides, reset=None, screen=MAIN):
    rows = FOCUS_ROWS.get(screen, ())
    owners = [*rows, *(element for element, values in overrides.items()
                         if element.startswith(screen+"/") and element not in rows and (menu_button(values.get(INSTANCE, {}).get("preset")) or ACTION in values))]
    return {element: Fraction(index if element == reset else overrides.get(element, {}).get(FOCUS_ORDER, index))
            for index, element in enumerate(owners)}


def document_focus_order(overrides, screen=MAIN):
    positions = focus_positions(overrides, screen=screen)
    return sorted(positions, key=positions.__getitem__)


def focus_candidates(state, parents, screen=MAIN):
    overrides = state["overrides"]
    hidden = {key for key, local in overrides.items() if (item := local.get(INSTANCE))
              and item["preset"] == "container" and not local.get(RUNTIME_VISIBLE, creation_defaults(item)[RUNTIME_VISIBLE])}
    candidates = []
    for element in document_focus_order(overrides, screen):
        if element in removed_source(state, screen):
            continue
        local = overrides.get(element, {})
        instance = local.get(INSTANCE)
        original = creation_defaults(instance) if instance else state["originals"].get(element, {})
        if (not local.get(ACTION, FOCUS_SOURCE_ACTIONS.get(element))
                or not all(local.get(field, original.get(field, 1)) for field in (RUNTIME_VISIBLE, RUNTIME_ENABLED, FOCUSABLE))):
            continue
        parent = parents.get(element)
        while parent and parent not in hidden:
            parent = parents.get(parent)
        if not parent:
            candidates.append(element)
    return candidates


def focus_position(state, element, rank, candidates):
    overrides = state["overrides"]
    positions = focus_positions(overrides, screen=owner_screen(element))
    order = sorted(positions, key=positions.__getitem__)
    target = candidates[rank]
    order.remove(element)
    insert_at = order.index(target) + (rank > candidates.index(element))
    order.insert(insert_at, element)
    baseline = focus_positions(overrides, reset=element, screen=owner_screen(element))
    if sorted(baseline, key=baseline.__getitem__) == order:
        return None

    # Use exact independent positions between neighbors. Resetting or moving
    # a row cannot change a peer's position or collide with an insertion slot.
    lower = positions[order[insert_at - 1]] if insert_at else positions[order[1]] - 1
    upper = positions[order[insert_at + 1]] if insert_at + 1 < len(order) else lower + 1
    position = (lower + upper) / 2
    if position.denominator == 1:
        position += min(Fraction(1, 2), (upper - position) / 2)
    return str(position)


def selection_focus_order(request, state, parents):
    candidates = focus_candidates(state, parents, selection_screen(request))
    selected = set(request["elements"])
    group = [owner for owner in candidates if owner in selected]
    if len(group) != len(selected):
        raise ValueError("Make all selected elements visible, enabled and focusable before editing navigation.")
    peers = [owner for owner in candidates if owner not in selected]
    index = request.get("value")
    if type(index) is not int or not 0 <= index <= len(peers):
        raise ValueError("Choose a whole number that fits the selection within the eligible focus order.")
    if candidates[index:index + len(group)] == group:
        return {}
    # Move each member using the same exact fractional position as an individual
    # edit. Work towards the following peer or append in the original group order.
    overrides = dict(state["overrides"])
    projected = {**state, "overrides": overrides}
    following = peers[index] if index < len(peers) else None
    changes = {}
    for owner in reversed(group) if following else group:
        next_peers = [peer for peer in candidates if peer != owner]
        rank = next_peers.index(following) if following else len(next_peers)
        if candidates.index(owner) != rank:
            before = overrides.get(owner, {})
            after = dict(before)
            position = focus_position(projected, owner, rank, candidates)
            if position is None:
                after.pop(FOCUS_ORDER, None)
            else:
                after[FOCUS_ORDER] = position
            overrides[owner] = after
            changes[owner] = dict(before=before, after=after)
            next_peers.insert(rank, owner)
            candidates = next_peers
        if following:
            following = owner
    return changes


def visual_condition_owner(element, preset=None):
    return (element in PARENTS and element.startswith(MAIN + "/")
            or authored_instance(element) and preset in PRESETS)


def validate_interaction(element, field, value, preset):
    if field == RUNTIME_CONDITION and visual_condition_owner(element, preset) and value in (None, INTERACTION["condition"]):
        return
    if field == DEFAULT_FOCUS and element == MAIN and focus_reference(value):
        return
    if interaction_owner(element, preset):
        if field in FOCUS_DIRECTIONS and (value is None or focus_reference(value, owner_screen(element)) and value != element):
            return
        if (field == FOCUS_ORDER and isinstance(value, str) and re.fullmatch(r"-?[1-9][0-9]*/[1-9][0-9]*", value)
                and str(Fraction(value)) == value):
            return
    raise ValueError("Choose a compatible Main Menu condition or focus target.")


def interaction_edit(request, before, original, state):
    command, element, field = (request.get(key) for key in ("command", "element", "field"))
    values = dict(before)
    if command == "reset":
        values.pop(field, None)
        return values
    preset = before.get(INSTANCE, {}).get("preset")
    value = request.get("value")
    needs_binding = ({RUNTIME_ENABLED, FOCUSABLE, RUNTIME_CONDITION} if menu_button(preset) else {RUNTIME_ENABLED, FOCUSABLE})
    if field in needs_binding and not before.get(ACTION, SOURCE_BINDINGS.get(element, {}).get(ACTION)):
        raise ValueError("Assign an Action before editing interaction.")
    if field in (RUNTIME_ENABLED, FOCUSABLE):
        store_field(values, {**BUTTON_INTERACTION_DEFAULTS, **original}, field, authored_number(element, field, value, preset))
        return values
    if field in FOCUS_REFERENCES | {FOCUS_ORDER}:
        screen = owner_screen(element)
        candidates = focus_candidates(state, hierarchy_projection(state, screen)["parents"], screen)
        if element != MAIN and element not in candidates:
            raise ValueError("Make this element visible, enabled and focusable before editing navigation.")
        if field == FOCUS_ORDER:
            if type(value) is not int or not 0 <= value < len(candidates):
                raise ValueError("Choose a whole number within the eligible focus order.")
            if value == candidates.index(element):
                return values
            value = focus_position(state, element, value, candidates)
            if value is None:
                values.pop(field, None)
                return values
        elif not (field in FOCUS_DIRECTIONS and value is None) and (
                not isinstance(value, str) or value not in candidates or value == element):
            raise ValueError("Choose another eligible element on this Screen." if element != MAIN else
                             "Choose an eligible element on Main Menu.")
    validate_interaction(element, field, value, preset)
    if value == original.get(field):
        values.pop(field, None)
    else:
        values[field] = value
    return values


def element_parent(element):
    if element in CAPTION_PARTS:
        return CAPTION_PARTS[element][0]
    if element in SETTING_VALUE_OWNERS:
        return element.rsplit("/", 1)[0]
    return owner_screen(element) if authored_instance(element) else PARENTS.get(element)


VISUAL_ORDER = "core.order"
VISUAL_PARENT = "core.parent"
REMOVABLE_SOURCE = frozenset((HEADING, LOGO, *ROW_IDS))


def removed_source(state, screen=MAIN):
    return state.get("hierarchy", {}).get(screen, {}).get("removed", [])


def keep_removed(record, removed):
    if removed:
        record["removed"] = sorted(removed)
    return record


def hierarchy_projection(state, screen=MAIN):
    instances = {key: value[INSTANCE] for key, value in state["overrides"].items()
                 if INSTANCE in value and owner_screen(key) == screen}
    container_values = {key: {**creation_defaults(item), **inherited_fields(state.get("sharedDesigns", {}), state["overrides"][key], key), **state["overrides"][key]}
              for key, item in instances.items() if item["preset"] == "container"}
    stock = [BACKDROP_OWNER, HIGHLIGHT_OWNER, HEADING, *ROW_IDS, LOGO, CURSOR_OWNER] if screen == MAIN else []
    saved = state.get("hierarchy", {}).get(screen, {})
    visual.validate_record(saved, screen, stock, lambda key: authored_instance(key) and owner_screen(key) == screen,
                           REMOVABLE_SOURCE if screen == MAIN else ())
    stock = [key for key in stock if key not in removed_source(state, screen)]
    source = {screen: stock.copy(), **{owner: [] for owner in container_values}}
    anchors, ranks = {}, {key: index for index, key in enumerate(stock)}
    creation_parents = {key: screen for key in stock}
    for key, item in instances.items():
        parent = item["parent"]
        if parent not in source:
            raise ValueError("The creation parent is missing.")
        creation_parents[key] = parent
        anchor = CURSOR_OWNER if item["preset"] == "image" else LOGO
        if parent == MAIN and anchor not in stock:
            anchor = CURSOR_OWNER
        at = source[parent].index(anchor) if parent == MAIN else len(source[parent])
        source[parent].insert(at, key)
        if parent == MAIN:
            anchors[key] = anchor
        ranks[key] = item.get("order", at)
    fixed = (BACKDROP_OWNER, HIGHLIGHT_OWNER, CURSOR_OWNER) if screen == MAIN else ()
    children, parents, preorder = visual.resolve_children(screen, source, saved, anchors, fixed)
    if screen == MAIN and children[MAIN].index(HIGHLIGHT_OWNER) > children[MAIN].index(CURSOR_OWNER):
        raise ValueError("Invalid source presentation order.")
    frames = saved.get("frames", {})
    world = visual.parent_frames(screen, preorder, parents, frames, container_values)
    movable = [key for key in (BACKDROP_OWNER, HEADING, *ROW_IDS, LOGO, *instances) if key in parents]
    parts = {parent: [key for key, owner in PARENTS.items() if owner == parent] for parent in fixed}
    if screen == MAIN:
        parts[CURSOR_OWNER] = [CURSOR_SHADOW, CURSOR_SPRITE]
    effective_parents = {**PARENTS, **parents}
    editor = state.get("editor", {})
    blocked = set()
    for key, values in editor.items():
        if values.get("editor.lock"):
            ancestor = key
            while ancestor:
                blocked.add(ancestor)
                ancestor = effective_parents.get(ancestor)
    available = [key for key in movable if key not in blocked and not lock_owner(key, editor, parents)]
    copyable = set(available) & {LOGO, *CAPTION_KEYS, *instances}
    for key in reversed(preorder):
        if key not in copyable:
            copyable.discard(parents[key])
    deletable = copyable.copy()
    candidates = focus_candidates(state, parents) if screen == MAIN else []
    assigned = state["overrides"].get(MAIN, {}).get(DEFAULT_FOCUS, state.get("originals", {}).get(MAIN, {}).get(DEFAULT_FOCUS))
    fallback = next((key for key in ROW_IDS if key in candidates), candidates[0] if candidates else None)
    protected_focus = {assigned, assigned if assigned in candidates else fallback} if screen == MAIN else set()
    for focus in protected_focus:
        while focus:
            deletable.discard(focus)
            focus = parents.get(focus)
    return dict(removed=list(removed_source(state, screen)), deletable=[key for key in preorder if key in deletable], duplicable=[key for key in preorder if key in copyable], parent=screen, order=children[screen], source=source[screen], baseline=ranks, movable=movable,
                available=available, parts=parts, children=children, parents=parents, preorder=preorder,
                creationParents=creation_parents, containerWorld=world, frames=frames, defaults=source)


def document_hierarchies(state):
    screens = {MAIN, *state.get("hierarchy", {})}
    screens.update(owner_screen(key) for key, local in state["overrides"].items() if INSTANCE in local)
    return {screen: hierarchy_projection(state, screen) for screen in sorted(screens)}


def reparent_layouts(state, previous, updated):
    changes = {}
    for element, parent in updated["parents"].items():
        old = previous["parents"][element]
        if parent == old:
            continue
        before = state["overrides"].get(element, {})
        instance = before.get(INSTANCE)
        original = creation_defaults(instance) if instance else state["originals"][element]
        _, x, y = geometry(element, effective_geometry_overrides(state), {**state["originals"], element: original}, previous["frames"])
        frame = visual.multiply(visual.inverse(previous["containerWorld"][parent]), previous["containerWorld"][old])
        a, b, c, d, tx, ty = frame
        # The transform conversion keeps calculation precision. Typed values
        # still take the normal authored-number path on subsequent edits.
        local_x, local_y = a*x+c*y+tx, b*x+d*y+ty
        validate_number(element, X, local_x, instance and instance["preset"])
        validate_number(element, Y, local_y, instance and instance["preset"])
        after = dict(before)
        store_field(after, original, X, local_x)
        store_field(after, original, Y, local_y)
        store_mode(after, original, EXPLICIT)
        if after != before:
            changes[element] = dict(before=before, after=after)
    return changes


def hierarchy_edit(state, request):
    screen = selection_screen(request)
    view = hierarchy_projection(state, screen)
    reset = request["command"] == "reset"
    if "element" in request and "elements" in request:
        raise ValueError("Choose one element or one selection for the hierarchy command.")
    ids = [request.get("element")] if reset and "elements" not in request else request.get("elements")
    if (not isinstance(ids, list) or not ids or any(key not in view["movable"] for key in ids)
            or len(ids) != len(set(ids))):
        raise ValueError("Choose movable elements from the same Screen.")
    if any(key not in view["available"] for key in ids):
        raise ValueError("Unlock the selected elements and their owned parts before moving them.")
    if "elements" in request and request.get("expectedRevision") != state["revision"]:
        raise ValueError("The hierarchy changed. Start the move again.")
    before = state.get("hierarchy", {}).get(screen, {})
    parents = view["parents"]
    children = {key: order.copy() for key, order in view["children"].items()}
    if request["command"] == "order-selection":
        edge, index = request.get("edge"), request.get("index")
        if "edge" in request:
            if edge not in ("front", "back") or "index" in request:
                raise ValueError("Choose a current selection and a valid stacking position.")
        elif type(index) is not int or index < 0:
            raise ValueError("Choose a current selection and a valid stacking position.")
        selected, moving = set(ids), set()
        for key in view["preorder"]:
            if parents[key] in selected:
                selected.add(key)
            elif key in selected:
                moving.add(key)
        for parent in {parents[key] for key in moving}:
            selected_siblings = [key for key in children[parent] if key in moving]
            remaining = [key for key in children[parent] if key not in moving]
            start = (0 if edge == "back" else len(remaining)) if edge else index
            if start > len(remaining):
                raise ValueError("Choose a sibling position that fits the selection in every parent.")
            remaining[start:start] = selected_siblings
            children[parent] = remaining
        return finish_hierarchy(state, view, before, children, view["frames"])
    if reset:
        if request.get("resetTarget") == "shared":
            raise ValueError("Hierarchy belongs to the placed element.")
        destinations = {key: view["creationParents"][key] if request["field"] == VISUAL_PARENT else parents[key]
                        for key in view["preorder"] if key in ids}
        if request["field"] == VISUAL_PARENT:
            destinations = {key: target for key, target in destinations.items() if parents[key] != target}
    else:
        parent = request.get("parent")
        covered, destinations = set(), {}
        for key in view["preorder"]:
            if parents[key] in covered:
                covered.add(key)
            elif key in ids:
                covered.add(key)
                destinations[key] = parent
    if not destinations:
        return before, before
    final_parents = parents | destinations
    for key, target in destinations.items():
        if not isinstance(target, str) or target not in children or key == BACKDROP_OWNER and target != screen:
            raise ValueError("Choose a compatible Screen or Container on the same Screen.")
        if lock_owner(target, state.get("editor", {}), parents):
            raise ValueError("Unlock the destination Container before moving elements.")
    # Check the resulting hierarchy. Another selected Container may itself be
    # returning to its creation parent in this transaction.
    checked = {screen}
    for key in destinations:
        trail = set()
        while key not in checked:
            if key in trail:
                raise ValueError("A Container cannot move inside its descendants.")
            trail.add(key)
            key = final_parents[key]
        checked.update(trail)
    frames = dict(view["frames"])
    for key, parent in destinations.items():
        old_parent = parents[key]
        children[old_parent].remove(key)
        if old_parent != parent:
            # Retain the existing drawing frame across a structural move.
            world = view["containerWorld"]
            local = visual.multiply(visual.inverse(world[parent]),
                                    visual.multiply(world[old_parent], frames.get(key, visual.IDENTITY)))
            if all(abs(a-b) <= 1e-12 for a, b in zip(local, visual.IDENTITY)):
                frames.pop(key, None)
            else:
                frames[key] = list(local)
    if reset:
        # Restore lower ranks first and retain relative order at a tied rank.
        next_index = {}
        for key in sorted(destinations, key=view["baseline"].__getitem__):
            target = destinations[key]
            index = min(max(view["baseline"][key], next_index.get(target, 0)), len(children[target]))
            children[target].insert(index, key)
            next_index[target] = index + 1
    else:
        index = request.get("index")
        if type(index) is not int or not 0 <= index <= len(children[parent]):
            raise ValueError("Choose a valid sibling position.")
        children[parent][index:index] = list(destinations)
    return finish_hierarchy(state, view, before, children, frames)


def finish_hierarchy(state, view, before, children, frames):
    if children == view["children"] and frames == view["frames"]:
        return before, before
    if children == view["defaults"] and not frames:
        return before, keep_removed({}, view["removed"])
    result = keep_removed({VISUAL_ORDER: children.pop(view["parent"])}, view["removed"])
    if children:
        result["children"] = children
    if frames:
        result["frames"] = frames
    return before, result


def lock_owner(element, editor, parents=None):
    while element:
        if editor.get(element,{}).get("editor.lock"):
            return element
        element=parents.get(element, element_parent(element)) if parents else element_parent(element)
    return None


def valid_name(value):
    return (isinstance(value, str) and bool(value.strip()) and len(value) <= 128
            and not any(unicodedata.category(char) in {"Cc", "Cs"} for char in value))


def validate_name_input(value):
    # ECMAScript trim treats the byte order mark as whitespace. Older direct
    # clients could save BOM-only names; valid_name still reads that history.
    if not valid_name(value) or not value.replace("\ufeff", "").strip():
        raise ValueError("Enter a name with 1 to 128 characters and no control characters.")


def validate_toggle_images(values):
    if values.get(TOGGLE_PRESENTATION) == 3 and any(not values.get(field) for field in TOGGLE_IMAGES):
        raise ValueError("Choose both a Checked Image and an Unchecked Image for State Images.")


def validate_provider_layout(owner, values):
    if owner in MAP_FIELDS:
        def value(field):
            return values.get(field,MAP_FIELDS[owner][field]["original"])
        if owner == MAP_OWNER+"/legend":
            if not (value("sp.legend.left") <= value("sp.legend.first") < value("sp.legend.second") < value("sp.legend.right")):
                raise ValueError("Keep both legend columns inside the panel in reading order.")
            if value("sp.legend.top") > value("sp.legend.rowY"):
                raise ValueError("Keep the first legend row at or below the panel top.")
        if owner == MAP_OWNER+"/here" and (value("sp.here.left")+value("sp.here.right") <= 0 or value("sp.here.top")+value("sp.here.bottom") <= 0):
            raise ValueError("Keep a positive player marker width and height.")
        return
    if owner == KEY_TABLE:
        def val(name):
            key = "sp.bindings."+name
            return values.get(key, KEYBOARD["fields"][key]["original"])
        if val("columnWidth")<=0 or not (val("panel.left")<=val("column.actions")<val("column.foot") and
                val("column.foot")+val("columnWidth")<=val("column.vehicle") and val("column.vehicle")+val("columnWidth")<=640-val("panel.right")):
            raise ValueError("Keep the action and binding columns in order inside the panel.")
        for start,height in ((21,val("standardHeight")), (18,val("classicHeight"))):
            if height<=0 or val("selectedHeight")<=0 or val("panel.top")+start+max(height,val("selectedHeight")+1)>448-val("panel.bottom"):
                raise ValueError("Keep a full selectable row inside the panel for each layout.")
        if not (val("backRight")<640 and 0<val("backHeight")<=val("backBottom")<=448):
            raise ValueError("Keep the Back hit area inside the scene.")
        return
    if owner in RADIO_POLYGONS:
        specs = RADIO_POLYGONS[owner]
        order = ("topLeft","topRight","bottomRight","bottomLeft") if len(specs)==8 else ("topLeft","topRight","bottomLeft")
        points = [tuple(values.get(field,specs[field]["original"]) for field in
                        ("polygon."+corner+"X","polygon."+corner+"Y")) for corner in order]
        for i,(x,y) in enumerate(points):
            bx,by = points[(i+1)%len(points)]
            cx,cy = points[(i+2)%len(points)]
            if (bx-x)*(cy-by) <= (by-y)*(cx-bx):
                raise ValueError("Keep the carousel polygon convex and preserve its winding.")
        return
    if owner in SKIN_COLOURS:
        if owner == SKIN["list"]:
            def value(name):
                key = "sp.skin." + name
                return values.get(key, SKIN["fields"][key]["original"])
            if not value("panel.left") <= value("nameLeft") < 640-value("dateRight") <= 640-value("panel.right"):
                raise ValueError("Keep both columns in order inside the skin list.")
            if value("panel.top") >= value("bodyTop") or value("bodyTop")+value("rowHeight") > 448-value("panel.bottom")-value("buttonHeight"):
                raise ValueError("Keep at least one whole row between the list heading and lower scroll button.")
            if value("scrollWidth")+2 > value("panel.right"):
                raise ValueError("Keep the scrollbar inside the preview.")
        return
    if owner in BAR_OWNERS:
        bars = {key: values.get(key, spec["original"]) for key, spec in SETTING_BARS["fields"].items()}
        if "meter.gap" in values:
            if "sp.bars.width" in values:
                raise ValueError("Choose one source for the run, Nominal Run or Segment Gap.")
            bars["sp.bars.width"] = (bars["sp.bars.barWidth"] + bars["meter.gap"]) * bars["sp.bars.count"]
            if bars["sp.bars.width"] > SETTING_BARS["fields"]["sp.bars.width"]["max"]:
                raise ValueError("The derived Nominal Run exceeds the layout range.")
        for key in ("sp.bars.width", "sp.bars.barWidth", "sp.bars.smallHeight", "sp.bars.bigHeight"):
            if bars[key] <= 0:
                raise ValueError(SETTING_BARS["fields"][key]["label"] + " must be greater than zero.")
        if bars["meter.presentation"] == 0 and bars["sp.bars.barWidth"] * bars["sp.bars.count"] > bars["sp.bars.width"]:
            raise ValueError("Individual Width must fit within each segment of the Nominal Run.")
        return
    if owner in SLOT_PANELS:
        points = [tuple(values.get(key, SLOT_LAYOUT["fields"][key]["original"]) for key in
                        (f"sp.slot.panel.p{i}.x", f"sp.slot.panel.p{i}.y")) for i in (1,2,4,3)]
        for i, (x,y) in enumerate(points):
            bx,by = points[(i+1)%4]
            cx,cy = points[(i+2)%4]
            if (bx-x)*(cy-by) <= (by-y)*(cx-bx):
                raise ValueError("Keep all four slot panel corners in source order around a convex area.")
        return
    if owner == STATS["owner"]:
        layout = {key:values.get(key, spec["original"]) for key, spec in STATS["fields"].items()}
        if layout["sp.stats.left"] + layout["sp.stats.right"] >= 640:
            raise ValueError("Keep the statistic label left of its value.")
        span = layout["sp.stats.fadeBottom"] - layout["sp.stats.fadeTop"]
        if span <= 0 or 2 * layout["sp.stats.fadeLength"] > span:
            raise ValueError("Keep the fade bounds ordered and their fading regions separate.")
        return
    def value(field):
        key = "sp.briefs." + field
        return values.get(key, BRIEFS["fields"][key]["original"])
    if value("top") >= value("bottom"):
        raise ValueError("Top Cutoff must be above Starting Y.")
    if value("x") >= 640 - value("wrapRight"):
        raise ValueError("Text X must be left of the right wrap edge.")


def placement_choices(element):
    return (AUTOMATIC, EXPLICIT) if element == HEADING or element in ROW_IDS or element in STANDARD_ROWS else (EXPLICIT,)


def source_originals():
    originals = {MAIN: dict(SOURCE_LAYOUT)}
    for element, specs in FIELDS.items():
        if element == MAIN:
            continue
        originals[element] = {field: spec["original"] for field, spec in specs.items() if "original" in spec}
        if element in SOURCE_MOVABLE:
            originals[element][PLACEMENT] = AUTOMATIC if element == HEADING else EXPLICIT
            if WIDTH in specs:
                originals[element][SIZING] = CONTENT if element in (BACKDROP_OWNER, BACKGROUND_IMAGE) or element in CONTENT_SIZED else FIXED
        if element in STANDARD_ROWS:
            originals[element][PLACEMENT] = STANDARD_ROWS[element].placement
        if element in SETTING_SLIDERS:
            originals[element][SIZING] = CONTENT
        if element in ROW_IDS:
            originals[element][HIT_AREA] = SOURCE_HIT
            for field in BUTTON_DERIVED:
                originals[element].pop(field)
    previous = None
    origin = SOURCE_LAYOUT["menu.startX"], SOURCE_LAYOUT["menu.startY"]
    for entry in MENU["entries"]:
        mode, x, y = source_row_position(entry["x"], entry["y"], previous, origin, SOURCE_LAYOUT["menu.lineHeight"])
        originals[entry["id"]].update({X: x, Y: y, PLACEMENT: mode})
        previous = (x, y)
    include_caption_baselines(originals)
    include_appearance_baselines(originals)
    for element in IMAGE_OWNERS:
        originals[element].update(resource_baseline(element))
    return originals


def include_caption_baselines(originals):
    # Schema-1 records predate caption editing. The source key comes from the
    # pinned occurrence, while the verified installation supplies its text.
    for element, key in SOURCE_WORDING_KEYS.items():
        baseline = originals.setdefault(element, {})
        for field, value in ((TEXT_MODE, "gxt"), (TEXT_KEY, key), (TEXT_LITERAL, ""),
                             (TEXT_FORMATTED, ""), (TEXT_FALLBACK, "")):
            baseline.setdefault(field, value)
        if element in STANDARD_WORDING_KEYS or element in PROMPT_RESOURCES:
            continue
        if element in ROW_IDS:
            baseline.setdefault(CAPTION_OVERFLOW, 0)
            for field in CAPTION_PRESET_NUMBERS:
                baseline.setdefault(field, CAPTION_PRESET_DEFAULTS[field])
        baseline.setdefault("text.proportional", CAPTION_PRESET_DEFAULTS["text.proportional"])


def include_appearance_baselines(originals):
    for owner in RADIO_IMAGES:
        original = originals.setdefault(owner,{})
        original.setdefault(RADIO_SELECTED_ART,None)
        for tint in STATION_TINTS:
            original.setdefault(tint,[255,255,255,255])
        for field, spec in STATION_FIELDS.items():
            originals.setdefault(owner, {}).setdefault(field, spec["original"])
        for field, reference in resource_baseline(owner).items():
            originals.setdefault(owner,{}).setdefault(field,reference)
    for field,spec in {**RADIO["fields"],**RADIO["colours"]}.items():
        originals.setdefault(RADIO_OWNER,{}).setdefault(field,deepcopy(spec["original"]))
    for owner, specs in FIELDS.items():
        for key in VALUE_LAYOUT.keys() & specs.keys():
            originals.setdefault(owner, {}).setdefault(key, VALUE_LAYOUT[key]["original"])
    for row in TOGGLE_ROWS:
        original = originals.setdefault(row, {})
        original.setdefault(TOGGLE_PRESENTATION, SETTING_LABELS["presentation"]["original"])
        for field in TOGGLE_IMAGES:
            original.setdefault(field, None)
    for owner, resources in SKIN_RESOURCES.items():
        for key, ref in resources.items():
            originals.setdefault(owner,{}).setdefault(key,ref)
    for owner, colours in PROVIDER_COLOURS.items():
        for key, colour in colours.items():
            originals.setdefault(owner, {}).setdefault(key, colour.copy())
    for owner in BAR_OWNERS:
        for field in SETTING_BARS["images"]:
            originals.setdefault(owner,{}).setdefault(field,None)
        for key, spec in SETTING_BARS["colours"].items():
            originals.setdefault(owner, {}).setdefault(key, spec["original"].copy())
    for owner, role in STANDARD_MENU_TEXT.items():
        colour = [0, 0, 0, 255] if role in ("brief","stat","slot","slot-date") else STANDARD_PRESENTATION["normalColour"].copy()
        if role in ("helper","binding-cell"):
            colour = [255, 255, 255, 255]
        elif role == "skin-row":
            colour = SKIN["colours"]["sp.skin.normal"]["original"].copy()
        elif owner == SKIN["screen"] + "/apply-cue":
            colour[-1] = 120
        originals.setdefault(owner, {}).setdefault(TEXT_COLOUR, colour)
    for panel, colour in PANEL_COLOURS.items():
        originals.setdefault(panel, {}).setdefault("surface.color", colour.copy())
    originals.setdefault(OUTRO_ART, {}).setdefault(OUTRO_IMAGE, STOCK_OUTRO_IMAGE)
    for element, field in OUTRO_PAINT["owners"].items():
        originals.setdefault(element, {}).setdefault(field, OUTRO_PAINT["fields"][field]["original"].copy())
    for element in ROW_IDS:
        baseline = originals[element]
        for field, value in button_creation_defaults("menu-text-button").items():
            baseline.setdefault(field, deepcopy(value))
    for element in CAPTION_KEYS:
        originals[element].setdefault(TEXT_COLOUR, APPEARANCE["sourceColour"].copy())
        for field, colour in CAPTION_EFFECT_COLOURS.items():
            originals[element].setdefault(field, colour.copy())
    originals[HEADING].setdefault(HEADING_SHADOW_COLOUR, APPEARANCE["heading"]["shadowColour"].copy())
    for element in IMAGE_OWNERS:
        original = originals.setdefault(element, {})
        original.setdefault(FRAME_TEXTURE, None)
        for field, colour in RECTANGLE_COLOURS.items():
            original.setdefault(field, colour.copy())
        if element != CURSOR_SPRITE:
            original.setdefault(IMAGE_TINT, APPEARANCE["imageTint"]["sourceColour"].copy())
    for field, descriptor in BACKDROP_COLOURS.items():
        originals.setdefault(BACKDROP_OWNER, {}).setdefault(field, descriptor["sourceColour"].copy())
    for element in FRAME_OWNERS:
        baseline = originals.setdefault(element, {})
        baseline.setdefault(FRAME_TEXTURE, None)
        for field, colour in FRAME["colours"].items():
            baseline.setdefault(field, colour.copy())
    for owner in HIGHLIGHT_OWNERS:
        baseline = originals.setdefault(owner, {})
        baseline.setdefault(FRAME_TEXTURE, None)
        baseline.setdefault(HIGHLIGHT_BORDER, FRAME["colours"][HIGHLIGHT_BORDER].copy())
        for field, colour in HIGHLIGHT["colours"].items():
            baseline.setdefault(field, colour.copy())
        shadow = originals.setdefault(owner + "/shadow", {})
        for field, colour in HIGHLIGHT["shadowColours"].items():
            shadow.setdefault(field, colour.copy())
    for field, element in CURSOR_COLOURS.items():
        originals.setdefault(element, {}).setdefault(field, CURSOR["colours"][field].copy())


def validate_cursor_geometry(values, original):
    for axis, dimension in (("X", "width"), ("Y", "height")):
        hotspot = f"sp.cursor.hot{axis}"
        extent = f"sp.cursor.{dimension}"
        if values.get(hotspot, original[hotspot]) > values.get(extent, original[extent]):
            raise ValueError(f"Hotspot {axis} must fit within Cursor {dimension.title()}.")


def validate_cursor_condition(element, value):
    if element != CURSOR_OWNER or value != CURSOR["settledCondition"]:
        raise ValueError("Choose a visibility condition for Game Cursor.")


def validate_frame_geometry(values, original):
    coordinates = [values.get(field, original[field]) for field in FRAME_AXES]
    corners = list(zip(coordinates[::2], coordinates[1::2], strict=True))
    perimeter = [corners[index] for index in (1, 0, 2, 3)]
    for index, (x, y) in enumerate(perimeter):
        bx, by = perimeter[(index + 1) % 4]
        cx, cy = perimeter[(index + 2) % 4]
        if (bx - x) * (cy - by) - (by - y) * (cx - bx) >= 0:
            raise ValueError("Keep the corners in source order and give the frame a positive area.")


def validate_highlight_edit(field,value,effective):
    if field in HIGHLIGHT_AXES and effective[HIGHLIGHT_GEOMETRY] == 0:
        raise ValueError("Choose Authored Offsets to edit the highlight corners.")
    if field == "sp.highlight.fill" and not effective["surface.fill"]:
        raise ValueError("Choose a visible fill before editing its colour.")
    validate_polygon_material_edit(field,value,effective)


def validate_polygon_material_edit(field, value, effective):
    validate_image_surface_edit(field, effective)
    if field in FRAME_VERTEX_COLOURS and effective["surface.fill"] == 0:
        raise ValueError("Choose a visible fill before editing a corner colour.")
    if field in (*FRAME_UVS, TEXTURE_ADDRESS, TEXTURE_FILTER):
        if effective["surface.fill"] != 2:
            raise ValueError("Choose Image fill before editing texture sampling.")
        if field in FRAME_UVS and effective[TEXTURE_ADDRESS] != ADDRESS_WRAP and (
                type(value) not in (float, int) or not 0 <= value <= 1):
            raise ValueError("Clamp requires all texture coordinates to be between 0 and 1.")


def validate_polygon_paint(values, original):
    texture = values.get(FRAME_TEXTURE, original[FRAME_TEXTURE])
    if values.get("surface.fill", original["surface.fill"]) == 2 and texture is None:
        raise ValueError("Assign a Background Image before selecting Image fill.")
    address = values.get(TEXTURE_ADDRESS, original[TEXTURE_ADDRESS])
    if address not in (ADDRESS_WRAP, 3):
        raise ValueError("Choose Clamp or Wrap.")
    if address == ADDRESS_WRAP:
        if texture is None or not images()[texture]["repeatable"]:
            raise ValueError("Wrap requires a repeatable image without a mask.")
    elif any(not 0 <= values.get(field, original[field]) <= 1 for field in FRAME_UVS):
        raise ValueError("Clamp requires all texture coordinates to be between 0 and 1.")


def validate_frame_texture(element, value, preset=None):
    if element not in TEXTURED_POLYGONS and element not in IMAGE_OWNERS and preset != "image" and preset != "container" or value is not None and (
            not isinstance(value, str) or value not in images()):
        raise ValueError("Choose a compatible image from the connected installation.")


def validate_appearance_field(element, field, value, preset=None):
    if field in MAP["colours"]:
        eligible = field in MAP_COLOURS.get(element,{})
    elif element in RADIO_IMAGES and field in STATION_TINTS:
        eligible = True
    elif element in KEY_CELLS and field in KEY_CELL_STATES:
        eligible = True
    elif field in KEYBOARD_COLOURS:
        eligible = element == KEY_TABLE
    elif field in RADIO["colours"]:
        eligible = element == RADIO_OWNER
    elif field in SKIN["colours"]:
        eligible = field in SKIN_COLOURS.get(element, {})
    elif field in SETTING_BARS["colours"]:
        eligible = element in BAR_OWNERS
    elif element in PANEL_COLOURS:
        eligible = field == "surface.color"
    elif element in STANDARD_MENU_TEXT and field == TEXT_COLOUR:
        eligible = True
    elif field in OUTRO_PAINT["fields"]:
        eligible = OUTRO_PAINT["owners"].get(element) == field
    elif field == IMAGE_TINT:
        eligible = element in IMAGE_OWNERS and element != CURSOR_SPRITE or preset == "image" or menu_button(preset, element)
    elif field in BACKDROP_COLOURS:
        eligible = element == BACKDROP_OWNER
    elif field in HIGHLIGHT_COLOURS:
        eligible = (element in HIGHLIGHT_OWNERS and field in HIGHLIGHT["colours"]
                    or element in HIGHLIGHT_SHADOWS and field in HIGHLIGHT["shadowColours"])
    elif field in CURSOR_COLOURS:
        eligible = element == CURSOR_COLOURS[field]
    elif field == HEADING_SHADOW_COLOUR:
        eligible = element == HEADING
    elif field in CAPTION_EFFECT_COLOURS:
        eligible = element in CAPTION_KEYS or authored_instance(element) and preset != "image"
    elif field in STATE_COLOURS:
        eligible = menu_button(preset, element) or visual_state_field(element, preset, field)
    elif field in FRAME["colours"]:
        eligible = (element in FRAME_OWNERS or element in HIGHLIGHT_OWNERS and field == HIGHLIGHT_BORDER
                    or (element in IMAGE_OWNERS or preset in ("image", "container") or element in ROW_IDS or menu_button(preset))
                    and field in RECTANGLE_COLOURS)
    else:
        eligible = element in CAPTION_KEYS or authored_instance(element) and preset != "image"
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
        if element in FRAME_OWNERS and field in FRAME_VERTEX_COLOURS and not before.get("surface.fill", original["surface.fill"]):
            raise ValueError("Choose a visible fill before editing a corner colour.")
        if element in IMAGE_OWNERS or element in TEXTURED_POLYGONS or preset in ("image", "container"):
            validate_image_surface_edit(field, {**original, **before})
        if field in STATE_COLOURS or element in FRAME_OWNERS and (field == "surface.color" or field.startswith("color.")):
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
            raise ValueError("Choose a key from the connected game text resources.")
    else:
        validate_caption_text(value, field == TEXT_FORMATTED)


def caption_key(state, element, occupied):
    known = {}
    source_keys = occupied.union(ENGLISH_EXTENSIONS, (key.upper() for key in SOURCE_WORDING_KEYS.values() if key))
    references = set()

    def remember_reference(fields):
        if fields.get(TEXT_KEY):
            references.add(fields[TEXT_KEY].upper())

    def remember_owner(owner, values):
        for key in (values.get(TEXT_CAPTION, {}).get("key"), values.get(SHARED_CAPTION_KEY)):
            if key:
                known.setdefault(key, set()).add(owner)
        remember_reference(values)
        remember_reference(values.get(INSTANCE, {}).get("creation", {}))

    def remember_definition(definition):
        remember_reference(definition.get("fields", {}))
        remember_reference(definition.get("baseline", {}))

    for owner, values in state["overrides"].items():
        remember_owner(owner, values)
    for definition in state.get("sharedDesigns", {}).values():
        remember_definition(definition)
    for snapshot in state.get("design-snapshots", {}).values():
        for owner, values in snapshot["runtime"].items():
            remember_owner(owner, values)
        for definition in snapshot["shared"].values():
            remember_definition(definition)
    for event in state.get("history", []):
        for owner, pair in event.get("placements",{}).items():
            for values in pair.values():
                remember_owner(owner, values)
        tree = event.get("subtree", {})
        for owner, values in tree.get("children", {}).items():
            remember_owner(owner, values)
        for owner, pair in tree.get("runtime", {}).items():
            remember_owner(owner, pair["before"])
            remember_owner(owner, pair["after"])
        for edge in ("before", "after"):
            if event.get("scope", "runtime") == "runtime":
                remember_owner(event["element"], event[edge])
            elif event["scope"] == "shared":
                remember_definition(event[edge])
    # A reference to this owner's old key must resolve to the same owner
    # again after resetting and reauthoring its last translation.
    for key, owners in known.items():
        if owners == {element} and key not in source_keys:
            return key
    for salt in range(1 << 24):
        key = "S" + hashlib.sha256(f"{element}:{salt}".encode("utf-8")).hexdigest()[:6].upper()
        if key not in source_keys and key not in known and key not in references:
            return key
    raise ValueError("No unused caption key could be allocated.")


def reserve_caption_key(state,owner,local,definition,occupied):
    if (owner in STYLE_ONLY_CAPTIONS or TEXT_CAPTION not in definition.get("content",{})
            or SHARED_CAPTION_KEY in local):
        return local
    key = local[TEXT_CAPTION]["key"] if TEXT_CAPTION in local else caption_key(state,owner,occupied.copy())
    occupied.add(key)
    return {**local,SHARED_CAPTION_KEY:key}


def active_caption_language(state, inventory, request=None):
    saved = state.get("project", {}).get(GAME, {}).get(LANGUAGE, DEFAULT_LANGUAGE)
    captured = request.get("language", saved) if request is not None else saved
    selected = next((item for item in inventory["languages"] if item["id"].casefold() == saved.casefold()), None)
    if not selected or not isinstance(captured, str) or captured.casefold() != saved.casefold():
        raise ValueError("Choose an available Language before editing this caption.")
    return selected["id"].casefold()


def reset_translation(values, language, field):
    values = dict(values)
    caption = deepcopy(values.get(TEXT_CAPTION))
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
    return values


def mark_local_wording(values, language, field, local):
    local_fields = dict(values.get(LOCAL_WORDING, {}))
    marked = set(local_fields.get(language, ()))
    if local:
        marked.add(field)
    else:
        marked.discard(field)
    if marked:
        local_fields[language] = sorted(marked)
    else:
        local_fields.pop(language, None)
    if local_fields:
        values[LOCAL_WORDING] = local_fields
    else:
        values.pop(LOCAL_WORDING, None)


def translation_edit(request, state, values, inventory, occupied):
    language = active_caption_language(state, inventory, request)
    field = request["field"]
    if request["command"] == "reset":
        return reset_translation(values, language, field)

    caption = deepcopy(values.get(TEXT_CAPTION))
    value = request["value"]
    if caption is None:
        caption = dict(key=caption_key(state, request["element"], occupied),
                       original=dict(language=language, field=field, value=value), translations={})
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


def copy_source_caption(state, inventory, language, values):
    key = values[TEXT_KEY]
    resource = next((caption for caption in authored_captions(state) if caption["key"] == key), None)
    translations = deepcopy(resource["translations"]) if resource else {}
    for entry in inventory["languages"]:
        locale = entry["normalizedId"]
        mode = values.get(TEXT_LANGUAGE_MODES, {}).get(locale, values[TEXT_MODE])
        field = CAPTION_CONTENT.get(mode)
        if field:
            # A source row can select an empty Literal or Formatted channel
            # before a wording edit has ever created its own caption.
            wording = values[field]
        elif resource:
            continue
        else:
            wording = entry["strings"].get(key, ENGLISH_EXTENSIONS.get(key) if locale == DEFAULT_LANGUAGE else None)
            if wording is None:
                continue
            try:
                validate_caption_text(wording, formatted=True)
            except ValueError:
                # Design also skips unsupported stock formatting in this locale.
                continue
            field = TEXT_FORMATTED if "~" in wording else TEXT_LITERAL
        translations[locale] = dict(field=field, values={field: wording})
    original = deepcopy(resource["original"]) if resource else None
    if not original:
        locale = language if language in translations else DEFAULT_LANGUAGE
        if locale in translations:
            variant = translations[locale]
            field = variant["field"]
            original = dict(language=locale, field=field, value=variant["values"][field])
        else:
            wording = values[TEXT_FALLBACK]
            original = dict(language=language, field=TEXT_LITERAL, value=wording)
            if not translations:
                translations[language] = dict(field=TEXT_LITERAL, values={TEXT_LITERAL: wording})
    # The resource remains an external text.key. Only its wording is copied
    # into the independent publication created by Duplicate or Paste.
    return dict(original=original, translations=translations)


def create_instance(request, state, inventory, occupied, *, hierarchy=None, copies=None, root_copy=True):
    binding = {}
    source_owner = None
    explicit_limits = []
    if request["command"] == "insert":
        if "sharedInsertion" in request and (not request.get("sharedDesign") or request["sharedInsertion"] not in ("linked","copy")):
            raise ValueError("Choose a Shared Design and a supported insertion mode.")
        parent = request.get("parent")
        preset = request.get("preset")
        descriptor = PRESETS.get(preset) if isinstance(preset, str) else None
        target_type = "Screen" if isinstance(parent, str) and parent in DOCUMENT_SCREENS else (
            "ContainerElement" if isinstance(parent, str) and
            state["overrides"].get(parent, {}).get(INSTANCE, {}).get("preset") == "container" else None)
        if not descriptor or descriptor["policy"] != "public" or target_type not in descriptor["parents"]:
            raise ValueError("Choose a compatible Screen for this element type.")
        interaction = button_creation_defaults(preset)
        if menu_button(preset):
            interaction.update({field: spec["original"] - SPRITE_UV_BIAS for field, spec in SPRITE_UVS.items()})
        creation = deepcopy(descriptor["defaults"] if preset in CONTAINERS else IMAGE_CREATION if preset == "image" else
                            {**CAPTION_PRESET_DEFAULTS, **interaction, **descriptor["defaults"]})
        caption = None
        if preset not in ("image", *CONTAINERS):
            language = active_caption_language(state, inventory, request)
            field = CAPTION_CONTENT[creation[TEXT_MODE]]
            wording = creation[field]
            caption = dict(original=dict(language=language, field=field, value=wording),
                           translations={language: dict(field=field, values={field: wording})})
        name = descriptor["label"]
        modes = {}
    else:
        source = request.get("element")
        local = state["overrides"].get(source, {})
        existing = {**inherited_fields(state.get("sharedDesigns", {}), local, source), **local,
                    **resolved_caption_content(state,source,local)}
        metadata = existing.get(INSTANCE)
        source_owner = metadata.get("source") if metadata else source
        if source == LOGO:
            stock = state["originals"][source]
            original = {field: stock.get(field, default) for field, default in IMAGE_CREATION.items()}
            if existing.get(IMAGE_FIT, stock[IMAGE_FIT]) == IMAGE_TILE:
                for coordinate in SPRITE_UVS:
                    original[coordinate] -= SPRITE_UV_BIAS
            if "surface.borderWidth" not in existing:
                original["surface.borderWidth"] = 1
            original[IMAGE_SOURCE] = stock[image_source_field(source)]
            metadata = dict(preset="image", name="Vice City Logo", creation=original)
            existing[IMAGE_SOURCE] = existing.get(image_source_field(source), original[IMAGE_SOURCE])
        if source in CAPTION_KEYS:
            stock = state["originals"][source]
            preset = "text" if source == HEADING else "menu-text-button"
            defaults = creation_defaults(dict(preset=preset, creation=PRESETS[preset]["defaults"]))
            original = {field: stock.get(field, value) for field, value in defaults.items()}
            if source == HEADING:
                original.update({field: stock[field] for field in HEADING_OFFSETS | {HEADING_SHADOW_COLOUR}})
            _, x, y = geometry(source, effective_geometry_overrides(state), state["originals"], layout_frames(state))
            existing.update({X: x, Y: y, PLACEMENT: EXPLICIT})
            language = active_caption_language(state, inventory)
            active = next(item for item in inventory["languages"] if item["normalizedId"] == language)
            name = "Main Menu Heading" if source == HEADING else active["strings"].get(CAPTION_KEYS[source], CAPTION_KEYS[source])
            metadata = dict(preset=preset, name=name, creation=original)
            if source in ROW_IDS:
                original[CAPTION_OVERFLOW] = row_overflow_baseline(source, state)
                if ACTION not in existing:
                    existing.update(SOURCE_BINDINGS[source])
                elif existing[ACTION] is None:
                    # An independent copy of an unbound source row starts unassigned.
                    existing.pop(ACTION)
            if TEXT_CAPTION not in existing:
                existing[TEXT_CAPTION] = copy_source_caption(state, inventory, language, {**stock, **existing})
        if not metadata or lock_owner(source, state.get("editor", {})):
            raise ValueError("Select an unlocked authored element to duplicate.")
        hierarchy = hierarchy or hierarchy_projection(state, owner_screen(source))
        parent, preset = hierarchy["parents"][source], metadata["preset"]
        if source not in hierarchy["available"]:
            raise ValueError("Unlock the Container and its owned elements before duplicating.")
        creation = {field: existing.get(field, value) for field, value in creation_defaults(metadata).items()}
        creation.update({field: existing[field] for field in LAYOUT_CONSTRAINTS if field in existing})
        if RUNTIME_CONDITION in existing:
            creation[RUNTIME_CONDITION] = existing[RUNTIME_CONDITION]
        if can_assign_menu_navigation(preset, source):
            creation.update({field: existing[field] for field in (RUNTIME_ENABLED, FOCUSABLE, *FOCUS_DIRECTIONS) if field in existing})
            creation.update({field: existing[field] for field in VISUAL_STATE_FIELDS.get(visual_state_kind(source, preset), ()) if field in existing})
        if menu_button(preset):
            creation.update({field: existing[field] for field in (*IMAGE_CROP_FIELDS, MASK_FIELD) if field in existing})
            creation.update({field: existing[field] for field in BUTTON_STATE_BASE.keys() | BUTTON_DERIVED if field in existing})
        if FONT_FACE in existing:
            creation[FONT_FACE] = existing[FONT_FACE]
        creation.update({field: value for field, value in existing.items() if field in STATE_FONT_FIELDS})
        # Move the copy and its horizontal wrap edges together.
        source_x = creation[X]
        for axis in (X, Y) if root_copy else ():
            if creation[axis] <= PRESET_NUMBERS[preset][axis]["max"] - 16:
                creation[axis] += 16
        if preset not in ("image", *CONTAINERS):
            for edge in (CAPTION_WRAP_BOUNDS[0], CAPTION_WRAP_BOUNDS[2]):
                limit = CAPTION_PRESET_NUMBERS[edge]["max"]
                creation[edge] = min(limit, creation[edge] + (creation[X] - source_x))
        if IMAGE_SIZE_LIMITS.keys() <= creation.keys():
            explicit_limits = [field for field, spec in IMAGE_SIZE_LIMITS.items()
                               if creation[field] == spec["original"] and
                               (field in existing or field in metadata.get("explicitSizeLimits", ()))]
        if preset == "image":
            _, crop = crop_baseline(source, existing, creation_defaults(metadata))
            creation.update({field: existing.get(field, crop[field]) for field in IMAGE_CROP_FIELDS})
        name = state.get("editor", {}).get(source, {}).get("core.name", metadata["name"])
        caption = deepcopy(existing.get(TEXT_CAPTION))
        modes = deepcopy(existing.get(TEXT_LANGUAGE_MODES, {}))
        binding = {field: existing[field] for field in BEHAVIOR_FIELDS if field in existing}
    screen = owner_screen(parent)
    siblings = (hierarchy or hierarchy_projection(state, screen))["children"][parent]
    if copies is None:
        element = screen + "/instance/" + uuid4().hex
    else:
        element = copies[source]
        parent = copies.get(parent, parent)
        for field in FOCUS_DIRECTIONS:
            if isinstance(creation.get(field), str):
                creation[field] = copies.get(creation[field], creation[field])
    metadata = dict(parent=parent, preset=preset, name=name, creation=creation, caption=deepcopy(caption), modes=modes)
    if explicit_limits:
        metadata["explicitSizeLimits"] = explicit_limits
    anchor = CURSOR_OWNER if preset == "image" else LOGO
    metadata["order"] = siblings.index(anchor) if anchor in siblings else len(siblings)
    if source_owner is not None:
        metadata["source"] = source_owner
    if copies is not None:
        metadata["order"] = siblings.index(source) + int(root_copy)
    if binding:
        metadata["binding"] = binding
    values = {INSTANCE: metadata, **binding}
    if request["command"] == "duplicate":
        values.update({field: existing[field] for field in CONSTRAINT_BASIS_FIELDS if field in existing})
        for field, (reference, _, _) in CONSTRAINT_BASIS.items():
            if reference in values:
                values[field] = creation[field]
    if caption is not None:
        new_key = caption_key(state, element, occupied)
        # A fresh preset binds its own translations. A duplicated caption can
        # also refer to a separately chosen stock key or another Studio caption.
        if request["command"] == "insert" or creation[TEXT_KEY] == caption.get("key"):
            creation[TEXT_KEY] = new_key
        caption["key"] = new_key
        metadata["caption"] = deepcopy(caption)
        values[TEXT_CAPTION] = caption
    if request["command"] == "insert" and (design := request.get("sharedDesign")) is not None:
        if (not isinstance(design, str) or
                state.get("sharedDesigns", {}).get(design, {}).get("kind") != shared_kind(element, preset)):
            raise ValueError("Choose a compatible Shared Design.")
        values[SHARED_LINK] = design
        definition = state["sharedDesigns"][design]
        if definition["kind"] in ("caption","button-caption") and definition["fields"].get(SIZING) == FIXED:
            values = freeze_shared_caption_size(request,state,element,values)
        values = reserve_caption_key(state,element,values,definition,occupied)
        if request.get("sharedInsertion") == "copy":
            # Validate the same effective treatment as a linked insertion before recording it as creation defaults.
            validate_shared_links({**state,"overrides":{**state["overrides"],element:values}})
            inherited = inherited_fields(state["sharedDesigns"], values, element)
            if preset == "image":
                _, crop = crop_baseline(element, inherited, creation)
                creation.update(crop)
            creation.update(deepcopy(inherited))
            explicit = [key for key,spec in IMAGE_SIZE_LIMITS.items()
                        if key in inherited and inherited[key] == spec["original"]]
            if explicit:
                metadata["explicitSizeLimits"] = explicit
            content = resolved_caption_content(state,element,values)
            values = {INSTANCE:metadata}
            if TEXT_CAPTION in content:
                caption = deepcopy(content[TEXT_CAPTION])
                language = caption["original"]["language"]
                variant = caption["translations"][language]
                caption["original"] = dict(language=language,field=variant["field"],value=variant["values"][variant["field"]])
                metadata["caption"] = deepcopy(caption)
                values[TEXT_CAPTION] = caption
    if modes:
        values[TEXT_LANGUAGE_MODES] = modes
    if request["command"] == "insert" and "position" in request:
        position = request["position"]
        if request.get("expectedRevision") != state["revision"]:
            raise ValueError("The destination changed. Start the placement again.")
        if not isinstance(position, dict) or position.keys() != {"x", "y"}:
            raise ValueError("Choose a valid canvas position.")
        inherited = inherited_fields(state.get("sharedDesigns", {}), values, element)
        pinned = set(values.get(SHARED_BASELINE, ()))
        placement = {field: authored_number(element, field, position[axis], preset)
                     for axis, field in (("x", X), ("y", Y))}
        if container_layout(state, parent).get(FLOW, FREE) != FREE:
            # A canvas drop places the child at the chosen parent-local point.
            # Click/keyboard insertion still participates in the parent's flow.
            placement[ABSOLUTE] = 1
        creation.update(placement)
        for field, value in placement.items():
            if field in inherited and inherited[field] != value:
                pinned.add(field)
        if pinned:
            values[SHARED_BASELINE] = sorted(pinned)
    return element, values


def selected_subtrees(view, ids, operation):
    if (not isinstance(ids, list) or not ids or any(not isinstance(key, str) or key not in view["duplicable"]
            for key in ids) or len(set(ids)) != len(ids)):
        raise ValueError(f"Select unlocked elements whose complete subtrees can be {operation}.")
    selected, roots, members = set(ids), [], set()
    for key in view["preorder"]:
        if view["parents"][key] in members:
            members.add(key)
        elif key in selected:
            roots.append(key)
            members.add(key)
    return roots, [key for key in view["preorder"] if key in members]


def duplicate_subtree(request, state, inventory, occupied):
    screen = selection_screen(request)
    view = hierarchy_projection(state, screen)
    if "elements" in request and (request.get("expectedRevision") != state["revision"] or "element" in request):
        raise ValueError("The selected elements changed. Select them again before duplicating.")
    roots, members = selected_subtrees(view, request.get("elements", [request.get("element")]), "duplicated")
    copies = {key: screen + "/instance/" + uuid4().hex for key in members}
    created = {}
    for key in copies:
        new, values = create_instance({**request, "element": key}, state, inventory, occupied,
                                      hierarchy=view, copies=copies, root_copy=key in roots)
        created[new] = values
        if TEXT_CAPTION in values:
            occupied.add(values[TEXT_CAPTION]["key"])
    original = state.get("hierarchy", {}).get(screen, {})
    children = {key: order.copy() for key, order in view["children"].items()}
    for source in roots:
        siblings = children[view["parents"][source]]
        rank = siblings.index(source) + 1
        siblings.insert(rank, copies[source])
        created[copies[source]][INSTANCE]["order"] = rank
    for key in copies:
        if key in view["children"]:
            children[copies[key]] = [copies[child] for child in view["children"][key]]
    frames = {**view["frames"], **{copies[key]: view["frames"][key] for key in copies if key in view["frames"]}}
    after = keep_removed({VISUAL_ORDER: children.pop(screen)}, view["removed"])
    if children:
        after["children"] = children
    if frames:
        after["frames"] = frames
    root = copies[roots[0]]
    primary = created.pop(root)
    copied_editor = {}
    for old, new in copies.items():
        settings = {key: value for key, value in state.get("editor", {}).get(old, {}).items()
                    if key in (ASPECT_LOCK, EDITOR_VISIBLE)}
        if settings:
            copied_editor[new] = settings
    tree = dict(children=created, editor=copied_editor, hierarchy=dict(before=original, after=after))
    if len(roots)>1:
        tree["roots"]=[copies[key] for key in roots]
    return root, primary, tree


def copy_elements(request,state,inventory,occupied):
    view = hierarchy_projection(state, selection_screen(request))
    roots, members = selected_subtrees(view, request.get("elements"), "copied")
    copied = {key:key for key in members}
    nodes = {}
    for key in copied:
        _, values = create_instance(dict(command="duplicate",element=key),state,inventory,occupied,
                                    hierarchy=view,copies=copied,root_copy=False)
        nodes[key] = values
        if TEXT_CAPTION in values:
            occupied.add(values[TEXT_CAPTION]["key"])
    return dict(version=1,base=state["base"],roots=roots,nodes=nodes,
                children={key:view["children"][key] for key in copied if key in view["children"]},
                frames={key:view["frames"][key] for key in copied if key in view["frames"]},
                parentWorld={key:list(view["containerWorld"][view["parents"][key]]) for key in roots},
                editor={key:{field:value for field,value in state.get("editor",{}).get(key,{}).items()
                             if field in (ASPECT_LOCK,EDITOR_VISIBLE)} for key in copied})


def validate_element_clipboard(clip,base):
    slots = {"version","base","roots","nodes","children","frames","parentWorld","editor"}
    if (not isinstance(clip,dict) or clip.keys()!=slots or type(clip["version"]) is not int or
            clip["version"]!=1 or clip["base"]!=base or not isinstance(clip["roots"],list) or
            not all(isinstance(clip[key],dict) for key in ("nodes","children","frames","parentWorld","editor"))):
        raise ValueError("Copy compatible elements from this connected installation.")
    nodes, roots, children = clip["nodes"], clip["roots"], clip["children"]
    if (not roots or any(not isinstance(key,str) or key not in nodes for key in roots) or
            len(set(roots))!=len(roots) or not children.keys()<=nodes.keys() or
            clip["parentWorld"].keys()!=set(roots) or not clip["frames"].keys()<=nodes.keys() or
            not clip["editor"].keys()<=nodes.keys()):
        raise ValueError("The copied selection has an invalid hierarchy.")
    seen=set()
    pending=list(roots)
    while pending:
        key=pending.pop()
        if key in seen:
            raise ValueError("The copied selection contains a repeated element.")
        seen.add(key)
        node=nodes[key]
        instance=node.get(INSTANCE) if isinstance(node,dict) else None
        if not isinstance(instance,dict) or not isinstance(instance.get("creation"),dict) or instance.get("preset") not in PRESETS:
            raise ValueError("The copied selection contains an unsupported element.")
        order=children.get(key,[])
        if (not isinstance(order,list) or order and instance["preset"] not in CONTAINERS or
                any(not isinstance(child,str) or child not in nodes or not isinstance(nodes[child],dict) or
                    not isinstance(nodes[child].get(INSTANCE),dict) or nodes[child][INSTANCE].get("parent")!=key for child in order)):
            raise ValueError("The copied selection is missing an owned child.")
        pending.extend(order)
    if seen!=nodes.keys():
        raise ValueError("The copied selection contains an unreachable child.")
    for matrix in (*clip["frames"].values(),*clip["parentWorld"].values()):
        if not isinstance(matrix,(list,tuple)) or len(matrix)!=6 or any(type(v) not in (float,int) or not math.isfinite(v) for v in matrix):
            raise ValueError("The copied selection contains an invalid transform.")
        visual.inverse(matrix)


def validate_outro_reference(owner, value):
    if owner != OUTRO_ART or not isinstance(value, str) or not (SPLASH_REFERENCE.fullmatch(value) or value in images()):
        raise ValueError("Choose a compatible stage image.")


def verify_outro_artwork(root, value, request):
    validate_outro_reference(OUTRO_ART, value)
    member = SPLASH_REFERENCE.fullmatch(value)
    if not member:
        validate_subtree_resources(root, [{IMAGE_SOURCE: value}], request.get("imageDictionary"))
        return
    filename = "txd/" + member[1] + ".txd"
    record = next((entry for entry in request.get("stageSources", [])
                   if isinstance(entry, dict) and isinstance(entry.get("path"), str)
                   and entry["path"].lower() == filename), None)
    if not record:
        raise ValueError("The stage artwork is unavailable. Reconnect to refresh it.")
    path = root / record["path"]
    if path.resolve() != path or linked(path.parent.lstat()) or linked(path.lstat()):
        raise ValueError("The stage artwork path changed. Reconnect to refresh it.")
    with path.open("rb") as handle:
        data = handle.read(16 * 1024 * 1024 + 1)
    if len(data) > 16 * 1024 * 1024 or hashlib.sha256(data).hexdigest() != record.get("sha256"):
        raise ValueError("The stage artwork changed. Reconnect to refresh it.")
    if not any(item["name"].lower() == member[1] and item["rasterFormat"] in (0x2500, 0x2600)
               and item["depth"] == 8 and item["compression"] == 0 and item["mips"] > 0
               and 0 < item["width"] <= 4096 and 0 < item["height"] <= 4096 for item in textures(data)):
        raise ValueError("The stage artwork has no compatible native texture.")


def validate_skin_reference(owner, field, value):
    if field not in SKIN_RESOURCES.get(owner,{}) or not isinstance(value,str):
        raise ValueError("Choose a compatible player preview resource.")
    if field == "sp.skin.model":
        if not value.startswith(MODEL_PREFIX) or not MODEL_NAME.fullmatch(value[len(MODEL_PREFIX):]):
            raise ValueError("Choose a compatible model from the connected player archive.")
    elif value not in SKIN_SPRITES and value not in images():
        raise ValueError("Choose an image available to the skin browser.")


def verify_skin_reference(root, field, value, request):
    if field == "sp.skin.model":
        read_models(root,value)
    elif value in SKIN_SPRITES:
        path = skin_file(root,"models/fronten2.txd")
        if path.stat().st_size > 16*1024*1024:
            raise ValueError("Unsupported skin button dictionary.")
        name = value.split("/")[1].lower()
        if not any(item["name"].lower()==name and item["mask"].lower()=="buttona" and item["hasAlpha"]
                   and item["compression"]==1 and item["width"]==item["height"]==64 for item in textures(path.read_bytes())):
            raise ValueError("The connected skin button artwork is missing or incompatible.")
    else:
        validate_subtree_resources(root,[{IMAGE_SOURCE:value}],request.get("imageDictionary"))


def validate_subtree_resources(root, records, dictionary, *, check_stock=True):
    references = set()
    for record in records:
        for fields in (record.get(INSTANCE, {}).get("creation", {}), record):
            references.update(value for field, value in fields.items() if isinstance(value, str)
                              and field in RESOURCE_FIELDS)
    if check_stock and references & (IMAGES.keys() | MASKS.keys()):
        verify_dictionary(root, dictionary, references)
    assets = imported_catalogue.get()
    for reference in references:
        if reference not in assets:
            if reference not in IMAGES and reference not in MASKS:
                raise ValueError("An element image is unavailable in this installation.")
            continue
        asset = assets[reference]
        for name, suffix, length in (("source", ".png", asset["size"]),
                                     ("raster", ".rgba", asset["width"] * asset["height"] * 4)):
            digest = asset[name]
            path = windows_io_path(root / ".vice-city-studio" / "assets" / (digest + suffix))
            if (not path.is_file() or path.resolve() != path or path.stat().st_nlink != 1 or path.stat().st_size != length
                    or hashlib.sha256(path.read_bytes()).hexdigest() != digest):
                raise ValueError("Repair the missing or changed image with Replace Image before restoring these elements.")


def paste_elements(request,state,occupied):
    parent = request.get("parent")
    screen = owner_screen(parent)
    view = hierarchy_projection(state, screen)
    if not isinstance(parent,str) or parent not in view["children"]:
        raise ValueError("Choose a compatible Screen or Container for Paste.")
    if lock_owner(parent,state.get("editor",{}),view["parents"]):
        raise ValueError("Unlock the destination before pasting.")
    clip=request.get("clipboard")
    validate_element_clipboard(clip,state["base"])
    nodes,roots=clip["nodes"],clip["roots"]
    copied={key:screen+"/instance/"+uuid4().hex for key in nodes}
    ordered={key:order.copy() for key,order in view["children"].items()}
    # New visual children follow the destination's authored content. Keep the
    # frontend cursor last when the destination is the source Screen.
    at=ordered[parent].index(CURSOR_OWNER) if parent==MAIN else len(ordered[parent])
    ordered[parent][at:at]=[copied[key] for key in roots]
    frames=dict(view["frames"])
    records={}
    editor={}
    for key,node in nodes.items():
        values=deepcopy(node)
        metadata=values[INSTANCE]
        target=parent if key in roots else copied.get(metadata["parent"])
        if not target:
            raise ValueError("The copied selection is missing a parent.")
        metadata["parent"]=target
        metadata["order"]=at+roots.index(key) if key in roots else clip["children"][node[INSTANCE]["parent"]].index(key)
        descriptor=PRESETS[metadata["preset"]]
        type_parent="Screen" if target==screen else "ContainerElement"
        if descriptor["policy"]!="public" or type_parent not in descriptor["parents"]:
            raise ValueError("The destination cannot contain this copied element.")
        creation=metadata["creation"]
        if key in clip["children"]:
            ordered[copied[key]]=[copied[child] for child in clip["children"][key]]
        matrix=clip["frames"].get(key,visual.IDENTITY)
        if key in roots:
            change=visual.multiply(visual.inverse(view["containerWorld"][parent]),clip["parentWorld"][key])
            creation[X],creation[Y]=visual.transform_point(change,creation[X],creation[Y])
            matrix=visual.multiply(change,matrix)
        if any(abs(a-b)>1e-12 for a,b in zip(matrix,visual.IDENTITY)):
            frames[copied[key]]=list(matrix)
        for field in FOCUS_DIRECTIONS:
            if isinstance(creation.get(field),str):
                reference=creation[field]
                if reference not in copied and reference not in view["parents"]:
                    raise ValueError("A copied focus target was removed. Update navigation and copy again.")
                creation[field]=copied.get(reference,reference)
        if TEXT_CAPTION in values:
            fresh=caption_key(state,copied[key],occupied)
            occupied.add(fresh)
            if creation[TEXT_KEY] == values[TEXT_CAPTION]["key"]:
                creation[TEXT_KEY] = fresh
            values[TEXT_CAPTION]["key"]=fresh
            metadata["caption"]["key"]=fresh
        records[copied[key]]=values
        if clip["editor"].get(key):
            editor[copied[key]]=clip["editor"][key]
    source_order=keep_removed({VISUAL_ORDER:ordered.pop(screen)},view["removed"])
    if ordered:source_order["children"]=ordered
    if frames:source_order["frames"]=frames
    first=copied[roots[0]]
    primary=records.pop(first)
    return first,primary,dict(roots=[copied[key] for key in roots],children=records,editor=editor,
                               hierarchy=dict(before=state.get("hierarchy",{}).get(screen,{}),after=source_order))


def surviving_fields(values, removed, parent):
    result = {field: value for field, value in values.items()
              if field not in FOCUS_DIRECTIONS or value not in removed}
    instance = result.get(INSTANCE)
    if instance:
        creation = instance["creation"]
        cleaned = {field: value for field, value in creation.items()
                   if field not in FOCUS_DIRECTIONS or value not in removed}
        current = parent if instance["parent"] in removed else instance["parent"]
        if cleaned != creation or current != instance["parent"]:
            result[INSTANCE] = {**instance, "creation": cleaned, "parent": current}
    return result


def delete_elements(state, request):
    screen = selection_screen(request)
    view = hierarchy_projection(state, screen)
    ids = request.get("elements")
    if (request.get("expectedRevision") != state["revision"] or not isinstance(ids, list) or not ids
            or any(not isinstance(key, str) or key not in view["duplicable"] for key in ids)
            or len(ids) != len(set(ids))):
        raise ValueError("Choose unlocked independent elements and complete eligible subtrees before deleting.")
    if any(key not in view["deletable"] for key in ids):
        raise ValueError("Choose another default focus before deleting this selection.")
    removed = set(ids)
    for key in view["preorder"]:
        if view["parents"][key] in removed:
            removed.add(key)
    children = {parent: [key for key in order if key not in removed]
                for parent, order in view["children"].items() if parent not in removed}
    after = keep_removed({VISUAL_ORDER: children.pop(screen)}, set(view["removed"]) | (removed & REMOVABLE_SOURCE))
    if children:
        after["children"] = children
    frames = {key: frame for key, frame in view["frames"].items() if key not in removed}
    if frames:
        after["frames"] = frames
    tree = {"removed": [key for key in view["preorder"] if key in removed], "runtime": {}, "editor": {}}
    for key, before in state["overrides"].items():
        following = {} if key in removed else surviving_fields(before, removed, view["parents"].get(key))
        if following != before:
            if key not in removed and lock_owner(key, state.get("editor", {}), view["parents"]):
                raise ValueError("Unlock the dependent element before changing its focus or creation parent.")
            tree["runtime"][key] = {"before": before, "after": following}
    for key, before in state.get("editor", {}).items():
        if key in removed and before:
            tree["editor"][key] = {"before": before, "after": {}}
    return state.get("hierarchy", {}).get(screen, {}), after, tree


def deletion_changes(event, tree):
    if (event.get("scope") != "hierarchy" or event["element"] not in DOCUMENT_SCREENS or not isinstance(tree, dict)
            or tree.keys() != {"removed", "runtime", "editor"} or not isinstance(tree["removed"], list)
            or not tree["removed"] or any(not isinstance(key, str) or
                owner_screen(key) != event["element"] or key not in REMOVABLE_SOURCE and not authored_instance(key) for key in tree["removed"])):
        raise ValueError("Invalid element deletion history.")
    gone = set(tree["removed"])
    after = event["after"]
    parents = {child: owner for owner, children in {event["element"]: after.get(VISUAL_ORDER, []),
               **after.get("children", {})}.items() for child in children}
    if (len(gone) != len(tree["removed"]) or not set(event.get("owners", [])) <= gone or gone.intersection(parents)
            or set(after.get("removed", [])) != set(event["before"].get("removed", [])) | (gone & REMOVABLE_SOURCE)):
        raise ValueError("Invalid removed subtree or source history.")
    for store in ("runtime", "editor"):
        changes = tree[store]
        if not isinstance(changes, dict) or store == "runtime" and not all(key in changes for key in gone if authored_instance(key)):
            raise ValueError("Invalid deleted element records.")
        for key, pair in changes.items():
            if (not isinstance(pair, dict) or pair.keys() != {"before", "after"} or not isinstance(pair["before"],dict)
                    or not pair["before"] or not isinstance(pair["after"],dict)):
                raise ValueError("Invalid element deletion change.")
            before, following = pair["before"], pair["after"]
            if key in gone:
                valid = not following
            else:
                valid = (store == "runtime" and key in parents and before != following
                         and surviving_fields(before, gone, parents[key]) == following)
            if not valid:
                raise ValueError("Deletion changed unrelated element fields.")
            yield store, key, before, following


def subtree_changes(event):
    """Additional stores committed and replayed with one subtree operation."""
    tree = event.get("subtree")
    if tree is None:
        if event.get("command") == "delete":
            raise ValueError("Missing deletion history for the selected subtree.")
        return
    if event.get("command") == "delete":
        yield from deletion_changes(event, tree)
        return
    several = event.get("command") == "paste" or isinstance(tree, dict) and "roots" in tree
    if (event.get("command") not in ("duplicate","paste") or event.get("scope") != "runtime" or event["before"] != {}
            or not isinstance(tree, dict) or tree.keys() != ({"children","editor","hierarchy","roots"} if several else {"children","editor","hierarchy"})
            or not isinstance(tree["children"], dict) or not isinstance(tree["editor"], dict) or not isinstance(tree["hierarchy"], dict)
            or tree["hierarchy"].keys() != {"before", "after"}):
        raise ValueError("Invalid composite duplication history.")
    root = event["element"]
    descendants = tree["children"]
    roots = tree["roots"] if several else [root]
    if (not isinstance(roots,list) or not roots or roots[0]!=root or
            any(not authored_instance(key) or key!=root and key not in descendants for key in roots) or len(set(roots))!=len(roots)):
        raise ValueError("Invalid pasted root selection.")
    visited = set(roots)
    for key, values in descendants.items():
        if (not authored_instance(key) or owner_screen(key) != owner_screen(root) or key == root or not isinstance(values, dict)
                or not isinstance(values.get(INSTANCE), dict)):
            raise ValueError("Invalid duplicated descendant.")
        trail = set()
        parent = key
        while parent not in visited:
            if parent in trail or parent not in descendants:
                raise ValueError("Invalid duplicated Container ancestry.")
            trail.add(parent)
            parent = descendants[parent].get(INSTANCE, {}).get("parent")
        visited.update(trail)
        yield "runtime", key, {}, values
    for key, settings in tree["editor"].items():
        if key not in visited or not isinstance(settings, dict) or not settings.keys() <= {ASPECT_LOCK, EDITOR_VISIBLE}:
            raise ValueError("Invalid editor settings for the duplicated elements.")
        yield "editor", key, {}, settings
    pair = tree["hierarchy"]
    yield "hierarchy", owner_screen(root), pair["before"], pair["after"]


def validate_resource_caption(value, language, english, dictionaries, state):
    validate_caption_field(TEXT_KEY, value)
    for caption in authored_captions(state):
        if value == caption["key"]:
            variant = caption["translations"].get(language) or caption["translations"].get(DEFAULT_LANGUAGE)
            field = variant["field"] if variant else caption["original"]["field"]
            wording = variant["values"][field] if variant else caption["original"]["value"]
            validate_caption_field(field, wording)
            return
    inventory, _ = dictionaries()
    active = next((entry["strings"] for entry in inventory["languages"] if entry["normalizedId"] == language), {})
    # Connect exposes the compiled reVC English extensions alongside the
    # installed English dictionary. Installed values take precedence in both.
    for strings in (active, {**ENGLISH_EXTENSIONS, **english}):
        if value not in strings:
            continue
        try:
            validate_caption_text(strings[value], formatted=True)
        except ValueError:
            continue
        break
    else:
        raise ValueError("Choose a key from the connected game text resources.")


def validate_definition_content(content):
    if not isinstance(content,dict) or set(content) != {TEXT_CAPTION}:
        raise ValueError("Unsupported Shared Design caption wording.")
    validate_authored_caption(content[TEXT_CAPTION])


def edit_definition_content(request,state,design,definition,dictionaries):
    language = active_caption_language(state,dictionaries()[0],request)
    content = deepcopy(definition.get("content",{}))
    baseline = definition.get("baselineContent",{})
    field = request["field"]
    if request["command"] == "shared-set":
        change = {**request,"command":"set","element":design}
        validate_caption_field(field,request.get("value"))
        content = translation_edit(change,state,content,*dictionaries())
    else:
        existing = content.get(TEXT_CAPTION)
        initial = baseline.get(TEXT_CAPTION,{}).get("translations",{}).get(language,{}).get("values",{})
        if existing:
            variants = existing["translations"]
            variant = variants.get(language,{"field":field,"values":{}})
            variant["values"].pop(field,None)
            if field in initial:
                variant["values"][field] = initial[field]
            if variant["values"]:
                if variant["field"] not in variant["values"]:
                    variant["field"] = next(iter(variant["values"]))
                variants[language] = variant
            else:
                variants.pop(language,None)
            if not variants:
                content.pop(TEXT_CAPTION,None)
        elif field in initial:
            saved = baseline[TEXT_CAPTION]
            content[TEXT_CAPTION] = {**saved,"translations":{language:{"field":field,"values":{field:initial[field]}}}}
    return content


def verify_content_edit(before,after,language,field):
    def entries(content):
        result = {}
        for locale,variant in content.get(TEXT_CAPTION,{}).get("translations",{}).items():
            result.update({(locale,key):value for key,value in variant["values"].items()})
        result.pop((language,field),None)
        return result
    if entries(before) != entries(after):
        raise ValueError("The shared caption edit changed another language or property.")
    if TEXT_CAPTION in before and TEXT_CAPTION in after:
        for key in ("key","original"):
            if before[TEXT_CAPTION][key] != after[TEXT_CAPTION][key]:
                raise ValueError("The shared caption identity or original wording changed.")


def reset_caption_mode(before, original, language):
    values = dict(before)
    created = before.get(INSTANCE, {}).get("modes", {})
    baseline = created.get(language, original[TEXT_MODE])
    if language == DEFAULT_LANGUAGE:
        store_field(values, original, TEXT_MODE, baseline)
    else:
        modes = dict(before.get(TEXT_LANGUAGE_MODES, {}))
        if language in created or before.get(TEXT_MODE, original[TEXT_MODE]) != baseline:
            modes[language] = baseline
        else:
            modes.pop(language, None)
        if modes:
            values[TEXT_LANGUAGE_MODES] = modes
        else:
            values.pop(TEXT_LANGUAGE_MODES, None)
    return values


def baseline_wording(local, original, language, field):
    seed = (local.get(INSTANCE, {}).get("caption") or {}).get("translations", {})
    return seed.get(language, {}).get("values", {}).get(field, original.get(field, ""))


def caption_wording_resets(state, owner, local, original, language, mode):
    field = CAPTION_CONTENT[mode]
    restored = reset_translation(local, language, field)
    linked = SHARED_LINK in local
    if linked:
        mark_local_wording(restored, language, field, False)
    projected = resolved_caption_content(state, owner, restored)
    values = {**original, **restored, **projected}
    wording = active_caption_wording(values, mode, language, projected.get(TEXT_CAPTION, {}))
    if linked:
        return {"baseline": {"value":baseline_wording(local, original, language, field)}, "shared":wording}
    return {"baseline":wording}


def linked_caption_content(definition, owner, local):
    # Existing style-only links on source screens have no publication key.
    # A deliberate application or a new shared wording edit reserves one.
    if owner in STYLE_ONLY_CAPTIONS or owner in STANDARD_WORDING_KEYS and SHARED_CAPTION_KEY not in local:
        return {}
    return definition.get("content", {})


def resolved_caption_content(state,owner,local):
    own = {field:local[field] for field in (TEXT_MODE,TEXT_LANGUAGE_MODES,TEXT_CAPTION) if field in local}
    shared = linked_caption_content(state.get("sharedDesigns",{}).get(local.get(SHARED_LINK),{}),owner,local)
    if not shared:
        return own
    effective = dict(own)
    modes = own.get(TEXT_LANGUAGE_MODES, {})
    shared_caption,local_caption = shared.get(TEXT_CAPTION),own.get(TEXT_CAPTION)
    if not shared_caption and not local_caption:
        return effective
    baseline = local.get(INSTANCE,{}).get("caption") or {}
    variants = deepcopy((shared_caption or local_caption)["translations"])
    for language,variant in (local_caption or {}).get("translations",{}).items():
        creation_words = baseline.get("translations",{}).get(language,{}).get("values",{})
        values = variants.setdefault(language,{"field":variant["field"],"values":{}})["values"]
        for field,value in variant["values"].items():
            if field in local.get(LOCAL_WORDING,{}).get(language,()) or creation_words.get(field) != value or field not in values:
                values[field] = value
    for language,variant in variants.items():
        # The dictionary keeps its saved wording channel until this use selects a mode.
        # An implicit source or creation mode still determines how Design interprets the caption.
        mode = modes.get(language,effective.get(TEXT_MODE))
        selected = CAPTION_CONTENT.get(mode)
        if selected in variant["values"]:
            variant["field"] = selected
        elif variant["field"] not in variant["values"]:
            variant["field"] = next(iter(variant["values"]))
    key = local_caption["key"] if local_caption else local[SHARED_CAPTION_KEY]
    effective[TEXT_CAPTION] = dict(key=key,original=(local_caption or shared_caption)["original"],translations=variants)
    return effective


def caption_origins(state,owner,local,language):
    local_fields = set(RESOURCE_CAPTION_FIELDS & local.keys())
    definition = state.get("sharedDesigns",{}).get(local.get(SHARED_LINK),{})
    content = linked_caption_content(definition,owner,local)
    inherited = {k:v for k,v in definition.get("fields",{}).items() if k in RESOURCE_CAPTION_FIELDS}
    if owner in STYLE_ONLY_CAPTIONS:
        return [],{}
    if language in local.get(TEXT_LANGUAGE_MODES,{}) or language == DEFAULT_LANGUAGE and TEXT_MODE in local:
        local_fields.add(TEXT_MODE)
    baseline = (local.get(INSTANCE,{}).get("caption") or {}).get("translations",{}).get(language,{}).get("values",{})
    variant = local.get(TEXT_CAPTION,{}).get("translations",{}).get(language,{}).get("values",{})
    local_fields.update(k for k,v in variant.items() if baseline.get(k) != v)
    local_fields.update(local.get(LOCAL_WORDING,{}).get(language,()))
    inherited.update(content.get(TEXT_CAPTION,{}).get("translations",{}).get(language,{}).get("values",{}))
    return sorted(local_fields),{k:v for k,v in inherited.items() if k not in local_fields and k not in local.get(SHARED_BASELINE,())}


def caption_edit(request, before, original, english, state, dictionaries):
    field = request["field"]
    language = state.get("project", {}).get(GAME, {}).get(LANGUAGE, DEFAULT_LANGUAGE).casefold()
    if field == TEXT_MODE:
        language = active_caption_language(state, dictionaries()[0], request)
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
    if field == TEXT_KEY and request["command"] == "set":
        validate_resource_caption(value, language, english, dictionaries, state)
    values = dict(before)
    if field in TRANSLATABLE_FIELDS:
        inventory, occupied = dictionaries()
        values = translation_edit(request, state, values, inventory, occupied)
        if language != DEFAULT_LANGUAGE and values != before and request["command"] == "set":
            values[TEXT_LANGUAGE_MODES] = {**modes, language: selected}
            # A first caption replaces the inherited stock interpretation. A
            # language's explicit choice and any existing wording keep their mode.
            if default == "gxt" and TEXT_MODE not in before and TEXT_CAPTION not in before:
                store_field(values, original, TEXT_MODE, selected)
        return values
    if field == TEXT_MODE and request["command"] == "reset":
        values = reset_caption_mode(before, original, language)
    elif field == TEXT_MODE and language != DEFAULT_LANGUAGE:
        values[TEXT_LANGUAGE_MODES] = {**modes, language: value}
    elif field == TEXT_MODE:
        values[TEXT_MODE] = value
    else:
        store_field(values, original, field, value)
    if field == TEXT_MODE and TEXT_CAPTION in values:
        content = CAPTION_CONTENT.get(value)
        variant = values[TEXT_CAPTION]["translations"].get(language)
        if variant and content in variant["values"] and content != variant["field"]:
            values[TEXT_CAPTION] = deepcopy(values[TEXT_CAPTION])
            values[TEXT_CAPTION]["translations"][language]["field"] = content
    return values


def layout_frames(state):
    return {key: frame for record in state.get("hierarchy", {}).values() for key, frame in record.get("frames", {}).items()}


def effective_geometry_overrides(state, overrides=None):
    local = state["overrides"] if overrides is None else overrides
    definitions = state.get("sharedDesigns", {})
    effective = dict(local)
    for owner, values in local.items():
        definition = definitions.get(values.get(SHARED_LINK), {})
        if definition.get("kind") in ("caption", "button-caption") and CAPTION_POSITION & definition["fields"].keys():
            effective[owner] = {**inherited_fields(definitions, values, owner), **values}
    return effective


def main_menu_automatic_point(index, overrides, originals, frames):
    layout = {**originals[MAIN], **overrides.get(MAIN, {})}
    if not index:
        return layout["menu.startX"], layout["menu.startY"]
    previous = ROW_IDS[index-1]
    values = overrides.get(previous, {})
    _, px, py = geometry(previous, overrides, originals, frames)
    basis = (frames or {}).get(previous)
    visible_x, visible_y = visual.transform_point(visual.inverse(basis) if basis else None, px, py)
    axes = values.get(ROW_FLOW_AUTO, 0)
    if axes:
        auto_x, auto_y = main_menu_automatic_point(index-1, overrides, originals, frames)
        if axes & 1:
            visible_x = auto_x
        if axes & 2:
            visible_y = auto_y
    return values.get(ROW_FLOW_X, visible_x), values.get(ROW_FLOW_Y, visible_y) + layout["menu.lineHeight"]


def geometry(element, overrides, originals, frames=None):
    original = originals[element]
    values = overrides.get(element, {})
    mode = values.get(PLACEMENT, original[PLACEMENT])
    x, y = values.get(X, original[X]), values.get(Y, original[Y])
    if mode == EXPLICIT:
        return mode, x, y
    if element in STANDARD_ROWS:
        row = STANDARD_ROWS[element]
        previous = geometry(row.previous, overrides, originals)[1:] if row.previous in STANDARD_ROWS else row.previous_point
        screen = overrides.get(element.split("/", 1)[0], {})
        spacing = screen.get("menu.lineHeight", row.spacing)
        auto_x, auto_y = ((previous[0], previous[1] + spacing) if previous else
                          (screen.get("menu.startX", row.origin[0]), screen.get("menu.startY", row.origin[1])))
        return mode, auto_x, auto_y
    frame = (frames or {}).get(element)
    if element == HEADING:
        return mode, *visual.transform_point(frame, original[X], original[Y])
    auto_x, auto_y = main_menu_automatic_point(ROW_IDS.index(element), overrides, originals, frames)
    return mode, *visual.transform_point(frame, auto_x, auto_y)


def preserve_main_menu_row_flow(element, state, originals, before, after):
    frames = layout_frames(state)
    overrides = effective_geometry_overrides(state)
    mode, x, y = geometry(element, overrides, originals, frames)
    next_overrides = effective_geometry_overrides(state, {**state["overrides"], element: after})
    next_mode, next_x, next_y = geometry(element, next_overrides, originals, frames)
    frame = frames.get(element)
    basis = visual.inverse(frame) if frame else None
    source = visual.transform_point(basis, x, y)
    destination = visual.transform_point(basis, next_x, next_y)
    axes = before.get(ROW_FLOW_AUTO, 0)
    automatic = mode == AUTOMATIC
    released = automatic and next_mode == EXPLICIT
    # Keep the predecessor's layout contribution when moving its visible pose.
    # An automatic contribution can still follow changes to the upstream row.
    for axis, key, bit, origin, end in zip((X, Y), (ROW_FLOW_X, ROW_FLOW_Y), (1, 2), source, destination):
        if key in before or axes & bit or (abs(origin-end) < 1e-8 and not released):
            continue
        if automatic:
            axes |= bit
        else:
            after[key] = origin
    if axes:
        after[ROW_FLOW_AUTO] = axes


def clear_main_menu_row_flow(values, field):
    if field in (X, PLACEMENT):
        values.pop(ROW_FLOW_X, None)
    if field in (Y, PLACEMENT):
        values.pop(ROW_FLOW_Y, None)
    axes = values.pop(ROW_FLOW_AUTO, 0) & {X: 2, Y: 1, PLACEMENT: 0}[field]
    if axes:
        values[ROW_FLOW_AUTO] = axes


def validate_screen_layout(overrides, originals, frames=None):
    for row in (*ROW_IDS, *STANDARD_ROWS):
        mode, x, y = geometry(row, overrides, originals, frames)
        basis = (frames or {}).get(row)
        if basis:
            _, y = visual.transform_point(visual.inverse(basis), x, y)
        if mode != EXPLICIT and y > FIELDS[MAIN]["menu.startY"]["max"]:
            raise ValueError("Keep automatic row Y within 65535 design pixels.")


class NumericAuthoringError(ValueError):
    """Preserve diagnostic numbers for formatting in the Studio presentation."""
    def __init__(self, *parts):
        self.parts = parts
        super().__init__("".join(str(part) for part in parts))


def validate_number(element, field, value, preset=None):
    spec = numeric_fields(element, preset).get(field)
    if not spec:
        raise ValueError("Unknown field for this element")
    validate_number_spec(spec, value)


def validate_number_spec(spec, value):
    if "uniform" in spec and type(value) is int and value == spec["uniform"]:
        return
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
    if field in CORNER_RADII and value == -1:
        raise ValueError("Reset this corner to inherit the uniform radius.")
    validate_number(element, field, value, preset)
    return round_authored_number(value)


def round_authored_number(value):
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
    field = image_source_field(element)
    changed_stock = values.get(field, original.get(field)) in imported_catalogue.get() and original.get(field) in IMAGES
    if source is not None and (source != original_source or changed_stock):
        crop.update({IMAGE_CROP_X: 0, IMAGE_CROP_Y: 0,
                     IMAGE_CROP_WIDTH: source["width"], IMAGE_CROP_HEIGHT: source["height"]})
    return source, crop


def validate_crop(source, values, baseline):
    x, y, width, height = (values.get(field, baseline[field]) for field in IMAGE_CROP_FIELDS)
    if x + width > source["width"]:
        raise ValueError("Crop X and Crop Width must fit within the source width.")
    if y + height > source["height"]:
        raise ValueError("Crop Y and Crop Height must fit within the source height.")


def validate_image_surface_edit(field, effective):
    if field == "surface.color" and not effective.get("surface.fill"):
        raise ValueError("Choose a visible fill before editing its colour.")
    if field in ("surface.borderColor", "surface.borderWidth", "surface.borderStyle", "surface.strokePosition") and not effective.get("surface.border"):
        raise ValueError("Show the border before editing its settings.")
    if field in RADIUS_FIELDS and not effective.get("surface.corner"):
        raise ValueError("Choose Rounded corners before editing Corner Radius.")
    if field == "surface.fill" and effective.get("surface.fill") == 2 and not effective.get(FRAME_TEXTURE):
        raise ValueError("Assign a Background Image before selecting Image fill.")


def validate_image_backing(background, fit, address):
    if background is None:
        raise ValueError("Assign a Background Image before selecting Image fill.")
    if not images()[background]["repeatable"]:
        if fit == IMAGE_TILE:
            raise ValueError("Tile requires a repeatable Background Image.")
        if address == ADDRESS_WRAP:
            raise ValueError("Wrap requires a repeatable Background Image.")


def validate_flow_edit(field, active):
    flow = active[FLOW]
    if field in ("layout.spacing", "layout.gap") and flow not in (ROW, COLUMN):
        raise ValueError("Choose Row or Column before editing stack spacing.")
    if field == "layout.gap" and active["layout.spacing"] != 0:
        raise ValueError("Choose Fixed spacing before editing Gap.")
    if field in (WRAP, WRAP_GAP) and flow not in (ROW, COLUMN):
        raise ValueError("Choose Row or Column before editing wrapping.")
    if field == WRAP_GAP and not active[WRAP]:
        raise ValueError("Enable Wrap before editing Wrap Gap.")
    if field in ("layout.gridColumns", "layout.gridTracks", "layout.rowGap", "layout.columnGap") and flow != GRID:
        raise ValueError("Choose Grid before editing grid tracks or gaps.")
    if field == "layout.childAlignment" and flow == FREE:
        raise ValueError("Choose an arranging flow before editing child alignment.")


def container_layout(state, owner):
    local = state["overrides"].get(owner, {})
    instance = local.get(INSTANCE)
    if not instance or instance["preset"] not in CONTAINERS:
        return {}
    return {**creation_defaults(instance), **inherited_fields(state.get("sharedDesigns", {}), local, owner), **local}


def layout_parent(state, owner):
    parent = hierarchy_projection(state, owner_screen(owner))["parents"].get(owner)
    return container_layout(state, parent)


def validate_flow_tree(state):
    # Free retains child positions. A Fill axis still needs an allocation.
    definitions = state.get("sharedDesigns", {})
    if not any(FILL_PARENT in (fields.get(policy) for policy in AXIS_POLICIES) for fields in (
            *state["overrides"].values(), *(item["fields"] for item in definitions.values()),
            *(local[INSTANCE]["creation"] for local in state["overrides"].values() if INSTANCE in local))):
        return set()
    conflicts = set()
    for view in document_hierarchies(state).values():
        conflicts.update(validate_flow_allocations(state, view))
    return conflicts


def validate_flow_allocations(state, view):
    layouts, definite = {}, {}
    for owner in view["preorder"]:
        child = container_layout(state, owner)
        if not child:
            continue
        parent_id = view["parents"][owner]
        parent = layouts.get(parent_id, {})
        absolute = parent.get(FLOW, FREE) != FREE and child.get(ABSOLUTE)
        layouts[owner] = child
        definite[owner] = {}
        for policy in AXIS_POLICIES:
            fills = child[policy] == FILL_PARENT and not absolute
            if fills and not definite.get(parent_id, {}).get(policy):
                raise ValueError("Fill Parent needs a definite size on this axis. Change the parent's Hug policy first.")
            definite[owner][policy] = child[policy] == FIXED or fills
    return wrapped_axis_conflicts(state, view, layouts)


def wrapped_axis_conflicts(state, view, layouts):
    if not any(layout[WRAP] for layout in layouts.values()):
        return set()
    axes = {ROW: (SIZE_POLICY[WIDTH], SIZE_POLICY[HEIGHT]),
            COLUMN: (SIZE_POLICY[HEIGHT], SIZE_POLICY[WIDTH])}
    overrides, originals = state["overrides"], state["originals"]
    definitions = state.get("sharedDesigns", {})

    def ignored(owner):
        if owner in layouts:
            return layouts[owner][ABSOLUTE] == 1
        local = overrides.get(owner, {})
        baseline = local[INSTANCE]["creation"] if INSTANCE in local else originals.get(owner, {})
        return local.get(ABSOLUTE, baseline.get(ABSOLUTE)) == 1

    origins, conflicts = {}, set()
    for owner, layout in layouts.items():
        parent = view["parents"][owner]
        participates = layouts.get(parent, {}).get(FLOW, FREE) == FREE or not layout[ABSOLUTE]
        local = overrides[owner]
        effective = {**inherited_fields(definitions, local, owner), **local}
        policies = {axis: effective.get(axis, effective.get(SIZING, layout[axis])) for axis in AXIS_POLICIES}
        # Hug feeds a child's extent back to the incoming line. Fill feeds
        # the cross extent of that same line into the child's allocation.
        carried = {flow: origin for flow, origin in origins.get(parent, {}).items()
                   if participates and policies[axes[flow][0]] == HUG and policies[axes[flow][1]] == FILL_PARENT}
        flow = layout[FLOW]
        if (layout[WRAP] and flow in axes and policies[axes[flow][0]] != HUG
                and sum(not ignored(child) for child in view["children"][owner]) > 1):
            opposite = COLUMN if flow == ROW else ROW
            if opposite in carried:
                conflicts.add((carried[opposite], owner))
            carried[flow] = owner
        origins[owner] = carried
    return conflicts


def container_field_edit(request, state, before, original, inherited):
    field, command = request.get("field"), request["command"]
    preset = before.get(INSTANCE, {}).get("preset")
    active = {**original, **inherited, **before}
    if preset in CONTAINERS and command == "set":
        validate_flow_edit(field, active)
    if command == "set" and field in AXIS_POLICIES and request.get("value") == FILL_PARENT:
        parent = layout_parent(state, request["element"])
        if not parent or parent[FLOW] != FREE and active.get(ABSOLUTE) or parent[field] == HUG:
            raise ValueError("Fill Parent needs a definite size from an arranging parent on this axis.")
    if field in CHILD_NUMBERS and command == "set":
        if field not in original:
            raise ValueError("This element does not participate in container arrangement.")
        if layout_parent(state, request["element"]).get(FLOW, FREE) == FREE:
            raise ValueError("Choose an arranging flow on the parent before editing child placement.")
        if field != ABSOLUTE and active.get(ABSOLUTE):
            raise ValueError("Use flow placement before editing margins.")
    if preset in CONTAINERS and field in (WIDTH, HEIGHT) and command in ("set", "reset"):
        if active[SIZE_POLICY[field]] != FIXED:
            raise ValueError("Choose Fixed on this axis to edit its length.")
        values = dict(before)
        if command == "reset":
            values.pop(field, None)
        else:
            aspect = state.get("editor", {}).get(request["element"], {}).get(ASPECT_LOCK) == 1
            linked = aspect and all(active[key] == FIXED for key in AXIS_POLICIES)
            value = authored_number(request["element"], field, request["value"], preset)
            if value != active[field]:
                store_dimension(request["element"], values, original, field, value, (WIDTH, HEIGHT), linked)
        return values
    return None


def validate_container_edit(field, effective):
    validate_image_surface_edit(field, effective)
    if field == IMAGE_FIT and effective["surface.fill"] != 2:
        raise ValueError("Choose Image fill before editing Image Fit.")
    if field in IMAGE_SIZE_LIMITS:
        axis = WIDTH if field in IMAGE_LIMIT_AXES[0][:2] else HEIGHT
        if effective.get(SIZE_POLICY[axis], FIXED) != FIXED:
            raise ValueError("Choose Fixed on this axis before editing its size limits.")


def validate_container_backing(values, original):
    if values.get("surface.fill", original["surface.fill"]) == 2:
        validate_image_backing(values.get(FRAME_TEXTURE, original[FRAME_TEXTURE]),
                               values.get(IMAGE_FIT, original[IMAGE_FIT]), None)


def validate_container_surface(element, values, original, *, check_radius=True, previous_size=None):
    validate_image_limits(values, original, previous_size, (WIDTH, HEIGHT) if previous_size is not None else ())
    validate_container_backing(values, original)
    if values.get("surface.corner", original["surface.corner"]) and maximum_radius(values, original) and any(
            values.get(policy, original[policy]) != FIXED for policy in AXIS_POLICIES):
        raise ValueError("Use Fixed width and height to validate this rounded Container, or set its Corner Radius to zero.")
    if check_radius:
        validate_image_radius(element, values, {element: original}, {})


def validate_image_layout(element, values, original):
    source, baseline = crop_baseline(element, values, original)
    if source:
        validate_crop(source, values, baseline)
    address = values.get(TEXTURE_ADDRESS, original[TEXTURE_ADDRESS])
    if address != ADDRESS_WRAP and any(field in values and values[field] != original[field] and
                                      not 0 <= values[field] <= 1 for field in SPRITE_UVS):
        raise ValueError("Set all edited texture coordinates between 0 and 1 before choosing Clamp.")
    repeatable = source and source["repeatable"] and values.get(MASK_FIELD, original[MASK_FIELD]) is None
    if not repeatable:
        if values.get(IMAGE_FIT, original[IMAGE_FIT]) == IMAGE_TILE:
            raise ValueError("Tile requires a repeatable image without a mask.")
        if address == ADDRESS_WRAP:
            raise ValueError("Wrap requires a repeatable image without a mask.")
    if values.get("surface.fill", original["surface.fill"]) == 2:
        background = values.get(FRAME_TEXTURE, original[FRAME_TEXTURE])
        validate_image_backing(background, values.get(IMAGE_FIT, original[IMAGE_FIT]), address)


def validate_image_radius(element, values, originals, overrides, definitions=None):
    original = originals[element]
    if values.get("surface.corner", original["surface.corner"]) != 1:
        return
    if element == BACKGROUND_IMAGE:
        fixed = values.get(SIZING, original[SIZING]) == FIXED
        width, height = (values.get(axis, original[axis]) if fixed else original[axis] for axis in (WIDTH, HEIGHT))
    elif element == LOGO or IMAGE_SOURCE in original:
        if values.get(SIZING, original[SIZING]) == CONTENT:
            source = resolve_image(element, values, original)
            width, height = (source["width"], source["height"]) if source else (0, 0)
        else:
            width, height = (values.get(axis, original[axis]) for axis in (WIDTH, HEIGHT))
    elif element == CURSOR_SPRITE:
        local = overrides.get(CURSOR_OWNER,{})
        cursor = {**originals[CURSOR_OWNER],**inherited_fields(definitions or {},local,CURSOR_OWNER),**local}
        width, height = cursor["sp.cursor.width"], cursor["sp.cursor.height"]
    elif original.get(SIZING) == FIXED and WIDTH in original and HEIGHT in original:
        width, height = (values.get(axis, original[axis]) for axis in (WIDTH, HEIGHT))
    else:
        width, height = 640, 448
    if maximum_radius(values, original) > min(width, height) / 2:
        raise ValueError("Corner Radius must fit within half the shorter side.")


def validate_image_limits(values, original, current=None, dimensions=()):
    for index, (lower, upper, label) in enumerate(IMAGE_LIMIT_AXES):
        minimum, maximum = (values.get(field, original[field]) for field in (lower, upper))
        if minimum > maximum:
            raise ValueError(f"Min {label} must be at most Max {label}.")
        if dimensions:
            field = dimensions[index]
            size = values.get(field, original[field])
            if size != current.get(field, original[field]) and not minimum <= size <= maximum:
                raise ValueError(f"{label} must fit within its size limits.")


def image_edit(request, before, original, preset=None, definitions=None):
    element, field = request["element"], request["field"]
    def effective(local):
        return {**inherited_fields(definitions or {},local,element),**local}

    if field == FRAME_TEXTURE:
        value = request["value"] if request["command"] == "set" else original[field]
        validate_frame_texture(element, value, preset)
        values = dict(before)
        store_field(values, original, field, value)
        if element in IMAGE_OWNERS or preset == "image":
            validate_image_layout(element, effective(values), original)
        return values
    if preset == "container" and field == IMAGE_FIT:
        values = dict(before)
        value = original[field] if request["command"] == "reset" else authored_number(element, field, request["value"], preset)
        store_field(values, original, field, value)
        return values
    if (element not in IMAGE_OWNERS and preset != "image") or field not in original:
        raise ValueError("This image property is unavailable for the selected element.")
    values = dict(before)
    value = original[field] if request["command"] == "reset" else request["value"]
    if field in RESOURCE_FIELDS:
        validate_reference(element, field, value, authored=preset == "image")
        store_field(values, original, field, value)
    elif field in (IMAGE_FIT, TEXTURE_ADDRESS):
        validate_number(element, field, value, preset)
        if field == TEXTURE_ADDRESS and request["command"] == "set" and value == 4:
            raise ValueError("Use Reset to restore the original texture addressing.")
        store_field(values, original, field, value)
    else:
        validate_number(element, field, value, preset)
        _, baseline = crop_baseline(element, effective(values), original)
        if request["command"] == "reset" and preset == "image" and original[IMAGE_SOURCE] is None:
            values.pop(field, None)
        else:
            store_field(values, baseline, field, value)
    validate_image_layout(element, effective(values), original)
    return values


def store_mode(values, original, mode):
    # Keep the mode explicit for rows that can store dormant coordinates.
    if mode == original[PLACEMENT] and not (mode != EXPLICIT and (X in values or Y in values)):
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
    left, top, right, bottom = (values.get(field, original.get(field, 0)) for field in PADDING)
    return measurement[w] + left + right, measurement[h] + top + bottom


def size_edit(request, values, original, aspect_locked=False):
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
            store_dimension(element, values, original, field, request["value"], (WIDTH, HEIGHT), aspect_locked)
        return values
    selected = original[SIZING] if request["command"] == "reset" else request["value"]
    if type(selected) is not int or selected not in (CONTENT, FIXED):
        raise ValueError("Unsupported Sizing for this element")
    if selected == mode:
        return values
    has_fixed_axes = WIDTH in values or HEIGHT in values
    if element in CONTENT_SIZED | SETTING_SLIDERS and selected == FIXED and not has_fixed_axes:
        # Source captions have no fixed dimensions in the source table. The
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
    elif element in CONTENT_SIZED | SETTING_SLIDERS and selected == CONTENT and not has_fixed_axes and request["command"] != "reset":
        # Both axes may have been independently reset while Fixed. Preserve
        # that box as the dormant Fixed choice when explicitly selecting Content.
        for dimension in (WIDTH, HEIGHT):
            values[dimension] = authored_number(element, dimension, original[dimension])
    store_field(values, original, SIZING, selected)
    return values


def store_dimension(element, values, original, field, value, dimensions, aspect_locked):
    if aspect_locked:
        peer = next(axis for axis in dimensions if axis != field)
        current = values.get(field, original[field])
        other = values.get(peer, original[peer])
        if value <= 0 or current <= 0 or other <= 0:
            raise ValueError("Locked proportions require positive dimensions.")
        proportional = authored_number(element, peer, value * (other / current), values.get(INSTANCE, {}).get("preset"))
        if proportional <= 0:
            raise ValueError("Locked proportions require positive dimensions.")
        store_field(values, original, peer, proportional)
    store_field(values, original, field, value)


def validate_measured_font(values, original, measurement, field=None, *, font_sample=None, check_vertical_scale=False):
    if field == FONT_SCALE_Y or check_vertical_scale:
        vertical_scale = values.get(FONT_SCALE_Y, original[FONT_SCALE_Y])
        if type(measurement.get("verticalScale")) not in (float, int) or measurement["verticalScale"] != vertical_scale:
            raise ValueError("Wait for Design to measure the row at the selected vertical font scale.")
    if field == FONT_SCALE_X or font_sample is not None:
        scale = values.get(FONT_SCALE_X, original[FONT_SCALE_X])
        if type(measurement.get("scale")) not in (float, int) or measurement["scale"] != scale:
            raise ValueError("Wait for Design to measure the row at the selected font scale.")
    sample = font_sample or STATE_FONT_SIZES.get(field) or STATE_FONT_FACES.get(field)
    if field == FONT_SIZE or sample:
        size = sample_font_value(values, original, FONT_SIZE, sample) if sample else values.get(FONT_SIZE, original[FONT_SIZE])
        if type(measurement.get("size")) not in (float, int) or measurement["size"] != size:
            raise ValueError("Wait for Design to measure the row at the selected Font Size.")
    if field == FONT_FACE or sample:
        face = sample_font_value(values, original, FONT_FACE, sample) if sample else values.get(FONT_FACE, original.get(FONT_FACE))
        if measurement.get("face") != face:
            raise ValueError("Wait for Design to measure the row with the selected font face.")


def validate_hit_region(values, original, measurement, field=None, *, font_sample=None, check_vertical_scale=False):
    mode = values.get(HIT_AREA, original[HIT_AREA])
    if mode == SOURCE_HIT:
        return
    if values.get(SIZING, original[SIZING]) == FIXED:
        width = values.get(WIDTH, original.get(WIDTH))
        height = values.get(HEIGHT, original.get(HEIGHT))
    else:
        width, height = padded_measurement(measurement, values, original)
        validate_measured_font(values, original, measurement, field, font_sample=font_sample, check_vertical_scale=check_vertical_scale)
    if any(type(axis) not in (int, float) or not 0 < axis < float("inf") for axis in (width, height)):
        raise ValueError("Hit Area requires a positive Width and Height.")
    if mode == INSET_HIT:
        left, top, right, bottom = (values.get(field, original[field]) for field in INSETS)
        if width <= left + right:
            raise ValueError("Left and Right insets must leave a positive hit width.")
        if height <= top + bottom:
            raise ValueError("Top and Bottom insets must leave a positive hit height.")


def validate_visual_hit(owner, values, original, measurement, field=None):
    if visual_state_kind(owner, values.get(INSTANCE, {}).get("preset")) == "image":
        if values.get(SIZING, original[SIZING]) == CONTENT:
            measurement = resolve_image(owner, values, original) or {"width": 0, "height": 0}
        validate_hit_region(values, original, measurement)
    else:
        validate_hit_region(values, original, measurement, field)


def hit_edit(request, values, original):
    if HIT_AREA not in original:
        raise ValueError("This element has no row Hit Area.")
    if visual_state_kind(request["element"], values.get(INSTANCE, {}).get("preset")) and not values.get(ACTION):
        raise ValueError("Assign an Action before editing the Hit Area.")
    field = request["field"]
    value = original[field] if request["command"] == "reset" else request["value"]
    if field == HIT_AREA:
        source_row = request["element"] in ROW_IDS or values.get(INSTANCE, {}).get("source") in ROW_IDS
        choices = (SOURCE_HIT, ELEMENT_BOUNDS, INSET_HIT) if source_row else (ELEMENT_BOUNDS, INSET_HIT)
        if type(value) is not int or value not in choices:
            raise ValueError("Unsupported Hit Area for this element")
    else:
        if values.get(HIT_AREA, original[HIT_AREA]) != INSET_HIT:
            raise ValueError("Switch Hit Area to Insets before editing an edge.")
        if request["command"] == "set":
            value = authored_number(request["element"], field, value, values.get(INSTANCE, {}).get("preset"))
    store_field(values, original, field, value)
    return values


def runtime_edit(request, before, overrides, originals, aspect_locked=False, frames=None, linked_caption=False):
    element = request["element"]
    original = originals[element]
    values = dict(before)
    command, field = request["command"], request.get("field")
    preset = before.get(INSTANCE, {}).get("preset")
    free_image = element in (LOGO, BACKGROUND_IMAGE) or preset in ("image", "container")
    image = element in IMAGE_OWNERS or preset == "image"
    specs = numeric_fields(element, preset)
    if command == "resize":
        caption = element in CONTENT_SIZED or preset in CAPTION_PRESETS
        if not (element == BACKDROP_OWNER or free_image or caption) or before.get(SIZING, original.get(SIZING)) != FIXED:
            raise ValueError("Select Fixed sizing before resizing this element.")
        box = request.get("box")
        if not isinstance(box, dict) or set(box) != {"x", "y", "width", "height"}:
            raise ValueError("Resizing requires a complete position and size.")
        axes = ("x", "y", "width", "height")
        if caption:
            position = dict(x=box["x"], y=box["y"])
            values = runtime_edit(dict(command="move", element=element, position=position), before,
                                  overrides, originals, aspect_locked, frames, linked_caption)
            axes = ("width", "height")
        for key in axes:
            axis = "layout." + key
            value = box[key]
            if value != values.get(axis, original[axis]):
                store_field(values, original, axis, authored_number(element, axis, value, preset))
        if aspect_locked:
            size = [values.get(axis, original[axis]) for axis in (WIDTH, HEIGHT)]
            current = [before.get(axis, original[axis]) for axis in (WIDTH, HEIGHT)]
            if min(size + current) <= 0:
                raise ValueError("Locked proportions require positive dimensions.")
            # Each authored axis can round by half a hundredth.
            if abs(size[0] * current[1] - size[1] * current[0]) > 0.005001 * sum(current):
                raise ValueError("Resizing must preserve the locked aspect ratio.")
        return values
    if command == "set" and field in specs:
        if element in TEXTURED_POLYGONS:
            validate_image_surface_edit(field, {**original, **before})
        if field in IMAGE_ALIGNMENT_FIELDS and before.get(IMAGE_FIT, original[IMAGE_FIT]) == IMAGE_STRETCH:
            raise ValueError("Choose a fitting mode other than Stretch before editing image alignment.")
        if image:
            if field in SPRITE_UVS and before.get(TEXTURE_ADDRESS, original[TEXTURE_ADDRESS]) != ADDRESS_WRAP:
                validate_number(element, field, request["value"], preset)
                if not 0 <= request["value"] <= 1:
                    raise ValueError("Enter a texture coordinate between 0 and 1.")
            validate_image_surface_edit(field, {**original, **before})
        if element in TEXTURED_POLYGONS and field in (*FRAME_UVS, TEXTURE_ADDRESS, TEXTURE_FILTER):
            if before.get("surface.fill", original["surface.fill"]) != 2:
                raise ValueError("Choose Image fill before editing texture sampling.")
            if field in FRAME_UVS and before.get(TEXTURE_ADDRESS, original[TEXTURE_ADDRESS]) != ADDRESS_WRAP:
                validate_number(element, field, request["value"], preset)
                if not 0 <= request["value"] <= 1:
                    raise ValueError("Clamp requires all texture coordinates to be between 0 and 1.")
        request = {**request, "value": authored_number(element, field, request["value"], preset)}
        if field in IMAGE_SIZE_LIMITS:
            # An explicit zero minimum (or the maximum supported length) is
            # an authored constraint even when it equals the implicit range.
            explicit_baseline = (original[field] != IMAGE_SIZE_LIMITS[field]["original"] or
                                 field in before.get(INSTANCE, {}).get("explicitSizeLimits", ()))
            if request["value"] == original[field] and explicit_baseline:
                values.pop(field, None)
            else:
                values[field] = request["value"]
            return values
    if X not in specs:
        if command == "reset" and field is None:
            return {}
        if command == "reset" and field in specs:
            values.pop(field, None)
        elif command == "set" and field in specs:
            if (element in TEXTURED_POLYGONS or element in IMAGE_OWNERS or preset == "container") and field == "surface.borderWidth":
                values[field] = request["value"]
            elif element == CURSOR_OWNER and field in ("sp.cursor.width", "sp.cursor.height"):
                store_dimension(element, values, original, field, request["value"],
                                      ("sp.cursor.width", "sp.cursor.height"), aspect_locked)
            else:
                store_field(values, original, field, request["value"])
        else:
            raise ValueError("This property or operation is unavailable for the selected element.")
        return values
    mode, x, y = geometry(element, overrides, originals, frames)
    if command in ("reset", "set") and field in (SIZING, WIDTH, HEIGHT):
        if WIDTH not in specs:
            raise ValueError("This source draw uses the viewport dimensions.")
        return size_edit(request, values, original, aspect_locked)
    if command in ("reset", "set") and field in (HIT_AREA, *INSETS):
        return hit_edit(request, values, original)
    if command == "reset":
        if field is None:
            return {}
        if field == PLACEMENT:
            store_mode(values, original, original[field])
        elif field in specs:
            if field in (X, Y) and mode != EXPLICIT:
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
            if axis not in before and selected == EXPLICIT:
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
    else:
        if field in (X, Y) and mode != EXPLICIT:
            raise ValueError("Switch Placement before editing a calculated coordinate.")
        if field not in specs:
            raise ValueError("Unknown field for this element")
        if field == "surface.borderWidth" and image:
            values[field] = request["value"]
            return values
        if request["value"] == before.get(field, original[field]):
            return values
        changes = {field: request["value"]}
    if command == "move" and linked_caption:
        previous_mode = overrides.get(element, {}).get(PLACEMENT, original[PLACEMENT])
        if mode != previous_mode:
            values[PLACEMENT] = mode
        for axis, coordinate in changes.items():
            values[axis] = coordinate
        return values
    for changed, value in changes.items():
        store_field(values, original, changed, value)
    if command == "move" or field in (X, Y):
        store_mode(values, original, mode)
    return values


def saved_caption_mode(values, original, state):
    language = state.get("project", {}).get(GAME, {}).get(LANGUAGE, DEFAULT_LANGUAGE).casefold()
    return values.get(TEXT_LANGUAGE_MODES, {}).get(language, values.get(TEXT_MODE, original[TEXT_MODE]))


def uses_authored_caption_typography(values, original, state):
    mode = saved_caption_mode(values, original, state)
    if mode in CAPTION_CONTENT:
        return True
    key = values.get(TEXT_KEY, original[TEXT_KEY])
    if values.get(INSTANCE, {}).get("source") == HEADING:
        return mode == "gxt" and bool(key) and key != CAPTION_KEYS[HEADING]
    return mode == "gxt" and (INSTANCE in values or bool(key) and key != original[TEXT_KEY])


def row_overflow_baseline(owner, state):
    # The original GXT row draws freely. Its authored typography path clips
    # the fixed content box. Old records have no explicit clipping policy.
    return int(uses_authored_caption_typography(state["overrides"].get(owner, {}), state["originals"][owner], state))


def unassigned_resource_caption(values, original, state):
    return (INSTANCE in values and saved_caption_mode(values, original, state) == "gxt"
            and not values.get(TEXT_KEY, original[TEXT_KEY])
            and not values.get(TEXT_FALLBACK, original[TEXT_FALLBACK]))


def active_wrap_edge(values, original):
    if values.get("text.wrapRule", original["text.wrapRule"]):
        return CAPTION_WRAP_BOUNDS[values.get("text.align", original["text.align"])]
    return None


def validate_caption_wrap_edge(element, values, original, state):
    edge_field = active_wrap_edge(values, original)
    if edge_field not in ("text.wrapLeftPath", "text.wrapRightPath"):
        return
    frames = layout_frames(state)
    # An authored edge is expressed in the same source coordinates as caption
    # layout, even when a reparented source row stores a parent-local position.
    _, x, y = geometry(element, {**effective_geometry_overrides(state), element: values},
                       {**state["originals"], element: original}, frames)
    if element in frames:
        x, _ = visual.transform_point(visual.inverse(frames[element]), x, y)
    edge = values.get(edge_field, original[edge_field])
    if edge_field == "text.wrapLeftPath" and edge <= x or edge_field == "text.wrapRightPath" and edge >= x:
        raise ValueError("The wrap edge must leave room for text on the selected side.")


def validate_caption_baselines(values, original, button):
    size, scale, height, space = (values.get(key, original[key])
                                  for key in (FONT_SIZE, FONT_SCALE_Y, "text.lineHeight", "text.lineSpace"))
    if button:
        size = min(size, *(sample_font_value(values, original, FONT_SIZE, sample) for sample in FONT_STATES))
    if (height or size * scale) + space <= 0:
        raise ValueError("Line Height and Line Spacing must leave a positive distance between baselines.")


def validate_caption_effect_dependency(field, values, original):
    dependency = CAPTION_EFFECT_DEPENDENCIES.get(BUTTON_STATE_BASE.get(field, field))
    if dependency and not values.get(dependency, original.get(dependency)):
        if dependency == "text.background":
            raise ValueError("Turn on Text Background to edit this field.")
        label = "Drop Shadow Offset" if dependency == "text.shadowOffset" else "Outline Width"
        raise ValueError(f"Enter a nonzero {label} to edit its colour.")


def validate_caption_typography(request, before, values, overrides, originals, state):
    field = request.get("field")
    element = request["element"]
    original = originals[element]
    typography_field = field in CAPTION_TYPOGRAPHY or BUTTON_STATE_BASE.get(field, field) in CAPTION_EFFECT_DEPENDENCIES
    if request["command"] == "set" and typography_field:
        if field in CAPTION_WRAP_BOUNDS:
            if field != active_wrap_edge(before, original):
                raise ValueError("Choose the wrapping and text alignment for this edge.")
            validate_caption_wrap_edge(element, values, original, state)
        if field in CAPTION_SLANT_REFERENCES and not before.get("text.slant", original["text.slant"]):
            raise ValueError("Enter a nonzero Slant to edit its reference point.")
        validate_caption_effect_dependency(field, before, original)
    if field in CAPTION_LINE_SPACING or field in STATE_FONT_SIZES:
        validate_caption_baselines(values, original, element in ROW_IDS or menu_button(before.get(INSTANCE, {}).get("preset")))


def plain(path):
    if linked(path.lstat()) or not path.is_file() or path.stat().st_nlink != 1:
        raise ValueError("Unsafe Studio metadata path")


def read_authoring_json(text):
    def unique_members(pairs):
        result = dict(pairs)
        if len(result) != len(pairs):
            raise ValueError("Studio data contains a duplicate property.")
        return result

    def finite_number(token):
        value = float(token)
        if not math.isfinite(value):
            raise ValueError("Studio data contains a non-finite number.")
        return value

    return json.loads(text, object_pairs_hook=unique_members, parse_float=finite_number, parse_constant=finite_number)


def authored_captions(state):
    for owner, local in state["overrides"].items():
        caption = resolved_caption_content(state,owner,local).get(TEXT_CAPTION)
        if caption:
            yield caption


def authored_dictionary_payloads(state, inventory, occupied):
    captions = list(authored_captions(state))
    keys = set()
    for caption in captions:
        key = caption["key"]
        if key in occupied or key in ENGLISH_EXTENSIONS or key in keys:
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


def write_authoring_bytes(path, data):
    temporary = tempfile.NamedTemporaryFile(dir=path.parent, prefix=path.name + ".", delete=False)
    try:
        with temporary:
            temporary.write(data)
            temporary.flush()
            os.fsync(temporary.fileno())
        replace_file(temporary.name, path)
    finally:
        Path(temporary.name).unlink(missing_ok=True)


def refresh_dictionary_files(folder, before, after):
    for name in before.keys() - after.keys():
        (folder / name).unlink(missing_ok=True)
    for name, data in after.items():
        if before.get(name) != data:
            write_authoring_bytes(folder / name, data)


def caption_publication(folder, state, inventory, occupied):
    # Resolve and validate the proposed GXT contents before announcing a disk write.
    return publish_caption_payloads(folder, authored_dictionary_payloads(state, inventory, occupied))


@contextmanager
def publish_caption_payloads(folder, expected):
    """Materialize journal-owned files. The journal decides recovery after an interrupted write."""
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
        publication = read_authoring_json(marker.read_text(encoding="utf-8"))
        if (not isinstance(publication, dict) or publication.keys() != {"before", "after"} or
                not all(isinstance(edge, dict) for edge in publication.values())):
            raise ValueError("Invalid Studio text publication record.")
        for edge in ("before", "after"):
            for name, digest in publication[edge].items():
                if (not isinstance(name, str) or not is_dictionary_name(name)
                        or not valid_language(name[:-4]) or not isinstance(digest, str)
                        or not re.fullmatch(r"[0-9a-f]{64}", digest)):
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


def asset_uses(state, include_fonts=False):
    fields_to_index = RESOURCE_FIELDS | {OUTRO_IMAGE, *SKIN["resources"]}
    if include_fonts:
        fields_to_index |= {FONT_FACE, *STATE_FONT_FACES}
    uses = {}

    def index(owner, fields, scope):
        for field, value in fields.items():
            if field in fields_to_index and isinstance(value, str):
                uses.setdefault(value, []).append(dict(owner=owner, field=field, scope=scope))

    definitions = state.get("sharedDesigns", {})
    for key, design in definitions.items():
        index(key, design["fields"], "Shared Design")
        index(key, {k:v for k,v in design["baseline"].items() if design["fields"].get(k)!=v}, "Shared baseline")
    for owner in sorted((state["originals"].keys() | state["overrides"].keys()) - set(removed_source(state))):
        local = state["overrides"].get(owner, {})
        instance = local.get(INSTANCE, {})
        baseline = instance.get("creation", state["originals"].get(owner, {}))
        if include_fonts and FONT_FACE not in baseline and (owner in FONT_OWNERS or instance.get("preset") in CAPTION_PRESETS):
            if owner in HUD_CAPTIONS["owners"]:
                role = "Bank"
            elif owner == HEADING or STANDARD_MENU_TEXT.get(owner) in ("heading", "rating-heading", "setting-value", "skin-command", "skin-heading") or instance:
                role = "Heading"
            else:
                role = ENTRY_FONT_ROLES.get(owner, "Standard")
            baseline = {**baseline, FONT_FACE: ROLE_FACES[role]}
        inherited = inherited_fields(definitions, local, owner)
        index(owner, local, "Instance")
        index(owner, inherited, "Inherited")
        index(owner, {k:v for k,v in baseline.items() if k not in local and k not in inherited}, "Baseline")
        index(owner, {k:v for k,v in baseline.items() if k in local or k in inherited}, "Reset baseline")
    return uses


def image_uses(state):
    return asset_uses(state)


def design_snapshot(state):
    return {scope: state.get(key, {}) for scope, key in SCOPE_STORES.items()}


def snapshot_id(snapshot):
    payload = json.dumps(snapshot, sort_keys=True, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
    return hashlib.sha256(payload.encode("ascii")).hexdigest()


def snapshot_changes(before, after):
    for scope in SCOPE_STORES:
        for owner in sorted(before[scope].keys() | after[scope].keys()):
            previous = before[scope].get(owner, {})
            following = after[scope].get(owner, {})
            if previous != following:
                yield scope, owner, previous, following


def checkpoint_summary(state):
    current = design_snapshot(state)
    snapshots = state.get("design-snapshots", {})
    return [dict(name=name, revision=point["revision"], changes=[
        dict(scope=scope, owner=owner, fields=[
            dict(field=key, checkpoint=before.get(key), current=after.get(key),
                 hadCheckpoint=key in before, hasCurrent=key in after)
            for key in sorted(before.keys() | after.keys())
            if key not in before or key not in after or before[key] != after[key]])
        for scope, owner, before, after in snapshot_changes(snapshots[point["snapshot"]], current)])
        for name, point in state.get("named-checkpoints", {}).items()]


def state_for_ui(state):
    indexed_assets = asset_uses(state, include_fonts=True)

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
        if event.get("command") == "checkpoint-rollback":
            entries.append(dict(element=event["checkpoint-name"], command=event["command"], fields=[],
                                revision=event["revision"], time=event["time"], applied=index<cursor))
            continue
        keys=sorted(set(event["before"]) | set(event["after"]))
        changed = [key for key in keys if (key in event["before"]) != (key in event["after"])
                   or event["before"].get(key)!=event["after"].get(key)]
        if event.get("scope") == "hierarchy":
            changed = [event.get("field", VISUAL_ORDER)]
        if event.get("field") in LAYOUT_CONSTRAINTS:
            changed = [event["field"]]
        if event.get("command") in ("set-fields", "shared-set-fields", "shared-replace-colour", "reset-constraints"):
            changed = event["fields"]
        if event.get("command") in ("shared-set", "shared-reset") and "field" in event:
            changed = [event["field"]]
        if event.get("command") == "replace-colour":
            changed = sorted({field for fields in event["colourFields"].values() for field in fields})
        if TEXT_CAPTION in changed and event.get("field") in (TEXT_MODE, TEXT_LITERAL, TEXT_FORMATTED):
            changed = sorted({*changed, event["field"]} - {TEXT_CAPTION})
        if TEXT_LANGUAGE_MODES in changed:
            changed = sorted({*changed, TEXT_MODE} - {TEXT_LANGUAGE_MODES})
        owners = event.get("owners", [event["element"]])
        if len(owners) > 1 and event.get("scope") == "runtime" and event.get("field") in SELECTION_FIELDS | {ACTION, TEXT_MODE}:
            changed = [event["field"]]
        entries.append(dict(element=owners[0], owners=owners, command=event.get("command","set"),
            fields=changed, resetTarget=event.get("resetTarget"),
            **({"roots":event["subtree"]["roots"]} if "roots" in event.get("subtree", {}) else {}),
            revision=event.get("revision"),time=event.get("time"),applied=index<cursor))
    instances = {element: values[INSTANCE] for element, values in state["overrides"].items() if INSTANCE in values}
    definitions = state.get("sharedDesigns", {})
    shared_links = {element: values[SHARED_LINK] for element, values in state["overrides"].items() if SHARED_LINK in values}
    originals = {**state["originals"], **{element: creation_defaults(item) for element, item in instances.items()}}
    for owner in ROW_IDS:
        originals[owner] = {**originals[owner], CAPTION_OVERFLOW: row_overflow_baseline(owner, state)}
    caption_originals = project(originals, TEXT_FIELDS.__contains__)
    for element in instances.keys() & caption_originals.keys():
        for field in TRANSLATABLE_FIELDS:
            caption_originals[element].pop(field, None)
    language = state.get("project",{}).get(GAME,{}).get(LANGUAGE,DEFAULT_LANGUAGE).casefold()
    origins = {owner:caption_origins(state,owner,local,language) for owner,local in state["overrides"].items()
               if owner in caption_originals}
    mode_baselines = {}
    wording_resets = {}
    for owner, local in state["overrides"].items():
        if owner not in caption_originals:
            continue
        mode = saved_caption_mode(local, originals[owner], state)
        field = CAPTION_CONTENT.get(mode)
        local_fields, inherited = origins[owner]
        if field in local_fields or field in inherited:
            wording_resets[owner] = caption_wording_resets(state, owner, local, originals[owner], language, mode)
        restored = reset_caption_mode(local, originals[owner], language)
        if restored != local:
            mode_baselines[owner] = saved_caption_mode(restored, originals[owner], state)
    caption_values = {owner:{**{k:v for k,v in inherited_fields(definitions,local,owner).items() if k in RESOURCE_CAPTION_FIELDS},
                              **{k:v for k,v in local.items() if k in TEXT_FIELDS},**resolved_caption_content(state,owner,local)}
                      for owner,local in state["overrides"].items() if owner in caption_originals}
    independent = {owner:{"values":{k:v for k,v in local.items() if k in TEXT_FIELDS or k == TEXT_LANGUAGE_MODES},
                          **({"caption":local[TEXT_CAPTION]} if TEXT_CAPTION in local else {})}
                   for owner,local in state["overrides"].items() if owner in caption_originals}
    reference_fields = FOCUS_REFERENCES | {RUNTIME_CONDITION}
    geometry=lambda field: field not in TEXT_FIELDS and field not in (INSTANCE, LOCAL_WORDING, SHARED_CAPTION_KEY, TEXT_CAPTION, TEXT_LANGUAGE_MODES, FONT_FACE, SHARED_LINK, SHARED_BASELINE, SHARED_FIXED_SIZE, SHARED_CONSTRAINT_BASIS, FOCUS_ORDER, SETTING_FIELD) and field not in reference_fields and field not in STATE_FONT_FACES and field not in APPEARANCE_FIELDS and field not in BEHAVIOR_FIELDS and field not in RESOURCE_FIELDS
    hierarchies = document_hierarchies(state)
    parents = {key: parent for view in hierarchies.values() for key, parent in view["parents"].items()}
    selection_paints = {}
    for owner in originals:
        if owner not in parents and not (owner in PARENTS and has_menu_editor_flags(owner)) and owner != RADIO_OWNER and owner not in RADIO_IMAGES:
            continue
        button = owner in ROW_IDS or menu_button(instances.get(owner, {}).get("preset"))
        bound_visual = visual_state_kind(owner, instances.get(owner, {}).get("preset")) and state["overrides"].get(owner, {}).get(ACTION)
        samples = APPEARANCE["previewLayers"] if button or bound_visual else ("normal",)
        colours = {sample: fields for sample in samples if (fields := selection_colour_fields(state, owner, sample))}
        if colours:
            selection_paints[owner] = colours
    shared_paints = {}
    for design, definition in definitions.items():
        samples = APPEARANCE["previewLayers"] if definition["kind"] == "button-caption" or definition["kind"] in VISUAL_STATE_FIELDS else ("normal",)
        shared_paints[design] = {sample: paints for sample in samples if (paints := shared_colour_fields(state,design,sample))}
    return dict(sharedPaints=shared_paints, revision=state["revision"], runtimeRevision=state.get("runtimeRevision",state["revision"]),
                baselineIdentity=state["base"], designIdentity=snapshot_id(design_snapshot(state)),
                editor=state.get("editor",{}), hierarchy={**hierarchies[MAIN],
                    "screens": {screen:view for screen,view in hierarchies.items() if screen != MAIN}},
                imageAssets=state.get("imageAssets", {}),
                outroImage=state["overrides"].get(OUTRO_ART, {}).get(OUTRO_IMAGE, STOCK_OUTRO_IMAGE),
                skinResourceOverrides=project(state["overrides"], SKIN["resources"].__contains__),
                skinResources={owner:{**original, **{key:value for key,value in {
                    **inherited_fields(state.get("sharedDesigns",{}),state["overrides"].get(owner,{}),owner),
                    **state["overrides"].get(owner,{})}.items() if key in original}} for owner,original in SKIN_RESOURCES.items()},
                imageUses={key:uses for key,uses in indexed_assets.items() if not key.startswith(("font:", "splash:"))},
                fontUses={key:uses for key,uses in indexed_assets.items() if key.startswith("font:")},
                sharedDesigns={design:reusable_definition(definition) for design,definition in definitions.items()},
                sharedLinks=shared_links,
                sharedInherited={element:{**inherited_fields(definitions,state["overrides"][element],element),
                                          **origins.get(element,([],{}))[1]} for element in shared_links},
                captionModeBaselines=mode_baselines, captionWordingResets=wording_resets,
                captionLocalFields={element:local for element,(local,_) in origins.items()}, captionIndependent=independent,
                sharedFixedSizes={owner: local[SHARED_FIXED_SIZE] for owner,local in state["overrides"].items() if SHARED_FIXED_SIZE in local},
                sharedBaseline={element: state["overrides"][element].get(SHARED_BASELINE, []) for element in shared_links},
                instances={element: dict(parent=parents[element],screen=owner_screen(element),preset=item["preset"],name=item["name"],
                                         **{k: item[k] for k in ("source", "explicitSizeLimits") if k in item})
                           for element, item in instances.items()},
                language=state.get("project",{}).get(GAME,{}).get(LANGUAGE,DEFAULT_LANGUAGE),
                languageId=language,
                overrides=project(state["overrides"], geometry), originals=project(originals, geometry),
                captionOverrides=project(caption_values, lambda field: field in TEXT_FIELDS or field == TEXT_LANGUAGE_MODES),
                localizedCaptions={element: values[TEXT_CAPTION] for element, values in caption_values.items()
                                   if TEXT_CAPTION in values},
                captionOriginals=caption_originals,
                appearanceOverrides=project(state["overrides"], APPEARANCE_FIELDS.__contains__),
                appearanceOriginals=project(originals, APPEARANCE_FIELDS.__contains__), selectionPaints=selection_paints,
                imageOverrides=project(state["overrides"], RESOURCE_FIELDS.__contains__),
                imageOriginals=project(originals, RESOURCE_FIELDS.__contains__),
                cursorCondition=state["overrides"].get(CURSOR_OWNER, {}).get(RUNTIME_CONDITION),
                interactionOverrides=project({element: values for element, values in state["overrides"].items()
                                              if element != CURSOR_OWNER}, reference_fields.__contains__),
                interactionOriginals=project(originals, reference_fields.__contains__),
                focusOrder=[key for key in document_focus_order(state["overrides"]) if key not in removed_source(state)],
                documentFocusOrders={screen: document_focus_order(state["overrides"], screen) for screen in hierarchies if screen != MAIN},
                focusOrderOverrides=[element for element, values in state["overrides"].items() if FOCUS_ORDER in values],
                fontOverrides={element: values[FONT_FACE] for element,values in state["overrides"].items() if FONT_FACE in values},
                fontOriginals={element: values[FONT_FACE] for element,values in originals.items() if FONT_FACE in values},
                stateFontOverrides=project(state["overrides"], STATE_FONT_FACES.__contains__),
                stateFontOriginals=project(originals, STATE_FONT_FACES.__contains__),
                settingBindings={owner:values[SETTING_FIELD] for owner,values in state["overrides"].items() if SETTING_FIELD in values},
                bindings=project(state["overrides"], BEHAVIOR_FIELDS.__contains__),
                bindingOriginals={element: item["binding"] for element, item in instances.items() if "binding" in item},
                history=entries, checkpoints=checkpoint_summary(state),
                canUndo=cursor>0, canRedo=cursor<len(history))


def verify_record(state, identity):
    assets = state.get("imageAssets", {}) if isinstance(state,dict) else {}
    if not isinstance(assets,dict) or any(not item for item in assets.values()):
        raise ValueError("Invalid imported image catalogue. The saved project was preserved.")
    for key,item in assets.items():
        validate_asset(key,item,IMAGES)
    token = imported_catalogue.set(assets)
    try:
        return verify_catalogued_record(state, identity)
    finally:
        imported_catalogue.reset(token)


def verify_selection_wording(before, after, field, language):
    if not isinstance(language,str) or not valid_language(language):
        raise ValueError("Missing language on a selected caption edit.")
    locale=language.casefold()
    old,new=before.get(TEXT_CAPTION,{}),after.get(TEXT_CAPTION,{})
    if old and new and (old["key"]!=new["key"] or old["original"]!=new["original"]):
        raise ValueError("A wording edit changed a caption identity or original wording.")
    def unaffected(caption):
        translations=dict(caption.get("translations",{}))
        active=translations.pop(locale,{}).get("values",{})
        return translations,{key:value for key,value in active.items() if key!=field}
    if unaffected(old)!=unaffected(new):
        raise ValueError("A wording edit changed another caption translation.")
    def other_marks(values):
        marks=dict(values.get(LOCAL_WORDING,{}))
        active=set(marks.pop(locale,()))-{field}
        modes=dict(values.get(TEXT_LANGUAGE_MODES,{}))
        modes.pop(locale,None)
        return marks,active,modes
    if other_marks(before)!=other_marks(after):
        raise ValueError("A wording edit changed another caption's language settings.")


def verify_changed_fields(before, after, allowed, field, element=None, language=None):
    if not isinstance(before, dict) or not isinstance(after, dict):
        raise ValueError("Invalid property history.")
    keys = before.keys() | after.keys()
    if any(k not in before or k not in after or before[k] != after[k] for k in keys - allowed):
        raise ValueError("The edit changed an unrelated property.")
    if allowed == BEHAVIOR_FIELDS and not can_assign_menu_navigation(before.get(INSTANCE, {}).get("preset"), element):
        raise ValueError("The selected owner cannot have an assigned Action.")
    if SHARED_BASELINE in allowed:
        changed = set(before.get(SHARED_BASELINE, ())) ^ set(after.get(SHARED_BASELINE, ()))
        if changed - (field if isinstance(field, set) else {field}):
            raise ValueError("The geometry edit changed an unrelated shared baseline.")
    if field == TEXT_MODE and TEXT_CAPTION in allowed:
        old, new = before.get(TEXT_CAPTION), after.get(TEXT_CAPTION)
        if old != new:
            validate_authored_caption(old)
            validate_authored_caption(new)
            if (old["key"], old["original"]) != (new["key"], new["original"]):
                raise ValueError("Text Mode history changed a caption identity or original wording.")
            def wording(caption):
                return {locale: variant["values"] for locale, variant in caption["translations"].items()}
            if wording(old) != wording(new):
                raise ValueError("Text Mode history changed a caption translation.")
    if isinstance(field,str) and field in TRANSLATABLE_FIELDS and TEXT_CAPTION in allowed:
        verify_selection_wording(before,after,field,language)


def verify_catalogued_record(state, identity):
    if (not isinstance(state, dict) or type(state.get("schema")) is not int or
            state["schema"] != PROJECT_SCHEMA or state.get("base") != identity):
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
        if (not isinstance(item, dict) or not required <= item.keys() <= required | {"binding", "order", "source", "explicitSizeLimits"}
                or not isinstance(item["preset"], str) or item["preset"] not in PRESETS
                or not isinstance(item["parent"], str) or owner_screen(item["parent"]) != owner_screen(element)
                or item["parent"] not in DOCUMENT_SCREENS and not authored_instance(item["parent"])
                or "order" in item and (type(item["order"]) is not int or item["order"] < 0)
                or not valid_name(item["name"])):
            raise ValueError("Invalid saved element placement.")
        source_owner = item.get("source")
        if "source" in item and not (item["preset"] == "menu-text-button" and source_owner in ROW_IDS
                                      or item["preset"] == "text" and source_owner == HEADING
                                      or item["preset"] == "image" and source_owner == LOGO):
            raise ValueError("Invalid source identity for the copied element.")
        baseline = item["creation"]
        if "explicitSizeLimits" in item:
            limits = item["explicitSizeLimits"]
            if (not IMAGE_SIZE_LIMITS.keys() <= PRESET_NUMBERS[item["preset"]].keys() or not isinstance(baseline, dict) or not isinstance(limits, list)
                    or any(not isinstance(k, str) or k not in IMAGE_SIZE_LIMITS or
                           baseline.get(k) != IMAGE_SIZE_LIMITS[k]["original"] for k in limits)
                    or len(set(limits)) != len(limits)):
                raise ValueError("Invalid explicit size limits in the creation baseline.")
        defaults = PRESETS[item["preset"]]["defaults"].keys()
        if item["preset"] == "container":
            optional = CORNER_RADII | {WRAP, WRAP_GAP, *LAYOUT_CONSTRAINTS}
            if (not isinstance(baseline, dict) or not defaults - optional <= baseline.keys() - {RUNTIME_CONDITION} <= defaults or
                    caption is not None or item["caption"] is not None or item["modes"] or "binding" in item):
                raise ValueError("Invalid container creation defaults.")
            fields(element, baseline, "runtime", preset="container", snapshot=True)
            validate_container_surface(element, {}, creation_defaults(item), check_radius=IMAGE_FIT in baseline)
            return
        if item["preset"] == "image":
            if (not isinstance(baseline, dict) or not defaults - LAYOUT_CONSTRAINTS.keys() <= baseline.keys() <= IMAGE_CREATION.keys() | {RUNTIME_CONDITION, RUNTIME_ENABLED, FOCUSABLE} | FOCUS_DIRECTIONS | VISUAL_STATE_FIELDS["image"]
                    or caption is not None or item["caption"] is not None or item["modes"]):
                raise ValueError("Invalid Image creation defaults.")
            if "binding" in item:
                validate_binding(item["binding"], "image", element)
            fields(element, baseline, "runtime", preset="image", snapshot=True)
            original = creation_defaults(item)
            validate_image_layout(element, original, original)
            validate_image_limits(original, original)
            return
        interaction = (BUTTON_INTERACTION_DEFAULTS.keys() | FOCUS_DIRECTIONS | {RUNTIME_CONDITION} |
                       BUTTON_DEFAULTS.keys() | BUTTON_DERIVED | BUTTON_STATE_BASE.keys()) if menu_button(item["preset"]) else {RUNTIME_ENABLED, FOCUSABLE, *FOCUS_DIRECTIONS}
        if menu_button(item["preset"]):
            interaction.update({*BUTTON_SAMPLING, MASK_FIELD})
        else:
            interaction.update(VISUAL_STATE_FIELDS.get(visual_state_kind(element, item["preset"]), ()))
            interaction.update(VISUAL_HIT_DEFAULTS)
        heading_fields = HEADING_OFFSETS | {HEADING_SHADOW_COLOUR} if source_owner == HEADING else set()
        if (not isinstance(baseline, dict) or
                not (defaults - {FONT_SIZE, CAPTION_OVERFLOW, *LAYOUT_CONSTRAINTS}) | heading_fields <= baseline.keys()
                <= defaults | {FONT_FACE, RUNTIME_CONDITION} | STATE_FONT_FIELDS | CAPTION_PRESET_DEFAULTS.keys() | interaction | heading_fields):
            raise ValueError("Invalid element creation defaults.")
        fields(element, {key: value for key, value in baseline.items() if key != TEXT_KEY or value}, "runtime",
               preset=item["preset"], snapshot=True, source_owner=source_owner)
        validate_image_limits({}, creation_defaults(item))
        if "binding" in item:
            validate_binding(item["binding"], item["preset"], element)
        validate_authored_caption(item["caption"])
        language_modes(item["modes"])
        if not caption or caption["key"] != item["caption"]["key"]:
            raise ValueError("The element's caption key differs from its creation key.")

    def fields(element, values, scope, *, preset=None, snapshot=False, source_owner=None):
        if scope == "hierarchy":
            if element not in DOCUMENT_SCREENS:
                raise ValueError("Invalid hierarchy owner.")
            stock = {BACKDROP_OWNER, HIGHLIGHT_OWNER, HEADING, *ROW_IDS, LOGO, CURSOR_OWNER} if element == MAIN else set()
            visual.validate_record(values, element, stock, lambda key: authored_instance(key) and owner_screen(key) == element,
                                   REMOVABLE_SOURCE if element == MAIN else ())
            return
        if scope == "asset":
            validate_asset(element, values, IMAGES)
            return
        if scope == "shared":
            validate_shared_definition(element, values)
            return
        if scope == "project":
            if (element != GAME or not isinstance(values, dict) or
                    any(key != LANGUAGE or not valid_language(value) for key, value in values.items())):
                raise ValueError("Invalid saved shared game property")
            return
        if scope == "editor":
            name_only = element not in PARENTS and not authored_instance(element)
            if (not isinstance(values,dict) or name_only and (element not in SOURCE_NAME_OWNERS or values.keys()-{"core.name"})
                    or any(not (k=="core.name" and valid_name(v) or
                                k=="editor.lock" and element!=MAIN and v is True or
                                k==EDITOR_VISIBLE and has_menu_editor_flags(element) and type(v) is int and v==0 or
                                k==ASPECT_LOCK and (ASPECT_LOCK in numeric_fields(element) or authored_instance(element)) and type(v) is int and v==1)
                               for k,v in values.items())):
                raise ValueError("Invalid saved editor property")
            return
        if scope != "runtime":
            raise ValueError("Unknown journal scope")
        instance = authored_instance(element)
        if element not in FIELDS and element not in (MAIN, HEADING) and not instance or not isinstance(values,dict):
            raise ValueError("Unrecognized authored element")
        if instance and not snapshot and values and INSTANCE not in values:
            raise ValueError("Missing authored element creation record.")
        if instance and not snapshot and values:
            item = values[INSTANCE]
            creation_fields(element, item, values.get(TEXT_CAPTION))
            preset = item["preset"]
            source_owner = item.get("source")
        if not snapshot and preset == "container" and values.keys() - (
                PRESET_NUMBERS[preset].keys() | SHARED_CONTAINER_FIELDS | CONSTRAINT_BASIS_FIELDS
                | {INSTANCE, SHARED_LINK, SHARED_BASELINE, SHARED_CONSTRAINT_BASIS, RUNTIME_CONDITION}):
            raise ValueError("Invalid Container property.")
        if values.keys() & CONSTRAINT_BASIS_FIELDS:
            for field, (reference, offset, size) in CONSTRAINT_BASIS.items():
                if not {reference, offset, size} & values.keys():
                    continue
                if (snapshot or field not in values or field not in numeric_fields(element, preset)
                        or not {reference, offset, size} <= values.keys()):
                    raise ValueError("Invalid saved constraint reference.")
                validate_constraint_basis({"parent": values[reference], "offset": values[offset], "sizeOffset": values[size]})
        binding = {field: values[field] for field in BEHAVIOR_FIELDS if field in values}
        if binding:
            validate_binding(binding, preset, element)
        caption_owner = instance and preset not in ("image", "container") or element in SOURCE_WORDING_KEYS
        for key, value in values.items():
            if key in CONSTRAINT_BASIS_FIELDS:
                continue
            elif key in ROW_FLOW_FIELDS:
                axes = values.get(ROW_FLOW_AUTO, 0)
                if snapshot or element not in ROW_IDS[:-1] or type(axes) is not int or not 0 <= axes <= 3:
                    raise ValueError("Invalid saved stock row layout contribution.")
                if key == ROW_FLOW_AUTO:
                    if not axes:
                        raise ValueError("Invalid saved automatic stock row layout contribution.")
                elif type(value) not in (int, float) or not math.isfinite(value) or axes & (1 if key == ROW_FLOW_X else 2):
                    raise ValueError("Invalid saved stock row layout contribution.")
            elif key == TEXT_CAPTION:
                if not caption_owner:
                    raise ValueError("This element has no editable caption.")
                validate_authored_caption(value)
            elif key == SHARED_LINK and not snapshot:
                if not shared_kind(element, preset) or not isinstance(value, str) or not SHARED_ID.fullmatch(value):
                    raise ValueError("Invalid Shared Design association.")
            elif key == LOCAL_WORDING and not snapshot:
                caption = values.get(TEXT_CAPTION,{})
                if not caption_owner or not isinstance(value,dict) or not value or SHARED_LINK not in values:
                    raise ValueError("Invalid local caption wording.")
                for language,fields_ in value.items():
                    variant = caption.get("translations",{}).get(language,{}).get("values",{})
                    if (not isinstance(fields_,list) or not fields_ or any(not isinstance(k,str) or k not in variant for k in fields_)
                            or sorted(set(fields_)) != fields_):
                        raise ValueError("Invalid local caption language or field.")
            elif key == SHARED_CAPTION_KEY and not snapshot:
                if SHARED_LINK not in values or not caption_owner or not valid_caption_key(value):
                    raise ValueError("Invalid shared caption resource key.")
            elif key == SHARED_FIXED_SIZE and not snapshot:
                if (SHARED_LINK not in values or not caption_owner or not isinstance(value,dict)
                        or value.keys() != {WIDTH,HEIGHT}):
                    raise ValueError("Invalid captured caption dimensions.")
                for axis,length in value.items():
                    validate_number(element,axis,length,preset)
            elif key == SHARED_CONSTRAINT_BASIS and not snapshot:
                validate_constraint_axes(value, LAYOUT_CONSTRAINTS.keys() & numeric_fields(element, preset).keys()
                                         & shared_fields(shared_kind(element, preset)))
                if SHARED_LINK not in values:
                    raise ValueError("Shared constraint references require a definition link.")
            elif key == SHARED_BASELINE and not snapshot:
                kind = shared_kind(element, preset)
                supported = shared_fields(kind)
                if (SHARED_LINK not in values or not isinstance(value, list) or not value
                        or any(not isinstance(field, str) or field in values or
                               (shared_image_key(element, field) if kind == "image" else
                                IMAGE_SOURCE if kind == "radio-station" and field == image_source_field(element) else field) not in supported
                               for field in value) or sorted(set(value)) != value):
                    raise ValueError("Invalid Shared Design baseline overrides.")
            elif key == INSTANCE and instance and not snapshot:
                continue
            elif key == SETTING_FIELD:
                validate_setting_assignment(element, value)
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
            elif element in RADIO_IMAGES and key == RADIO_SELECTED_ART:
                validate_reference("",IMAGE_SOURCE,value,authored=True)
            elif element in RADIO_IMAGES and key in STATION_TINTS:
                validate_appearance_field(element,key,value)
            elif element in KEY_CELLS and key in KEY_CELL_STATES:
                validate_appearance_field(element, key, value)
            elif visual_state_field(element, preset, key):
                shared_value(visual_state_kind(element, preset), key, value)
            elif key in BUTTON_STATE_BASE or (element in ROW_IDS or menu_button(preset)) and (
                    key in BUTTON_NUMBERS or key in BUTTON_RESOURCES or key in BUTTON_COLOURS):
                validate_button_owner(element, preset)
                base = BUTTON_STATE_BASE.get(key, key)
                if base in BUTTON_NUMBERS:
                    validate_number(element, base, value, preset)
                elif base in BUTTON_RESOURCES:
                    validate_button_resource(base, value)
                else:
                    validate_appearance_field(element, key, value, preset)
            elif source_owner == HEADING and key in HEADING_OFFSETS:
                validate_number(HEADING, key, value)
            elif source_owner == HEADING and key == HEADING_SHADOW_COLOUR:
                validate_appearance_field(HEADING, key, value)
            elif key == OUTRO_IMAGE:
                validate_outro_reference(element, value)
            elif key in SKIN["resources"]:
                validate_skin_reference(element,key,value)
            elif key in APPEARANCE_FIELDS:
                validate_appearance_field(element, key, value, preset)
            elif key == FRAME_TEXTURE:
                validate_frame_texture(element, value, preset)
            elif key in TOGGLE_IMAGES:
                if element not in TOGGLE_ROWS:
                    raise ValueError("Choose a Toggle to assign its state artwork.")
                validate_reference("", IMAGE_SOURCE, value, authored=True)
            elif key in SETTING_BARS["images"]:
                if element not in BAR_OWNERS:
                    raise ValueError("Choose a Slider part to assign meter artwork.")
                validate_reference("",IMAGE_SOURCE,value,authored=True)
            elif key in RESOURCE_FIELDS:
                validate_reference(element, key, value, authored=preset == "image")
            elif key == RUNTIME_CONDITION and element == CURSOR_OWNER:
                validate_cursor_condition(element, value)
            elif key in FOCUS_REFERENCES | {RUNTIME_CONDITION, FOCUS_ORDER}:
                validate_interaction(element, key, value, preset)
            elif element not in FIELDS and not instance:
                raise ValueError("Unknown field for this element")
            elif preset == "container" and key in (PLACEMENT, SIZING):
                validate_number(element, key, value, preset)
            elif key == PLACEMENT:
                if (element not in SOURCE_MOVABLE and element not in STANDARD_ROWS and not instance
                        or type(value) is not int or value not in placement_choices(element)):
                    raise ValueError("Invalid saved Placement")
            elif key == SIZING:
                if (not instance and (element not in SOURCE_MOVABLE | SETTING_SLIDERS or WIDTH not in FIELDS[element])
                        or type(value) is not int or value not in (CONTENT, FIXED)):
                    raise ValueError("Invalid saved Sizing")
            elif key == HIT_AREA:
                choices = (SOURCE_HIT, ELEMENT_BOUNDS, INSET_HIT) if element in ROW_IDS or source_owner in ROW_IDS else (
                    (ELEMENT_BOUNDS, INSET_HIT) if menu_button(preset) or visual_state_kind(element, preset) else ())
                if type(value) is not int or value not in choices:
                    raise ValueError("Invalid saved Hit Area")
            elif key == MOTION_STYLE and (element == BACKDROP_OWNER or element in HIGHLIGHT_OWNERS) and type(value) is int and value >= 0:
                # Preserve a newer style code in recorded edits and history.
                continue
            else:
                validate_number(element, key, value, preset)

    if "originals" in state:
        originals = state["originals"]
        if (not isinstance(originals, dict) or not ({MAIN, *SOURCE_MOVABLE} - {HEADING, BACKDROP_OWNER, BACKGROUND_IMAGE}) <= set(originals) <= {MAIN, *FIELDS, HEADING}
                or any(not isinstance(original, dict) for original in originals.values())):
            raise ValueError("Invalid recorded source baseline")
        include_caption_baselines(originals)
        include_appearance_baselines(originals)
        for element, specs in FIELDS.items():
            if element == MAIN:
                continue
            original = originals.setdefault(element, {})
            # Existing records need the source baselines for newly editable paint.
            known = set(specs)
            if element in (LOGO, HEADING):
                for key, value in VISUAL_HIT_DEFAULTS.items():
                    if original.setdefault(key, value) != value:
                        raise ValueError("Invalid original artwork or caption Hit Area.")
            if element in STANDARD_SCREENS or element in (BRIEFS["owner"], STATS["owner"]) or element in SLOT_PANELS or element in BAR_OWNERS or element in HELPER_KEYS or element in PROVIDER_COLOURS or element in RADIO_POLYGONS:
                for key, spec in specs.items():
                    original.setdefault(key, spec["original"])
                    if original[key] != spec["original"]:
                        raise ValueError("Invalid provider source layout baseline.")
            if element in STANDARD_MENU_TEXT:
                known.add(TEXT_COLOUR)
            if element == RADIO_OWNER:
                known.update(RADIO["colours"])
                if any(original[field] != spec["original"] for field,spec in {**RADIO["fields"],**RADIO["colours"]}.items()):
                    raise ValueError("Invalid original radio carousel geometry or colour.")
            if element in RADIO_IMAGES:
                known.update((*STATION_TINTS,RADIO_SELECTED_ART))
                if original[RADIO_SELECTED_ART] is not None or any(original[tint]!=[255,255,255,255] for tint in STATION_TINTS):
                    raise ValueError("Invalid original station artwork state.")
                if any(original[field] != spec["original"] for field,spec in STATION_FIELDS.items()):
                    raise ValueError("Invalid original station geometry.")
                expected = resource_baseline(element)
                known.update(expected)
                if any(original[field]!=reference for field,reference in expected.items()):
                    raise ValueError("Invalid original station artwork.")
                if any(original[key] != VALUE_LAYOUT[key]["original"] for key in VALUE_LAYOUT.keys() & specs.keys()):
                    raise ValueError("Invalid original value layout.")
            if element in TOGGLE_ROWS:
                known.update(TOGGLE_IMAGES)
                if original[TOGGLE_PRESENTATION] != 0 or any(original[field] is not None for field in TOGGLE_IMAGES):
                    raise ValueError("Invalid original Toggle presentation.")
            if element in STANDARD_ROWS:
                known.add(PLACEMENT)
                row = STANDARD_ROWS[element]
                for key, value in ((PLACEMENT, row.placement), (X, row.x), (Y, row.y)):
                    if original.setdefault(key, value) != value:
                        if key == PLACEMENT:
                            fields(element, {key: original[key]}, "runtime")
                        raise ValueError("The recorded row location differs from the compiled screen.")
            if element in SETTING_SLIDERS:
                known.add(SIZING)
                if original.setdefault(SIZING, CONTENT) != CONTENT:
                    raise ValueError("The recorded source slider must use Content sizing.")
            if element in PANEL_COLOURS:
                known.add("surface.color")
            if element in BAR_OWNERS:
                known.update(SETTING_BARS["colours"])
                known.update(SETTING_BARS["images"])
                if any(original[field] is not None for field in SETTING_BARS["images"]):
                    raise ValueError("Invalid original slider artwork.")
                if any(original[key] != spec["original"] for key, spec in SETTING_BARS["colours"].items()):
                    raise ValueError("Invalid original slider colour.")
            if element in PROVIDER_COLOURS:
                known.update(PROVIDER_COLOURS[element])
                if any(original[key] != colour for key, colour in PROVIDER_COLOURS[element].items()):
                    raise ValueError("Invalid original provider colour.")
            if element == OUTRO_ART:
                known.add(OUTRO_IMAGE)
            if element in SKIN_RESOURCES:
                known.update(SKIN_RESOURCES[element])
                if any(original[key]!=value for key,value in SKIN_RESOURCES[element].items()):
                    raise ValueError("Invalid original skin resource.")
            if element in OUTRO_PAINT["owners"]:
                known.add(OUTRO_PAINT["owners"][element])
            if element == HEADING:
                known.update((HEADING_SHADOW_COLOUR, *CAPTION_EFFECT_COLOURS))
                for field, spec in specs.items():
                    if "original" in spec:
                        original.setdefault(field, spec["original"])
                original.setdefault(PLACEMENT, AUTOMATIC)
            if element == BACKGROUND_IMAGE:
                for field in (X, Y):
                    original.setdefault(field, specs[field]["original"])
                original.setdefault(PLACEMENT, EXPLICIT)
            if element == BACKDROP_OWNER:
                for field in (X, Y, *PADDING):
                    original.setdefault(field, specs[field]["original"])
                original.setdefault(PLACEMENT, EXPLICIT)
                known.update(BACKDROP_COLOURS)
                for field, spec in BACKDROP_MOTION.items():
                    original.setdefault(field, spec["original"])
            if element in FRAME_OWNERS:
                known.update((*FRAME["colours"], FRAME_TEXTURE))
                for field in (*FRAME_AXES, *FRAME_UVS, *FRAME["numbers"]):
                    original.setdefault(field, specs[field]["original"])
            if element in HIGHLIGHT_OWNERS or element in HIGHLIGHT_SHADOWS:
                known.update(HIGHLIGHT["colours"] if element in HIGHLIGHT_OWNERS else HIGHLIGHT["shadowColours"])
                if element in HIGHLIGHT_OWNERS:
                    known.update((HIGHLIGHT_BORDER, FRAME_TEXTURE))
                for field, spec in specs.items():
                    original.setdefault(field, spec["original"])
            if element in CURSOR_NUMBERS:
                known.update(field for field, owner in CURSOR_COLOURS.items() if element == owner)
                for field, spec in specs.items():
                    original.setdefault(field, spec["original"])
            if element in IMAGE_OWNERS:
                known.update((FRAME_TEXTURE, *RECTANGLE_COLOURS))
                if element != CURSOR_SPRITE:
                    known.add(IMAGE_TINT)
                for field, value in resource_baseline(element).items():
                    if original.setdefault(field, value) != value:
                        raise ValueError("Invalid captured image or mask reference.")
                    known.add(field)
            if element in SOURCE_MOVABLE:
                known.add(PLACEMENT)
                if WIDTH in specs:
                    original.setdefault(SIZING, CONTENT if element in (BACKDROP_OWNER, BACKGROUND_IMAGE) or element in CONTENT_SIZED else FIXED)
                    known.add(SIZING)
            for field in (WIDTH, HEIGHT, *CHILD_NUMBERS, OPACITY, TEXTURE_ADDRESS, TEXTURE_FILTER, IMAGE_FIT,
                          *IMAGE_ALIGNMENT_FIELDS, *IMAGE_CROP_FIELDS, FONT_SIZE,
                          *IMAGE_GEOMETRY["transform"], *IMAGE_GEOMETRY["overflow"], *RECTANGLE_SURFACE,
                          *IMAGE_GEOMETRY["layoutConstraints"], *IMAGE_GEOMETRY["visibility"], *SPRITE_UVS,
                          *IMAGE_SIZE_LIMITS, *INTERACTION_NUMBERS, ASPECT_LOCK):
                spec = specs.get(field, {})
                if "original" in spec and not (element in ROW_IDS and field in BUTTON_DERIVED):
                    original.setdefault(field, spec["original"])
            if element in ROW_IDS:
                original.setdefault(HIT_AREA, SOURCE_HIT)
                for field in (*INSETS, *PADDING):
                    original.setdefault(field, specs[field]["original"])
                known.update({HIT_AREA, *button_creation_defaults("menu-text-button")})
                known.difference_update(BUTTON_DERIVED)
            if element in STANDARD_WORDING_KEYS or element in PROMPT_RESOURCES:
                known.update(TEXT_FIELDS)
            if element in CAPTION_KEYS:
                known.update({*TEXT_FIELDS, TEXT_COLOUR, *CAPTION_EFFECT_COLOURS})
            required = known - {WIDTH, HEIGHT} if element in CONTENT_SIZED | SETTING_SLIDERS else known
            if not required <= original.keys() <= known or (WIDTH in original) != (HEIGHT in original):
                raise ValueError("Incomplete recorded source baseline")
            if element in CAPTION_PARTS and original != {TEXT_MODE:"gxt", TEXT_KEY:CAPTION_PARTS[element][1],
                                                           TEXT_LITERAL:"", TEXT_FORMATTED:"", TEXT_FALLBACK:""}:
                raise ValueError("Invalid original message caption resource.")
            fields(element, original, "runtime")
            if IMAGE_CROP_WIDTH in specs:
                validate_image_layout(element, original, original)
            if original.get(SIZING) == FIXED and WIDTH not in original:
                raise ValueError("Missing recorded source dimensions")
        layout = originals[MAIN]
        # Earlier records captured the three placement defaults only.
        if (not {"menu.startX", "menu.startY", "menu.lineHeight"} <= layout.keys() <= SOURCE_LAYOUT.keys()
                or any(type(value) is not int for value in layout.values())):
            raise ValueError("Invalid recorded source layout")
        for field in ("menu.xMargin", "menu.borderPolicy"):
            layout.setdefault(field, SOURCE_LAYOUT[field])
        fields(MAIN, layout, "runtime")
    else:
        # Earlier schema-1 records have no captured layout. Connect remains
        # read-only; the first accepted transaction persists this baseline.
        state["originals"] = source_originals()

    stores={scope:state.get(key,{}) for scope,key in SCOPE_STORES.items()}
    runtime_revision=state.get("runtimeRevision",state["revision"])
    if (any(not isinstance(store,dict) for store in stores.values()) or type(runtime_revision) is not int
            or not 0<=runtime_revision<=state["revision"]):
        raise ValueError("Invalid saved editor metadata or runtime revision")
    def saved_fields(element, values, scope, definitions):
        fields(element, values, scope)
        if scope == "runtime" and element in RADIO_IMAGES:
            resolve_image(element,{**inherited_fields(definitions,values,element),**values},state["originals"][element])
        if scope == "runtime" and element in RADIO_POLYGONS:
            validate_provider_layout(element,values)
        if scope == "runtime" and element in TOGGLE_ROWS and SHARED_LINK not in values:
            validate_toggle_images(values)
        if scope == "runtime" and (element in (BRIEFS["owner"], STATS["owner"]) or element in SLOT_PANELS or element in BAR_OWNERS or element in PROVIDER_COLOURS):
            layout = {**inherited_fields(definitions,values,element),**values} if element in BAR_OWNERS else values
            validate_provider_layout(element, layout)
        if scope == "runtime" and SHARED_LINK in values:
            values = {**inherited_fields(definitions,values,element),**values}
        if scope == "runtime" and ({ASPECT_LOCK, EDITOR_VISIBLE} & values.keys()):
            raise ValueError("Editor properties belong to the editor journal.")
        if scope == "runtime" and (TRANSLATABLE_FIELDS & values.keys() or (
                element in ROW_IDS and state["originals"][element][PLACEMENT] != EXPLICIT
                and SHARED_LINK not in values and PLACEMENT not in values and (X in values or Y in values))):
            raise ValueError("Upgrade this saved project before connecting. Your edits are safe. "
                             "See “Upgrade an older saved project” in README.md.")
        if scope == "runtime" and authored_instance(element):
            if values:
                instance = values[INSTANCE]
                original = creation_defaults(instance)
                if instance["preset"] in CAPTION_PRESETS:
                    validate_image_limits(values, original)
                if menu_button(instance["preset"]):
                    validate_button_sampling(values, original)
                if menu_button(instance["preset"]) and values.get(SIZING, original[SIZING]) == FIXED:
                    validate_hit_region(values, original, None)
                if instance["preset"] == "container":
                    # Keep the authored radius within the current Container bounds.
                    validate_container_surface(element, values, original, check_radius=IMAGE_FIT in instance["creation"])
                if instance["preset"] == "image":
                    validate_image_layout(element, values, original)
                    validate_image_limits(values, original)
                    validate_image_radius(element, values, {element: original}, {})
            return
        if scope == "runtime" and (values.get(SIZING) == FIXED or WIDTH in values or HEIGHT in values):
            if WIDTH not in state["originals"][element]:
                raise ValueError("Missing recorded source dimensions")
        if scope == "runtime" and element in ROW_IDS:
            validate_button_sampling(values, state["originals"][element])
            if values.get(SIZING) == FIXED:
                validate_hit_region(values, state["originals"][element], None)
        if scope == "runtime" and element in IMAGE_OWNERS:
            validate_image_layout(element, values, state["originals"][element])
        if scope == "runtime" and element in FRAME_OWNERS:
            validate_frame_geometry(values, state["originals"][element])
        if scope == "runtime" and element in TEXTURED_POLYGONS:
            validate_polygon_paint(values, state["originals"][element])
        if scope == "runtime" and element == CURSOR_OWNER:
            validate_cursor_geometry(values, state["originals"][element])
        if scope == "runtime" and (element in IMAGE_LIMIT_OWNERS or element in CONTENT_SIZED):
            validate_image_limits(values, state["originals"][element])
    for scope,store in stores.items():
        for element,values in store.items():
            saved_fields(element,values,scope,stores["shared"])
    if stores["hierarchy"] or any(INSTANCE in values for values in stores["runtime"].values()):
        document_hierarchies(state)
    removed = set(removed_source(state))
    if removed and (removed.intersection(stores["runtime"]) or removed.intersection(stores["editor"])
                    or any(local.get(DEFAULT_FOCUS) in removed or
                           any(local.get(field) in removed or local.get(INSTANCE, {}).get("creation", {}).get(field) in removed
                               for field in FOCUS_DIRECTIONS) for local in stores["runtime"].values())):
        raise ValueError("The project still references a removed source element.")
    validate_screen_layout(effective_geometry_overrides(state, stores["runtime"]), state["originals"], layout_frames(state))
    for element in IMAGE_OWNERS:
        overrides = stores["runtime"]
        local = overrides.get(element, {})
        validate_image_radius(element, {**inherited_fields(stores["shared"],local,element),**local}, state["originals"], overrides,stores["shared"])
    snapshots = state.get("design-snapshots", {})
    checkpoints = state.get("named-checkpoints", {})
    if not isinstance(snapshots, dict) or not isinstance(checkpoints, dict) or len(checkpoints) > 32:
        raise ValueError("Invalid named checkpoint registry.")
    for digest, snapshot in snapshots.items():
        if not isinstance(snapshot, dict) or snapshot.keys() != SCOPE_STORES.keys() or snapshot_id(snapshot) != digest:
            raise ValueError("A retained design snapshot has changed.")
        verify_record(dict(schema=PROJECT_SCHEMA, base=identity, revision=0, originals=state["originals"],
                           **{key: snapshot[scope] for scope, key in SCOPE_STORES.items()}), identity)
    for name, point in checkpoints.items():
        validate_name_input(name)
        if (not isinstance(point, dict) or not isinstance(point.get("snapshot"), str) or point["snapshot"] not in snapshots
                or type(point.get("revision")) is not int or not 0 <= point["revision"] < state["revision"]):
            raise ValueError("A named checkpoint has an invalid revision or design snapshot.")
    historical_assets, historical_designs = {}, {}
    imported_catalogue.set(historical_assets)
    end,at_cursor={},{}
    for index,event in enumerate(history):
        if isinstance(event, dict) and event.get("command") == "checkpoint-rollback":
            if (event.get("scope") != "checkpoint" or not valid_name(event.get("checkpoint-name"))
                    or type(event.get("revision")) is not int or not 0 < event["revision"] <= state["revision"]
                    or any(not isinstance(event.get(edge), str) or event[edge] not in snapshots for edge in ("before", "after"))):
                raise ValueError("Invalid checkpoint rollback entry.")
            before, after = snapshots[event["before"]], snapshots[event["after"]]
            if any(before[scope].get(owner, {}) != value for (scope, owner), value in end.items()):
                raise ValueError("Checkpoint rollback disagrees with the preceding journal.")
            for scope, owner, previous, following in snapshot_changes(before, after):
                key = (scope, owner)
                at_cursor.setdefault(key, previous)
                end[key] = following
                if index < cursor:
                    at_cursor[key] = following
            historical_assets = dict(after["asset"])
            historical_designs = dict(after["shared"])
            imported_catalogue.set(historical_assets)
            continue
        if not isinstance(event,dict) or not {"element","before","after"}<=event.keys():
            raise ValueError("Incomplete authoring journal entry")
        element,before,after=event["element"],event["before"],event["after"]
        scope=event.get("scope","runtime")
        if (not isinstance(element, str) or not isinstance(scope, str) or scope not in SCOPE_STORES or
                not isinstance(before, dict) or not isinstance(after, dict) or
                not isinstance(event.get("command", "set"), str) or event.get("field") is not None and
                not isinstance(event["field"], str) or event.get("time") is not None and
                not isinstance(event["time"], str) or event.get("revision") is not None and
                (type(event["revision"]) is not int or not 0 < event["revision"] <= state["revision"])):
            raise ValueError("Invalid authoring history metadata.")
        grouped = scope == "hierarchy" or any(key in event for key in ("placements", "editorChanges", "bindingChanges"))
        if event.get("field") == SETTING_FIELD:
            if scope != "runtime" or event.get("command") not in ("set", "reset") or element not in SETTING_ROWS:
                raise ValueError("Invalid setting binding history.")
            verify_changed_fields(before, after, {SETTING_FIELD}, SETTING_FIELD, element)
        if "owners" in event and not grouped:
            raise ValueError("Unexpected selection in single-owner authoring history.")
        if event.get("field") == TEXT_MODE and "resetTarget" in event and (
                event.get("command") != "reset" or event["resetTarget"] != "baseline"):
            raise ValueError("A caption Text Mode can only reset to its own baseline.")
        constraint_reset = event.get("command") == "reset-constraints"
        shared_constraint_change = scope == "shared" and (constraint_reset or
            event.get("command") == "shared-set" and event.get("field") in LAYOUT_CONSTRAINTS)
        if constraint_reset and (scope not in ("runtime", "shared") or event.get("fields") != list(LAYOUT_CONSTRAINTS)
                                 or "field" in event or "resetTarget" in event):
            raise ValueError("Invalid Constraints reset history.")
        prompt_group = scope == "runtime" and (
            element in CONDITIONAL_CAPTIONS and event.get("command") in ("shared-apply", "shared-detach") or
            element in CAPTION_RESET_CHILDREN and event.get("command") == "reset" and event.get("field") is None)
        colour_fields = event.get("colourFields")
        if event.get("command") == "replace-colour" or colour_fields is not None:
            if (event.get("command") != "replace-colour" or scope != "runtime" or not isinstance(element,str) or not isinstance(colour_fields,dict)
                    or not isinstance(event.get("placements",{}),dict)
                    or set(colour_fields) != {element, *event.get("placements", {})}
                    or any(not isinstance(fields,list) or not fields or not all(isinstance(field,str) and field in APPEARANCE_FIELDS for field in fields)
                           or len(set(fields)) != len(fields) for fields in colour_fields.values())):
                raise ValueError("Invalid colour replacement history.")
            own_fields = set(colour_fields[element])
            verify_changed_fields(before, after, own_fields | {SHARED_BASELINE}, own_fields)
        if grouped:
            owners = event.get("owners")
            if (not isinstance(owners, list) or not owners or any(not isinstance(key, str) or
                    not (key in (BACKDROP_OWNER, HEADING, LOGO, *ROW_IDS) or authored_instance(key)
                         or scope == "shared" and event.get("field") in TRANSLATABLE_FIELDS and (key in STANDARD_WORDING_KEYS or key in PROMPT_RESOURCES)
                         or prompt_group and (key == element or key in CAPTION_RESET_CHILDREN[element])
                         or scope == "runtime" and event.get("command") in ("set","reset") and event.get("field") == SETTING_FIELD
                            and key in SETTING_ROWS and key.split("/")[0] == element.split("/")[0]
                         or scope == "runtime" and (event.get("command") == "replace-colour" or
                            event.get("command") in ("set","reset") and event.get("field") in STATION_STYLE_FIELDS)
                            and element in RADIO_IMAGES and key in RADIO_IMAGES
                         or scope == "runtime" and event.get("command") == "replace-colour" and key == element == RADIO_OWNER
                         or (scope == "editor" or colour_fields is not None) and key in PARENTS and has_menu_editor_flags(key) and key.split("/")[0] == element.split("/")[0]
                         or shared_constraint_change and key in PARENTS and LAYOUT_CONSTRAINTS.keys() <= FIELDS.get(key, {}).keys()
                         or constraint_reset and scope == "runtime" and key in PARENTS
                         and LAYOUT_CONSTRAINTS.keys() <= FIELDS.get(key, {}).keys() and owner_screen(key) == owner_screen(element)
                         or scope == "runtime" and event.get("command") in ("set", "reset") and
                         key in PARENTS and has_menu_editor_flags(key) and key.split("/")[0] == element.split("/")[0] and
                         supports_owned_selection_field(key, event.get("field"))) for key in owners)
                    or len(set(owners)) != len(owners)):
                raise ValueError("Invalid hierarchy history selection.")
        for store, owner, prior, following in subtree_changes(event):
            saved_fields(owner, prior, store, historical_designs)
            saved_fields(owner, following, store, historical_designs)
            track = (store, owner)
            if track in end and end[track] != prior:
                raise ValueError("Inconsistent duplicated subtree history.")
            at_cursor.setdefault(track, prior)
            end[track] = following
            if index < cursor:
                at_cursor[track] = following
        related = event.get("placements", {})
        relation_scope = "runtime"
        if "bindingChanges" in event:
            related = event["bindingChanges"]
            if (scope != "runtime" or "placements" in event or "editorChanges" in event or not isinstance(related, dict)
                    or not related or element in related or owners != [element, *related] or
                    event.get("command") not in ("behavior", "reset") or event.get("field") != ACTION):
                raise ValueError("Invalid Action selection history.")
        elif "editorChanges" in event:
            related = event["editorChanges"]
            relation_scope = "editor"
            if (scope != "editor" or "placements" in event or not isinstance(related, dict) or not related
                    or element in related or owners != [element, *related]
                    or (event.get("command"),event.get("field")) not in {
                        ("lock","editor.lock"),("set",EDITOR_VISIBLE),("reset",EDITOR_VISIBLE),
                        ("set",ASPECT_LOCK),("reset",ASPECT_LOCK)}):
                raise ValueError("Invalid editor selection history.")
        elif prompt_group and related:
            if (not isinstance(related, dict) or owners != [element, *related] or
                    not CAPTION_RESET_CHILDREN[element].issuperset(related)):
                raise ValueError("Invalid grouped prompt resource links.")
            for pair in related.values():
                if not isinstance(pair, dict) or not all(isinstance(pair.get(edge), dict) for edge in ("before", "after")):
                    raise ValueError("Invalid prompt resource link history.")
                if event["command"] == "reset" and (after or pair["after"]):
                    raise ValueError("Reset to Original must restore the entire prompt.")
                if pair["after"].get(SHARED_LINK) != after.get(SHARED_LINK):
                    raise ValueError("Invalid prompt resource Shared Design.")
        elif scope == "shared" and related and event.get("field") in TRANSLATABLE_FIELDS:
            if (event["command"] not in ("shared-set","shared-reset") or after.get("kind") not in ("caption","button-caption")
                    or not isinstance(related,dict) or owners != list(related)
                    or any(not isinstance(pair,dict) or not isinstance(pair.get("before"),dict)
                        or not isinstance(pair.get("after"),dict) or pair["before"].get(SHARED_LINK) != element
                        or SHARED_CAPTION_KEY in pair["before"] or SHARED_CAPTION_KEY not in pair["after"]
                        for pair in related.values())):
                raise ValueError("Invalid shared caption key history.")
        elif shared_constraint_change and related:
            if (not isinstance(related, dict) or owners != list(related)
                    or any(not isinstance(pair, dict) or not isinstance(pair.get("before"), dict)
                           or not isinstance(pair.get("after"), dict) or pair["before"].get(SHARED_LINK) != element
                           or pair["after"].get(SHARED_LINK) != element for pair in related.values())):
                raise ValueError("Invalid Shared Constraints use history.")
        elif scope == "shared" and related:
            if (event["command"] not in ("shared-set","shared-reset") or event.get("field") != SIZING
                    or after.get("kind") not in ("caption","button-caption") or after["fields"].get(SIZING) != FIXED
                    or owners != list(related) or any(not isinstance(pair,dict) or not isinstance(pair.get("before"),dict)
                        or not isinstance(pair.get("after"),dict) or pair["before"].get(SHARED_LINK) != element
                        or SHARED_FIXED_SIZE in pair["before"] or SHARED_FIXED_SIZE not in pair["after"] for pair in related.values())):
                raise ValueError("Invalid shared caption sizing history.")
        elif not isinstance(related, dict) or related and scope != "hierarchy" and not (
                scope == "runtime" and (event.get("command") in ("move","rotate-selection","resize-selection","set-fields","replace-colour","reset-constraints") or
                    event.get("command") in ("set", "reset") and event.get("field") in SELECTION_FIELDS | {TEXT_MODE}) and element not in related
                and owners == [element, *related]):
            raise ValueError("Invalid placement history.")
        geometry_fields = {SHARED_FIXED_SIZE} if scope == "shared" else {X, Y, PLACEMENT}
        geometry_field = event.get("field")
        if scope == "shared" and geometry_field in TRANSLATABLE_FIELDS:
            geometry_fields = {SHARED_CAPTION_KEY}
        if "bindingChanges" in event:
            geometry_fields = BEHAVIOR_FIELDS
        if relation_scope == "editor":
            geometry_fields = {event["field"]}
            verify_changed_fields(before, after, geometry_fields, event["field"])
        if shared_constraint_change:
            geometry_field = set(LAYOUT_CONSTRAINTS) if constraint_reset else {event["field"]}
            verify_changed_fields(before, after, {"fields"}, geometry_field)
            verify_changed_fields(before.get("fields"), after.get("fields"), geometry_field, geometry_field)
            geometry_fields = {SHARED_CONSTRAINT_BASIS}
        elif constraint_reset:
            geometry_field = set(LAYOUT_CONSTRAINTS)
            geometry_fields = geometry_field | CONSTRAINT_BASIS_FIELDS | {SHARED_BASELINE}
            verify_changed_fields(before, after, geometry_fields, geometry_field, element)
        if event.get("command") in ("move", "rotate-selection", "resize-selection") and scope == "runtime":
            if event["command"] == "move":
                geometry_fields.update(ROW_FLOW_FIELDS)
            elif event["command"] == "rotate-selection":
                geometry_fields.add("transform.rotation")
            elif event["command"] == "resize-selection":
                geometry_fields.update((WIDTH, HEIGHT))
            geometry_field = set(geometry_fields)
            geometry_fields.add(SHARED_BASELINE)
        if event.get("command") in ("set-fields", "shared-set-fields"):
            if "gesture" in event:
                if scope != "shared" or event["command"] != "shared-set-fields" or not before:
                    raise ValueError("Invalid shared gesture history.")
                geometry_field = shared_gesture_keys(event["gesture"], event.get("fields"), before["kind"])
                verify_changed_fields(before, after, {"fields"}, geometry_field)
                verify_changed_fields(before["fields"], after.get("fields"), geometry_field, geometry_field)
            else:
                geometry_field = padding_axis(event.get("fields"))
            geometry_fields = geometry_field | {SHARED_BASELINE}
            if event["command"] == "set-fields":
                verify_changed_fields(before, after, geometry_fields, geometry_field, element)
        if related and scope == "runtime" and event.get("command") in ("set", "reset"):
            if element in RADIO_IMAGES and event["field"] in STATION_STYLE_FIELDS:
                geometry_field = image_source_field(element) if event["field"] == IMAGE_SOURCE else event["field"]
                geometry_fields = {geometry_field, SHARED_BASELINE}
            elif event["field"] == TEXT_MODE:
                geometry_fields = {TEXT_MODE, TEXT_LANGUAGE_MODES, TEXT_CAPTION}
            elif event["field"] in TRANSLATABLE_FIELDS:
                geometry_fields = {TEXT_MODE, TEXT_LANGUAGE_MODES, TEXT_CAPTION, LOCAL_WORDING}
            elif event["field"] in RESOURCE_CAPTION_FIELDS:
                geometry_fields = {event["field"], SHARED_BASELINE}
            elif event["field"] in (X, Y, PLACEMENT):
                geometry_field = {X, Y, PLACEMENT} if event["field"] == PLACEMENT else {event["field"], PLACEMENT}
                geometry_fields = geometry_field | {SHARED_BASELINE} | ROW_FLOW_FIELDS
            elif event["field"] in (WIDTH, HEIGHT, SIZING):
                geometry_field = {WIDTH, HEIGHT, SIZING} if event["field"] == SIZING else {WIDTH, HEIGHT}
                geometry_fields = geometry_field | {SHARED_BASELINE}
            elif event["field"] in LAYOUT_CONSTRAINTS:
                geometry_fields = {event["field"], SHARED_BASELINE, *CONSTRAINT_BASIS[event["field"]]}
            elif (event["field"] in SHARED_IMAGE_FIELDS or event["field"] in SHARED_POLYGON_FIELDS or event["field"] in SELECTION_CAPTION_COLOURS | STATE_OPACITIES | BUTTON_STROKE_FIELDS
                  or event["field"] in SELECTION_CAPTION_LAYOUT_FIELDS | SELECTION_EFFECT_FIELDS | BUTTON_ART_SELECTION | BUTTON_STYLE_FIELDS | {FONT_FACE, *PADDING} | STATE_FONT_FIELDS):
                geometry_fields = {event["field"], SHARED_BASELINE}
            elif event["field"] in SELECTION_FIELDS:
                geometry_fields = {event["field"]}
        if prompt_group and related and event["command"] == "reset":
            # Each recorded resource has its own validated before value and an empty original override.
            geometry_fields = {SHARED_LINK, SHARED_BASELINE, SHARED_CAPTION_KEY, LOCAL_WORDING, TEXT_CAPTION,
                               TEXT_MODE, TEXT_LANGUAGE_MODES, *RESOURCE_CAPTION_FIELDS}
            geometry_field = RESOURCE_CAPTION_FIELDS
        elif prompt_group and related:
            root_fields={SHARED_LINK,SHARED_BASELINE,SHARED_FIXED_SIZE,FONT_FACE,FONT_SIZE,TEXT_COLOUR}
            if event["command"] == "shared-apply":
                root_fields={SHARED_LINK,SHARED_BASELINE,SHARED_FIXED_SIZE}
            verify_changed_fields(before, after, root_fields, shared_fields("caption"), element)
            geometry_fields={SHARED_LINK,SHARED_CAPTION_KEY} if event["command"] == "shared-apply" else {
                SHARED_LINK,SHARED_BASELINE,SHARED_CAPTION_KEY,LOCAL_WORDING,TEXT_CAPTION,*RESOURCE_CAPTION_FIELDS}
            geometry_field=RESOURCE_CAPTION_FIELDS
        elif related and scope == "runtime" and colour_fields is None and not constraint_reset:
            verify_changed_fields(before, after, geometry_fields, geometry_field, element, event.get("language"))
        elif scope == "runtime" and event.get("command") in ("set", "reset") and geometry_field in LAYOUT_CONSTRAINTS:
            verify_changed_fields(before, after, {geometry_field, SHARED_BASELINE, *CONSTRAINT_BASIS[geometry_field]},
                                  geometry_field, element)
        for placed, pair in related.items():
            if not isinstance(pair, dict) or pair.keys() != {"before", "after"} or placed not in owners:
                raise ValueError("Invalid reparented element history.")
            prior, following = pair["before"], pair["after"]
            saved_fields(placed, prior, relation_scope, historical_designs)
            saved_fields(placed, following, relation_scope, historical_designs)
            if shared_constraint_change:
                previous_refs = prior.get(SHARED_CONSTRAINT_BASIS, {})
                following_refs = following.get(SHARED_CONSTRAINT_BASIS, {})
                changed_refs = {key for key in previous_refs.keys() | following_refs.keys()
                                if previous_refs.get(key) != following_refs.get(key)}
                changed_modes = {key for key in geometry_field if before["fields"].get(key) != after["fields"].get(key)}
                if not changed_refs <= changed_modes or not changed_refs <= following_refs.keys():
                    raise ValueError("Shared Constraints history changed an unrelated coordinate reference.")
            if placed in RADIO_IMAGES and event.get("field") == IMAGE_SOURCE and event["command"] in ("set","reset"):
                local_field = image_source_field(placed)
                verify_changed_fields(prior,following,{local_field,SHARED_BASELINE},local_field)
            elif colour_fields is None:
                verify_changed_fields(prior, following, geometry_fields, geometry_field, placed, event.get("language"))
            else:
                own_fields = set(colour_fields[placed])
                verify_changed_fields(prior, following, own_fields | {SHARED_BASELINE}, own_fields)
            placement_key = (relation_scope, placed)
            if placement_key in end and end[placement_key] != prior:
                raise ValueError("Inconsistent placement history.")
            at_cursor.setdefault(placement_key, prior)
            end[placement_key] = following
            if index < cursor:
                at_cursor[placement_key] = following
        saved_fields(element,before,scope,historical_designs)
        if scope == "asset":
            if historical_assets.get(element,{}) != before:
                raise ValueError("Inconsistent image asset history.")
            if after:
                historical_assets[element] = after
            else:
                historical_assets.pop(element,None)
        if event.get("command") == "shared-replace-colour":
            replacement_fields = event.get("fields")
            if (scope != "shared" or not before or not isinstance(replacement_fields,list) or not replacement_fields
                    or not all(isinstance(key,str) and key in shared_fields(before["kind"]) and key in APPEARANCE_FIELDS for key in replacement_fields)
                    or len(set(replacement_fields)) != len(replacement_fields)):
                raise ValueError("Invalid Shared Design colour replacement history.")
            verify_changed_fields(before, after, {"fields"}, set(replacement_fields))
            verify_changed_fields(before["fields"], after.get("fields"), set(replacement_fields), set(replacement_fields))
        if scope == "shared":
            if event.get("command") == "checkpoint" and (before != after or related or "field" in event):
                raise ValueError("A saved checkpoint cannot change a Shared Design.")
            if event.get("command") in ("shared-set", "shared-reset") and "field" in event:
                field = event["field"]
                if not before or not isinstance(field, str) or field not in shared_fields(before["kind"]):
                    raise ValueError("Invalid shared property history.")
                if field in TRANSLATABLE_FIELDS:
                    verify_changed_fields(before,after,{"content"},field)
                    language = event.get("language")
                    if not valid_language(language):
                        raise ValueError("Missing Shared Design caption language.")
                    verify_content_edit(before.get("content",{}),after.get("content",{}),language.casefold(),field)
                else:
                    verify_changed_fields(before, after, {"fields"}, field)
                    following = after.get("fields")
                    if before["kind"] == "slider" and field in SLIDER_SPAN_FIELDS:
                        if not isinstance(following, dict):
                            raise ValueError("Invalid slider geometry history.")
                        expected = before["fields"].copy()
                        reset = event["command"] == "shared-reset"
                        baseline = before["baseline"]
                        if reset and field not in baseline:
                            expected.pop(field, None)
                        elif not reset and field not in following:
                            raise ValueError("Invalid slider geometry history.")
                        else:
                            expected[field] = (baseline if reset else following)[field]
                        reconcile_slider_span(expected, baseline, field, reset=reset)
                        verify_changed_fields(expected, following, set(), field)
                    else:
                        verify_changed_fields(before["fields"], following, {field}, field)
            historical_designs[element] = after
        saved_fields(element,after,scope,historical_designs)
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
    imported_catalogue.set(stores["asset"])
    for element, local in state["overrides"].items():
        preset = local.get(INSTANCE, {}).get("preset")
        if not local.get(ACTION) or visual_state_kind(element, preset) != "image":
            continue
        original = creation_defaults(local[INSTANCE]) if preset else state["originals"][element]
        effective = {**inherited_fields(state.get("sharedDesigns", {}), local, element), **local}
        if effective.get(HIT_AREA, original[HIT_AREA]) == INSET_HIT:
            validate_visual_hit(element, effective, original, None)
    validate_shared_links(state)
    validate_flow_tree(state)
    return state



def migrate_container_record(state):
    """Migrate Group and Panel while the newly parsed journal is still private."""
    counts = {"group": 0, "panel": 0, "sharedDesign": 0}

    def visit(value):
        if isinstance(value, list):
            for child in value:
                visit(child)
            return
        if not isinstance(value, dict):
            return
        instance = value.get(INSTANCE)
        if isinstance(instance, dict) and instance.get("preset") in ("group", "panel"):
            old = instance["preset"]
            original = instance.get("creation")
            if not isinstance(original, dict):
                raise ValueError("The saved container migration has no creation defaults.")
            defaults = deepcopy({field: value for field, value in PRESETS["container"]["defaults"].items()
                                 if field not in LAYOUT_CONSTRAINTS})
            if old == "group":
                defaults.update({SIZING: CONTENT, WIDTH: 0, HEIGHT: 0,
                                 SIZE_POLICY[WIDTH]: CONTENT, SIZE_POLICY[HEIGHT]: CONTENT})
            else:
                defaults.update({X: 160, Y: 180, WIDTH: 320, HEIGHT: 88, SIZING: FIXED,
                                 "surface.fill": 1, "surface.color": [255, 255, 255, 255]})
            defaults.update(original)
            instance["preset"] = "container"
            instance["creation"] = defaults
            counts[old] += 1
        if value.get("kind") in ("group", "panel") and {"fields", "baseline", "name"} <= value.keys():
            value["kind"] = "container"
            counts["sharedDesign"] += 1
        for child in value.values():
            visit(child)

    snapshots = state.get("design-snapshots", {})
    for key, content in state.items():
        if key != "design-snapshots":
            visit(content)
    digests = {}
    for digest, snapshot in snapshots.items():
        prior = snapshot_id(snapshot)
        visit(snapshot)
        current = snapshot_id(snapshot)
        if prior != current:
            if prior != digest:
                raise ValueError("The saved checkpoint geometry differs from its digest.")
            digests[digest] = current
    if digests:
        state["design-snapshots"] = {digests.get(digest, digest): snapshot for digest, snapshot in snapshots.items()}
        for point in state.get("named-checkpoints", {}).values():
            point["snapshot"] = digests.get(point["snapshot"], point["snapshot"])
        for event in state.get("history", []):
            if event.get("command") == "checkpoint-rollback":
                for edge in ("before", "after"):
                    event[edge] = digests.get(event[edge], event[edge])
    return counts

def migrate_caption_record(state):
    try:
        return local_caption_modes(state, source_modes=dict.fromkeys(CAPTION_KEYS, "gxt"),
                                   caption_presets=CAPTION_PRESETS, valid_language=valid_language)
    except (AttributeError, KeyError, TypeError) as error:
        raise ValueError("Invalid saved caption mode project or undo history.") from error


def preserve_destination_caption_resources(state):
    """Pin GXT resources formerly excluded from a destination's linked source style."""
    try:
        return _pin_destination_resources(state)
    except (AttributeError, KeyError, TypeError) as error:
        raise ValueError("Invalid saved destination caption project or undo history.") from error


def preserve_standard_row_positions(state):
    """Earlier standard rows ignored geometry in a linked caption definition."""
    try:
        return _pin_standard_row_positions(state)
    except (AttributeError, KeyError, TypeError) as error:
        raise ValueError("Invalid saved source row geometry or undo history.") from error


def _pin_standard_row_positions(state):
    originals = state.get("originals", {})
    ignored = {}
    for owner in STANDARD_ROWS:
        original = originals.get(owner, {})
        fields = set() if PLACEMENT in original else set(CAPTION_POSITION)
        if owner in SETTING_SLIDERS and SIZING not in original:
            fields.update(CAPTION_SIZE)
            fields.add(CAPTION_OVERFLOW)
        if fields:
            ignored[owner] = fields
    previous = ignored.keys()
    if not previous:
        return False
    definitions = list(state.get("sharedDesigns", {}).items())
    records = list(state.get("overrides", {}).items())
    snapshots = state.get("design-snapshots", {})
    for digest, snapshot in snapshots.items():
        if snapshot_id(snapshot) != digest:
            raise ValueError("The saved checkpoint geometry is unreadable.")
        definitions.extend(snapshot["shared"].items())
        records.extend(snapshot["runtime"].items())
    for event in state.get("history", []):
        scope, owner = event.get("scope", "runtime"), event.get("element")
        if scope == "shared":
            definitions.extend((owner, event[edge]) for edge in ("before", "after"))
        elif scope == "runtime" and owner in previous:
            records.extend((owner, event[edge]) for edge in ("before", "after"))
        for owner, pair in event.get("placements", {}).items():
            if owner in previous:
                records.extend((owner, pair[edge]) for edge in ("before", "after"))
    formerly_ignored = {}
    for design, definition in definitions:
        for layer in ("baseline", "fields"):
            formerly_ignored.setdefault(design, set()).update((CAPTION_POSITION | CAPTION_SIZE | {CAPTION_OVERFLOW}) & definition.get(layer, {}).keys())
    changed = False
    for owner, local in records:
        if owner not in previous or SHARED_LINK not in local:
            continue
        prior = local.get(SHARED_BASELINE, [])
        if SHARED_BASELINE in local and (not isinstance(prior, list) or not prior
                or any(not isinstance(field, str) for field in prior) or sorted(set(prior)) != prior):
            raise ValueError("Invalid Shared Design baseline overrides.")
        pins = set(prior)
        missing = (formerly_ignored.get(local[SHARED_LINK], set()) & ignored[owner]).difference(local, pins)
        if missing:
            local[SHARED_BASELINE] = sorted(pins | missing)
            changed = True
    if changed and snapshots:
        digests = {key: snapshot_id(value) for key, value in snapshots.items()}
        state["design-snapshots"] = {digests[key]: value for key, value in snapshots.items()}
        for point in state.get("named-checkpoints", {}).values():
            point["snapshot"] = digests[point["snapshot"]]
        for event in state.get("history", []):
            if event.get("command") == "checkpoint-rollback":
                for edge in ("before", "after"):
                    event[edge] = digests[event[edge]]
    return changed


def _pin_destination_resources(state):
    originals = state.get("originals", {})
    previous = {owner for owner in STANDARD_WORDING_KEYS if not TEXT_FIELDS.intersection(originals.get(owner, {}))}
    if not previous:
        return False

    definitions = list(state.get("sharedDesigns", {}).items())
    snapshots = list(state.get("overrides", {}).items())
    for event in state.get("history", []):
        if event.get("scope", "runtime") == "shared":
            definitions.extend((event["element"], event[edge]) for edge in ("before", "after"))
        if event.get("scope", "runtime") == "runtime" and event["element"] in previous:
            snapshots.extend((event["element"], event[edge]) for edge in ("before", "after"))
        for owner, pair in event.get("placements", {}).items():
            if owner in previous:
                snapshots.extend((owner, pair[edge]) for edge in ("before", "after"))

    resource_fields = {}
    for design, definition in definitions:
        for layer in ("fields", "baseline"):
            fields = RESOURCE_CAPTION_FIELDS.intersection(definition.get(layer, {}))
            if fields:
                resource_fields.setdefault(design, set()).update(fields)
    changed = False
    for owner, local in snapshots:
        if owner not in previous:
            continue
        fields = resource_fields.get(local.get(SHARED_LINK), set())
        # Local values already take precedence. An existing reset pin does too.
        pins = local.get(SHARED_BASELINE, [])
        if SHARED_BASELINE in local and (not isinstance(pins, list) or not pins or
                                       any(not isinstance(field, str) for field in pins) or sorted(set(pins)) != pins):
            raise ValueError("Invalid Shared Design baseline overrides.")
        missing = fields.difference(local, pins)
        if missing:
            local[SHARED_BASELINE] = sorted({*pins, *missing})
            changed = True
    if changed:
        include_caption_baselines(originals)
    return changed


def migrate_saved_record(state):
    if not isinstance(state, dict) or type(state.get("schema")) is not int:
        raise ValueError("Invalid Studio project schema. Existing edits are preserved.")
    conversions = []
    try:
        if state["schema"] == 1:
            state = migrate_caption_record(state)
            conversions.append("local-caption-mode")
        if migrate_layout_constraints(state, snapshot_id):
            conversions.append("layout-constraints")
        if state["schema"] == CONSTRAINTS_SCHEMA:
            migrate_constraint_defaults(state, {owner: {field: fields[field]["original"] for field in LAYOUT_CONSTRAINTS
                                                        if field in fields} for owner, fields in FIELDS.items()})
            conversions.append("constraint-defaults")
        counts = migrate_container_record(state)
        if any(counts.values()):
            conversions.append("container-cutover")
    except (AttributeError, KeyError, TypeError) as error:
        raise ValueError("Invalid saved layout project or undo history. Existing edits are preserved.") from error
    if preserve_destination_caption_resources(state):
        conversions.append("destination-caption-resources")
    if preserve_standard_row_positions(state):
        conversions.append("standard-row-positions")
    return state, conversions


def open_record(folder,identity):
    path=folder/"installation.json"
    backup=folder/"installation.previous.json"

    def prepare(target):
        plain(target)
        raw=target.read_bytes()
        state, conversions = migrate_saved_record(read_authoring_json(raw.decode("utf-8")))
        verify_record(state, identity)
        return target, raw, state, conversions

    def retain(record):
        target, raw, _, conversions = record
        digest = hashlib.sha256(raw).hexdigest()
        for conversion in conversions:
            archive = windows_io_path(folder / f"{target.name}.pre-{conversion}-{digest}.json")
            if not os.path.lexists(archive):
                write_authoring_bytes(archive, raw)
            plain(archive)
            if archive.read_bytes() != raw:
                raise ValueError("The retained pre-cutover record differs")

    def read(target):
        current = prepare(target)
        if current[3]:
            pending = [current]
            if target == path and backup.exists():
                # Validate and retain both inputs before replacing either journal.
                try:
                    pending.insert(0, prepare(backup))
                except (json.JSONDecodeError, UnicodeDecodeError):
                    # A valid primary can still open with a damaged recovery copy.
                    retain((backup, backup.read_bytes(), None, current[3]))
            for record in pending:
                retain(record)
            for filename, _, migrated, conversions in pending:
                if conversions:
                    save(filename, migrated)
        return current[2]

    if path.exists():
        try:
            return read(path)
        except (json.JSONDecodeError,UnicodeDecodeError):
            if not backup.exists():
                raise ValueError("Unreadable Studio record. The existing file was preserved.")
    if backup.exists():
        restored = read(backup)
        if path.exists():
            data=path.read_bytes()
            archive=folder/("unreadable-"+hashlib.sha256(data).hexdigest()+".json")
            if not archive.exists():
                with archive.open("xb") as handle:
                    handle.write(data)
            plain(archive)
            if archive.read_bytes()!=data:
                raise ValueError("The retained recovery copy differs")
        save(path,restored)
        return restored
    if any(item.name!="authoring.lock" for item in folder.iterdir()):
        raise ValueError("The installation record is missing from an existing Studio data folder")
    initial=dict(schema=PROJECT_SCHEMA,base=identity,revision=0,overrides={},originals=source_originals())
    save(path,initial)
    return initial


def edit_element(request, state, root, dictionaries, *, refresh_constraint_reference=False):
    command = request["command"]
    element = request["element"]
    field = request.get("field")
    is_caption = field in TEXT_FIELDS and command in ("set", "reset")
    if element in PROMPT_RESOURCES and not is_caption:
        raise ValueError("Choose a caption property for this message resource.")
    is_appearance = field in APPEARANCE_FIELDS and command in ("set", "reset")
    is_font_edit = (field == FONT_FACE or field in STATE_FONT_FIELDS) and command in ("set", "reset")
    before = state["overrides"].get(element, {})
    instance = before.get(INSTANCE)
    image_instance = instance and instance["preset"] == "image"
    if element == BACKDROP_OWNER:
        if (command in ("move", "resize") or field in BACKDROP_LAYOUT_FIELDS) and element not in hierarchy_projection(state)["available"]:
            raise ValueError("Unlock the Menu Backdrop and its parts before transforming it.")
    if (instance and instance["preset"] == "container" and
            (command in ("move", "resize") or field in {X, Y, WIDTH, HEIGHT, *CONTAINER_LAYOUT["container"],
                                                        *AXIS_POLICIES, *PADDING, *LAYOUT_CONSTRAINTS, *IMAGE_GEOMETRY["transform"]} or
             command == "reset" and field is None) and element not in hierarchy_projection(state)["available"]):
        raise ValueError(f"Unlock the {PRESETS[instance['preset']]['label']} and its descendants before transforming it.")
    if (not instance and element not in FIELDS and element != MAIN
            and not (element == HEADING and (is_caption or is_appearance or is_font_edit or command == "reset" and field is None))):
        raise ValueError("Unknown element instance")
    originals = {**state["originals"], element: creation_defaults(instance)} if instance else state["originals"]
    if element in ROW_IDS and field == CAPTION_OVERFLOW:
        originals = {**originals, element: {**originals[element], CAPTION_OVERFLOW: row_overflow_baseline(element, state)}}
    original = originals[element]
    definitions = state.get("sharedDesigns", {})
    inherited = inherited_fields(definitions, before, element)
    kind = shared_kind(element, instance and instance["preset"])
    shared_key = shared_image_key(element, field) if kind == "image" else (
        IMAGE_SOURCE if kind == "radio-station" and field == image_source_field(element) else field)
    if (kind == "image" and SHARED_LINK in before and field in SHARED_IMAGE_FIELDS
            and shared_key is None and command in ("set", "reset")):
        raise ValueError("This image property belongs to a different source draw.")
    if ABSOLUTE in original and (command in ("move", "resize") or command == "set" and field in (X, Y, PLACEMENT)
                                or command in ("set", "reset") and field in LAYOUT_CONSTRAINTS):
        parent = layout_parent(state, element)
        if parent.get(FLOW, FREE) != FREE and not before.get(ABSOLUTE, inherited.get(ABSOLUTE, original[ABSOLUTE])):
            if command != "resize":
                raise ValueError("Use absolute placement to edit a position supplied by the parent flow.")
            if isinstance(request.get("box"), dict):
                _, x, y = geometry(element, effective_geometry_overrides(state), originals, layout_frames(state))
                request = {**request, "box": {**request["box"], "x": x, "y": y}}
    if instance and instance["preset"] in CONTAINERS and command == "resize":
        active = {**original, **inherited, **before}
        if any(active[policy] != FIXED for policy in AXIS_POLICIES):
            raise ValueError("Use Fixed width and height for a box resize.")
    custom_size = container_field_edit(request, state, before, original, inherited)
    if kind == "container" and command in ("set", "reset") and field is not None:
        if field not in original and field not in {RUNTIME_CONDITION, *LAYOUT_CONSTRAINTS}:
            raise ValueError("This property is unavailable for Container.")
        if command == "set":
            validate_container_edit(field, {**original, **inherited, **before})
    if field in FREE_IMAGE_LAYOUT and kind == "image" and field not in numeric_fields(element, instance and instance["preset"]):
        raise ValueError("This image uses its owner’s layout.")
    if field in IMAGE_SIZE_LIMITS:
        if field not in original:
            raise ValueError("This element has no editable size bounds.")
        if command == "set" and before.get(SIZING, inherited.get(SIZING, original.get(SIZING, FIXED))) != FIXED:
            raise ValueError("Select Fixed sizing before editing size limits.")
    if command == "set" and field == CAPTION_OVERFLOW and kind in ("caption", "button-caption"):
        if before.get(SIZING, inherited.get(SIZING,original.get(SIZING))) != FIXED:
            raise ValueError("Select Fixed sizing before editing caption overflow.")
    linked_field = SHARED_LINK in before and shared_key in shared_fields(kind)
    if ((element in RADIO_IMAGES or element == RADIO_OWNER and field in RADIO["fields"].keys() | RADIO["colours"].keys())
            and command == "reset" and request.get("resetTarget") == "shared" and not linked_field):
        raise ValueError("Link a compatible Shared Design before resetting to Shared.")
    if field in MAP_HEADING_FIELDS and element != MAP_HEADING:
        raise ValueError("Choose the Legend Heading to edit its position.")
    if element != RADIO_OWNER and (field in RADIO["fields"] or field in RADIO["colours"]):
        raise ValueError("Choose the Radio Selector to change its carousel.")
    caption_position = kind in ("caption", "button-caption") and X in original
    if field == TEXT_MODE and command == "reset" and request.get("resetTarget", "baseline") != "baseline":
        raise ValueError("Text Mode resets to the original or creation mode for this language.")
    if field in LAYOUT_CONSTRAINTS and command in ("set", "reset"):
        values = constraint_edit(request, before, original, inherited, linked=linked_field, preset=instance and instance["preset"],
                                 refresh_constraint_reference=refresh_constraint_reference)
    elif element in KEY_CELLS and field in KEY_CELL_STATES and command in ("set", "reset"):
        if linked_field:
            values = reset_shared_field(request if command == "reset" else {**request, "resetTarget":"shared"}, before, original)
            if command == "set":
                validate_appearance_field(element, field, request.get("value"))
                values[field] = request["value"]
        else:
            values = appearance_edit(request, before, original)
    elif field in VALUE_LAYOUT and command in ("set", "reset"):
        if field not in FIELDS.get(element, {}):
            raise ValueError("Choose a compatible setting value or save-slot date.")
        if command == "reset" and request.get("resetTarget") == "shared" and not linked_field:
            raise ValueError("Link a compatible Shared Design before resetting to Shared.")
        values = reset_shared_field(request if command == "reset" else {**request, "resetTarget":"shared"}, before, original) if linked_field else dict(before)
        if command == "set":
            entered = authored_number(element, field, request.get("value"))
            if linked_field or field == VALUE_GAP:
                values[field] = entered
            else:
                store_field(values, original, field, entered)
        elif not linked_field:
            values.pop(field, None)
    elif field in TOGGLE_FIELDS and command in ("set", "reset"):
        if element not in TOGGLE_ROWS:
            raise ValueError("Choose a Toggle to edit its presentation.")
        if command == "reset" and request.get("resetTarget") == "shared" and not linked_field:
            raise ValueError("Link a compatible Shared Design before resetting to Shared.")
        if linked_field:
            values = reset_shared_field(request if command == "reset" else {**request, "resetTarget":"shared"}, before, original)
        else:
            values = {key: value for key, value in before.items() if key != field}
        if command == "set":
            entered = shared_value("caption", field, request.get("value"), authored=True)
            if linked_field:
                values[field] = entered
            else:
                store_field(values, original, field, entered)
    elif visual_state_field(element, instance and instance["preset"], field) and command in ("set", "reset"):
        if command == "set":
            if not before.get(ACTION):
                raise ValueError("Assign an Action before editing interaction states.")
            base = BUTTON_STATE_BASE[field]
            effective = {**original, **inherited, **before}
            if kind == "image":
                validate_image_surface_edit(base, effective)
            elif base in CAPTION_EFFECT_COLOURS:
                validate_caption_effect_dependency(field, effective, original)
            value = shared_value(kind, field, request.get("value"), authored=True)
            values = reset_shared_field({**request, "resetTarget": "shared"}, before, original) if linked_field else dict(before)
            values[field] = value
        elif linked_field:
            values = reset_shared_field(request, before, original)
        else:
            if request.get("resetTarget") == "shared":
                raise ValueError("Link a compatible Shared Design before resetting to Shared.")
            values = dict(before)
            values.pop(field, None)
    elif linked_field and field in TRANSLATABLE_FIELDS and is_caption and field in original:
        language = active_caption_language(state,dictionaries()[0],request)
        content = resolved_caption_content(state,element,before)
        active_mode = saved_caption_mode(content,original,state)
        shared_reset = command == "reset" and request.get("resetTarget") == "shared"
        change = request
        if command == "set" and CAPTION_CONTENT.get(active_mode) != field:
            raise ValueError("Switch Text Mode before editing this field.")
        if command == "reset" and not shared_reset:
            change = {**request,"command":"set","value":baseline_wording(before,original,language,field)}
        if change["command"] == "set":
            validate_caption_field(field,change.get("value"))
        values = translation_edit(change,state,dict(before),*dictionaries())
        mark_local_wording(values, language, field, not shared_reset)
    elif linked_field and (kind in SOURCE_STYLE or element == MAP_HEADING and field in MAP_HEADING_FIELDS or kind == "caption" and element == RADIO_OWNER
                           and (field in RADIO["fields"] or field in RADIO["colours"])) and command in ("set","reset"):
        if command == "reset":
            values = reset_shared_field(request,before,original)
        else:
            value = shared_value(kind,shared_key,request.get("value"),authored=True)
            if kind == "radio-station" and shared_key == IMAGE_SOURCE:
                validate_reference(element,field,value)
            values = reset_shared_field({**request,"resetTarget":"shared"},before,original)
            dimensions = ("sp.cursor.width","sp.cursor.height") if kind == "cursor" else (WIDTH,HEIGHT)
            if kind == "backdrop" and field in (WIDTH, HEIGHT) and before.get(SIZING,inherited.get(SIZING,original[SIZING])) != FIXED:
                raise ValueError("Select Fixed sizing before editing dimensions.")
            if kind in ("backdrop","cursor") and field in dimensions and state.get("editor",{}).get(element,{}).get(ASPECT_LOCK):
                effective = {**original,**inherited,**before}
                adjusted = {}
                store_dimension(element,adjusted,effective,field,value,dimensions,True)
                peer = dimensions[1] if field == dimensions[0] else dimensions[0]
                if peer in adjusted:
                    values[peer] = adjusted[peer]
                    pinned = set(values.get(SHARED_BASELINE,())) - {peer}
                    if pinned: values[SHARED_BASELINE] = sorted(pinned)
                    else: values.pop(SHARED_BASELINE,None)
            values[field] = value
    elif linked_field and field in RESOURCE_CAPTION_FIELDS and is_caption and field in original:
        if command == "reset":
            values = reset_shared_field(request,before,original)
            # An unassigned new Text or Button uses its own empty resource slot.
            if field == TEXT_KEY and values.get(field) == "":
                values.pop(field)
                values[SHARED_BASELINE] = sorted({*values.get(SHARED_BASELINE, ()), field})
        else:
            if saved_caption_mode({**inherited, **before},original,state) != "gxt":
                raise ValueError("Switch Text Mode before editing this field.")
            value = request.get("value")
            validate_caption_field(field,value)
            if field == TEXT_KEY:
                language = active_caption_language(state,dictionaries()[0],request)
                validate_resource_caption(value,language,verified_english(root)[1],dictionaries,state)
            values = {**reset_shared_field({**request,"resetTarget":"shared"},before,original),field:value}
    elif custom_size is not None:
        values = custom_size
    elif (linked_field and caption_position and field in (WIDTH,HEIGHT) and command == "reset"
          and "resetTarget" not in request and field not in definitions[before[SHARED_LINK]]["fields"]
          and SHARED_FIXED_SIZE not in before):
        values = dict(before)
        values.pop(field,None)
    elif linked_field and caption_position and field == SIZING and command in ("set","reset"):
        if command == "reset":
            values = reset_shared_field(request,before,original)
        else:
            mode = shared_value(kind,SIZING,request.get("value"),authored=True)
            values = reset_shared_field({**request,"resetTarget":"shared"},before,original)
            if mode == FIXED and before.get(SIZING,inherited.get(SIZING,original[SIZING])) == CONTENT and not (
                    SHARED_FIXED_SIZE in before or WIDTH in before or HEIGHT in before):
                seeded = size_edit({**request,"value":mode},dict(before),original)
                values.update({axis:seeded[axis] for axis in (WIDTH,HEIGHT) if axis in seeded})
            values[SIZING] = mode
    elif linked_field and caption_position and field in CAPTION_POSITION and command in ("set", "reset"):
        resolved = effective_geometry_overrides(state)
        mode, x, y = geometry(element, resolved, originals, layout_frames(state))
        if command == "reset":
            values = reset_shared_field(request, before, original)
        elif field == PLACEMENT:
            selected = request.get("value")
            if type(selected) is not int or selected not in placement_choices(element):
                raise ValueError("Unsupported Placement for this caption.")
            values = {**reset_shared_field({**request, "resetTarget": "shared"}, before, original), field: selected}
            for axis, coordinate in ((X, x), (Y, y)):
                if axis not in resolved.get(element, {}) and selected == EXPLICIT and mode != EXPLICIT:
                    values[axis] = authored_number(element, axis, coordinate, instance and instance["preset"])
        else:
            if mode != EXPLICIT:
                raise ValueError("Switch Placement before editing a calculated coordinate.")
            value = authored_number(element, field, request.get("value"), instance and instance["preset"])
            values = {**reset_shared_field({**request, "resetTarget": "shared"}, before, original), field: value}
    elif linked_field and command in ("set", "reset"):
        if command == "set" and field == TEXTURE_ADDRESS and request.get("value") == 4:
            raise ValueError("Use Reset to restore the original texture addressing.")
        if (command == "set" and field in IMAGE_ALIGNMENT_FIELDS and IMAGE_FIT in original and
                before.get(IMAGE_FIT, inherited.get(IMAGE_FIT, original[IMAGE_FIT])) == IMAGE_STRETCH):
            raise ValueError("Choose a fitting mode other than Stretch before editing image alignment.")
        button_style = kind == "button-caption" and field in SHARED_BUTTON_FIELDS
        caption_style = (kind == "caption" and field in (TEXT_COLOUR, OPACITY, *HELPER_FIELDS)
                         or kind == "caption" and field in HEADING_PASS
                         or kind in ("caption", "button-caption") and field in CAPTION_SIZE | SHARED_CAPTION_LAYOUT_FIELDS | CAPTION_EFFECT_FIELDS | LAYOUT_CONSTRAINTS.keys() | CAPTION_TRANSFORMS.keys() | {FONT_SCALE_X, CAPTION_OVERFLOW, *PADDING})
        if field in HEADING_PASS and not heading_pass_owner(element, before):
            raise ValueError("This element has no Heading second shadow pass.")
        if caption_style and field not in original:
            raise ValueError("This source caption uses its registered appearance.")
        if button_style:
            validate_button_owner(element, instance and instance["preset"])
        elif kind not in ("image", "container", "polygon") and field not in IMAGE_SIZE_LIMITS and field != FONT_SIZE and not caption_style:
            validate_font_owner(element, field, instance and instance["preset"])
        if command == "set" and kind == "polygon":
            validate_polygon_material_edit(field, request["value"], {**original, **inherited, **before})
        if command == "set" and kind == "image":
            validate_image_surface_edit(field, {**original, **inherited, **before})
        if command == "set" and button_style:
            explicit = button_edit(request, before, original, instance and instance["preset"],
                                   inherited, retain_override=True)[field]
            values = {**reset_shared_field({**request, "resetTarget": "shared"}, before, original), field: explicit}
        elif command == "set" and kind in ("image","caption","button-caption") and field in (WIDTH, HEIGHT):
            active = {**original, **inherited, **before}
            if active[SIZING] != FIXED:
                raise ValueError("Select Fixed sizing before editing a dimension.")
            value = shared_value(kind, field, request["value"], authored=True)
            locked = state.get("editor", {}).get(element, {}).get(ASPECT_LOCK) == 1
            adjusted = dict(before)
            store_dimension(element, adjusted, active, field, value, (WIDTH, HEIGHT), locked)
            values = {**reset_shared_field({**request, "resetTarget": "shared"}, before, original), field: value}
            peer = HEIGHT if field == WIDTH else WIDTH
            if locked and adjusted.get(peer, active[peer]) != active[peer]:
                values[peer] = adjusted[peer]
        elif command == "set":
            value = (shared_value(kind, shared_key, request.get("value"), authored=True)
                     if kind in ("image", "container", "polygon") or field in IMAGE_SIZE_LIMITS or caption_style else
                     shared_font_value(element, field, request.get("value"), instance and instance["preset"], authored=True))
            values = {**reset_shared_field({**request, "resetTarget": "shared"}, before, original), field: value}
        else:
            values = reset_shared_field(request, before, original)
    elif command == "reset" and request.get("resetTarget") == "shared":
        raise ValueError("Link a compatible Shared Design before resetting to Shared.")
    elif field == SETTING_FIELD and command in ("set", "reset"):
        source = SETTING_ROWS.get(element)
        if not source:
            raise ValueError("Choose a control with a setting binding.")
        value = source["id"] if command == "reset" else request.get("value")
        validate_setting_assignment(element, value)
        values = {key: item for key, item in before.items() if key != SETTING_FIELD}
        if value != source["id"]:
            values[SETTING_FIELD] = value
    elif command == "behavior" or command == "reset" and field == ACTION:
        if not can_assign_menu_navigation(instance and instance["preset"], element):
            raise ValueError("This element's Action is unavailable for assignment.")
        target = request.get("target")
        if command == "reset":
            binding = (instance or {}).get("binding", {})
        elif "action" in request:
            if "target" in request:
                raise ValueError("A parameterless command cannot have a Target Screen.")
            binding = {ACTION: request["action"], TRIGGER: "activate"}
            validate_binding(binding, instance and instance["preset"], element)
        elif "target" not in request:
            raise ValueError("Choose a registered Action.")
        elif target is None:
            binding = {ACTION: None} if element in SOURCE_BINDINGS else {}
        else:
            binding = {ACTION: CHANGE_MENU, TRIGGER: "activate", TARGET: target}
            validate_binding(binding, instance and instance["preset"], element)
        if binding == SOURCE_BINDINGS.get(element):
            binding = {}
        values = {**{key: value for key, value in before.items() if key not in BEHAVIOR_FIELDS}, **binding}
    elif element in MAP_FIELDS and field in MAP_FIELDS[element] and command in ("set","reset"):
        value = original[field] if command == "reset" else authored_number(element,field,request["value"])
        values = dict(before)
        store_field(values,original,field,value)
    elif element in RADIO_IMAGES and field in STATION_TINTS and command in ("set","reset"):
        values = dict(before)
        if command == "reset":
            values.pop(field,None)
        else:
            value = request.get("value")
            validate_appearance_field(element,field,value)
            store_field(values,original,field,value)
    elif command in ("set", "reset") and (field in BUTTON_STATE_BASE or field == BUTTON_ART or
            (element in ROW_IDS or instance and menu_button(instance["preset"])) and
            field in BUTTON_NUMBERS.keys() | BUTTON_RESOURCES | BUTTON_COLOURS | BUTTON_SAMPLING.keys()):
        values = button_edit(request, before, original, instance and instance["preset"], inherited)
    elif is_caption:
        if (not instance or instance["preset"] in ("image", "container")) and element not in SOURCE_WORDING_KEYS:
            raise ValueError("This element has no editable caption.")
        _, english = verified_english(root)
        values = caption_edit(request, before, original, english, state, dictionaries)
    elif instance and instance.get("source") == HEADING and field in HEADING_OFFSETS | {HEADING_SHADOW_COLOUR}:
        if field == HEADING_SHADOW_COLOUR:
            values = appearance_edit({**request, "element": HEADING}, before, original)
        else:
            values = dict(before)
            if command == "set":
                store_field(values, original, field, authored_number(HEADING, field, request["value"]))
            else:
                values.pop(field, None)
    elif element == SKIN["preview"] and field in (X,Y,WIDTH,HEIGHT) and command in ("set","reset"):
        values = dict(before)
        if command=="set":
            store_field(values,original,field,authored_number(element,field,request["value"]))
        else:
            values.pop(field,None)
    elif field in SKIN["resources"] and command in ("set","reset"):
        value = request.get("value") if command == "set" else original[field]
        validate_skin_reference(element,field,value)
        values = dict(before)
        store_field(values,original,field,value)
    elif field == OUTRO_IMAGE and command in ("set", "reset"):
        value = request.get("value") if command == "set" else STOCK_OUTRO_IMAGE
        validate_outro_reference(element, value)
        values = dict(before)
        store_field(values, original, field, value)
    elif is_appearance:
        values = appearance_edit(request, before, original)
    elif is_font_edit:
        values = font_edit(request, before, original, instance and instance["preset"])
    elif command in ("set", "reset") and (
            field == RUNTIME_CONDITION and visual_condition_owner(element, instance and instance["preset"])
            or interaction_owner(element, instance and instance["preset"]) and field in INTERACTION_FIELDS - {DEFAULT_FOCUS}
            or element == MAIN and field == DEFAULT_FOCUS):
        values = interaction_edit(request, before, original, state)
    elif element in RADIO_IMAGES and field == RADIO_SELECTED_ART and command in ("set","reset"):
        value = request.get("value") if command == "set" else None
        validate_reference("",IMAGE_SOURCE,value,authored=True)
        values = dict(before)
        store_field(values,original,field,value)
    elif element in RADIO_IMAGES and field in RESOURCE_FIELDS and command in ("set","reset"):
        value = original.get(field) if command=="reset" else request.get("value")
        validate_reference(element,field,value)
        values = dict(before)
        store_field(values,original,field,value)
        resolve_image(element,{**inherited,**values},original)
    elif element in RADIO_IMAGES and field in STATION_FIELDS and command in ("set","reset"):
        values = dict(before)
        if command == "reset":
            values.pop(field,None)
        else:
            store_field(values,original,field,authored_number(element,field,request.get("value")))
    elif field in SETTING_BARS["images"] and command in ("set","reset"):
        if element not in BAR_OWNERS:
            raise ValueError("Choose a Slider part to assign meter artwork.")
        value = request.get("value") if command == "set" else None
        validate_reference("",IMAGE_SOURCE,value,authored=True)
        values = dict(before)
        store_field(values,original,field,value)
    elif command in ("set", "reset") and (field in RESOURCE_FIELDS or field in IMAGE_CROP_FIELDS
                                          or field == IMAGE_FIT or field == TEXTURE_ADDRESS and element not in TEXTURED_POLYGONS):
        values = image_edit(request, before, original, instance and instance["preset"], definitions)
    elif instance and command == "reset" and field is None:
        values = {INSTANCE: instance, **instance.get("binding", {})}
        if instance["caption"] is not None:
            values[TEXT_CAPTION] = deepcopy(instance["caption"])
        if instance["modes"]:
            values[TEXT_LANGUAGE_MODES] = deepcopy(instance["modes"])
    else:
        aspect_locked = state.get("editor", {}).get(element, {}).get(ASPECT_LOCK) == 1
        geometry_originals = originals
        if command == "resize" and (kind in ("image","backdrop") or caption_position) and SHARED_LINK in before:
            geometry_originals = {**originals, element: {**original, **inherited}}
        values = runtime_edit(request, before, effective_geometry_overrides(state), geometry_originals, aspect_locked,
                              layout_frames(state), linked_caption=caption_position and SHARED_LINK in before)
    if kind in ("image","backdrop") and SHARED_LINK in before and command in ("move", "resize"):
        destination = request["position"] if command == "move" else request["box"]
        axes = ((X, "x"), (Y, "y")) if command == "move" else ((X, "x"), (Y, "y"), (WIDTH, "width"), (HEIGHT, "height"))
        for axis, name in axes:
            if axis not in original:
                continue
            entered = destination[name]
            validate_number(element, axis, entered, instance and instance["preset"])
            current = before.get(axis, inherited.get(axis, original[axis]))
            target = current if entered == current else round_authored_number(entered)
            if target != current:
                values[axis] = target
            elif axis not in before:
                values.pop(axis, None)
            else:
                values[axis] = before[axis]
    # A coupled edit (aspect-locked dimensions or a newly explicit position)
    # can write a second field which previously used its sparse baseline pin.
    if SHARED_BASELINE in values and command in ("set", "resize", "move"):
        remaining = set(values[SHARED_BASELINE]).difference(values)
        if remaining:
            values[SHARED_BASELINE] = sorted(remaining)
        else:
            values.pop(SHARED_BASELINE)
    if element in ROW_IDS[:-1]:
        if command == "move" and request.get("preserveRowFlow") is True and before != values:
            preserve_main_menu_row_flow(element, state, originals, before, values)
        elif command in ("set", "reset") and field in (X, Y, PLACEMENT) and (command == "reset" or before != values):
            clear_main_menu_row_flow(values, field)
    effective_before = {**inherited, **before}
    if element in BAR_OWNERS and command in ("set", "reset"):
        if command == "set" and before.get("meter.presentation",inherited.get("meter.presentation")) == 1 and field in ("meter.gap","sp.bars.count","sp.bars.barWidth","sp.bars.smallHeight"):
            raise ValueError("Choose Segments to edit segment geometry.")
        if field in ("meter.gap","sp.bars.width"):
            peer = "sp.bars.width" if field == "meter.gap" else "meter.gap"
            values.pop(peer,None)
            pinned = set(values.get(SHARED_BASELINE,())) - {peer}
            if pinned:
                values[SHARED_BASELINE] = sorted(pinned)
            else:
                values.pop(SHARED_BASELINE,None)
        if field == "meter.gap" and command == "set":
            gap = authored_number(element, field, request.get("value"))
            derived = original["sp.bars.width"] / values.get("sp.bars.count", original["sp.bars.count"]) - values.get("sp.bars.barWidth", original["sp.bars.barWidth"])
            if gap != derived or linked_field:
                values[field] = gap
            else:
                values.pop(field, None)
    effective_values = {**inherited_fields(definitions, values, element), **values}
    awaiting_resource = is_caption and unassigned_resource_caption(effective_values, original, state)
    if element == BACKDROP_OWNER:
        validate_source_style_change("backdrop",state,effective_before,effective_values,request,linked=True)
    if element in ROW_IDS or instance and menu_button(instance["preset"]):
        radius = maximum_radius(effective_values, original)
        artwork_changed = (button_layout_artwork(effective_before, original) != button_layout_artwork(effective_values, original) or
                           field in (BUTTON_ARRANGE, BUTTON_GAP) and before != values)
        scale_changed = field in (FONT_SCALE_X, FONT_SCALE_Y) and effective_before.get(field, original[field]) != effective_values.get(field, original[field])
        padding_changed = any(effective_before.get(key, original[key]) != effective_values.get(key, original[key]) for key in PADDING)
        sizing_changed = effective_before.get(SIZING, original[SIZING]) != effective_values.get(SIZING, original[SIZING])
        changes_radius = scale_changed or padding_changed or command == "resize" or field in {WIDTH, HEIGHT, SIZING, *RADIUS_FIELDS, "surface.corner", BUTTON_TREATMENT} or artwork_changed
        validate_button_surface(effective_values, original, request.get("measurement"), radius=bool(radius and changes_radius))
        content_changed = scale_changed or padding_changed or sizing_changed or artwork_changed or is_caption and before != values and not awaiting_resource
        hit_changed = field in (HIT_AREA, *INSETS) and before != values and effective_values.get(HIT_AREA, original[HIT_AREA]) != SOURCE_HIT
        if (content_changed or hit_changed) and effective_values.get(SIZING, original[SIZING]) != FIXED:
            samples = request.get("sampleMeasurements", {}).get(element, {})
            for sample in APPEARANCE["previewLayers"]:
                if any(sample_font_value(effective_values, original, key, sample) != sample_font_value(effective_values, original, key, "normal")
                       for key in (FONT_SIZE, FONT_FACE)):
                    measurement = samples.get(sample)
                    if radius and content_changed:
                        validate_button_surface(effective_values, original, measurement, radius=True, font_sample=sample)
                    validate_hit_region(effective_values, original, measurement, font_sample=sample, check_vertical_scale=field == FONT_SCALE_Y)
    caption_owner = element in CAPTION_KEYS or instance and instance["preset"] not in ("image", "container")
    if caption_owner:
        validate_caption_typography(request, effective_before, effective_values, state["overrides"], originals, state)
    if element in FRAME_OWNERS:
        validate_frame_geometry(effective_values, original)
    if element in TEXTURED_POLYGONS:
        validate_polygon_paint(effective_values, original)
    if kind == "container":
        resized = command == "resize" or command == "set" and field in (WIDTH, HEIGHT)
        changes_bounds = resized or field in (WIDTH, HEIGHT, *RADIUS_FIELDS, "surface.corner")
        validate_container_surface(element, effective_values, original, check_radius=IMAGE_FIT in instance["creation"] or changes_bounds,
                               previous_size=effective_before if resized else None)
    if field == SIZING and (kind == "image" and shared_image_target(element,SIZING) or linked_field and caption_position):
        validate_visible_image_size(original, effective_before, effective_values)
    if element in IMAGE_OWNERS or image_instance:
        validate_image_layout(element, effective_values, original)
        validate_image_radius(element, effective_values, originals, state["overrides"],definitions)
    if element == CURSOR_OWNER:
        validate_cursor_geometry(effective_values, original)
        sprite = state["overrides"].get(CURSOR_SPRITE,{})
        validate_image_radius(CURSOR_SPRITE,{**inherited_fields(definitions,sprite,CURSOR_SPRITE),**sprite},originals,
                              {**state["overrides"], CURSOR_OWNER:effective_values})
    if element in IMAGE_LIMIT_OWNERS or image_instance or caption_owner:
        dimensions = ("sp.cursor.width", "sp.cursor.height") if element == CURSOR_OWNER else (WIDTH, HEIGHT)
        resized = command == "resize" or command == "set" and field in dimensions
        validate_image_limits(effective_values, original, effective_before, dimensions if resized else ())
    if element in HIGHLIGHT_OWNERS and command == "set":
        validate_highlight_edit(field,request.get("value"),{**original,**effective_before})
    visual = visual_state_kind(element, instance and instance["preset"])
    has_hit_area = HIT_AREA in original and (not visual or bool(values.get(ACTION)))
    authored_layout = has_hit_area and caption_owner and "text.align" in original
    affects_hit_area = (command == "resize" or field in HIT_DEPENDENCIES or is_font_edit or is_caption or field in {BUTTON_ART, BUTTON_ARRANGE, BUTTON_GAP}
                        or BUTTON_STATE_BASE.get(field) == BUTTON_ART
                        or authored_layout and (field in CAPTION_LAYOUT_FIELDS or field == "text.scaleY"
                            or (command == "move" or field in (X, PLACEMENT)) and values.get("text.wrapRule", original["text.wrapRule"])))
    if has_hit_area and before != values and (affects_hit_area or visual and (
            command == "behavior" or field == ACTION or field in RESOURCE_FIELDS or command == "reset" and field is None)):
        if visual:
            measurement = request.get("measurement") or request.get("measurements", {}).get(element)
            # An assignment to an intrinsic text rectangle leaves the region
            # derived from the presenter. Inset assignments need its dimensions.
            binding_only = command == "behavior" or field == ACTION
            if (not binding_only or visual == "image" or measurement is not None
                    or effective_values.get(SIZING, original[SIZING]) == FIXED
                    or effective_values.get(HIT_AREA, original[HIT_AREA]) == INSET_HIT):
                validate_visual_hit(element, effective_values, original, measurement, field)
        elif not awaiting_resource:
            validate_hit_region(effective_values, original, request.get("measurement"), field)
    return before, values


def polygon_surface_field(owner, field):
    if owner not in TEXTURED_POLYGONS:
        return False
    return (field == FRAME_TEXTURE or field == HIGHLIGHT_BORDER
            or owner in FRAME_OWNERS and field == "surface.color"
            or field in FRAME["numbers"] and field in IMAGE_SURFACE_FIELDS)


def supports_owned_selection_field(owner, field):
    if owner in RADIO_IMAGES:
        return field in STATION_STYLE_FIELDS
    if owner == BACKGROUND_IMAGE and field in (X, Y, PLACEMENT, SIZING, WIDTH, HEIGHT, *IMAGE_SIZE_LIMITS):
        return True
    if field in FRAME_AXES or field in FRAME_VERTEX_COLOURS:
        return owner in FRAME_OWNERS
    return polygon_surface_field(owner, field) or field == RUNTIME_CONDITION or field in IMAGE_SELECTION_FIELDS and (
        field in FIELDS.get(owner, {}) or owner in IMAGE_OWNERS and field in IMAGE_SURFACE_FIELDS)


def selection_roots(request, state):
    view = hierarchy_projection(state, selection_screen(request))
    selected = request.get("elements")
    if (request["command"] == "rotate-selection" and isinstance(selected, list) and len(selected) == 1
            and isinstance(selected[0], str) and selected[0] in IMAGE_PARTS and selected[0] != LOGO
            and request.get("expectedRevision") == state["revision"]
            and not lock_owner(selected[0], state.get("editor", {}), view["parents"])):
        return view, set(selected)
    available = set(view["available"])
    if request.get("field") == SETTING_FIELD and request["command"] in ("set", "reset"):
        if not isinstance(selected,list) or len({key.split("/")[0] for key in selected if isinstance(key,str)}) != 1:
            raise ValueError("Choose setting controls in the same document.")
        available = {key for key in SETTING_ROWS if not lock_owner(key, state.get("editor", {}), PARENTS)}
    if request["command"] in ("move", "resize-selection") and not lock_owner(BACKGROUND_IMAGE, state.get("editor", {}), view["parents"]):
        available.add(BACKGROUND_IMAGE)
    field = request.get("field")
    if request["command"] in ("set", "reset"):
        if isinstance(selected,list) and selected and all(isinstance(key,str) and key in RADIO_IMAGES for key in selected) and field in STATION_STYLE_FIELDS:
            available.update(key for key in RADIO_IMAGES if not lock_owner(key,state.get("editor",{}),PARENTS))
        selected_screens = {key.split("/")[0] for key in selected if isinstance(key,str)} if isinstance(selected,list) else set()
        available.update(key for key in PARENTS if has_menu_editor_flags(key) and
                         (key.startswith(MAIN+"/") or selected_screens == {key.split("/")[0]}) and key not in view["movable"]
                         and supports_owned_selection_field(key, field)
                         and not lock_owner(key, state.get("editor", {}), view["parents"]))
    if (request.get("expectedRevision") != state["revision"] or not isinstance(selected, list)
            or not selected or any(not isinstance(key, str) or key not in available for key in selected)
            or len(set(selected)) != len(selected)):
        raise ValueError("The selection changed or contains a locked element.")
    if request["command"] in ("set", "reset", "behavior"):
        return view, set(selected)
    roots = set(selected)
    for key in selected:
        parent = BACKDROP_OWNER if key == BACKGROUND_IMAGE else view["parents"][key]
        while parent != view["parent"]:
            if parent in selected:
                roots.discard(key)
                break
            parent = view["parents"][parent]
    return view, roots


def selection_colour_fields(state, owner, sample="normal"):
    """Resolve editable paint channels with the same inherited defaults as Design."""
    local = state["overrides"].get(owner, {})
    item = local.get(INSTANCE)
    preset = item and item["preset"]
    original = creation_defaults(item) if item else state["originals"].get(owner, {})
    inherited = inherited_fields(state.get("sharedDesigns", {}), local, owner)
    explicit = {**inherited, **local}
    current = {**original, **explicit}
    button = owner in ROW_IDS or menu_button(preset)
    bound_visual = visual_state_kind(owner, preset) and local.get(ACTION)
    if sample not in APPEARANCE["previewLayers"] or sample != "normal" and not (button or bound_visual):
        return {}
    if owner in FRAME_OWNERS:
        channels = {}
        if current["surface.fill"]:
            backdrop = state["overrides"].get(BACKDROP_OWNER, {})
            backdrop = {**inherited_fields(state.get("sharedDesigns",{}),backdrop,BACKDROP_OWNER),**backdrop}
            mode = current["surface.fill"]
            tint = backdrop.get("sp.backdrop.frameTint", state["originals"][BACKDROP_OWNER]["sp.backdrop.frameTint"])
            fill = explicit.get("surface.color", [255,255,255,255] if mode == 2 else tint)
            channels["surface.color"] = fill
            channels.update({field: explicit.get(field, fill) for field in sorted(FRAME_VERTEX_COLOURS)})
        if current["surface.border"]:
            channels["surface.borderColor"] = current["surface.borderColor"]
        return channels
    fields = set()
    if owner == BACKDROP_OWNER:
        fields.update(BACKDROP_COLOURS)
    if owner in HIGHLIGHT_OWNERS and current["surface.fill"]:
        fields.update(HIGHLIGHT["colours"])
    if owner in HIGHLIGHT_SHADOWS and current["highlight.shadow"]:
        fields.update(HIGHLIGHT["shadowColours"])
    fields.update(field for field, target in CURSOR_COLOURS.items() if owner == target)
    if owner in IMAGE_OWNERS or preset == "image":
        if IMAGE_TINT in original:
            fields.add(IMAGE_TINT)
    if owner in IMAGE_OWNERS or preset in ("container", "image") or owner in HIGHLIGHT_OWNERS or button:
        treatment = current.get(BUTTON_TREATMENT)
        if not button or treatment:
            fill = button_sample_value(explicit, original, "surface.fill", sample, int(treatment == 2))
            if fill and owner not in HIGHLIGHT_OWNERS:
                fields.add("surface.color")
            if current.get("surface.border", treatment == 1):
                fields.add("surface.borderColor")
    if button and button_sample_value(explicit, original, BUTTON_ART, sample):
        fields.add(IMAGE_TINT)
    if owner in STANDARD_MENU_TEXT:
        fields.add(TEXT_COLOUR)
    if owner in PANEL_COLOURS:
        fields.add("surface.color")
    if owner in BAR_OWNERS:
        fields.update(SETTING_BARS["colours"])
    if owner == RADIO_OWNER:
        fields.update(RADIO["colours"])
    if owner in RADIO_IMAGES:
        fields.update(STATION_TINTS)
    fields.update(PROVIDER_COLOURS.get(owner, {}))
    if TEXT_COLOUR in original and owner not in SOURCE_FONT_OWNERS and (button or shared_kind(owner, preset) == "caption"):
        fields.add(TEXT_COLOUR)
        fields.update(field for field in CAPTION_EFFECT_COLOURS if current.get(CAPTION_EFFECT_DEPENDENCIES[field], 0)>0)
        if heading_pass_owner(owner, local):
            fields.add(HEADING_SHADOW_COLOUR)
    return {(field if sample == "normal" else f"state.{sample}.{field}"):
            button_sample_value(explicit, original, field, sample) for field in sorted(fields)
            if sample == "normal" or field in BUTTON["stateFields"]}


def valid_rgba(value):
    return isinstance(value, list) and len(value) == 4 and all(type(v) is int and 0 <= v <= 255 for v in value)


def shared_colour_fields(state, design, sample):
    definition = state["sharedDesigns"][design]
    kind = definition["kind"]
    if sample != "normal" and kind != "button-caption" and kind not in VISUAL_STATE_FIELDS:
        return {}
    fields = definition["fields"]
    # A sparse definition may resolve a different colour on each user. Only
    # offer a named replacement when its inheriting users agree on the RGBA.
    colours = {}
    users = [(owner, local) for owner, local in state["overrides"].items() if local.get(SHARED_LINK) == design]
    if not users and (kind == "polygon" or kind in SOURCE_STYLE):
        owner = definition["source"] if kind == "polygon" else SOURCE_STYLE[kind]["owner"]
        local = {SHARED_LINK: design}
        users = [(owner, local)]
        state = {**state, "overrides": {**state["overrides"], owner: local}}
    for owner, local in users:
        for key, value in selection_colour_fields(state, owner, sample).items():
            if key in local or key in local.get(SHARED_BASELINE, ()):
                continue
            field = shared_image_key(owner,key) if kind == "image" else key
            if field in shared_fields(kind) and valid_rgba(value):
                colours.setdefault(field, set()).add(tuple(value))
    if not users:
        # Unused definitions have no instance paint. Their saved fields can
        # still be edited whenever the definition itself enables the channel.
        for key in fields:
            base = BUTTON_STATE_BASE.get(key,key)
            if base not in APPEARANCE_FIELDS:
                continue
            if base == "surface.color" and not button_sample_value(fields,{}, "surface.fill",sample,int(fields.get(BUTTON_TREATMENT)==2)):
                continue
            if base == "surface.borderColor" and not fields.get("surface.border",fields.get(BUTTON_TREATMENT)==1):
                continue
            if base in CAPTION_EFFECT_COLOURS and not fields.get(CAPTION_EFFECT_DEPENDENCIES[base]):
                continue
            target = base if sample == "normal" else f"state.{sample}.{base}"
            value = button_sample_value(fields,{},base,sample)
            if target in shared_fields(kind) and valid_rgba(value):
                colours[target] = {tuple(value)}
    return {key:list(next(iter(values))) for key,values in colours.items() if len(values)==1}


def replace_selection_colour(request, state, root, dictionaries):
    owners = request.get("elements")
    sample, source, members = request.get("sample"), request.get("source"), request.get("members")
    if (request.get("expectedRevision") != state["revision"] or not isinstance(owners, list)
            or not owners or not all(isinstance(owner, str) for owner in owners) or len(set(owners)) != len(owners)
            or not isinstance(sample, str) or sample not in APPEARANCE["previewLayers"] or not isinstance(members, dict)):
        raise ValueError("Choose editable colour fields from the current selection.")
    reset = "resetTarget" in request
    if (not valid_rgba(source) or reset and ("value" in request or request["resetTarget"] not in ("baseline", "shared"))
            or not reset and not valid_rgba(request.get("value"))):
        raise ValueError("Choose a valid RGBA colour or Reset target.")
    view = hierarchy_projection(state, selection_screen(request))
    matches = {}
    radio_selection = all(key in RADIO_IMAGES for key in owners) or owners == [RADIO_OWNER]
    for owner in owners:
        if (owner not in view["parents"] and not radio_selection and not (owner in PARENTS and has_menu_editor_flags(owner)) or
                lock_owner(owner, state.get("editor", {}), view["parents"])):
            raise ValueError("Choose unlocked elements in the current document.")
        fields = [field for field, value in selection_colour_fields(state, owner, sample).items() if value == source]
        if fields:
            matches[owner] = sorted(fields)
    if (not matches or matches.keys() != members.keys() or any(not isinstance(members[owner], list)
            or not all(isinstance(field,str) for field in members[owner]) or sorted(members[owner]) != expected
            for owner, expected in matches.items())):
        raise ValueError("The fields using this colour changed. Review the selection.")
    if not reset and request["value"] == source:
        return {}
    changes = {}
    for owner, fields in matches.items():
        before = state["overrides"].get(owner, {})
        after = before
        for field in fields:
            staged = {**state, "overrides": {**state["overrides"], owner: after}}
            _, after = edit_element({**request, "command": "reset" if reset else "set", "element": owner,
                                     "field": field}, staged, root, dictionaries)
        if before != after:
            changes[owner] = dict(before=before, after=after)
    return changes


def edit_selection(request, state, root, dictionaries):
    view, roots = selection_roots(request, state)
    selected = request["elements"]
    if request["command"] in ("rotate-selection", "resize-selection"):
        return transform_selection(request, state, root, dictionaries, view, roots)
    if request["command"] != "move":
        field = ACTION if request["command"] == "behavior" else request.get("field")
        if field == ACTION and not (request["command"] == "reset" or request["command"] == "behavior" and ("target" in request or "action" in request)):
            raise ValueError("Choose an Action and Target Screen.")
        if field == FOCUS_ORDER and request["command"] == "set":
            return selection_focus_order(request, state, view["parents"])
        measurements = request.get("measurements", {})
        faces = request.get("faceValues")
        if "faceValues" in request and (request["command"] != "set" or field not in {FONT_FACE, *STATE_FONT_FACES}
                or "value" in request or not isinstance(faces, dict) or faces.keys() != set(selected)
                or not all(valid_font_face(face) or face is None and request.get("resetTarget") in ("baseline", "shared")
                           for face in faces.values())):
            raise ValueError("Choose one exact font face for every selected caption.")
        if (field not in SELECTION_FIELDS | {ACTION} or BACKDROP_OWNER in selected and field not in (X, Y, PLACEMENT, WIDTH, HEIGHT, SIZING, CAPTION_OVERFLOW, *PADDING, *IMAGE_SIZE_LIMITS, *LAYOUT_CONSTRAINTS, *IMAGE_GEOMETRY["transform"], RUNTIME_VISIBLE, OPACITY, RUNTIME_CONDITION) or
                not isinstance(measurements, dict) or measurements.keys() - set(selected)):
            raise ValueError("Choose a property shared by the selected elements.")
        changes = {}
        caption_state = {**state, "overrides": dict(state["overrides"])} if field in TRANSLATABLE_FIELDS else state
        for key in selected:
            if (field in FRAME_AXES or field in FRAME_VERTEX_COLOURS) and key not in FRAME_OWNERS:
                raise ValueError("Select framing polygons to edit a source corner.")
            if field in SELECTION_EFFECT_FIELDS:
                local = state["overrides"].get(key, {})
                preset = local.get(INSTANCE, {}).get("preset")
                if (field in HEADING_PASS and not heading_pass_owner(key, local) or
                        field in BUTTON_STATE_BASE and key not in ROW_IDS and not (menu_button(preset) or visual_state_field(key, preset, field)) or
                        key not in CAPTION_KEYS and preset not in CAPTION_PRESETS):
                    raise ValueError("Select captions that support this effect.")
                if field not in HEADING_PASS:
                    original = creation_defaults(local[INSTANCE]) if preset else state["originals"][key]
                    effective = {**inherited_fields(state.get("sharedDesigns", {}), local, key), **local}
                    validate_caption_effect_dependency(field, effective, original)
            if field == OPACITY and field not in numeric_fields(key, state["overrides"].get(key, {}).get(INSTANCE, {}).get("preset")):
                raise ValueError("Select drawables with editable opacity.")
            if field in SELECTION_CAPTION_COLOURS or field in STATE_OPACITIES:
                preset = state["overrides"].get(key, {}).get(INSTANCE, {}).get("preset")
                kind = shared_kind(key, preset)
                if not visual_state_field(key, preset, field) and (key in SOURCE_FONT_OWNERS or kind not in ("caption","button-caption") or
                        field != TEXT_COLOUR and kind != "button-caption"):
                    raise ValueError("Select captions that support this appearance state.")
            if field in SELECTION_CAPTION_LAYOUT_FIELDS:
                preset = state["overrides"].get(key, {}).get(INSTANCE, {}).get("preset")
                if shared_kind(key, preset) not in {"caption", "button-caption"} or field not in numeric_fields(key, preset):
                    raise ValueError("Select captions with compatible typography.")
            button_surface = field in (BUTTON_STYLE_FIELDS | BUTTON_STROKE_FIELDS | RADIUS_FIELDS | {"surface.corner"}) and (key in ROW_IDS or menu_button(
                state["overrides"].get(key, {}).get(INSTANCE, {}).get("preset")))
            if field in BUTTON_STROKE_FIELDS and field in BUTTON_STATE_BASE and not button_surface and not visual_state_field(key, state["overrides"].get(key, {}).get(INSTANCE, {}).get("preset"), field):
                raise ValueError("Select Buttons with compatible appearance states.")
            if field in IMAGE_SURFACE_FIELDS and not button_surface and not polygon_surface_field(key, field) and key not in IMAGE_OWNERS and state["overrides"].get(key, {}).get(INSTANCE, {}).get("preset") not in ("image", "container"):
                raise ValueError("Select elements with compatible surface properties.")
            polygon_sampler = key in TEXTURED_POLYGONS and field in (*FRAME_UVS, TEXTURE_FILTER, TEXTURE_ADDRESS)
            artwork_sampler = field in BUTTON_SAMPLING and menu_button(state["overrides"].get(key, {}).get(INSTANCE, {}).get("preset"), key)
            if not (polygon_sampler or artwork_sampler) and field in (IMAGE_FIT, *IMAGE_ALIGNMENT_FIELDS, TEXTURE_FILTER, TEXTURE_ADDRESS, *SPRITE_UVS, *IMAGE_CROP_FIELDS):
                local = state["overrides"].get(key, {})
                preset = local.get(INSTANCE, {}).get("preset")
                if preset == "container":
                    if field != IMAGE_FIT:
                        raise ValueError("Select images with compatible sampling properties.")
                else:
                    if key not in IMAGE_OWNERS and preset != "image":
                        raise ValueError("Select images with compatible sampling properties.")
                    original = creation_defaults(local[INSTANCE]) if preset else state["originals"][key]
                    effective = {**inherited_fields(state.get("sharedDesigns", {}), local, key), **local}
                    if not resolve_image(key, effective, original) and (field in IMAGE_CROP_FIELDS or
                            effective.get("surface.fill", original["surface.fill"]) != 2):
                        raise ValueError("Assign a source or Background Image to each selected image.")
            if field in (HIT_AREA, *INSETS, *PADDING, RUNTIME_VISIBLE, RUNTIME_ENABLED, FOCUSABLE) or field in IMAGE_SIZE_LIMITS:
                item = state["overrides"].get(key, {}).get(INSTANCE)
                original = creation_defaults(item) if item else state["originals"][key]
                if field not in original:
                    raise ValueError("This property is unavailable for part of the selection.")
            if field in (WIDTH, HEIGHT, SIZING):
                preset = state["overrides"].get(key, {}).get(INSTANCE, {}).get("preset")
                if WIDTH not in numeric_fields(key, preset):
                    raise ValueError("This selection contains an element without editable sizing.")
            if field in IMAGE_GEOMETRY["transform"] or field in IMAGE_GEOMETRY["overflow"]:
                preset = state["overrides"].get(key, {}).get(INSTANCE, {}).get("preset")
                if field not in numeric_fields(key, preset):
                    raise ValueError("This selection contains an element without that transform.")
            if field == PLACEMENT and placement_choices(key) == (EXPLICIT,):
                local = state["overrides"].get(key, {})
                if request["command"] == "set" and (type(request.get("value")) is not int or request["value"] != EXPLICIT):
                    raise ValueError("This selection requires Explicit placement.")
                if shared_kind(key, local.get(INSTANCE, {}).get("preset")) not in ("caption", "button-caption") or SHARED_LINK not in local:
                    if request.get("resetTarget") == "shared":
                        raise ValueError("Link a compatible Shared Design before resetting to Shared.")
                    continue
            member = {**request, "element": key, "measurement": measurements.get(key)}
            if key in RADIO_IMAGES and field == IMAGE_SOURCE:
                member["field"] = image_source_field(key)
            if faces is not None:
                if faces[key] is None:
                    member["command"] = "reset"
                else:
                    member["value"] = faces[key]
            artwork_property = field in BUTTON_ART_SELECTION and key not in RADIO_IMAGES
            if artwork_property and not (menu_button(state["overrides"].get(key, {}).get(INSTANCE, {}).get("preset"), key)
                                         or visual_state_field(key, state["overrides"].get(key, {}).get(INSTANCE, {}).get("preset"), field)):
                raise ValueError("Select Buttons with an artwork part.")
            before, after = edit_element(member, caption_state, root, dictionaries)
            if request["command"] == "set" and not (button_surface or artwork_sampler or artwork_property) and field in SHARED_IMAGE_FIELDS - LAYOUT_CONSTRAINTS.keys() and SHARED_LINK in before and not (key in RADIO_IMAGES and field == IMAGE_SOURCE):
                inherited = inherited_fields(state["sharedDesigns"], before, key)
                original = creation_defaults(before[INSTANCE]) if INSTANCE in before else state["originals"][key]
                prior = before.get(field, inherited.get(field, original[field]))
                if field == "surface.borderWidth" and key in IMAGE_OWNERS and field not in inherited and field not in before:
                    prior = 1
                if field in IMAGE_CROP_FIELDS and field not in inherited and field not in before:
                    _, crop = crop_baseline(key, {**inherited, **before}, original)
                    prior = crop[field]
                if (field in SPRITE_UVS and IMAGE_FIT in original and INSTANCE not in before and field not in before and field not in inherited and
                        before.get(IMAGE_FIT, inherited.get(IMAGE_FIT, original[IMAGE_FIT])) == IMAGE_TILE):
                    prior -= SPRITE_UV_BIAS
                implicit_limit = field in IMAGE_SIZE_LIMITS and field not in before and field not in inherited and (
                    field not in before.get(INSTANCE, {}).get("explicitSizeLimits", ()) and original[field] == IMAGE_LIMIT_DEFAULTS[field])
                if not implicit_limit and prior == after.get(field):
                    continue
            if before != after:
                changes[key] = dict(before=before, after=after)
                if field in TRANSLATABLE_FIELDS:
                    caption_state["overrides"][key] = after
        return changes
    moves = request.get("moves")
    if not isinstance(moves, dict) or roots != moves.keys():
        raise ValueError("Choose movable selection roots and supply each destination once.")
    changes = {}
    for key, move in moves.items():
        if (not isinstance(move, dict) or set(move) - {"position", "measurement"}
                or not isinstance(move.get("position"), dict) or move["position"].keys() != {"x", "y"}):
            raise ValueError("Supply a destination for every selected root.")
        before, after = edit_element({**move, "element": key, "command": "move",
                                      "preserveRowFlow": request.get("preserveRowFlow")}, state, root, dictionaries)
        if before != after:
            changes[key] = dict(before=before, after=after)
    return changes


def transform_selection(request, state, root, dictionaries, view, roots):
    resizing = request["command"] == "resize-selection"
    targets = set()
    pending = list(roots)
    while pending:
        key = pending.pop()
        preset = state["overrides"].get(key, {}).get(INSTANCE, {}).get("preset")
        if resizing and preset == "container":
            layout = container_layout(state, key)
            if all(layout[policy] == FIXED for policy in AXIS_POLICIES):
                targets.add(key)
            elif layout[FLOW] == FREE and all(layout[policy] == HUG for policy in AXIS_POLICIES):
                pending.extend(view["children"][key])
            else:
                raise ValueError("Use Fixed width and height for a box resize.")
        elif (key in (BACKDROP_OWNER, BACKGROUND_IMAGE, LOGO) or preset in ("image", "container") or not resizing and key in IMAGE_PARTS
              or key in CONTENT_SIZED or preset in CAPTION_PRESETS):
            targets.add(key)
        else:
            raise ValueError("The selection contains an incompatible transform target.")
    edits = request.get("transforms")
    if not targets or not isinstance(edits, dict) or edits.keys() != targets:
        raise ValueError("Supply the complete transform for every applicable owner.")
    changes = {}
    for key, payload in edits.items():
        if not isinstance(payload, dict):
            raise ValueError("Invalid transform geometry.")
        if resizing:
            before, after = edit_element(dict(command="resize", element=key, box=payload), state, root, dictionaries)
        else:
            before = moved = state["overrides"].get(key, {})
            instance = before.get(INSTANCE)
            original = creation_defaults(instance) if instance else state["originals"][key]
            inherited = inherited_fields(state.get("sharedDesigns", {}), before, key)
            if key in IMAGE_PARTS and key != LOGO:
                if payload.keys() != {"rotation"}:
                    raise ValueError("This source part rotates around its own pivot.")
            else:
                if payload.keys() != {"x", "y", "rotation"}:
                    raise ValueError("Supply the rotated position and angle.")
                position = dict(x=payload["x"], y=payload["y"])
                if any(type(value) not in (int, float) for value in position.values()):
                    raise ValueError("Enter numeric coordinates for Location.")
                originals = {**state["originals"], key: original} if instance else state["originals"]
                overrides = effective_geometry_overrides(state)
                overrides[key] = {**inherited, **before}
                _, x, y = geometry(key, overrides, originals, layout_frames(state))
                # In-place rotation does not author location, including when
                # a parent layout owns the selected child's displayed position.
                if position != dict(x=x, y=y):
                    _, moved = edit_element(dict(command="move", element=key, position=position), state, root, dictionaries)
            field = "transform.rotation"
            current_angle = before.get(field, inherited.get(field, original.get(field, 0)))
            entered_angle = payload["rotation"]
            angle = authored_number(key, field, entered_angle, instance and instance["preset"])
            after = moved
            if current_angle not in (entered_angle, angle):
                draft = {**state, "overrides": {**state["overrides"], key: moved}}
                _, after = edit_element(dict(command="set", element=key, field=field, value=angle), draft, root, dictionaries)
        if before != after:
            changes[key] = dict(before=before, after=after)
    return changes


def editor_flag_changes(request, state, field):
    batch = "elements" in request
    selected = request["elements"] if batch else [request.get("element")]
    if (not isinstance(selected, list) or not selected or any(not isinstance(key,str) for key in selected)
            or len(set(selected)) != len(selected) or batch and (
                "element" in request or request.get("expectedRevision") != state["revision"])):
        raise ValueError("The editor selection changed.")
    value = request.get("value") if request["command"] != "reset" else int(field == EDITOR_VISIBLE)
    if field == EDITOR_VISIBLE:
        if type(value) is not int or value not in (0, 1) or request.get("resetTarget") == "shared":
            raise ValueError("Choose whether to show the element in Design.")
    elif field == "editor.lock" and type(value) is not bool:
        raise ValueError("Choose whether to lock the element in Design.")
    editor = state.get("editor", {})
    hierarchy = hierarchy_projection(state, selection_screen(request))
    parents = hierarchy["parents"]
    changes = {}
    for key in selected:
        if (key == MAIN or key not in PARENTS and INSTANCE not in state["overrides"].get(key, {})
                or (batch or field == EDITOR_VISIBLE) and not has_menu_editor_flags(key)):
            raise ValueError("Choose a placed element for this editor property.")
        if batch and not key.startswith(MAIN+"/") and key in PARENTS and has_menu_editor_flags(key) and any(
                other.split("/")[0] != key.split("/")[0] for other in selected):
            raise ValueError("Choose elements in the same document.")
        if field == "editor.lock":
            parent = parents.get(key, element_parent(key))
            while parent:
                if editor.get(parent, {}).get(field) and (value or parent not in selected):
                    raise ValueError("Unlock the element or its owner before editing.")
                parent = parents.get(parent, element_parent(parent))
        before = editor.get(key, {})
        after = dict(before)
        if field == ASPECT_LOCK:
            if key == BACKDROP_OWNER and key not in hierarchy["available"]:
                raise ValueError("Unlock the Menu Backdrop and its parts before changing its aspect lock.")
            local = state["overrides"].get(key, {})
            instance = local.get(INSTANCE)
            preset = instance and instance["preset"]
            if ASPECT_LOCK not in numeric_fields(key, preset) or request.get("resetTarget") == "shared":
                raise ValueError("This element has no applicable aspect lock for the selected scope.")
            if lock_owner(key, editor, parents):
                raise ValueError("Unlock the element or its owner before editing.")
            validate_number(key, field, value, preset)
            if value == 1:
                original = creation_defaults(instance) if instance else state["originals"][key]
                current = {**original, **inherited_fields(state.get("sharedDesigns", {}), local, key), **local}
                if preset == "container" and any(container_layout(state, key)[policy] != FIXED for policy in AXIS_POLICIES):
                    raise ValueError("Use Fixed width and height before locking proportions.")
                if key != CURSOR_OWNER and current[SIZING] != FIXED:
                    raise ValueError("Select Fixed sizing before locking proportions.")
                axes = ("sp.cursor.width", "sp.cursor.height") if key == CURSOR_OWNER else (WIDTH, HEIGHT)
                if any(current[axis] <= 0 for axis in axes):
                    raise ValueError("Locked proportions require positive dimensions.")
        if field == EDITOR_VISIBLE and value == 0 or field in ("editor.lock", ASPECT_LOCK) and value:
            after[field] = value
        else:
            after.pop(field, None)
        if before != after:
            changes[key] = dict(before=before, after=after)
    return changes


def validate_edit_request(request):
    if (not isinstance(request, dict) or not isinstance(request.get("identity"), str) or not request["identity"]
            or not isinstance(request.get("command"), str) or not request["command"]):
        raise ValueError("Choose an editing command for the connected installation.")
    if any(type(request.get(key)) is not int or not 0 <= request[key] <= 2147483647
           for key in ("revision", "expectedRevision") if key == "revision" or key in request):
        raise ValueError("Choose a valid document revision.")
    if any(request.get(key) is not None and not isinstance(request[key], str)
           for key in ("element", "field", "parent", "design", "asset", "captionOwner", "sharedDesign", "preset")):
        raise ValueError("Choose a valid element, property or resource.")
    if "elements" in request and ("element" in request or not isinstance(request["elements"], list)
                                  or not all(isinstance(key, str) for key in request["elements"])):
        raise ValueError("Choose one element or one selection.")
    if "resetTarget" in request and request["resetTarget"] not in ("baseline", "shared"):
        raise ValueError("Choose a supported reset scope.")
    command = request["command"]
    if request.get("field") in LAYOUT_CONSTRAINTS and (command == "shared-reset"
            or command == "reset" and request.get("resetTarget") != "shared"):
        raise ValueError("Use Reset Constraints to restore Left and Top.")
    if command == "reset-constraints":
        scope_keys = request.keys() & {"element", "elements", "design"}
        if (len(scope_keys) != 1 or not request[next(iter(scope_keys))]
                or request.keys() & {"field", "fields", "value", "resetTarget"}):
            raise ValueError("Choose one element, selection, or Shared Design to reset its constraints.")
    if "constraintBases" in request:
        captures = request["constraintBases"]
        if not isinstance(captures, dict) or not captures or not all(isinstance(owner, str) for owner in captures):
            raise ValueError("Supply constraint references by element.")
        if request.get("design") and (command == "reset-constraints" or
                                     command == "shared-set" and request.get("field") in LAYOUT_CONSTRAINTS):
            fields = LAYOUT_CONSTRAINTS.keys() if command == "reset-constraints" else {request["field"]}
        else:
            owners = request.get("elements", [request.get("element")])
            if command != "reset-constraints" or captures.keys() != set(owners):
                raise ValueError("Supply the constraint references for every edited element.")
            fields = LAYOUT_CONSTRAINTS.keys()
            if any(not isinstance(axes, dict) or axes.keys() != fields for axes in captures.values()):
                raise ValueError("Supply one constraint reference per axis.")
        for axes in captures.values():
            validate_constraint_axes(axes, fields)
    if command in ("set", "shared-set", "shared-reset") and not request.get("field"):
        raise ValueError("Choose a property to edit.")
    per_owner_faces = (command == "set" and "elements" in request and "faceValues" in request
                       and request.get("field") in {FONT_FACE, *STATE_FONT_FACES})
    if command in ("set", "shared-set", "rename", "language") and "value" not in request and not per_owner_faces:
        raise ValueError("Supply an explicit value for this edit.")
    if "constraintBasis" in request:
        captures = request["constraintBasis"]
        owners = request.get("elements", [request.get("element")])
        if (command != "set" or request.get("field") not in LAYOUT_CONSTRAINTS
                or not isinstance(captures, dict) or not owners or not all(isinstance(owner, str) for owner in owners)
                or captures.keys() != set(owners)):
            raise ValueError("Supply the constraint reference for every edited element.")
        for capture in captures.values():
            validate_constraint_basis(capture)


class JournalRecoveryRequired(ValueError):
    """Studio cannot confirm the loaded journal against the active revision."""


class JournalWriteFailed(OSError):
    """The attempted write failed before the journal was acknowledged."""
    prepared = None


@contextmanager
def edit_transaction(folder):
    with ExitStack() as stack:
        try:
            stack.enter_context(transaction(folder))
        except OSError as error:
            raise JournalWriteFailed(f"Could not open the authoring journal for editing. {error}") from error
        except ValueError as error:
            raise JournalRecoveryRequired(str(error)) from error
        yield


@contextmanager
def publishing_edit(on_write, image_payload):
    if on_write:
        on_write(hashlib.sha256(image_payload[0]).hexdigest() if image_payload else None)
    try:
        yield
    except (JournalWriteFailed, JournalRecoveryRequired):
        raise
    except OSError as error:
        raise JournalWriteFailed(str(error)) from error
    except (ValueError, KeyError) as error:
        raise JournalRecoveryRequired(str(error)) from error


PENDING_WRITE = "pending-edit.json"


def pending_write(folder, current):
    """Read an installation-owned write under the journal lock. Never follow a recovered path."""
    path = folder / PENDING_WRITE
    if not os.path.lexists(path):
        return None
    plain(path)
    item = read_authoring_json(path.read_text(encoding="utf-8"))
    if (not isinstance(item, dict) or set(item) != {"version", "token", "baseHash", "revision", "command",
                                                     "state", "captions", "image", "repairOnly"}
            or type(item["version"]) is not int or item["version"] != 1
            or not isinstance(item["token"], str) or not re.fullmatch(r"[0-9a-f]{32}", item["token"])
            or not isinstance(item["baseHash"], str) or not re.fullmatch(r"[0-9a-f]{64}", item["baseHash"])
            or type(item["revision"]) is not int or not isinstance(item["command"], str)
            or not re.fullmatch("[a-z-]{1,32}", item["command"])
            or type(item["repairOnly"]) is not bool or type(item["captions"]) is not bool):
        raise JournalRecoveryRequired("The pending authoring record is unreadable. Its contents were preserved.")
    target = item["state"]
    try:
        target, conversions = migrate_saved_record(target)
        verify_record(target, current["base"])
    except (AttributeError, KeyError, TypeError, ValueError) as error:
        raise JournalRecoveryRequired("The pending authoring record is invalid. " + str(error)) from error
    if target["revision"] != item["revision"] + int(not item["repairOnly"]):
        raise JournalRecoveryRequired("The pending authoring record has an inconsistent revision.")
    if not item["repairOnly"] and current == target:
        # Primary replacement won the race with shutdown. A second Undo/Redo or insertion must never run.
        path.unlink()
        return None
    primary = folder / "installation.json"
    plain(primary)
    current_hash = hashlib.sha256(primary.read_bytes()).hexdigest()
    matching_migrated_base = False
    migrated_layout = {"layout-constraints", "constraint-defaults"}.intersection(conversions)
    if current_hash != item["baseHash"] and migrated_layout:
        archive_names = [f"installation.json.pre-{conversion}-{item['baseHash']}.json" for conversion in sorted(migrated_layout)]
        archive_names.append(f"before-upgrade-installation-{item['baseHash']}.json")
        for name in archive_names:
            archive = windows_io_path(folder / name)
            if not os.path.lexists(archive):
                continue
            plain(archive)
            raw = archive.read_bytes()
            if hashlib.sha256(raw).hexdigest() == item["baseHash"]:
                archived, _ = migrate_saved_record(read_authoring_json(raw.decode("utf-8")))
                verify_record(archived, current["base"])
                matching_migrated_base = archived == current
                if matching_migrated_base:
                    break
    if current["revision"] != item["revision"] or current_hash != item["baseHash"] and not matching_migrated_base:
        raise JournalRecoveryRequired("The saved journal differs from the pending edit’s base. Both records were preserved.")
    if item["repairOnly"] and (target != current or item["image"] is None):
        raise JournalRecoveryRequired("The pending image repair has a different authoring record.")
    return {**item, "state": target, "baseHash": current_hash}


def pending_image(item):
    image = item["image"]
    if image is None:
        return None
    if (not isinstance(image, dict) or set(image) != {"asset", "png"} or not isinstance(image["asset"], str)
            or not isinstance(image["png"], str) or len(image["png"]) > 4 * ((MAX_BYTES + 2) // 3)):
        raise JournalRecoveryRequired("The pending image data is invalid.")
    source = base64.b64decode(image["png"], validate=True)
    width, height, pixels = decode_image(source)
    asset = item["state"].get("imageAssets", {}).get(image["asset"], {})
    if (asset.get("source") != hashlib.sha256(source).hexdigest() or asset.get("raster") != hashlib.sha256(pixels).hexdigest()
            or (asset.get("width"), asset.get("height"), asset.get("size")) != (width, height, len(source))):
        raise JournalRecoveryRequired("The pending image differs from the validated asset.")
    return source, pixels


def publish_pending(folder, item, publication, image_payload):
    try:
        with publication:
            if image_payload:
                publish_image(folder, image_payload)
            if not item["repairOnly"]:
                primary, backup = folder / "installation.json", folder / "installation.previous.json"
                plain(primary)
                base_bytes = primary.read_bytes()
                if hashlib.sha256(base_bytes).hexdigest() != item["baseHash"]:
                    raise JournalRecoveryRequired("The journal changed during publication. The pending edit was preserved.")
                if os.path.lexists(backup):
                    plain(backup)
                # Keep the same strict JSON checks and preserve the exact previous bytes.
                read_authoring_json(base_bytes.decode("utf-8"))
                write_authoring_bytes(backup, base_bytes)
                save(primary, item["state"])
    except OSError as error:
        issue = JournalWriteFailed(str(error))
        issue.prepared = item["token"]
        raise issue from error
    try:
        (folder / PENDING_WRITE).unlink()
    except OSError as error:
        raise JournalRecoveryRequired("The write finished but its recovery record could not be cleared. Reconnect to inspect it.") from error


def prepare_publication(folder, base_hash, state, command, publication, captions, image_payload, element, on_write, *, repair_only=False):
    with publishing_edit(on_write, image_payload):
        primary = folder / "installation.json"
        plain(primary)
        if hashlib.sha256(primary.read_bytes()).hexdigest() != base_hash:
            raise JournalRecoveryRequired("The journal changed while the edit was being validated. Reconnect to inspect it.")
        item = dict(version=1, token=uuid4().hex, baseHash=base_hash,
                    revision=state["revision"] - int(not repair_only), command=command, state=state,
                    captions=bool(captions), repairOnly=repair_only,
                    image={"asset": element, "png": base64.b64encode(image_payload[0]).decode("ascii")} if image_payload else None)
        save(folder / PENDING_WRITE, item)
        publish_pending(folder, item, publication, image_payload)


def repair_write(root, request, discard, on_write):
    folder = root / ".vice-city-studio"
    with edit_transaction(folder):
        try:
            current = open_record(folder, request["identity"])
            item = pending_write(folder, current)
        except (OSError, KeyError, ValueError) as error:
            raise JournalRecoveryRequired(str(error)) from error
        if not item or item["token"] != request["token"] or request["revision"] != current["revision"]:
            raise JournalRecoveryRequired("The pending edit changed. Reconnect to inspect the saved revision.")
        if discard:
            publication = nullcontext()
            if item["captions"]:
                occupied = set()
                inventory = discover(root, occupied=occupied)
                publication = caption_publication(folder, current, inventory, occupied)
            try:
                with publication:
                    (folder / PENDING_WRITE).unlink()
            except OSError as error:
                raise JournalWriteFailed(f"The pending edit could not be discarded. {error}") from error
            return state_for_ui(current)
        try:
            assets = pending_image(item)
        except (KeyError, ValueError) as error:
            raise JournalRecoveryRequired(str(error)) from error
        publication = nullcontext()
        if item["captions"]:
            occupied = set()
            inventory = discover(root, occupied=occupied)
            history = item["state"]["history"]
            replay_index = item["state"]["cursor"] if item["command"] == "undo" else item["state"]["cursor"] - 1
            if (item["command"] == "checkpoint-rollback" or item["command"] in ("undo", "redo")
                    and 0 <= replay_index < len(history) and history[replay_index].get("command") == "checkpoint-rollback"):
                validate_checkpoint_resources(root, item["state"], request, inventory)
            publication = caption_publication(folder, item["state"], inventory, occupied)
        with publishing_edit(on_write, assets):
            publish_pending(folder, item, publication, assets)
        return state_for_ui(item["state"])


def archive_pending(root, request):
    """Retain conflicting bytes before accepting the already validated primary as the usable head."""
    folder = root / ".vice-city-studio"
    with edit_transaction(folder):
        current = open_record(folder, request["identity"])
        if current["revision"] != request["revision"]:
            raise JournalRecoveryRequired("The saved revision changed before the recovery copy could be archived.")
        path = folder / PENDING_WRITE
        plain(path)
        data = path.read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        if digest != request["digest"]:
            raise JournalRecoveryRequired("The pending edit changed. Reconnect before archiving a recovery copy.")
        archive = windows_io_path(folder / ("recovery-pending-edit-" + digest + ".json"))
        if not os.path.lexists(archive):
            write_authoring_bytes(archive, data)
        plain(archive)
        if archive.read_bytes() != data:
            raise JournalRecoveryRequired("The retained recovery copy differs. Both records were preserved.")
        path.unlink()
        return state_for_ui(current)


def validate_checkpoint_resources(root, state, request, inventory):
    records = list(state["overrides"].values())
    for design in state.get("sharedDesigns", {}).values():
        records.extend([design["fields"], design["baseline"]])
    assets = state.get("imageAssets", {})
    records.extend({IMAGE_SOURCE:key} for key in assets)
    token = imported_catalogue.set(assets)
    try:
        validate_subtree_resources(root, records, request.get("imageDictionary"))
        outro = state["overrides"].get(OUTRO_ART, {}).get(OUTRO_IMAGE)
        if outro is not None:
            verify_outro_artwork(root, outro, request)
        for field,value in {(field,value) for record in records for field,value in record.items() if field in SKIN["resources"]}:
            verify_skin_reference(root,field,value,request)
    finally:
        imported_catalogue.reset(token)
    available = set(request.get("availableFaces", []))
    for record in records:
        for fields in (record, record.get(INSTANCE, {}).get("creation", {})):
            for key in (FONT_FACE, *STATE_FONT_FACES):
                if key in fields and fields[key] not in available:
                    raise ValueError(f"Checkpoint requires unavailable face {fields[key]}. Restore the exact bundled font.")
    language = state.get("project", {}).get(GAME, {}).get(LANGUAGE, DEFAULT_LANGUAGE)
    if not any(entry["normalizedId"] == language.casefold() for entry in inventory["languages"]):
        raise ValueError("The checkpoint language is unavailable in this installation.")


def apply_checkpoint(root, state, request, base_hash, dictionaries, on_write, replay=None):
    command = request["command"]
    if request.get("expectedRevision", state["revision"]) != state["revision"]:
        raise ValueError("The design changed. Review the checkpoint comparison again.")
    name = replay["checkpoint-name"] if replay else request.get("name")
    validate_name_input(name)
    points = state.setdefault("named-checkpoints", {})
    snapshots = state.setdefault("design-snapshots", {})
    before = design_snapshot(state)
    revision = state["revision"]
    state.setdefault("runtimeRevision", revision)
    folder = root / ".vice-city-studio"
    captions = False
    publication = nullcontext()
    if command == "checkpoint-create":
        if any(existing.casefold() == name.casefold() for existing in points):
            raise ValueError("A checkpoint with this name already exists.")
        if len(points) >= 32:
            raise ValueError("Remove a checkpoint before naming another one.")
        digest = snapshot_id(before)
        snapshots[digest] = deepcopy(before)
        points[name] = dict(snapshot=digest, revision=revision)
    elif command == "checkpoint-remove":
        if name not in points:
            raise ValueError("Select a saved checkpoint.")
        del points[name]
    else:
        if replay:
            edge = "before" if command == "undo" else "after"
            other = "after" if command == "undo" else "before"
            if before != snapshots[replay[other]]:
                raise ValueError("The saved design differs from the rollback entry.")
            target = snapshots[replay[edge]]
            state["cursor"] += -1 if command == "undo" else 1
        else:
            if name not in points:
                raise ValueError("Select a saved checkpoint.")
            digest = points[name]["snapshot"]
            target = snapshots[digest]
            if target == before:
                return state_for_ui(state)
            previous = snapshot_id(before)
            snapshots[previous] = deepcopy(before)
            state["history"][state["cursor"]:] = [{
                "scope":"checkpoint", "element":GAME, "command":command, "checkpoint-name":name,
                "before":previous, "after":digest, "revision":revision+1,
                "time":datetime.now(timezone.utc).isoformat(timespec="milliseconds")}]
            state["cursor"] += 1
        for scope, key in SCOPE_STORES.items():
            state[key] = deepcopy(target[scope])
        imported_catalogue.set(target["asset"])
        if any(before[scope] != target[scope] for scope in SCOPE_STORES if scope != "editor"):
            inventory, occupied = dictionaries()
            validate_checkpoint_resources(root, state, request, inventory)
            captions = True
            publication = caption_publication(folder, state, inventory, occupied)
            state["runtimeRevision"] = revision + 1
    state["revision"] += 1
    prune_design_snapshots(state)
    verify_record(state, request["identity"])
    prepare_publication(folder, base_hash, state, command, publication, captions, None, GAME, on_write)
    return state_for_ui(state)


def prune_design_snapshots(state):
    if "design-snapshots" in state:
        pinned = {point["snapshot"] for point in state["named-checkpoints"].values()}
        for event in state["history"]:
            if event.get("command") == "checkpoint-rollback":
                pinned.update((event["before"], event["after"]))
        state["design-snapshots"] = {key: state["design-snapshots"][key] for key in pinned}


def apply(root, request, on_write=None):
    validate_edit_request(request)
    folder = root / ".vice-city-studio"
    with edit_transaction(folder):
        try:
            state = open_record(folder,request["identity"])
            if request["command"] != "copy-elements" and pending_write(folder, state):
                raise JournalRecoveryRequired("An interrupted edit is ready to retry. Reconnect to review it.")
            base_hash = hashlib.sha256((folder / "installation.json").read_bytes()).hexdigest()
        except (ValueError, KeyError, OSError) as error:
            raise JournalRecoveryRequired(str(error)) from error
        imported_catalogue.set(state.get("imageAssets", {}))
        if state["revision"] != request["revision"]:
            raise JournalRecoveryRequired("A newer revision exists. Reconnect to review it.")
        if state["revision"]==2147483647:
            raise ValueError("The installation reached its supported revision limit")
        history = state.setdefault("history", [])
        cursor = state.setdefault("cursor", 0)
        command = request["command"]
        field = request.get("field")
        if (command == "behavior" or command == "reset" and field == ACTION) and request.get("expectedRevision", state["revision"]) != state["revision"]:
            raise ValueError("The binding changed. Review the current Action before assigning it.")
        if (command in ("move", "resize") and "element" in request
                and request.get("expectedRevision", state["revision"]) != state["revision"]):
            raise ValueError("The element changed during the gesture. Select it and try again.")
        if command not in ("undo", "redo"):
            removed = removed_source(state)
            requested = request.get("elements")
            if (request.get("element") in removed or request.get("parent") in removed or
                    isinstance(requested, list) and any(key in removed for key in requested)):
                raise ValueError("This element was removed. Undo its deletion before editing it.")
        inventory = None
        occupied = set()

        def dictionaries():
            nonlocal inventory
            if inventory is None:
                inventory = discover(root, occupied=occupied)
            return inventory, occupied.copy()

        if command == "copy-elements":
            return copy_elements(request,state,*dictionaries())
        replay_index = cursor - 1 if command == "undo" else cursor
        if command in ("checkpoint-create", "checkpoint-remove", "checkpoint-rollback"):
            return apply_checkpoint(root, state, request, base_hash, dictionaries, on_write)
        if (command in ("undo", "redo") and 0 <= replay_index < len(history)
                and history[replay_index].get("command") == "checkpoint-rollback"):
            return apply_checkpoint(root, state, request, base_hash, dictionaries, on_write, history[replay_index])
        previous_layout = None if command in ("undo", "redo") else {
            **state, **{key: dict(state.get(key, {})) for key in ("overrides", "sharedDesigns", "hierarchy")}}
        scope="runtime"
        image_payload = None
        placements = {}
        subtree = None
        if command in ("undo","redo"):
            if command == "undo" and cursor > 0:
                cursor -= 1
                element, values = history[cursor]["element"], history[cursor]["before"]
            elif command == "redo" and cursor < len(history):
                element, values = history[cursor]["element"], history[cursor]["after"]
                cursor += 1
            else:
                raise ValueError("History command is unavailable")
            replay = history[cursor if command=="undo" else cursor-1]
            scope = replay.get("scope","runtime")
            placements = replay.get("placements", replay.get("editorChanges", replay.get("bindingChanges", {})))
            subtree = replay.get("subtree")
            if command == "undo" and replay.get("command") == "delete":
                restored = []
                for key in subtree["removed"]:
                    prior = subtree["runtime"].get(key, {}).get("before", {})
                    restored.append({**state["originals"].get(key, {}),
                                     **inherited_fields(state.get("sharedDesigns", {}), prior, key), **prior})
                validate_subtree_resources(root, restored, request.get("imageDictionary"))
            if command == "redo" and replay.get("command") == "paste":
                validate_subtree_resources(root,[values,*subtree["children"].values()],request.get("imageDictionary"))
        elif command == "delete":
            scope, element = "hierarchy", selection_screen(request)
            before, values, subtree = delete_elements(state, request)
        elif command == "lock" or command in ("set", "reset") and field in (EDITOR_VISIBLE, ASPECT_LOCK):
            scope = "editor"
            field = "editor.lock" if command == "lock" else field
            placements = editor_flag_changes(request, state, field)
            if not placements:
                return state_for_ui(state)
            element = next(iter(placements))
            primary = placements.pop(element)
            before, values = primary["before"], primary["after"]
        elif command in ("set-fields", "replace-colour") or command == "reset-constraints" and "design" not in request:
            operation = {"set-fields": padding_axis_edit, "replace-colour": replace_selection_colour,
                         "reset-constraints": reset_element_constraints}[command]
            placements = operation(request, state, root, dictionaries)
            if not placements:
                return state_for_ui(state)
            element = next(iter(placements))
            primary = placements.pop(element)
            before, values = primary["before"], primary["after"]
        elif command in ("hierarchy", "order-selection") or command == "reset" and field in (VISUAL_PARENT, VISUAL_ORDER):
            scope, element = "hierarchy", selection_screen(request)
            before, values = hierarchy_edit(state, request)
            if values != before:
                previous_view = hierarchy_projection(state, element)
                updated_view = hierarchy_projection({**state, "hierarchy": {**state.get("hierarchy", {}), element: values}}, element)
                placements = reparent_layouts(state, previous_view, updated_view)
                field = field or (VISUAL_PARENT if previous_view["parents"] != updated_view["parents"] else VISUAL_ORDER)
        elif (command in ("rotate-selection", "resize-selection") or command == "move" and "moves" in request
              or command in ("set", "reset", "behavior") and "elements" in request):
            if command == "behavior":
                field = ACTION
            placements = edit_selection(request, state, root, dictionaries)
            if not placements:
                return state_for_ui(state)
            element = next(iter(placements))
            primary = placements.pop(element)
            before, values = primary["before"], primary["after"]
        elif command in ("image-import", "image-replace", "image-delete", "image-restore"):
            scope = "asset"
            element = new_id() if command == "image-import" else request.get("asset")
            before = state.get("imageAssets", {}).get(element, {})
            if command == "image-restore" and element not in IMAGES or command == "image-delete" and element in IMAGES:
                raise ValueError("Select an imported image for deletion or a replaced original for restoration.")
            if command != "image-import" and not before and not (command == "image-replace" and element in IMAGES):
                raise ValueError("Select an imported image.")
            if command == "image-delete" and image_uses(state).get(element):
                raise ValueError("This image is in use. Review Find Uses before deleting it.")
            values = {}
            if command in ("image-import","image-replace"):
                values,image_payload = stage(request["selected"])
                if "retryImageSource" in request and values["source"] != request["retryImageSource"]:
                    raise ValueError("The selected PNG changed after the failed save. Select the image again.")
            validate_asset(element, values, IMAGES)
        elif command=="language":
            scope="project"
            element=GAME
            before=state.get("project",{}).get(element,{})
            value=request["value"]
            values={}
            if value is not None:
                if not valid_language(value):
                    raise ValueError("Choose a validated game language.")
                selected = next((entry for entry in dictionaries()[0]["languages"]
                                 if entry["normalizedId"] == value.casefold()), None)
                if selected is None:
                    raise ValueError("This language is unavailable. Choose a validated dictionary.")
                if selected["normalizedId"] != DEFAULT_LANGUAGE:
                    values = {LANGUAGE: selected["id"]}
        elif command == "paste":
            element, values, subtree = paste_elements(request,state,dictionaries()[1])
            validate_subtree_resources(root,[values,*subtree["children"].values()],request.get("imageDictionary"))
            before = {}
        elif command == "duplicate":
            element, values, subtree = duplicate_subtree(request, state, *dictionaries())
            before = {}
        elif command == "insert":
            element, values = create_instance(request, state, *dictionaries())
            before = {}
        elif command in SHARED_COMMANDS or command == "reset-constraints":
            if request.get("element") in PROMPT_RESOURCES:
                raise ValueError("Apply the Shared Design to the source prompt.")
            scope, element, before, values = shared_edit(request, state, root, dictionaries)
            if scope == "shared" and (command == "reset-constraints" or command == "shared-set" and field in LAYOUT_CONSTRAINTS):
                placements = shared_constraint_placements(request, state, element, before, values)
            if command in ("shared-apply","shared-detach") and element in STANDARD_PRESENTATION["conditionalCaptionKeys"]:
                staged={**state, "overrides":dict(state["overrides"])}
                for resource,(parent, _) in PROMPT_RESOURCES.items():
                    if parent != element:
                        continue
                    _, _, existing, updated = shared_edit({**request, "element":resource}, staged, root, dictionaries)
                    if existing != updated:
                        placements[resource]={"before":existing, "after":updated}
                        staged["overrides"][resource]=updated
            if (scope == "shared" and field in TRANSLATABLE_FIELDS and TEXT_CAPTION in values.get("content",{})):
                occupied_keys = dictionaries()[1]
                for owner,local in state["overrides"].items():
                    if local.get(SHARED_LINK) == element:
                        reserved = reserve_caption_key(state,owner,local,values,occupied_keys)
                        if reserved != local:
                            placements[owner] = {"before":local,"after":reserved}
            if (scope == "shared" and field == SIZING and values["kind"] in ("caption","button-caption")
                    and values["fields"].get(SIZING) == FIXED):
                for owner, local in state["overrides"].items():
                    if local.get(SHARED_LINK) != element:
                        continue
                    captured = freeze_shared_caption_size(request,state,owner,local)
                    if captured != local:
                        placements[owner] = {"before":local,"after":captured}
        elif command == "rename":
            element = request["element"]
            value = request["value"]
            if element not in PARENTS and element not in SOURCE_NAME_OWNERS and INSTANCE not in state["overrides"].get(element, {}):
                raise ValueError("Unknown editor element")
            scope="editor"
            before=state.get("editor",{}).get(element,{})
            values=dict(before)
            if value is not None:
                validate_name_input(value)
            field="core.name"
            if value is None:
                values.pop(field,None)
            else:
                values[field]=value
        elif command in ("set","move","resize","reset","behavior"):
            element = request["element"]
            before, values = edit_element(request, state, root, dictionaries)
            if command == "reset" and field is None and element in CAPTION_RESET_CHILDREN:
                for resource in sorted(CAPTION_RESET_CHILDREN[element]):
                    local = state["overrides"].get(resource)
                    if local:
                        if lock_owner(resource, state.get("editor", {})):
                            raise ValueError("Unlock the value part and its labels before resetting them.")
                        placements[resource] = {"before": local, "after": {}}
        else:
            raise ValueError("Unknown authoring command")
        if command in ("insert", "duplicate") or command == "redo" and replay["command"] in ("insert", "duplicate"):
            created = {element:values, **(subtree or {}).get("children", {})}
            records = [{**inherited_fields(state.get("sharedDesigns", {}), local, owner), **local}
                       for owner, local in created.items()]
            stock_required = any(local[INSTANCE]["preset"] == "image-button" for local in created.values())
            validate_subtree_resources(root, records, request.get("imageDictionary"),
                                       check_stock=stock_required or "imageDictionary" in request)
        if command not in ("undo","redo"):
            screen = element.partition("/")[0]
            relations = hierarchy_projection(state, screen if screen in DOCUMENT_SCREENS else MAIN)["parents"]
            access_target = relations.get(element, element_parent(element)) if command == "lock" else element
            if command in ("insert", "duplicate", "paste"):
                access_target = values[INSTANCE]["parent"]
            protection = lock_owner(access_target, state.get("editor", {}), relations)
            if protection and not (scope == "editor" and field in (EDITOR_VISIBLE, "editor.lock")):
                raise ValueError("Unlock the element or its owner before editing.")
            if before == values and subtree is None and not placements:
                if image_payload:
                    prepare_publication(folder, base_hash, state, command, nullcontext(), False, image_payload, element, on_write, repair_only=True)
                return state_for_ui(state)
            event = dict(element=element,before=before,after=values,command=command,scope=scope,
                         revision=state["revision"]+1,time=datetime.now(timezone.utc).isoformat(timespec="milliseconds"))
            if scope == "hierarchy":
                event["owners"] = request["elements"] if "elements" in request else [request["element"]]
                event["field"] = field or VISUAL_ORDER
            if placements:
                related_key = "editorChanges" if scope == "editor" else "bindingChanges" if field == ACTION else "placements"
                event[related_key] = placements
                if scope == "shared":
                    event["owners"] = list(placements)
                if scope in ("runtime", "editor"):
                    event["owners"] = [element, *placements]
                    if command not in ("move", "replace-colour", "shared-apply", "shared-detach", "reset-constraints"):
                        event["field"] = field
            if command == "replace-colour":
                event["colourFields"] = {owner: sorted(request["members"][owner]) for owner in (element, *placements)}
            if command in ("set-fields", "shared-set-fields", "shared-replace-colour"):
                event["fields"] = list(request["fields"])
                if command == "shared-set-fields" and "gesture" in request:
                    event["gesture"] = request["gesture"]
            if command == "reset-constraints":
                event["fields"] = list(LAYOUT_CONSTRAINTS)
            if command in ("shared-set", "shared-reset"):
                event["field"] = field
            if scope == "runtime" and command in ("set", "reset") and field in LAYOUT_CONSTRAINTS:
                event["field"] = field
            if (command in ("set","reset") and field in LOCALIZED_FIELDS
                    or command in ("shared-set","shared-reset") and field in TRANSLATABLE_FIELDS):
                event.update(field=field,language=state.get("project", {}).get(GAME, {}).get(LANGUAGE, DEFAULT_LANGUAGE))
            if command == "reset" and request.get("resetTarget") == "shared":
                event["resetTarget"] = "shared"
            if subtree is not None:
                event["subtree"] = subtree
            history[cursor:] = [event]
            prune_design_snapshots(state)
            cursor += 1
        overrides=state.setdefault(SCOPE_STORES[scope],{})
        previous = overrides.get(element, {})
        if scope == "runtime" and not placements and (element == MAIN or element in ROW_IDS or element in STANDARD_ROWS or element in STANDARD_SCREENS):
            validate_screen_layout(effective_geometry_overrides(state, {**overrides, element: values}), state["originals"], layout_frames(state))
        if scope == "runtime" and element == OUTRO_ART and previous.get(OUTRO_IMAGE) != values.get(OUTRO_IMAGE):
            verify_outro_artwork(root, values.get(OUTRO_IMAGE, STOCK_OUTRO_IMAGE), request)
        if scope == "runtime" and element in RADIO_POLYGONS:
            validate_provider_layout(element,values)
        if ((scope=="runtime" and element in SKIN_RESOURCES) or
                (scope=="shared" and values and values["kind"] in ("player-preview","skin-scroll-up","skin-scroll-down"))):
            current = values["fields"] if scope=="shared" else {**inherited_fields(state.get("sharedDesigns",{}),values,element),**values}
            prior = previous.get("fields",{}) if scope=="shared" else {**inherited_fields(state.get("sharedDesigns",{}),previous,element),**previous}
            for field in SKIN["resources"]:
                if current.get(field)!=prior.get(field):
                    verify_skin_reference(root,field,current.get(field,SKIN["resources"][field]["original"]),request)
        if scope == "runtime" and (element in (BRIEFS["owner"], STATS["owner"]) or element in SLOT_PANELS or element in BAR_OWNERS or element in PROVIDER_COLOURS):
            layout = {**inherited_fields(state.get("sharedDesigns",{}),values,element),**values} if element in BAR_OWNERS or element in PROVIDER_COLOURS else values
            validate_provider_layout(element, layout)
        check_button_rasters = "imageDictionary" in request
        if scope == "runtime" and element in TOGGLE_ROWS:
            current = {**inherited_fields(state.get("sharedDesigns", {}), values, element), **values}
            validate_toggle_images(current)
            prior = {**inherited_fields(state.get("sharedDesigns", {}), previous, element), **previous}
            changed = current.get(TOGGLE_PRESENTATION) == 3 and prior.get(TOGGLE_PRESENTATION) != 3
            artwork = {key: current.get(key) for key in TOGGLE_IMAGES if changed or current.get(key) != prior.get(key)}
            validate_subtree_resources(root, [artwork], request.get("imageDictionary"))
        if scope == "shared" and values.get("kind") == "caption":
            prior, following = previous.get("fields", {}), values["fields"]
            changed = following.get(TOGGLE_PRESENTATION) == 3 and prior.get(TOGGLE_PRESENTATION) != 3
            artwork = {key: following.get(key) for key in TOGGLE_IMAGES if changed or following.get(key) != prior.get(key)}
            validate_subtree_resources(root, [artwork], request.get("imageDictionary"))
        if scope == "shared" and values.get("kind") == "radio-station":
            changes = {key:values["fields"].get(key) for key in (IMAGE_SOURCE,MASK_FIELD,RADIO_SELECTED_ART)
                       if values["fields"].get(key) != previous.get("fields",{}).get(key)}
            if changes:
                validate_subtree_resources(root,[changes],request.get("imageDictionary"))
        if scope == "runtime":
            resource_changes = [(previous, values, element)]
            resource_changes.extend((pair["before"], pair["after"], owner) for owner, pair in placements.items())
            radio_art = []
            for prior,following,owner in resource_changes:
                if owner not in RADIO_IMAGES:
                    continue
                original = state["originals"][owner]
                definitions = state.get("sharedDesigns",{})
                old = {**original,**inherited_fields(definitions,prior,owner),**prior}
                new = {**original,**inherited_fields(definitions,following,owner),**following}
                keys = (image_source_field(owner),MASK_FIELD,RADIO_SELECTED_ART)
                if any(old[key] != new[key] for key in keys):
                    resolve_image(owner,new,original)
                    radio_art.append({key:new[key] for key in keys})
            if radio_art:
                validate_subtree_resources(root,radio_art,request.get("imageDictionary"))
            if any((owner in IMAGE_OWNERS or owner in TEXTURED_POLYGONS or owner in BAR_OWNERS or
                    (prior.get(INSTANCE) or following.get(INSTANCE) or {}).get("preset") in ("image", "container") or
                    check_button_rasters and (owner in ROW_IDS or menu_button((prior.get(INSTANCE) or following.get(INSTANCE) or {}).get("preset"))))
                   and {key: prior[key] for key in RESOURCE_FIELDS & prior.keys()} !=
                       {key: following[key] for key in RESOURCE_FIELDS & following.keys()}
                   for prior, following, owner in resource_changes):
                references = [value for _,following,_ in resource_changes for key,value in following.items() if key in RESOURCE_FIELDS]
                verify_dictionary(root, request.get("imageDictionary"),references)
        if scope == "shared" and values.get("kind") == "slider":
            old_art = {key:previous.get("fields",{}).get(key) for key in SETTING_BARS["images"]}
            if old_art != {key:values.get("fields",{}).get(key) for key in SETTING_BARS["images"]}:
                verify_dictionary(root, request.get("imageDictionary"),values["fields"].values())
        if scope == "shared" and check_button_rasters and values.get("kind") == "button-caption":
            prior = previous.get("fields", {})
            if any(value in (MASKS if BUTTON_STATE_BASE.get(key, key) == MASK_FIELD else IMAGES) and prior.get(key) != value
                   for key, value in values["fields"].items() if key in BUTTON_RESOURCES or key in STATE_BUTTON_RESOURCES):
                verify_dictionary(root, request["imageDictionary"],values["fields"].values())
        if scope == "shared" and values.get("kind") in ("image", "container", "polygon", "highlight"):
            following = values["fields"]
            prior = previous.get("fields", {})
            if any(following.get(key) in catalogue and following[key] != prior.get(key)
                   for key, catalogue in ((IMAGE_SOURCE, IMAGES), (MASK_FIELD, MASKS), (FRAME_TEXTURE, IMAGES))):
                verify_dictionary(root, request.get("imageDictionary"),following.values())
        caption_changed = (scope == "runtime" and resolved_caption_content(state,element,previous).get(TEXT_CAPTION) !=
                           resolved_caption_content(state,element,values).get(TEXT_CAPTION)
                           or scope == "shared" and previous.get("content") != values.get("content")
                           and (any(TEXT_CAPTION in edge.get("content",{}) for edge in (previous,values)) or
                                any(local.get(SHARED_LINK) == element and TEXT_CAPTION in local
                                    for local in state["overrides"].values())))
        state["runtimeRevision"]=state.get("runtimeRevision",state["revision"]) if scope=="editor" else state["revision"]+1
        if values:
            overrides[element] = values
        else:
            overrides.pop(element, None)
        if subtree is not None:
            for store, key, prior, following in subtree_changes(replay if command in ("undo", "redo") else event):
                records = state.setdefault(SCOPE_STORES[store], {})
                value = prior if command == "undo" else following
                if store == "runtime" and (TEXT_CAPTION in following or TEXT_CAPTION in prior or SHARED_CAPTION_KEY in prior):
                    caption_changed = True
                if value:
                    records[key] = value
                else:
                    records.pop(key, None)
        for owner, pair in placements.items():
            placed = pair["before" if command == "undo" else "after"]
            if scope == "runtime" and not caption_changed:
                caption_changed = (resolved_caption_content(state, owner, pair["before"]).get(TEXT_CAPTION) !=
                                   resolved_caption_content(state, owner, pair["after"]).get(TEXT_CAPTION))
            related_store = state["editor" if scope == "editor" else "overrides"]
            if placed:
                related_store[owner] = placed
            else:
                related_store.pop(owner, None)
        geometry_edit = replay if command in ("undo", "redo") else request
        shared_geometry = (set(geometry_edit["fields"]) if scope == "shared"
                           and geometry_edit.get("command") == "shared-set-fields" and "gesture" in geometry_edit else set())
        if placements and scope != "editor" or scope == "shared" and (field in CAPTION_POSITION or shared_geometry & CAPTION_POSITION):
            validate_screen_layout(effective_geometry_overrides(state), state["originals"], layout_frames(state))
        if scope == "shared" and (field in CAPTION_SIZE or shared_geometry & CAPTION_SIZE) and values.get("kind") in ("caption","button-caption"):
            old_definitions = {**state["sharedDesigns"],element:previous}
            for owner,local in state["overrides"].items():
                if local.get(SHARED_LINK) == element:
                    prior = placements.get(owner,{}).get("before",local)
                    validate_shared_caption_size(state,owner,prior,old_definitions,request)
        elif command == "shared-apply":
            validate_shared_caption_size(state,element,previous,state["sharedDesigns"],request)
        if state.get("sharedDesigns") and scope in ("runtime", "shared", "hierarchy", "project"):
            # Placement, a source row's automatic predecessor, reparenting and
            # language changes can alter the active edge on a different owner.
            changed_wrap_design = element if scope == "shared" and field in CAPTION_WRAP_FIELDS else None
            validate_shared_links(state, changed_wrap_design)
        if scope in ("runtime", "shared", "hierarchy"):
            conflicts = validate_flow_tree(state)
            if conflicts and previous_layout is not None and conflicts - validate_flow_tree(previous_layout):
                raise ValueError("Opposing Wrap directions depend on each other's available size. "
                                 "Use Fixed sizing on the inner Container's Fill or Hug axis, or change a Wrap direction.")
        state["cursor"] = cursor
        state["revision"] += 1
        if scope == "asset" or subtree is not None:
            verify_record(state, request["identity"])
        publication = caption_publication(folder, state, *dictionaries()) if caption_changed else nullcontext()
        prepare_publication(folder, base_hash, state, command, publication, caption_changed, image_payload, element, on_write)
        return state_for_ui(state)


if __name__ == "__main__":
    try:
        def writing(image_source):
            print("studio-writing" + (":" + image_source if image_source else ""), file=sys.stderr, flush=True)
        root, request = Path(sys.argv[1]), read_authoring_json(sys.stdin.read())
        notify = writing if "--report-write" in sys.argv[2:] else None
        if "--archive-pending" in sys.argv[2:]:
            result = archive_pending(root, request)
        elif "--retry-pending" in sys.argv[2:] or "--discard-pending" in sys.argv[2:]:
            result = repair_write(root, request, "--discard-pending" in sys.argv[2:], notify)
        else:
            result = apply(root, request, notify)
        print(json.dumps(result))
    except (JournalRecoveryRequired, JournalWriteFailed) as error:
        print(json.dumps({"persistence": "recovery-required" if isinstance(error, JournalRecoveryRequired) else "save-failed",
                          "prepared": getattr(error, "prepared", None)}))
        sys.exit(str(error))
    except NumericAuthoringError as error:
        print(json.dumps({"numericDiagnostic": error.parts}))
        sys.exit(str(error))
    except (OSError, ValueError, KeyError) as error:
        sys.exit(str(error))
