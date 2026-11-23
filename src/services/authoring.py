"""Atomic, installation-owned Main Menu authoring transactions."""
import json
import msvcrt
import hashlib
import re
import sys
import unicodedata
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from contextlib import contextmanager
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
from storage import linked, save
from installation import verified_english

CATALOGUE = Path(__file__).resolve().parents[2] / "resources/catalogue"
FIELDS = json.loads((CATALOGUE / "main-menu-fields.json").read_text())
MAIN = "MENUPAGE_START_MENU"
MENU = next(screen for screen in json.loads((CATALOGUE / "wasm-menus.json").read_text())["screens"] if screen["id"] == MAIN)
ROW_IDS = [entry["id"] for entry in MENU["entries"]]
HEADING = MAIN + "/heading"
CAPTION_KEYS = {HEADING: MENU["titleKey"], **{entry["id"]: entry["captionKey"] for entry in MENU["entries"]}}
TEXT_MODE, TEXT_KEY, TEXT_LITERAL, TEXT_FORMATTED, TEXT_FALLBACK = (
    "text.mode", "text.key", "text.literal", "text.formatted", "text.fallback")
TEXT_FIELDS = {TEXT_MODE, TEXT_KEY, TEXT_LITERAL, TEXT_FORMATTED, TEXT_FALLBACK}
APPEARANCE = json.loads((CATALOGUE / "main-menu-appearance.json").read_text())
TEXT_COLOUR = APPEARANCE["baseField"]
STATE_COLOURS = {f'state.{state["id"]}.{TEXT_COLOUR}' for state in APPEARANCE["states"]}
APPEARANCE_FIELDS = {TEXT_COLOUR, *STATE_COLOURS}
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
HIT_DEPENDENCIES = {HIT_AREA, *INSETS, *PADDING, WIDTH, HEIGHT, SIZING, "text.scaleX"}
# Main Menu has no custom page layout. These are the pinned Frontend.h
# MENU_DEFAULT_CONTENT_X/Y and MENU_DEFAULT_LINE_HEIGHT source values.
SOURCE_LAYOUT = {"menu.startX": 320, "menu.startY": 100, "menu.lineHeight": 29}
PARENTS={MAIN:None, **{entry["id"]:MAIN for entry in MENU["entries"]}}
for part in json.loads((CATALOGUE / "main-menu-parts.json").read_text()):
    PARENTS[MAIN+"/"+part["path"]]=MAIN+"/"+part["parent"] if part["parent"] else MAIN


def lock_owner(element, editor):
    while element:
        if editor.get(element,{}).get("editor.lock"):
            return element
        element=PARENTS.get(element)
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


def validate_appearance_field(element, field, value):
    if element not in CAPTION_KEYS or field in STATE_COLOURS and element not in ROW_IDS:
        raise ValueError("This appearance field is unavailable for the selected element.")
    if (not isinstance(value, list) or len(value) != 4
            or any(type(channel) is not int or not 0 <= channel <= 255 for channel in value)):
        raise ValueError("Enter four sRGB colour channels from 0 to 255.")


def appearance_edit(request, before, original):
    element, field = request["element"], request["field"]
    values = dict(before)
    if request["command"] == "set":
        value = request["value"]
        validate_appearance_field(element, field, value)
        if field in STATE_COLOURS:
            values[field] = value
        else:
            store_field(values, original, field, value)
    else:
        validate_appearance_field(element, field, original[TEXT_COLOUR])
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


def caption_edit(request, before, original, english):
    field = request["field"]
    selected = before.get(TEXT_MODE, original[TEXT_MODE])
    required = {TEXT_KEY: "gxt", TEXT_LITERAL: "literal", TEXT_FORMATTED: "formatted", TEXT_FALLBACK: "gxt"}
    if field in required and selected != required[field]:
        raise ValueError("Switch Text Mode before editing this field.")
    value = original[field] if request["command"] == "reset" else request["value"]
    validate_caption_field(field, value)
    if field == TEXT_KEY or field == TEXT_MODE and value == "gxt":
        key = value if field == TEXT_KEY else before.get(TEXT_KEY, original[TEXT_KEY])
        if key not in english:
            raise ValueError("Choose a key from the connected English text resource.")
        validate_caption_text(english[key], formatted=True)
    values = dict(before)
    store_field(values, original, field, value)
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


def validate_number(element, field, value):
    spec = FIELDS[element].get(field)
    if not spec:
        raise ValueError("Unknown field for this element")
    if type(value) not in (int, float) or not spec["min"] <= value <= spec["max"]:
        raise NumericAuthoringError("Enter a number between ", spec["min"], " and ", spec["max"])


def authored_number(element, field, value):
    # Validate the entered number before rounding: a value outside the
    # field domain must not become valid just because it rounds to the limit.
    validate_number(element, field, value)
    rounded = Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return int(rounded) if rounded == rounded.to_integral_value() else float(rounded)


def store_field(values, original, field, value):
    if value == original[field]:
        values.pop(field, None)
    else:
        values[field] = value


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
        if type(value) is not int or value not in (SOURCE_HIT, ELEMENT_BOUNDS, INSET_HIT):
            raise ValueError("Unsupported Hit Area for this element")
    else:
        if values.get(HIT_AREA, original[HIT_AREA]) != INSET_HIT:
            raise ValueError("Switch Hit Area to Insets before editing an edge.")
    store_field(values, original, field, value)
    return values


def runtime_edit(request, before, overrides, originals):
    element = request["element"]
    original = originals[element]
    mode, x, y = geometry(element, overrides, originals)
    values = dict(before)
    command, field = request["command"], request.get("field")
    if command == "set" and field in FIELDS[element]:
        request = {**request, "value": authored_number(element, field, request["value"])}
    if command in ("reset", "set") and field in (SIZING, WIDTH, HEIGHT):
        return size_edit(request, values, original)
    if command in ("reset", "set") and field in (HIT_AREA, *INSETS):
        return hit_edit(request, values, original)
    if command == "reset":
        if field is None:
            return {}
        if field == PLACEMENT:
            store_mode(values, original, original[field])
        elif field in FIELDS[element]:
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
                    coordinate = authored_number(element, axis, position)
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
                coordinate = authored_number(element, axis, value)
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
                    changes[axis] = authored_number(element, axis, current[axis])
            mode = EXPLICIT
        elif mode == AUTOMATIC_Y and Y in changes:
            mode = EXPLICIT
    else:
        if (field == X and mode == AUTOMATIC) or (field == Y and mode != EXPLICIT):
            raise ValueError("Switch Placement before editing a calculated coordinate.")
        if field not in FIELDS[element]:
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


@contextmanager
def transaction(folder):
    if folder.resolve() != folder or any(linked(p.lstat()) for p in (folder, *folder.parents)):
        raise ValueError("Unsafe authoring root")
    lock = folder / "authoring.lock"
    if lock.exists():
        plain(lock)
    with lock.open("a+b") as stream:
        plain(lock)
        stream.seek(0)
        msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
        try:
            yield
        finally:
            stream.seek(0)
            msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)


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
        entries.append(dict(element=event["element"],command=event.get("command","set"),
            fields=[key for key in keys if event["before"].get(key)!=event["after"].get(key)],
            revision=event.get("revision"),time=event.get("time"),applied=index<cursor))
    geometry=lambda field: field not in TEXT_FIELDS and field not in APPEARANCE_FIELDS
    return dict(revision=state["revision"], runtimeRevision=state.get("runtimeRevision",state["revision"]),
                editor=state.get("editor",{}),
                overrides=project(state["overrides"], geometry), originals=project(state["originals"], geometry),
                captionOverrides=project(state["overrides"], TEXT_FIELDS.__contains__),
                captionOriginals=project(state["originals"], TEXT_FIELDS.__contains__),
                appearanceOverrides=project(state["overrides"], APPEARANCE_FIELDS.__contains__),
                appearanceOriginals=project(state["originals"], APPEARANCE_FIELDS.__contains__),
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

    def fields(element, values, scope):
        if scope == "editor":
            if (element not in PARENTS or not isinstance(values,dict)
                    or any(not (k=="core.name" and valid_name(v) or
                                k=="editor.lock" and element!=MAIN and v is True) for k,v in values.items())):
                raise ValueError("Invalid saved editor property")
            return
        if scope != "runtime":
            raise ValueError("Unknown journal scope")
        if element not in FIELDS and element != HEADING or not isinstance(values,dict):
            raise ValueError("Unrecognized authored element")
        for key, value in values.items():
            if key in TEXT_FIELDS:
                if element not in CAPTION_KEYS:
                    raise ValueError("This element has no editable caption.")
                validate_caption_field(key, value)
            elif key in APPEARANCE_FIELDS:
                validate_appearance_field(element, key, value)
            elif element not in FIELDS:
                raise ValueError("Unknown field for this element")
            elif key == PLACEMENT:
                if type(value) is not int or value not in placement_choices(element):
                    raise ValueError("Invalid saved Placement")
            elif key == SIZING:
                if type(value) is not int or value not in (CONTENT, FIXED):
                    raise ValueError("Invalid saved Sizing")
            elif key == HIT_AREA:
                if element not in ROW_IDS or type(value) is not int or value not in (SOURCE_HIT, ELEMENT_BOUNDS, INSET_HIT):
                    raise ValueError("Invalid saved Hit Area")
            else:
                validate_number(element, key, value)

    if "originals" in state:
        originals = state["originals"]
        if (not isinstance(originals, dict) or not {MAIN, *FIELDS} <= set(originals) <= {MAIN, *FIELDS, HEADING}
                or any(not isinstance(original, dict) for original in originals.values())):
            raise ValueError("Invalid recorded source baseline")
        include_caption_baselines(originals)
        include_appearance_baselines(originals)
        if originals[HEADING].keys() != TEXT_FIELDS | {TEXT_COLOUR}:
            raise ValueError("Invalid heading source baseline")
        fields(HEADING, originals[HEADING], "runtime")
        for element, specs in FIELDS.items():
            original = originals[element]
            if not isinstance(original, dict):
                raise ValueError("Incomplete recorded source baseline")
            # Sizing was added after the first saved placement baselines.
            original.setdefault(SIZING, CONTENT if element in ROW_IDS else FIXED)
            for field in (WIDTH, HEIGHT):
                if "original" in specs[field]:
                    original.setdefault(field, specs[field]["original"])
            known = {*specs, PLACEMENT, SIZING}
            if element in ROW_IDS:
                original.setdefault(HIT_AREA, SOURCE_HIT)
                for field in (*INSETS, *PADDING):
                    original.setdefault(field, specs[field]["original"])
                known.update({HIT_AREA, *TEXT_FIELDS, TEXT_COLOUR})
            required = known - {WIDTH, HEIGHT} if element in ROW_IDS else known
            if not required <= original.keys() <= known or (WIDTH in original) != (HEIGHT in original):
                raise ValueError("Incomplete recorded source baseline")
            fields(element, original, "runtime")
            if original[SIZING] == FIXED and WIDTH not in original:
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

    editor=state.get("editor",{})
    runtime_revision=state.get("runtimeRevision",state["revision"])
    if not isinstance(editor,dict) or type(runtime_revision) is not int or not 0<=runtime_revision<=state["revision"]:
        raise ValueError("Invalid saved editor metadata or runtime revision")
    stores={"runtime":state["overrides"],"editor":editor}
    def saved_fields(element, values, scope):
        fields(element, values, scope)
        if scope == "runtime" and (values.get(SIZING) == FIXED or WIDTH in values or HEIGHT in values):
            if WIDTH not in state["originals"][element]:
                raise ValueError("Missing recorded source dimensions")
        if scope == "runtime" and element in ROW_IDS and values.get(SIZING) == FIXED:
            validate_hit_region(values, state["originals"][element], None)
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
        if key in end and end[key]!=before:
            raise ValueError("Inconsistent authoring journal chain")
        at_cursor.setdefault(key,before)
        end[key]=after
        if index<cursor:
            at_cursor[key]=after
    if any(stores[scope].get(element,{})!=value for (scope,element),value in at_cursor.items()):
        raise ValueError("Saved properties and undo history disagree")
    return state


def open_record(folder,identity):
    path=folder/"installation.json"
    backup=folder/"installation.previous.json"
    if path.exists():
        plain(path)
        try:
            return verify_record(json.loads(path.read_text(encoding="utf-8")),identity)
        except (json.JSONDecodeError,UnicodeDecodeError):
            if not backup.exists():
                raise ValueError("Unreadable Studio record. The existing file was preserved.")
    if backup.exists():
        plain(backup)
        restored=verify_record(json.loads(backup.read_text(encoding="utf-8")),identity)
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
        elif command in {"rename","lock"}:
            element = request["element"]
            value = request["value"]
            if element not in PARENTS:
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
        elif command in ("set","move","reset"):
            element = request["element"]
            field = request.get("field")
            is_caption = field in TEXT_FIELDS and command in ("set", "reset")
            is_appearance = field in APPEARANCE_FIELDS and command in ("set", "reset")
            if element not in FIELDS and not (element == HEADING and (is_caption or is_appearance or command == "reset" and field is None)):
                raise ValueError("Unknown element instance")
            before = state["overrides"].get(element, {})
            original = state["originals"][element]
            if is_caption:
                if element not in CAPTION_KEYS:
                    raise ValueError("This element has no editable caption.")
                _, english = verified_english(root)
                values = caption_edit(request, before, original, english)
            elif is_appearance:
                values = appearance_edit(request, before, original)
            elif element == HEADING:
                values = {}
            else:
                values = runtime_edit(request, before, state["overrides"], state["originals"])
            if element in ROW_IDS and (field in HIT_DEPENDENCIES or is_caption) and before != values:
                validate_hit_region(values, original, request.get("measurement"), field)
        else:
            raise ValueError("Unknown authoring command")
        if command not in ("undo","redo"):
            protection=lock_owner(PARENTS.get(element) if command=="lock" else element,state.get("editor",{}))
            if protection:
                raise ValueError("Unlock the element or its owner before editing.")
            if before == values:
                return state_for_ui(state)
            history[cursor:] = [dict(element=element,before=before,after=values,command=command,scope=scope,
                revision=state["revision"]+1,time=datetime.now(timezone.utc).isoformat(timespec="milliseconds"))]
            cursor += 1
        overrides=state.setdefault("editor",{}) if scope=="editor" else state["overrides"]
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
        save(backup,json.loads(path.read_text(encoding="utf-8")))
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
