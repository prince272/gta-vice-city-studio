"""Project source screens, owner bindings and Studio surfaces against Prompt.md."""
import argparse
import hashlib
import json
import re
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path
from candidate import current
from editor_evidence import fingerprint, retained
from inspector_presentation import field_decisions

from storage import ROOT, STATE, save
from studio import discover, accepted_editor_checks, editor_dependencies, latest_editor_checks, EDITOR_AREAS

sys.path.insert(0, str(ROOT / "src/services"))
import authoring


MAIN_MENU = "MENUPAGE_START_MENU"
CATALOGUE = ROOT / "resources/catalogue"
GEOMETRY_FIELDS = {"layout.placement", "layout.x", "layout.y", "layout.sizing", "layout.width", "layout.height"}
HIT_FIELDS = {"input.hitBounds", "input.insetLeft", "input.insetTop", "input.insetRight", "input.insetBottom"}
PADDING_FIELDS = {"layout.paddingLeft", "layout.paddingTop", "layout.paddingRight", "layout.paddingBottom"}
CAPTION_WORDING = {"text.key", "text.literal", "text.formatted", "text.fallback"}
CAPTION_FIELDS = {"text.mode", *CAPTION_WORDING}
INTERACTION_FIELDS = {
    "editor.visible": ("Switch", True, "Mask the row for Design drawing, picking and preview focus."),
    "runtime.visible": ("Switch", True, "Omit hidden drawings and exclude the row from preview input."),
    "runtime.enabled": ("Switch", True, "Paint a disabled row and exclude it from preview focus and activation."),
    "runtime.condition": ("Select", "Source", "Apply the registered Menu Settled restriction in Design."),
    "focus.eligible": ("Switch", True, "Remove the row from traversal and available focus targets."),
    "focus.order": ("PropertyNumberField", "Source slot or insertion order", "Move the row in the unique traversal order."),
    "focus.initial": ("Select", "Source Selected", "Choose an eligible entry on preview entry or fall back to source selection."),
    **{f"focus.{direction}": ("Select", "Automatic", f"Resolve an eligible {direction} neighbor or follow the default traversal.")
       for direction in ("up", "down", "left", "right")},
}
SOURCE_ACTION_FIELDS = {"behavior.action", "behavior.trigger", "behavior.target"}


def interaction_contract(field, row, scope):
    if field in SOURCE_ACTION_FIELDS:
        if row is None:
            trigger = field == "behavior.trigger"
            return dict(control="Readout" if trigger else "Combobox", scope=scope, default="Unassigned",
                        reset=None if trigger else "Reset Action to Original",
                        editableWhen="Assignable independent visual in stopped Design" if not trigger else "Assigned navigation Action",
                        designEffect="Use the registered target for isolated Design activation.")
        default = {"behavior.action": row["action"], "behavior.target": row["target"], "behavior.trigger": "activate"}[field]
        trigger = field == "behavior.trigger"
        return dict(control="Readout" if trigger else "Combobox", scope=scope, default=default,
                    reset=None if trigger else "Reset Action to Original",
                    editableWhen="Bound Activate trigger" if trigger else "Unlocked Button in stopped Design",
                    designEffect="Resolve the effective navigation target, registered command or unassigned state. "
                                 "Reset restores this compiled occurrence.")
    control, default, effect = INTERACTION_FIELDS[field]
    contract = dict(control=control, scope=scope, default=default, designEffect=effect,
                    reset="Reset to Original at this owner and field", editableWhen="Writable owner in stopped Design")
    if field == "focus.order":
        contract.update(unit="index", limits=[0, "eligible peers minus one"], integer=True,
                        editableWhen="Visible, enabled and focusable row with a compatible Action.")
    if field == "runtime.condition":
        contract["options"] = ["Source", "Menu Settled"]
    if field.startswith("focus.") and field not in {"focus.eligible", "focus.order"}:
        contract["options"] = [default, "Eligible Main Menu element ID"]
    return contract


def colour_contract(state, source):
    baseline = "Inherit per-property from lower-priority active styles" if state != "normal" else source
    return dict(control="ReUI Base Color Picker", options=["HEX", "RGB"], unit="sRGB RGBA8", default=baseline,
                reset="Reset to Original at this instance, state and field", limits=[0,255], scope="instance",
                editableWhen="Selected, writable caption owner in Design; state variants belong to menu rows",
                designEffect="Paint the owner’s caption using the effective colour and alpha")


def button_contract(field, state, scope, catalogue, original):
    options = catalogue["options"].get(field, {
        "surface.fill": ["Transparent", "Solid", "Image"],
        "surface.strokePosition": ["Inside", "Center", "Outside"],
        "surface.borderStyle": ["Solid", "Dashed", "Dotted"],
        "surface.corner": ["Square", "Rounded"],
        "surface.border": ["Off", "On"],
    }.get(field, []))
    number = catalogue["numbers"].get(field, {})
    resource = field in catalogue["resources"]
    colour = field in catalogue["colours"] or field.endswith("Color") or field == "text.color"
    read = field == "state.pressScale"
    control = ("Readout" if read else "Combobox" if resource else "PropertyColour" if colour else
               "Switch" if field == "surface.border" else "Select" if options else "PropertyNumberField")
    default = original.get(field, number.get("original", catalogue["colours"].get(field)))
    if field == "state.pressScale":
        default = catalogue["pressedScale"]
    elif field in {"surface.fill", "surface.border"}:
        default = "Derived from Button Style unless set explicitly"
    if state != "normal":
        default = "Inherit the effective value from lower-priority states"
    if options and isinstance(default, int):
        default = options[default]
    reset = None if read else "Reset to Original or Reset to Shared when applicable"
    dependencies = {
        "button.art": "Optional image on a Button in stopped Design",
        "image.mask": "An image is assigned in the selected state. The mask must match its raster dimensions.",
        "button.arrange": "An image and caption share the content box",
        "button.gap": "An image and caption use a separated layout",
        "state.time": "A timed Transition is selected",
        "state.easing": "A timed Transition is selected",
        "state.pressScale": "Small Scale Change is selected",
        "surface.fill": "Flat or Filled; Image requires a Background Image",
        "surface.color": "A visible Button fill is resolved",
        "surface.backImage": "Flat or Filled",
        "surface.corner": "Flat or Filled",
        "surface.radius": "Rounded corners and sufficient layout dimensions",
        "surface.border": "Flat or Filled",
        "surface.borderColor": "A visible Button border is resolved",
        "surface.strokePosition": "A visible Button border is resolved",
        "surface.borderWidth": "A visible Button border is resolved",
        "surface.borderStyle": "A visible Button border is resolved",
        "image.tint": "An artwork image is resolved",
    }
    effect = ("Resolve the supplemental Button surface while preserving its caption and Action." if field == "button.treatment" else
              "Resolve a sparse property before drawing the current Button state." if state != "normal" else
              "Interpolate the evaluated Button paint while keeping focus, hit bounds and Actions fixed." if field.startswith("state.") else
              "Resolve the Button's surface or artwork through the shared Design painter.")
    return dict(control=control, scope=scope, default=default, reset=reset, options=[] if read else options,
                limits=[number["min"], number["max"]] if number else [0, 255] if colour else None,
                unit="ms" if field == "state.time" else "sRGB RGBA8" if colour else
                     "factor" if field in {"surface.opacity", "state.pressScale"} else "design pixels" if number and not options else None,
                integer=number.get("integer", False), immediate=control=="Switch", calculatedIn=[],
                editableWhen=dependencies.get(field, "Writable Button in stopped Design"), designEffect=effect)


def editor_evidence(checks, requirement, area):
    receipt = checks.get(area, {}) if requirement[2:] in EDITOR_AREAS[area][1] else {}
    proof = load(ROOT / receipt["evidence"]) if receipt else {}
    return dict(path=receipt.get("evidence"), candidate=receipt.get("candidate"), sha256=receipt.get("sha256"),
                current=bool(receipt)), proof.get("checks", [])


def shared_property_observations(*areas):
    observations = {}
    for receipt, checks in areas:
        if not receipt["current"]:
            continue
        for check in checks:
            key = tuple(check.get(name) for name in ("owner", "field", "state", "scope"))
            if check.get("id") != "property-observations" or not all(key):
                continue
            entry = observations.setdefault(key, dict(verified=[], options=[], listedOptions=[], receipts=[]))
            for facet in ("verified", "options", "listedOptions"):
                entry[facet] = sorted(set(entry[facet]) | set(check.get(facet, [])))
            if receipt not in entry["receipts"]:
                entry["receipts"].append(receipt)
    return observations


def geometry_contract(field, entry, specs, original, part):
    """The installed, unlinked source instance. Shared-definition obligations remain separate."""
    logo = part == "image/vc_logo"
    heading = part == "heading"
    placement = ["Explicit"] if logo else ["Automatic", "Explicit"]
    if entry and entry["slot"] > 0:
        placement.append("Automatic Y")
    base = dict(reset="Reset to Original at this instance and field", scope="instance")
    if field == "layout.placement":
        mode = "Explicit" if logo or (entry and (entry["x"], entry["y"]) != (0, 0)) else "Automatic"
        if entry and entry["slot"] and entry["x"] and not entry["y"]:
            mode = "Automatic Y"
        base.update(control="Select", options=placement, default=mode, unit=None,
                    editableWhen="Never (fixed source anchor)" if logo else "Writable instance in stopped Design")
        if logo:
            base.update(reset=None, scope="source")
    elif field == "layout.sizing":
        base.update(control="Select", options=["Content", "Fixed"], default="Fixed" if logo else "Content",
                    unit=None, editableWhen="Writable instance in stopped Design; first Fixed caption size requires a Design measurement")
    elif field == "input.hitBounds":
        base.update(control="Select", options=(["Source"] if entry else []) + ["Element Bounds", "Insets"],
                    unit=None, default="Source" if entry else "Element Bounds",
                    originalRule="Strict Y band from row anchor to anchor plus row spacing; horizontal position is ignored" if entry
                                 else "The assigned Action uses the visual owner's transformed rectangle",
                    editableWhen="Writable actionable owner in stopped Design. Rectangle modes need measurable positive bounds; Insets must leave a nonempty region.")
    elif field in HIT_FIELDS or field in PADDING_FIELDS:
        spec = specs[field]
        base.update(control="PropertyNumberField", unit="design px", default=spec["original"], limits=[spec["min"],spec["max"]],
                    calculatedIn=[])
        if field in PADDING_FIELDS:
            base.update(originalRule="Untouched row adds no space around its caption", editableWhen="Writable row inner content box",
                        designEffect="Content remeasures the padded row. Fixed keeps its outer size and places the caption inside the remaining box.")
        else:
            base.update(originalRule="Zero offset from the visual bounds on this edge",
                        editableWhen="Insets on a writable actionable row; opposing edge sums must leave positive width and height")
    else:
        size = field in ("layout.width", "layout.height")
        spec = specs[field]
        if size:
            condition = "Fixed"
            rule = "Captured logo destination extent" if logo else "Stock caption measured at original typography"
            calculated = ["Content"]
        else:
            condition = "Explicit or Automatic Y" if field == "layout.x" and "Automatic Y" in placement else "Explicit"
            rule = "Source title anchor" if heading else "Source placement point" if logo else "Source row declaration, evaluated with first/previous row and spacing"
            calculated = [mode for mode in placement if mode == "Automatic" or mode == "Automatic Y" and field == "layout.y"]
        base.update(control="PropertyNumberField / calculated readout", unit="design px", limits=[spec["min"], spec["max"]],
                    editableWhen=condition + " on a writable instance in stopped Design", calculatedIn=calculated, originalRule=rule)
        if "original" in spec:
            base["default"] = spec["original"]
    if field in original:
        base["recordedOriginal"] = original[field]
    return base


def image_appearance_contract(part, field, specs, original):
    spec = specs[field]
    base = dict(reset="Reset to Original at this instance and field", scope="instance",
                editableWhen="Writable source-owned instance in stopped Design",
                recordedOriginal=original.get(field, spec["original"]))
    if field == "surface.opacity":
        effect = {
            "backdrop": "Apply group opacity once to the composited backdrop image and framing polygons.",
            "backdrop/image": "Apply opacity to the background texture before each of the frames is painted.",
            "image/vc_logo": "Multiply the composited artwork once without changing the hit bounds.",
        }.get(part, "Apply opacity within the source polygon while preserving the other backdrop draws.")
        return dict(base, control="PropertyNumberField", unit="Percent (stored as a factor)", default=1,
                    limits=[spec["min"], spec["max"]], calculatedIn=[],
                    designEffect=effect)
    if field == "image.filter":
        return dict(base, control="Select", unit=None, options=["Nearest", "Linear"], default="Linear",
                    dependentFields=False, designEffect="Select the texture sampler for this draw only.")
    if field == "image.address":
        return dict(base, control="Select", unit=None, options=["Source (Clamp)", "Clamp", "Wrap"],
                    default="Source (Clamp)", optionConditions={"Wrap": "Effective repeatable image without a mask"},
                    designEffect="Sample texture edges per draw while preserving the crop and destination.")
    if field == "image.fit":
        return dict(base, control="Select", unit=None, options=["Fit", "Fill/Crop", "Stretch", "Center", "Tile"],
                    default="Stretch", optionConditions={"Tile": "Effective repeatable image without a mask"},
                    designEffect="Fit or repeat the sampled image within the existing destination bounds.")
    if field.startswith("image.crop"):
        return dict(base, control="PropertyNumberField", unit="source texels", default=spec["original"],
                    limits=[spec["min"], spec["max"]], calculatedIn=[],
                    validation="Whole texels. Origin plus size must fit within both source dimensions.",
                    designEffect="Sample this source rectangle before fitting to unchanged destination bounds.")
    horizontal = field == "image.alignX"
    return dict(base, control="Select", unit=None, options=["Left", "Center", "Right"] if horizontal else ["Top", "Middle", "Bottom"],
                default="Center" if horizontal else "Middle", dependentFields=False,
                editableWhen="Fit, Fill/Crop or Center on a writable source image instance",
                designEffect="Align fitted artwork within the clipped destination without moving the element.")


def image_resource_contract(field, owner, resources):
    image = field != "image.mask"
    stock = resources["images"][owner["image"]]
    return dict(control="Combobox", unit=None, calculatedIn=[], scope="instance",
                reset="Reset to Original at this instance and field",
                options=[*resources["images"], "Imported Image"] if image else ["No Mask", *resources["masks"]],
                default=owner["image"] if image else stock["embeddedMask"],
                editableWhen="Writable source-owned instance in stopped Design",
                validation=("A registered stock ID or stable imported Image ID with a compatible mask and crop" if image
                            else "Optional same-size mask from the connected texture dictionary"),
                designEffect=("Resolve the new raster at the same fixed destination" if image
                              else "Apply optional coverage once, preserving embedded alpha when cleared"))


def image_geometry_contract(field, spec, original, scope, part):
    base = dict(scope=scope, reset="Reset to Original at this owner and field", calculatedIn=[],
                recordedOriginal=original.get(field, spec["original"]),
                editableWhen="Writable source owner in stopped Design")
    if field == "transform.rotation":
        return dict(base, control="PropertyNumberField", unit="degrees clockwise", default=0,
                    limits=[spec["min"], spec["max"]],
                    designEffect=("Rotate the frame around the mean of its current corners." if "/frame/" in part
                                  else "Rotate the painted rectangle around its destination center."))
    if field == "layout.overflow":
        return dict(base, control="Select", options=["Visible", "Clip"], default="Clip",
                    designEffect="Clip natural-size Center artwork to the destination. Fill/Crop and Tile fill the destination.")
    if field == "layout.aspectLock":
        return dict(base, control="Switch", immediate=True, options=["Off", "On"], default="Off",
                    editableWhen="Fixed, positive dimensions on the writable logo or cursor owner",
                    designEffect="Resize both axes together. Persist the sizing constraint in the editor journal.")
    if field in {"editor.visible", "runtime.visible"}:
        return dict(base, control="Switch", immediate=True, options=["On", "Off"], default="On",
                    designEffect=("Suppress Design paint and canvas selection. Persist in the editor journal."
                                  if scope == "editor" else "Suppress the selected part's paint without changing its lifecycle."))
    if field.startswith(("layout.min", "layout.max")):
        return dict(base, control="PropertyNumberField", unit="design pixels", default="Unset",
                    limits=[spec["min"], spec["max"]], editableWhen="Fixed sizing on the logo or writable cursor dimensions",
                    designEffect="Constrain future size edits and canvas resizing on this axis.",
                    validation="Minimum cannot exceed maximum. Validate both dimensions when aspect lock changes them together.")
    if field.startswith("uv."):
        return dict(base, control="PropertyNumberField", unit="normalized texture coordinate", default=spec["original"],
                    limits={"Clamp": [0, 1], "Wrap": [spec["min"], spec["max"]]},
                    editableWhen="A compatible image is assigned. Only repeatable unmasked images support Wrap.",
                    designEffect="Remap this corner of the cropped source through the rectangle's two triangles.")
    if field in ("layout.anchorX", "layout.anchorY"):
        return dict(base, control="ToggleGroup", immediate=True, default="Source projection",
                    options=["Left", "Center", "Right"] if field.endswith("X") else ["Top", "Middle", "Bottom"],
                    designEffect="Place the same parent-local location in the selected viewport band.")
    axis = "horizontally" if field == "transform.flipX" else "vertically"
    return dict(base, control="Switch", immediate=True, options=["Off", "On"], default="Off",
                designEffect=f"Reflect the owner {axis} about the same center used by Rotation.")


def property_journey(contract, observation):
    required = {"control", "effective-value", *contract.get("requiredFacets", [])}
    if contract["control"] == "Select":
        if contract["reset"]:
            required.update(("setter", "single-commit", "design", "scoped-reset", "undo-redo", "reopen", "sibling-preserved", "cancel"))
            if contract.get("dependentFields", True):
                required.add("dependent-fields")
    elif contract["control"] in ("Switch", "ToggleGroup") and contract.get("immediate"):
        required.update(("setter", "design", "single-commit", "scoped-reset", "sibling-preserved", "undo-redo", "reopen"))
    else:
        required.update(("setter", "design", "invalid-recovery", "preview", "cancel", "single-commit", "scoped-reset",
                         "sibling-preserved", "undo-redo", "reopen"))
        if contract["calculatedIn"]:
            required.add("derived")
    verified = set(observation.get("verified", []))
    choices = set(contract.get("options", []))
    exercised = set(observation.get("options", []))
    listed = set(observation.get("listedOptions", []))
    missing = required - verified
    # A single guarded choice has no alternate mode to switch into.
    unexercised = choices - exercised if len(choices) > 1 else set()
    complete = not (missing or unexercised or choices - listed)
    return dict(outcome="Passed" if complete else "Partial" if verified else "Pending",
                verified=sorted(verified), pending=sorted(missing),
                optionsExercised=sorted(exercised), optionsListed=sorted(listed),
                optionsPending=sorted(unexercised), listingPending=sorted(choices-listed))


HEADING_TYPOGRAPHY_OPTIONS = {
    "text.align": ("Left", "Center", "Right"),
    "text.wrapRule": ("No Wrap", "Wrap", "Ellipsis"),
}
HEADING_TYPOGRAPHY_NUMBERS = {
    "text.wrapLeftPath", "text.wrapCenter", "text.wrapRightPath", "text.charSpace", "text.lineHeight", "text.lineSpace",
    "text.slant", "text.slantRefX", "text.slantRefY", "text.shadowOffset", "text.outlineWidth",
}
HEADING_TYPOGRAPHY_SWITCHES = {"text.proportional", "text.background", "text.backgroundOnly"}
CAPTION_WRAP_EDGES = {"text.wrapLeftPath", "text.wrapCenter", "text.wrapRightPath"}
SHARED_CAPTION_LAYOUT = HEADING_TYPOGRAPHY_OPTIONS.keys() | CAPTION_WRAP_EDGES | {"text.proportional"}
HEADING_FONT_VARIANTS = {"text.style", "text.weight"}
HEADING_TYPOGRAPHY_COLOURS = {"text.backgroundColor", "text.shadowColor", "text.outlineColor"}
CAPTION_EFFECT_FIELDS = HEADING_TYPOGRAPHY_COLOURS | {"text.background", "text.backgroundOnly", "text.shadowOffset", "text.outlineWidth"}
HEADING_PASS_FIELDS = {"header.passX", "header.passY", "header.passColor"}


def stock_caption_contract(owner, field):
    source_key = authoring.CAPTION_KEYS[owner]
    mode = {"text.key": "gxt", "text.fallback": "gxt", "text.literal": "literal",
            "text.formatted": "formatted"}.get(field)
    guard = f"Writable caption in {mode} mode" if mode else "Writable caption with no unfinished wording draft"
    contract = dict(scope="instance", language="Active connected game dictionary",
                    control="Select" if mode is None else "Game Text Combobox" if field == "text.key" else "Textarea",
                    default={"text.mode": "gxt", "text.key": source_key}.get(field, ""), sourceKey=source_key,
                    editableWhen=guard, reset="Restore this owner's original field for the active caption context.",
                    designEffect="Resolve the active caption and use it for measurement and drawing.")
    if mode is None:
        contract["options"] = list(authoring.CAPTION_FORMAT["modes"])
    elif field == "text.key":
        contract["domain"] = "An available installed or authored key of 1–7 ASCII letters, digits or underscores."
    else:
        contract["maxUtf8Bytes"] = authoring.CAPTION_FORMAT["maxBytes"]
        contract["draft"] = "Preview valid text, commit with Ctrl+Enter or valid blur, and discard with Escape."
        if field == "text.formatted":
            contract["formatTokens"] = sorted(authoring.CAPTION_TOKENS)
    return contract


def caption_effect_contract(field, state, scope, numbers, original, heading):
    shared = scope == "shared-definition"
    is_pass = field in HEADING_PASS_FIELDS
    colour = field in HEADING_TYPOGRAPHY_COLOURS or field == "header.passColor"
    switch = field in {"text.background", "text.backgroundOnly"}
    number = numbers.get(field, {})
    default = original.get(field, number.get("original"))
    if colour:
        default = original.get(field, heading["shadowColour"] if is_pass else heading["captionColours"][field])
    if state != "normal":
        default = "Inherit the effective colour from lower-priority active states."
    elif shared:
        default = "Use the captured definition baseline or the applicable sparse field default."
    elif switch:
        default = bool(default)
    context = ("A writable Heading treatment or a definition used by a Heading" if shared and is_pass else
               "A writable caption Shared Design" if shared else "A writable Heading" if is_pass else
               "A writable caption using Literal Text, Formatted Text or an assigned Game Text Resource")
    guard = {"text.backgroundOnly": "Text Background is on", "text.backgroundColor": "Text Background is on",
             "text.shadowColor": "Drop Shadow Offset is positive", "text.outlineColor": "Outline Width is positive"}.get(field)
    facets = ["inactive-guard"] if guard else ["independent-pass"] if is_pass else ["dependent-fields"]
    effect = {"text.background": "Paint the measured background while enabled.",
              "text.backgroundOnly": "Choose between the glyph-run background and its available span.",
              "text.backgroundColor": "Colour the background independently of the glyph fill.",
              "text.shadowOffset": "Offset the glyph shadow independently of the Heading second pass.",
              "text.shadowColor": "Colour the enabled glyph shadow before fade.",
              "text.outlineWidth": "Change glyph outline thickness while preserving the fill.",
              "text.outlineColor": "Colour the enabled outline independently of the fill."}
    return dict(control="PropertyColour" if colour else "Switch" if switch else "PropertyNumberField", requiredFacets=facets,
                scope=scope, calculatedIn=[], default=default, immediate=switch, options=["HEX", "RGB"] if colour else [],
                limits=[0, 255] if colour else None if switch else [number["min"], number["max"]],
                integer=field == "text.shadowOffset", step={"text.shadowOffset": 1, "text.outlineWidth": 0.25}.get(field),
                unit="sRGB RGBA8" if colour else None if switch else "design pixels",
                editableWhen=context + (" when " + guard if guard else "") + ".",
                reset="Reset this state and field to its captured definition baseline." if shared else
                      "Reset this state and field to Shared, Original or Creation Defaults as applicable.",
                designEffect=effect.get(field, "Change only the Heading second shadow pass, preserving the foreground and CFont shadow."))


def caption_typography_contract(field, specs, original, original_colours, label, scope="instance"):
    shared = scope == "shared-definition"
    contract = dict(scope=scope, calculatedIn=[],
                    reset="Reset to the captured definition baseline." if shared else "Reset to Original at this instance and field",
                    editableWhen="Normal sample of a writable caption Shared Design" if shared else
                                 f"{label} uses Literal Text, Formatted Text or an assigned resource key in stopped Design")
    if field in HEADING_FONT_VARIANTS:
        label = "style" if field == "text.style" else "weight"
        return dict(**contract, control="Select", dependentFields=False, unit="exact face",
                    default=f"The recorded face's {label}", designEffect="Select an available exact face through text.face.",
                    availability="Options depend on the licensed faces for the selected family.")
    if field in HEADING_TYPOGRAPHY_COLOURS:
        return dict(**contract, control="PropertyColour", options=["HEX", "RGB"], unit="sRGB RGBA8", limits=[0, 255],
                    default=original.get(field, original_colours[field]), designEffect="Paint the enabled caption effect.")
    spec = specs[field]
    default = original.get(field, spec["original"])
    if field == "text.lineHeight":
        return dict(**contract, control="PropertyNumberField", default=default, limits=[spec["min"], spec["max"]],
                    unit="design pixels", designEffect="Set the baseline advance before Line Spacing. Zero follows the default line height.")
    if field in HEADING_TYPOGRAPHY_OPTIONS:
        options = HEADING_TYPOGRAPHY_OPTIONS[field]
        return dict(**contract, control="Select", options=options, default=options[default],
                    designEffect="Update glyph layout and the corresponding measured foreground bounds.")
    if field in HEADING_TYPOGRAPHY_SWITCHES:
        return dict(**contract, control="Switch", immediate=True, default=bool(default),
                    designEffect="Switch between proportional and fixed character advances in measured Design layout."
                    if field == "text.proportional" else "Set the background paint and its extent.")
    contract["editableWhen"] += {
        "text.wrapLeftPath": " with Left alignment and Wrapping set to Wrap or Ellipsis.",
        "text.wrapCenter": " with Center alignment and Wrapping set to Wrap or Ellipsis.",
        "text.wrapRightPath": " with Right alignment and Wrapping set to Wrap or Ellipsis.",
        "text.slantRefX": " with nonzero Slant.",
        "text.slantRefY": " with nonzero Slant.",
    }.get(field, ".")
    return dict(**contract, control="PropertyNumberField", default=default, limits=[spec["min"], spec["max"]],
                unit="slope" if field == "text.slant" else "scale factor" if field == "text.scaleY" else "design pixels",
                designEffect="Update the enabled glyph effect." if field in {"text.shadowOffset", "text.outlineWidth"}
                else "Update glyph layout and the corresponding measured foreground bounds.")


def cursor_contract(field, spec, original):
    contract = dict(scope="instance", default=original, calculatedIn=[],
                    reset="Reset to Original at this instance and field",
                    editableWhen="Selected, writable Cursor owner or part in stopped Design",
                    designEffect="Paint the cursor without changing the host pointer or row input.")
    if field == "runtime.condition":
        contract.update(control="Select", options=["Source Input", "Menu Settled"], unit=None, dependentFields=False)
    elif field == "runtime.visible":
        contract.update(control="Switch", unit=None)
    elif field == "image.filter":
        contract.update(control="Select", options=["Nearest", "Linear"], unit=None, dependentFields=False)
    elif spec:
        unit = "Fraction" if field == "surface.opacity" else "Menu Y units" if field.endswith(("Y", "height")) else "Menu X units"
        contract.update(control="PropertyNumberField", unit=unit, limits=[spec["min"], spec["max"]])
        if field in {"sp.cursor.width", "sp.cursor.height", "sp.cursor.hotX", "sp.cursor.hotY"}:
            contract.update(validation="The hotspot must fit within the matching positive extent, including after Reset.")
    else:
        contract.update(control="ReUI Base Color Picker", unit="RGBA8 sRGB", limits=[0, 255])
    return contract


def frame_contract(field, spec, original):
    choices = {
        "surface.fill": ["Transparent", "Solid", "Image"],
        "surface.border": ["Off", "On"],
        "surface.strokePosition": ["Inside", "Center", "Outside"],
        "surface.borderStyle": ["Solid", "Dashed", "Dotted"],
        "image.address": ["Clamp", "Wrap"],
        "image.filter": ["Nearest", "Linear"],
        "surface.backImage": ["No Image", "Background", "Vice City Logo", "Mouse"],
    }
    colour = field.startswith("color.") or field in {"surface.color", "surface.borderColor"}
    uv = field.startswith("uv.")
    geometry = field.startswith("polygon.")
    condition = ("Image Fill is active. Clamp uses 0–1. Wrap needs a repeatable image."
                 if uv or field in {"image.address", "image.filter"} else
                 "Border Visible is on." if field in {"surface.borderWidth", "surface.borderColor",
                                                         "surface.borderStyle", "surface.strokePosition"} else
                 "Fill Style is Solid or Image." if field.startswith("color.") or field == "surface.color" else
                 "Selected, writable frame in stopped Design.")
    effect = ("Change the named source vertex while preserving transient position changes."
              if geometry else "Move one texture coordinate of the named source vertex." if uv else
              "Change the selected frame’s paint and preserve sibling draws.")
    return dict(control="Select" if field in choices else "PropertyColour" if colour else "NumberField",
                options=choices.get(field, []), default=original, scope="instance",
                unit="normalized texture coordinate" if uv else "design pixels" if geometry or field == "surface.borderWidth"
                else "RGBA8 sRGB" if colour else "percentage" if field == "surface.opacity" else None,
                limits=[spec["min"], spec["max"]] if spec else [0, 255] if colour else None,
                reset="Reset to Original at this instance and field", calculatedIn=[],
                editableWhen=condition, designEffect=effect)


def rectangle_surface_contract(field, spec, baseline):
    contract = frame_contract(field, spec, baseline)
    contract.update(editableWhen=contract["editableWhen"].replace("writable frame", "writable image"),
                    designEffect="Render this image's fill and border with the foreground on the same draw.")
    if field == "surface.corner":
        contract.update(control="Select", options=["Square", "Rounded"], default="Square",
                        designEffect="Select the rectangular contour used by the image and its stroke.")
    elif field == "surface.radius":
        contract.update(control="PropertyNumberField", unit="design px",
                        editableWhen="Corner Shape is Rounded.",
                        validation="At most half the shorter side. Revalidate when dimensions change.",
                        designEffect="Round the painted corners without moving the layout box.")
    elif field == "surface.border":
        contract.update(control="Switch", immediate=True)
    elif field == "surface.backImage":
        contract.update(control="Combobox",
                        validation="Image Fill must retain a compatible background with Tile and Wrap.")
    return contract


def highlight_contract(field, spec, original, catalogue, styles):
    contract = frame_contract(field, spec, original)
    contract.update(
        editableWhen=contract["editableWhen"].replace("writable frame", "writable Highlight"),
        designEffect="Paint the authored highlight without changing row input or Actions.",
    )
    choices = {
        "motion.style": [style["label"] for style in styles],
        "sp.highlight.geometry": [basis["label"] for basis in catalogue["geometry"]],
        "sp.highlight.fade": ["Settled Menu", "Follow Menu Fade"],
    }
    if field in choices:
        contract.update(control="Select", options=choices[field], default=choices[field][original])
    if field in catalogue["motionNumbers"]:
        contract.update(unit=spec["unit"], designEffect="Evaluate the private focus transition in the selected pose.")
    if field.endswith(("deltaX", "deltaY")):
        contract.update(unit="design px", editableWhen="Geometry Basis is Authored Offsets.",
                        designEffect="Offset one visual corner axis from the evaluated source polygon.")
    if field.startswith("sp.highlight.inset"):
        contract.update(unit="design px", designEffect="Inset one edge of the painted highlight while retaining source bounds.")
    if field in (*catalogue["colours"], *catalogue["shadowColours"]):
        contract.update(control="PropertyColour", unit="RGBA8 sRGB", limits=[0, 255])
    if field in ("highlight.shadow", "surface.border"):
        contract.update(control="Switch")
    if field.startswith("surface.shadow"):
        contract.update(editableWhen="Shadow Visible is on.",
                        designEffect="Paint the owned shadow behind the evaluated highlight.")
        if spec:
            contract.update(unit="design px")
    return contract


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def observed_record(path):
    """An unavailable observation cannot supply current or historical detail."""
    try:
        record = load(path)
    except (OSError, ValueError):
        return {}
    return record if isinstance(record, dict) else {}


def requirement_index():
    spec = ROOT / "Prompt.md"
    lines = spec.read_text(encoding="utf-8-sig").splitlines()
    coverage = load(ROOT / "docs/coverage.json")
    specification = hashlib.sha256(spec.read_bytes()).hexdigest()
    discovered = discover(lines)
    field_ids = {key for key in discovered if key.startswith("A/field/")}
    if field_ids != {key for key in coverage["requirements"] if key.startswith("A/field/")}:
        raise ValueError("Reconcile the changed catalogue field IDs before expanding screen properties")
    fields = {}
    for key in sorted(field_ids):
        item = discovered[key]
        prior = coverage["requirements"][key]
        if prior["name"] != item["name"] or prior["source"] != item["source"]:
            raise ValueError(f"Reconcile the definition of {key} before carrying forward historical evidence")
        field = key.removeprefix("A/field/")
        line = item["source"][0]
        cells = [cell.strip() for cell in lines[line-1].strip("|").split("|")]
        fields[field] = dict(requirement=key, line=line, domain=cells[1], observation=cells[-1])

    return lines, coverage, specification, discovered, fields


def stock_inspector_bindings(owner_ids, entries, appearance_states, fields, accepted, latest):
    area = "main-menu-stock-controls"
    current_receipt = accepted.get(area)
    receipt = current_receipt or latest.get(area)
    observed_screen = {}
    proof = None
    if receipt and retained(ROOT, area, receipt):
        proof = dict(path=receipt["evidence"], candidate=receipt["candidate"], sha256=receipt["sha256"],
                     current=current_receipt is not None)
        survey = load(ROOT / receipt["evidence"])
        observed_screen = next((screen for screen in survey.get("screens", []) if screen["id"] == MAIN_MENU), {})
    readings = {(row["id"], panel, reading["id"]): reading for row in observed_screen.get("rows", [])
                for panel, inspector in row.get("inspector", {}).items() for reading in inspector["fields"]}
    lifecycles = shared_property_observations(
        editor_evidence(accepted, "A/field/game.language", "game-language"),
        editor_evidence(accepted, "A/case/PROP-UX-05", "main-menu-state-typography"),
        editor_evidence(accepted, "A/case/PROP-UX-07", "visual-actions"))

    def saw_choice(owner, field, label, value):
        reading = readings.get((owner, "properties", field), {})
        controls = reading.get("controls", [])
        return (reading.get("label") == label
                and any(c["role"] == "combobox" and c["name"] == label and not c["ariaHidden"] and not c["disabled"]
                        for c in controls)
                and any(c.get("nativeFormProxy") and c.get("value") == value for c in controls))

    def binding(owner, field, scope, access, contract, consumer, observed_owners, pending, *, related=(), proof_steps=()):
        result = binding_record({"id": owner, "source": consumer}, field, scope, dict(contract, scope=scope), fields,
                                access=access, implementation="Implemented")
        lifecycle = lifecycles.get((owner, field, "normal", scope), {})
        verified = set(lifecycle.get("verified", []))
        receipts = list(lifecycle.get("receipts", []))
        if observed_owners and current_receipt:
            verified.update(("control", "effective-value"))
            receipts.append(proof)
        options = contract.get("options", [])
        remaining = sorted({"control", "effective-value", *proof_steps} - verified)
        if remaining or not proof_steps:
            remaining.extend(pending)
        options_pending = [option for option in options if option not in lifecycle.get("options", [])]
        listings_pending = [option for option in options if option not in lifecycle.get("listedOptions", [])]
        complete = not (remaining or options_pending or listings_pending)
        outcome = "Passed" if complete else "Partial" if verified else "Pending"
        result.update(identityReadout=False, readoutProven=access == "read" and bool(verified),
                      registeredNumericConsumer=False, preInventoryConsumer=True, nameConsumer=False, lockConsumer=False,
                      observedEdit=None, validatedDevelopmentEvidence=bool(verified), editorVerification=outcome,
                      editorJourney=dict(outcome=outcome, verified=sorted(verified), pending=remaining,
                                         optionsPending=options_pending, listingPending=listings_pending, receipts=receipts,
                                         testCases=["editor/" + name for name in (area, *related)]))
        if field != authoring.LANGUAGE:
            result.update(runtimeIntegration="Not Applicable", runtimeVerification="Not Applicable")
        if observed_owners:
            result["stockObservation"] = dict(receipt=proof, owners=observed_owners, value=contract["default"])
        return result

    language = authoring.LANGUAGE
    default_language = authoring.DEFAULT_LANGUAGE
    language_contract = dict(control="Select", section="Game", label="Language", default=default_language,
                             draft="Picker focus is local until a dictionary is chosen.",
                             transaction="language", savedRepresentation="project.game['game.language']",
                             presentedOn=owner_ids, editableWhen="The connected project is writable.",
                             validation="Choose a validated dictionary from the connected installation's TEXT folder.",
                             reset="Reset Language to English removes the project override.",
                             designEffect="Resolve the active dictionary across the connected project.")
    yield binding(authoring.GAME, language, "project", "edit", language_contract,
                  "GameLanguageProperty → language command → connected project dictionary",
                  [owner for owner in owner_ids if saw_choice(owner, language, "Language", default_language)],
                  ("Validate installed choices, project transaction, localized Design, reset, history and reconnect.",),
                  related=("game-language",), proof_steps=("validation", "cancel", "setter", "design", "single-commit",
                                                           "scoped-reset", "undo-redo", "reopen", "sibling-preserved"))

    kind = "behavior.kind"
    for owner in (*entries, authoring.HEADING, authoring.LOGO):
        stock_kind = "Navigation" if owner in entries else "Unassigned"
        reading = readings.get((owner, "actions", kind), {})
        observed = reading.get("label") == "Binding Kind" and reading.get("readout") == stock_kind and reading.get("controls") == []
        yield binding(owner, kind, "instance", "read",
                      dict(control="Read-only", section="Actions / Binding", label="Binding Kind", default=stock_kind,
                           transaction=None, reset=None, savedRepresentation=None,
                           draft="Reflect the pending Change Menu assignment until its target is chosen.",
                           valueSource="Derived from the effective Action or the pending Change Menu selection."),
                      "Action assignment → Binding Kind readout", [owner] if observed else [],
                      ("Compare the readout through applicable Action changes, cancel, Reset and reconnect.",),
                      related=("visual-actions",), proof_steps=("read-only", "pending", "validation", "cancel",
                                                               "scoped-reset", "undo-redo", "reopen", "single-commit",
                                                               "sibling-preserved"))

    state_picker = "inspection.appearanceState"
    for owner in entries:
        yield binding(owner, state_picker, "instance", "editor",
                      dict(control="Select", section="Appearance States", label="State", default="normal",
                           options=["Normal", *(state["label"] for state in appearance_states)], transaction=None,
                           reset=None, savedRepresentation=None, setter="setAppearanceState", draft="Local Inspector state.",
                           designEffect="Select the fields shown by the Inspector while keeping the current Design sample."),
                      "Stock Button → Properties appearance-state view",
                      [owner] if saw_choice(owner, state_picker, "State", "normal") else [],
                      ("Exercise the state choices and compare the journal and the independent Design preview.",),
                      related=("main-menu-state-typography",), proof_steps=("no-journal-write", "design-isolation"))


def main_menu_details(index, menu, accepted_editor=None):
    lines, coverage, specification, _, source_fields = index
    fields = {field: record.copy() for field, record in source_fields.items()}

    def prefix(name):
        return {key for key in fields if key.startswith(name+".")}

    # Additional named controls in the inspector blueprint have no dotted field
    # record. Their keys below identify the required meaning for this audit.
    def named(key, reference, observation):
        (line,) = [number for number, text in enumerate(lines, 1) if text.startswith(reference)]
        fields[key] = dict(line=line, domain="Inspector blueprint", observation=observation)
        return key

    transforms = {named(key, "| Position | Group eligible horizontal anchor", effect) for key, effect in {
        "transform.rotation":"Rotate around the same pivot in both hosts.",
        "transform.flipX":"Reflect horizontally, including the transformed child bounds.",
        "transform.flipY":"Reflect vertically, including the transformed child bounds."}.items()}
    blend = named("surface.blend", "| Appearance | Put Opacity and Corner Radius", "Compare source compositing at a translucent overlap.")
    stroke_position = named("surface.strokePosition", "| Stroke | Present the stroke colour", "Change the painted stroke extent while retaining the chosen input policy.")
    source_size = named("source.rasterSize", "| **2. Image** (including logo/icon/sprite)", "Report the selected decoded sprite's actual width and height.")
    resolved_caption = named("source.resolvedCaption", "**Reading shared sections.**", "Show the active-language caption supplied to measurement and drawing.")
    source_bounds = named("source.bounds", "| **20. Selection Highlight** | Selected focus owner", "Report host-evaluated bounds at the selected viewport and pose.")
    frame_phase = named("source.framePhase", "| **4. Polygon / Framing Polygon** | Owner/part identification", "Report the evaluated frame transition sample without storing it.")
    pointer_position = named("source.pointerPosition", "| **21. Game Cursor** | Input pointer", "Track the active host pointer without writing a transaction.")
    pointer_owner = named("source.inputOwner", "| **21. Game Cursor** | Input pointer", "Identify the source frontend pointer owner.")
    named("behavior.kind", "| `PROP-UX-07` — Actions and scope", "Show the effective binding classification in Actions.")
    fields["behavior.kind"]["requirement"] = "A/case/PROP-UX-07"
    named("inspection.appearanceState", "| **5. Button / Menu Text**", "Choose the state shown by the instance inspector.")
    highlight_insets = {named(f"sp.highlight.inset{edge}", "| **20. Selection Highlight** | Selected focus owner",
                              "Change the named visual inset without moving the input range.")
                        for edge in ("Left", "Top", "Right", "Bottom")}
    highlight_fade = named("sp.highlight.fade", "| **20. Highlight**", "Apply the settled-menu guard or the isolated menu fade to the focus paint.")
    highlight_shadow_fields = {named(field, "| **20. Selection Highlight** | Selected focus owner", "Paint the authored highlight shadow on its selected owner.")
                               for field in ("highlight.shadow", "surface.shadowOffsetX", "surface.shadowOffsetY", "surface.shadowColor")}
    placement_readouts = {named(field, "Visibility lists Editor Visible, Editor Locked", effect) for field, effect in {
        "source.placementRule":"Show the captured row placement rule.",
        "source.declaredLocation":"Show the compiled entry coordinates before evaluation.",
        "source.evaluatedLocation":"Show the evaluated original row coordinates.",
        "source.hitPolicy":"Report the original row-band input policy.",
        "source.placement":"Show the original destination anchor of the selected part.",
    }.items()}
    entries = {row["id"]: row for row in menu["entries"]}
    face_ids = load(CATALOGUE / "font-roles.json")
    # DrawStandardMenus requests Heading for the title and each ordinary option.
    numbered_save_slots = {f"SAVESLOT_{slot}" for slot in range(1, 9)}
    font_roles = {MAIN_MENU+"/heading":"Heading", **{
        owner:"Standard" if row["action"]=="MENUACTION_LABEL" or row["saveSlot"] in numbered_save_slots else "Heading"
        for owner,row in entries.items()}}
    parts = load(CATALOGUE / "main-menu-parts.json")
    owners = [dict(path="", name=menu["name"], type="Screen", source=menu["titleKey"])]
    owners += parts
    entry_names = load(CATALOGUE / "menu-entry-names.json")
    owners += [dict(path=row["id"][len(MAIN_MENU)+1:], parent="", name=entry_names[row["captionKey"]],
                    type="Button", source=row["captionKey"], target=row["target"]) for row in menu["entries"]]
    assert [row["slot"] for row in menu["entries"]] == [0, 1, 2]

    provenance = set("core.id core.type core.source core.descriptor core.role core.screen".split())
    editor = {"editor.visible", "editor.lock", "layout.aspectLock"}
    identity = provenance | set("core.parent core.order core.name core.shared editor.visible editor.lock runtime.visible runtime.condition".split())
    layout = {f for f in prefix("layout") if not f.startswith(("layout.margin", "layout.padding"))}
    placement = layout | transforms
    padding = {f for f in fields if f.startswith("layout.padding")}
    image = prefix("image") | prefix("uv") | {source_size}
    # These three inspector controls name the Highlight's own shadow pass.
    # The Button caption, game cursor and other source passes use their own fields.
    surface = (prefix("surface") - highlight_shadow_fields) | {blend, stroke_position}
    stroke = {f for f in surface if f.startswith("surface.border")} | {stroke_position}
    polygon = prefix("polygon") | prefix("uv") | prefix("color") | (surface - {"surface.corner","surface.radius"})
    text = prefix("text") | {resolved_caption}
    behavior = SOURCE_ACTION_FIELDS
    button = placement | padding | prefix("focus") - {"focus.initial"} | prefix("input") | behavior
    button |= text | surface | prefix("button") | prefix("state") | {"runtime.enabled"}
    artwork_layout = {"image.fit", "image.alignX", "image.alignY", "image.cropX", "image.cropY", "image.cropWidth", "image.cropHeight"}
    artwork_uvs = prefix("uv")
    artwork_sampling = artwork_layout | artwork_uvs | {"image.filter", "image.address"}
    image_art = image - {"image.source"}
    states = ("selected","hovered","focused","pressed","disabled")
    state_style = set("text.face text.size text.color text.backgroundColor text.shadowColor text.outlineColor button.art surface.fill surface.color surface.backImage surface.opacity surface.borderColor image.tint image.source".split())
    state_style.update({*HEADING_FONT_VARIANTS, "image.mask", source_size})
    readonly = provenance | set("text.font polygon.order state.pressScale sp.highlight.binding sp.highlight.phase sp.backdrop.phase sp.cursor.visible".split())
    readonly |= {source_size,resolved_caption,source_bounds,pointer_position,pointer_owner,frame_phase} | placement_readouts
    bindings = []
    used = set()
    observation_path = ROOT / "out/test-runs/embedded-engine/observations.json"
    observations = observed_record(observation_path)
    embedded_check_ids = {check["id"] for check in observations.get("checks", [])}
    latest = latest_editor_checks(include_feedback=True) if accepted_editor is None else {}
    accepted, evidence_error = accepted_editor or {}, None
    if latest and current(True):
        try:
            accepted = accepted_editor_checks(latest, None, specification, editor_dependencies())
        except (OSError, ValueError, subprocess.SubprocessError) as error:
            evidence_error = str(error)
    artwork_composition = {"button.arrange", "button.gap", "image.tint"}
    composition_area, composition_checks = editor_evidence(accepted, "A/field/button.arrange", "button-artwork-composition")
    artwork_mask_area, artwork_mask_checks = editor_evidence(accepted, "A/field/image.mask", "button-artwork-mask")
    artwork_layout_area, artwork_layout_checks = editor_evidence(accepted, "A/field/image.fit", "button-artwork-layout")
    artwork_uv_area, artwork_uv_checks = editor_evidence(accepted, "A/field/uv.topLeftU", "button-artwork-uv")
    artwork_sampling_area, artwork_sampling_checks = editor_evidence(accepted, "A/field/image.filter", "button-artwork-sampling")
    artwork_size_area, artwork_size_checks = editor_evidence(accepted, "A/field/button.art", "button-artwork-size")
    source_area, source_checks = editor_evidence(accepted, "A/case/PROP-UX-01", "main-menu-source")
    screen_area, screen_checks = editor_evidence(accepted, "A/section/start-menu", "main-menu-screen-journey")
    name_area, name_checks = editor_evidence(accepted, "A/field/core.name", "main-menu-editor-names")
    lock_area, lock_checks = editor_evidence(accepted, "A/field/editor.lock", "main-menu-editor-locks")
    visibility_area, visibility_checks = editor_evidence(accepted, "A/field/editor.visible", "main-menu-editor-visibility")
    linked_heading_checks = shared_property_observations(editor_evidence(accepted, "A/field/core.shared", "shared-definition-uses"))
    inherited_area, inherited_checks = editor_evidence(accepted, "A/field/editor.lock", "main-menu-inherited-locks")
    inherited_locks = {c["owner"]: c for c in inherited_checks if c.get("id") == "inherited-lock"
                       and c.get("field") == "editor.lock" and c.get("scope") == "editor"}
    metadata_checks = {}
    for checks, field, event, receipt in ((name_checks, "core.name", "owner-name-recovery", name_area),
                                         (lock_checks, "editor.lock", "owner-lock-recovery", lock_area),
                                         (visibility_checks, "editor.visible", "owner-visibility-recovery", visibility_area)):
        for check in checks:
            if check.get("id") == event and check.get("scope") == "editor" and check.get("field") == field:
                metadata_checks[check["owner"], field] = dict(check, receipt=receipt)
    inspector_observations = shared_property_observations(
        editor_evidence(accepted, "A/field/layout.overflow", "caption-overflow"),
        editor_evidence(accepted, "A/field/layout.paddingLeft", "shared-caption-padding"),
        editor_evidence(accepted, "A/field/surface.radius", "inspector-appearance-measures"),
        editor_evidence(accepted, "A/field/surface.border", "inspector-stroke"),
        editor_evidence(accepted, "A/field/surface.color", "inspector-selection-colours"),
        editor_evidence(accepted, "A/field/core.parent", "main-menu-owned-parts"))
    placement_area, placement_checks = editor_evidence(accepted, "A/field/layout.placement", "main-menu-placement")
    layout_area, layout_checks = editor_evidence(accepted, "A/field/menu.lineHeight", "main-menu-layout")
    sizing_area, sizing_checks = editor_evidence(accepted, "A/field/layout.sizing", "main-menu-sizing")
    backdrop_transform_area, backdrop_transform_checks = editor_evidence(accepted, "A/field/layout.x", "backdrop-transforms")
    backdrop_transform_observations = {check["field"]: check for check in backdrop_transform_checks if check.get("id") == "backdrop-transform"}
    transform_area, transform_checks = editor_evidence(accepted, "A/field/layout.placement", "caption-transforms")
    transform_observations = {(check["owner"], check["field"], check["scope"]): check for check in transform_checks
                              if check.get("id") == "caption-transform" and isinstance(check.get("owner"), str)}
    backdrop_overflow_area, backdrop_overflow_checks = editor_evidence(accepted, "A/field/layout.overflow", "backdrop-overflow")
    backdrop_overflow_observation = next((check for check in backdrop_overflow_checks if check.get("id") == "property-observations"
                                         and check.get("owner") == MAIN_MENU + "/backdrop" and check.get("field") == "layout.overflow"), {})
    backdrop_padding_area, backdrop_padding_checks = editor_evidence(accepted, "A/field/layout.paddingLeft", "backdrop-padding")
    backdrop_padding_observations = {check["field"]: check for check in backdrop_padding_checks if check.get("id") == "property-observations"}
    backdrop_size_area, backdrop_size_checks = editor_evidence(accepted, "A/field/layout.sizing", "backdrop-size")
    backdrop_size_observations = {check["field"]: check for check in backdrop_size_checks if check.get("id") == "property-observations"}
    linked_modes = shared_property_observations(editor_evidence(accepted, "A/field/text.mode", "linked-caption-modes"))
    _, shared_content_checks = editor_evidence(accepted,"A/field/text.literal","shared-caption-content")
    shared_content_observations = {(c["owner"],c["field"]):c for c in shared_content_checks
                                   if c.get("id") == "property-observations" and c.get("scope") == "shared-definition"}
    _, caption_size_checks = editor_evidence(accepted, "A/field/layout.sizing", "shared-caption-size")
    caption_sizes = {(c["owner"],c["field"]): c for c in caption_size_checks if c.get("id") == "property-observations"
                     and c.get("scope") == "shared-definition"}
    _, image_size_checks = editor_evidence(accepted, "A/field/layout.sizing", "image-size")
    image_size_observations = {(check["owner"], check["field"], check["scope"]): check
                               for check in image_size_checks if check.get("id") == "property-observations"}
    _, caption_position_checks = editor_evidence(accepted, "A/field/layout.placement", "shared-caption-position")
    caption_positions = {(check["owner"],check["field"]): check for check in caption_position_checks
                         if check.get("id") == "property-observations" and check.get("scope") == "shared-definition"}
    _, position_checks = editor_evidence(accepted, "A/field/layout.x", "background-position")
    position_observations = {(check["owner"], check["field"], check["scope"]): check
                             for check in position_checks if check.get("id") == "property-observations"}
    backdrop_anchor_area, backdrop_anchor_checks = editor_evidence(accepted, "A/field/layout.anchorX", "backdrop-anchors")
    backdrop_anchor_observations = {(check["owner"], check["field"], check["scope"]): check
                                    for check in backdrop_anchor_checks if check.get("id") == "property-observations"}
    caption_anchor_area, caption_anchor_checks = editor_evidence(accepted, "A/field/layout.anchorX", "caption-anchors")
    caption_anchor_observations = {(check["owner"], check["field"], check["scope"]): check
                                   for check in caption_anchor_checks if check.get("id") == "property-observations"}
    caption_bounds_area, caption_bounds_checks = editor_evidence(accepted, "A/field/layout.minWidth", "caption-size-limits")
    caption_bounds_observations = {(check["owner"], check["field"], check["scope"]): check
                                   for check in caption_bounds_checks if check.get("id") == "property-observations"}
    hit_area, hit_checks = editor_evidence(accepted, "A/field/input.hitBounds", "main-menu-hit-area")
    padding_area, padding_checks = editor_evidence(accepted, "A/field/layout.paddingLeft", "main-menu-padding")
    caption_area, caption_checks = editor_evidence(accepted, "A/field/text.mode", "main-menu-text")
    caption_selection_receipt, caption_selection_checks = editor_evidence(
        accepted, "A/field/text.mode", "main-menu-selection-caption-content")
    appearance_area, appearance_checks = editor_evidence(accepted, "A/field/text.color", "main-menu-appearance")
    button_area, button_checks = editor_evidence(accepted, "A/field/button.treatment", "main-menu-button")
    button_selection_receipt, button_selection_checks = editor_evidence(
        accepted, "A/field/button.treatment", "main-menu-selection-button-style")
    button_observations = {}
    artwork_observations = (*composition_checks, *artwork_mask_checks, *artwork_layout_checks,
                            *artwork_uv_checks, *artwork_sampling_checks, *artwork_size_checks)
    for check in (*button_checks, *artwork_observations):
        if check.get("id") not in {"property-observations", "artwork-composition", "artwork-mask", "artwork-layout",
                                   "artwork-uv", "artwork-sampling", "artwork-source-size"} or not isinstance(check.get("owner"), str):
            continue
        field = source_size if check["id"] == "artwork-source-size" else check["field"]
        key = (check["owner"], field, check.get("state", "normal"), check.get("scope", "instance"))
        observed = button_observations.setdefault(key, dict(owner=key[0], field=key[1]))
        observed.update(state=key[2], scope=key[3])
        for facet in ("verified", "options", "listedOptions"):
            observed[facet] = sorted(set(observed.get(facet, [])) | set(check.get(facet, [])))
    logo_appearance_area, logo_appearance_checks = editor_evidence(
        accepted, "A/field/surface.opacity", "main-menu-logo-appearance")
    backdrop_opacity_area, backdrop_opacity_checks = editor_evidence(
        accepted, "A/field/surface.opacity", "main-menu-backdrop-opacity")
    backdrop_tints_area, backdrop_tints_checks = editor_evidence(
        accepted, "A/field/sp.backdrop.frameTint", "main-menu-backdrop-tints")
    backdrop_motion_area, backdrop_motion_checks = editor_evidence(
        accepted, "A/field/motion.style", "main-menu-backdrop-motion")
    hierarchy_area, hierarchy_checks = editor_evidence(accepted, "A/field/core.order", "main-menu-hierarchy")
    container_area, container_checks = editor_evidence(accepted, "A/field/core.parent", "main-menu-containers")
    hierarchy_selections = []
    for field, area in (("core.parent", "main-menu-selection-parent"), ("core.order", "main-menu-selection-order")):
        receipt, checks = editor_evidence(accepted, "A/field/" + field, area)
        hierarchy_selections.extend(dict(check, receipt=receipt) for check in checks
                                    if check.get("scope") == "selection" and check.get("field") == field and check.get("owners"))
    hierarchy_options = {}
    for area, field, events in (
        ("main-menu-parent-options", "core.parent", {"parent-options-recovery", "fixed-backdrop-parent", "fixed-part-parent"}),
        ("main-menu-visual-order-options", "core.order", {"visual-order-recovery", "fixed-part-order"}),
    ):
        receipt, checks = editor_evidence(accepted, "A/field/" + field, area)
        for check in checks:
            if (check.get("id") in events and check.get("field") == field and check.get("owner")
                    and check.get("state") == "normal" and check.get("scope") in {"source", "instance"}):
                key = (check["owner"], field, check["state"], check["scope"])
                hierarchy_options.setdefault(key, []).append(dict(check, receipt=receipt))
    container_observations = {(check["owner"], field): check["action"] for check in container_checks
                              if "owner" in check for field in check.get("fields", [])}
    hierarchy_observations = {(check["owner"], field): check["action"] for check in hierarchy_checks
                              if "owner" in check for field in check.get("fields", [])}
    frame_area, frame_checks = editor_evidence(accepted, "A/field/polygon.order", "main-menu-frames")
    shared_frame_area, shared_frame_checks = editor_evidence(accepted, "A/field/core.shared", "shared-frame-design")
    frame_shared_observations = shared_property_observations((shared_frame_area, shared_frame_checks))
    highlight_area, highlight_checks = editor_evidence(accepted, "A/field/sp.highlight.fill", "main-menu-highlight")
    cursor_area, cursor_checks = editor_evidence(accepted, "A/field/sp.cursor.width", "main-menu-cursor")
    heading_area, heading_checks = editor_evidence(accepted, "A/field/header.passX", "main-menu-heading")
    heading_typography_area, heading_typography_checks = editor_evidence(
        accepted, "A/field/text.align", "main-menu-heading-typography")
    authored_typography_area, _ = editor_evidence(
        accepted, "A/field/text.align", "authored-caption-typography")
    stock_scale_area, stock_scale_checks = editor_evidence(accepted, "A/field/text.scaleY", "main-menu-stock-font-scale")
    stock_scales = shared_property_observations((stock_scale_area, stock_scale_checks))
    row_typography_area, row_typography_checks = editor_evidence(
        accepted, "A/field/text.align", "authored-row-typography")
    heading_resource_area, heading_resource_checks = editor_evidence(
        accepted, "A/field/text.align", "main-menu-heading-resource-typography")
    resource_typography_area, resource_typography_checks = editor_evidence(
        accepted, "A/field/text.align", "main-menu-resource-typography")
    image_layout_area, image_layout_checks = editor_evidence(
        accepted, "A/field/image.fit", "main-menu-image-layout")
    image_geometry_area, image_geometry_checks = editor_evidence(
        accepted, "A/field/layout.aspectLock", "main-menu-image-geometry")
    interaction_area, interaction_checks = editor_evidence(
        accepted, "A/field/focus.order", "main-menu-interaction")
    focus_selection_receipt, focus_selection_checks = editor_evidence(
        accepted, "A/field/focus.order", "main-menu-selection-navigation")
    visual_condition_area, visual_condition_checks = editor_evidence(
        accepted, "A/field/runtime.condition", "main-menu-visual-conditions")
    visual_condition_observations = shared_property_observations((visual_condition_area, visual_condition_checks))
    interaction_observations = {}
    visual_action_area, visual_action_checks = editor_evidence(accepted, "A/field/behavior.action", "visual-actions")
    visual_action_observations = shared_property_observations((visual_action_area, visual_action_checks))
    for check in [*interaction_checks, *visual_action_checks]:
        for field in check.get("fields", []) or [check.get("field")]:
            interaction_observations.setdefault((check.get("owner"), field), []).append(check["action"])
    imported_image_area, imported_image_checks = editor_evidence(
        accepted, "A/case/ASSET-03", "main-menu-imported-images")
    image_resource_area, image_resource_checks = editor_evidence(
        accepted, "A/field/image.mask", "main-menu-image-resources")
    image_tint_area, image_tint_checks = editor_evidence(
        accepted, "A/field/image.tint", "main-menu-image-tint")
    font_size_area, font_size_checks = editor_evidence(accepted, "A/field/text.size", "main-menu-font-size")
    font_family_area, font_family_checks = editor_evidence(accepted, "A/field/text.face", "main-menu-font-family")
    state_font_area, state_font_checks = editor_evidence(accepted, "A/field/text.face", "main-menu-state-typography")
    shared_typography_area, shared_typography_checks = editor_evidence(
        accepted, "A/case/SHARED-02", "shared-caption-typography")
    typography_checks = {(check["owner"], check["field"], check["state"], check["scope"]): check["verified"]
                         for check in font_size_checks + font_family_checks + state_font_checks if check.get("id") == "property-observations"}
    shared_metrics_area, shared_metrics_checks = editor_evidence(accepted, "A/case/SHARED-02", "shared-caption-metrics")
    shared_layout_area, shared_layout_checks = editor_evidence(accepted, "A/field/text.wrapRule", "shared-caption-layout")
    shared_effects_area, shared_effects_checks = editor_evidence(accepted, "A/field/text.background", "shared-caption-effects")
    shared_pass_area, shared_pass_checks = editor_evidence(accepted, "A/field/header.passX", "shared-heading-passes")
    shared_hit_area, shared_hit_checks = editor_evidence(accepted, "A/field/text.size", "shared-caption-font-hit")
    shared_variant_area, shared_variant_checks = editor_evidence(accepted, "A/field/text.weight", "shared-caption-font-variants")
    caption_areas = [
        (area, [check for check in checks if "field/" + str(check.get("field")) in EDITOR_AREAS[name][1]])
        for name, area, checks in (("shared-caption-effects", shared_effects_area, shared_effects_checks),
                                   ("shared-heading-passes", shared_pass_area, shared_pass_checks),
                                   ("shared-caption-font-hit", shared_hit_area, shared_hit_checks),
                                   ("shared-caption-font-variants", shared_variant_area, shared_variant_checks))]
    shared_checks = shared_property_observations((shared_typography_area, shared_typography_checks),
                                                (shared_metrics_area, shared_metrics_checks), (shared_layout_area, shared_layout_checks),
                                                *caption_areas)
    # The older instance journeys use an implicit normal sample and instance scope.
    # Preserve explicit Button state/definition samples where present.
    legacy_caption_areas = [
        (area, [dict(state="normal", scope="instance") | check for check in checks])
        for area, checks in ((heading_area, heading_checks), (heading_typography_area, heading_typography_checks),
                             (heading_resource_area, heading_resource_checks), (row_typography_area, row_typography_checks),
                             (resource_typography_area, resource_typography_checks), (button_area, button_checks),
                             (hit_area, hit_checks), (font_size_area, font_size_checks), (state_font_area, state_font_checks))]
    caption_observations = shared_property_observations(*legacy_caption_areas, *caption_areas)
    image_resources = load(CATALOGUE / "frontend-image-resources.json")
    appearance = load(CATALOGUE / "main-menu-appearance.json")
    button_catalogue = appearance["button"]
    button_fields = (button_catalogue["numbers"].keys() | set(button_catalogue["resources"]) |
                     set(button_catalogue["stateFields"]) | artwork_sampling | {"state.pressScale", source_size})
    button_shared_fields = button_fields - {"state.pressScale"}
    colour_source = appearance["sourceColour"]
    image_tint = appearance["imageTint"]
    source_styles = {style["owner"]:set(style["fields"]) for style in appearance["sharedSourceStyles"].values()}
    _, source_style_checks = editor_evidence(accepted,"A/field/core.shared","source-part-styles")
    _, backdrop_layout_checks = editor_evidence(accepted,"A/field/core.shared","shared-backdrop-layout")
    _, highlight_paint_checks = editor_evidence(accepted,"A/field/core.shared","shared-highlight-paint")
    source_style_observations = {(c["owner"],c["field"],c["scope"]):c for c in (*source_style_checks,*backdrop_layout_checks,*highlight_paint_checks) if c.get("id") == "property-observations"}
    backdrop_appearance = appearance["backdrop"]
    frame_catalogue = appearance["frames"]
    highlight_catalogue = appearance["highlight"]
    for field in highlight_shadow_fields:
        fields[field]["eligibleOwners"] = [highlight_catalogue["shadowOwner"]]
    cursor_catalogue = appearance["cursor"]
    image_geometry = appearance["imageGeometry"]
    uv_bias = image_geometry["spriteUvBias"]
    sprite_uvs = {f"uv.{corner['id']}{axis}":dict(original=coordinate + uv_bias, min=-frame_catalogue["uvLimit"],
                                                max=frame_catalogue["uvLimit"])
                  for index,corner in enumerate(frame_catalogue["corners"])
                  for axis,coordinate in (("U", index % 2), ("V", index // 2))}
    shared_image_area, shared_image_checks = editor_evidence(accepted, "A/field/image.source", "shared-image-design")
    shared_cursor_area, shared_cursor_checks = editor_evidence(accepted, "A/field/core.shared", "shared-image-cursor-parts")
    shadow_offset_area, shadow_offset_checks = editor_evidence(accepted, "A/field/sp.cursor.shadowX", "shared-cursor-shadow-offsets")
    cursor_part_observations = shared_property_observations((shared_cursor_area, shared_cursor_checks), (shadow_offset_area, shadow_offset_checks))
    shared_image_steps = {}
    for check in shared_image_checks:
        if check.get("id") == "shared-image-property" and (
                "field/" + check["field"] in EDITOR_AREAS["shared-image-design"][1] or check["field"] == stroke_position):
            shared_image_steps.setdefault((check["owner"],check["field"],check["scope"]), []).extend(check["steps"])
    corners = {field: image_geometry["sharedFields"][field] for field, spec in image_geometry["rectangleAppearance"].items()
               if "uniform" in spec}
    fields["surface.radius"]["individualCorners"] = dict(controls=corners, unit="design px", original="Follow uniform radius",
        appliesWhen="Rounded rectangle", reset="Restore this corner's inherited or creation value")
    rectangle_numbers = {
        **{field: spec for field, spec in image_geometry["rectangleAppearance"].items() if field not in corners},
        **{field: frame_catalogue["numbers"][field] for field in
           ("surface.border", "surface.strokePosition", "surface.borderStyle", "surface.borderWidth")},
    }
    rectangle_defaults = {"surface.color": [255, 255, 255, 255], "surface.borderColor": [0, 0, 0, 255],
                          "surface.backImage": None, **{field: spec["original"] for field, spec in rectangle_numbers.items()}}
    cursor_specs = {cursor_catalogue["owner"]: cursor_catalogue["numbers"],
                    cursor_catalogue["sprite"]: cursor_catalogue["spriteNumbers"],
                    cursor_catalogue["shadow"]: cursor_catalogue["shadowNumbers"]}
    cursor_defaults = {
        cursor_catalogue["owner"]: {"runtime.condition": "Source Input"},
        cursor_catalogue["sprite"]: {"sp.cursor.tint": cursor_catalogue["colours"]["sp.cursor.tint"]},
        cursor_catalogue["shadow"]: {"sp.cursor.shadow": cursor_catalogue["colours"]["sp.cursor.shadow"]},
    }
    colour_checks = {(check["owner"], check.get("state", "normal").lower()) for check in appearance_checks
                     if check.get("id") in {"base-colour", "state-colour"}}
    colour_lifecycle = {(check["owner"], check["state"].lower()) for check in appearance_checks
                        if check.get("id") == "colour-reset-undo-redo-reopen"}
    tested_captions = {check["owner"]:check for check in caption_checks if check.get("id") == "caption-journey"}
    fallback_owners = {check["owner"] for check in caption_checks if check.get("id") == "unavailable-caption-resource"}
    source_pairs = {(check["owner"], check["field"]) for check in source_checks + placement_checks
                    if check.get("id") == "original-source-value"}
    identity_receipts = []
    for receipt, observations_for_area in ((source_area, source_checks), (screen_area, screen_checks)):
        owners_in_receipt = sorted({owner["id"] for check in observations_for_area if check.get("id") == "main-menu-owners"
                                    for owner in check["owners"]})
        if owners_in_receipt:
            identity_receipts.append({**receipt, "owners": owners_in_receipt})
    checked_owners = {owner for receipt in identity_receipts for owner in receipt["owners"]}
    tested_fields = {}
    for check in (placement_checks + layout_checks + sizing_checks + hit_checks + padding_checks + logo_appearance_checks +
                  backdrop_opacity_checks + backdrop_tints_checks + image_layout_checks + image_geometry_checks + image_resource_checks + imported_image_checks + image_tint_checks +
                  frame_checks + backdrop_motion_checks + highlight_checks + cursor_checks + heading_checks +
                  heading_typography_checks + row_typography_checks + heading_resource_checks + resource_typography_checks):
        if check.get("id") != "property-observations":
            continue
        evidence = tested_fields.setdefault((check["owner"], check["field"]), {})
        for facet in ("verified", "listedOptions", "options"):
            evidence.setdefault(facet, set()).update(check.get(facet, []))
    row_proof = ROOT/"out/test-runs/main-menu-rows/observations.json"
    row_run = observed_record(row_proof)
    observed_rows = set()
    for measurement in row_run.get("rows", []):
        slot = measurement["id"].rsplit("/", 1)[-1]
        image_path = row_proof.parent / f"play-main-row-{slot}.png"
        if (slot in {"0","2"} and measurement["first"] == measurement["revision"]
                and measurement["destination"] == {"0":1,"2":28}[slot] and image_path.is_file()
                and hashlib.sha256(image_path.read_bytes()).hexdigest() == measurement["capture"]):
            observed_rows.add(measurement["id"])
    # Standalone legacy runs lack the executable, environment and evidence
    # manifest of a product receipt. Keep their observations historical.
    row_current = False
    name_proof = ROOT/"out/test-runs/main-menu-names/observations.json"
    name_run = observed_record(name_proof)
    name_measurements = name_run.get("names",{})
    named_owners = {m["id"] for m in name_measurements.get("owners",[])
                    if m["alias"] != m["original"] and m["revision"] < name_measurements["restored"]}
    name_current = False
    lock_proof = ROOT/"out/test-runs/main-menu-locks/observations.json"
    lock_run = observed_record(lock_proof)
    locked_owners={m["id"] for m in lock_run.get("locks",{}).get("owners",[]) if m["restored"]>m["locked"]}
    lock_current = False
    baseline_fields = load(CATALOGUE / "main-menu-fields.json")
    for owner in (authoring.HEADING, authoring.LOGO):
        baseline_fields[owner].update(authoring.VISUAL_HIT_SPECS)
    heading_specs = baseline_fields[MAIN_MENU+"/heading"]
    caption_number_fields = HEADING_TYPOGRAPHY_OPTIONS.keys() | HEADING_TYPOGRAPHY_NUMBERS | HEADING_TYPOGRAPHY_SWITCHES
    row_defaults = {"text.align": 1, "text.scaleY": 1, "text.shadowOffset": 2}
    for row in entries:
        baseline_fields[row].update({field: {**heading_specs[field],
            "original": row_defaults.get(field, heading_specs[field]["original"])}
            for field in caption_number_fields | {"text.scaleY"}})
    qa_journal = ROOT / "out/qa-installation/.vice-city-studio/installation.json"
    recorded_originals = load(qa_journal).get("originals", {}) if qa_journal.is_file() else {}
    for owner in owners:
        part, family = owner["path"], owner["type"]
        id_ = MAIN_MENU + ("/"+part if part else "")
        frame_part = part.startswith("backdrop/frame/")
        highlight_part = id_ == highlight_catalogue["owner"]
        highlight_shadow = id_ == highlight_catalogue["shadowOwner"]
        frame_specs = {}
        frame_defaults = {}
        if frame_part:
            coordinates = frame_catalogue["sample"][part.rsplit("/", 1)[-1]]
            frame_specs = {**frame_catalogue["numbers"], **baseline_fields[id_]}
            for index, corner in enumerate(frame_catalogue["corners"]):
                for axis, value in zip("XY", coordinates[index], strict=True):
                    limit = frame_catalogue["coordinateLimit"]
                    frame_specs[f"polygon.{corner['id']}{axis}"] = dict(original=value, min=-limit, max=limit)
                for axis, value in zip("UV", (index % 2, index // 2), strict=True):
                    limit = frame_catalogue["uvLimit"]
                    frame_specs[f"uv.{corner['id']}{axis}"] = dict(original=value, min=-limit, max=limit)
            frame_defaults = {**{field: spec["original"] for field, spec in frame_specs.items()},
                              **frame_catalogue["colours"], frame_catalogue["texture"]: None}
        highlight_specs = {}
        highlight_defaults = {}
        if highlight_part:
            limit = frame_catalogue["coordinateLimit"]
            highlight_specs = {**frame_catalogue["numbers"], **highlight_catalogue["numbers"], **highlight_catalogue["motionNumbers"],
                               **{field: dict(original=0, min=-limit, max=limit) for field in highlight_insets},
                               "motion.style": dict(original=0, min=0, max=2),
                               "sp.highlight.geometry": dict(original=0, min=0, max=1)}
            for index, corner in enumerate(frame_catalogue["corners"]):
                for axis in "XY":
                    highlight_specs[f"sp.highlight.{corner['id']}.delta{axis}"] = dict(original=0, min=-limit, max=limit)
                for axis, value in zip("UV", (index % 2, index // 2), strict=True):
                    span = frame_catalogue["uvLimit"]
                    highlight_specs[f"uv.{corner['id']}{axis}"] = dict(original=value, min=-span, max=span)
            highlight_defaults = {**{field: spec["original"] for field, spec in highlight_specs.items()},
                                  **highlight_catalogue["colours"], frame_catalogue["texture"]: None,
                                  "surface.borderColor": frame_catalogue["colours"]["surface.borderColor"]}
        if highlight_shadow:
            highlight_specs = highlight_catalogue["shadowNumbers"]
            highlight_defaults = {**{field: spec["original"] for field, spec in highlight_specs.items()},
                                  **highlight_catalogue["shadowColours"]}
        if family == "Screen":
            applicable = provenance | {"core.name","focus.initial"} | (prefix("menu") - {"menu.declaredAlign","menu.leftRightHelp"})
        else:
            applicable = identity.copy()
        visual_navigation = part in {"heading", "image/vc_logo"}
        visual_interaction_fields = SOURCE_ACTION_FIELDS | {"runtime.enabled", "focus.eligible", "focus.order",
                                                          "focus.up", "focus.down", "focus.left", "focus.right"}
        if visual_navigation:
            applicable |= visual_interaction_fields | HIT_FIELDS
        if family == "Backdrop":
            applicable |= placement | padding | prefix("sp.backdrop") - {"sp.backdrop.image.texture"} | {"motion.style","surface.opacity","source.placement"}
        if family == "Polygon":
            applicable |= polygon | {source_bounds}
        if frame_part:
            applicable |= {frame_phase, "image.address", "image.filter"} | transforms
        if family == "Text":
            applicable |= placement | padding | text | prefix("header") | {"surface.opacity", "source.placement", source_bounds}
        if family == "Button":
            applicable |= (button | image_art | placement_readouts) - {"source.placement"}
        if family == "Highlight":
            applicable |= prefix("sp.highlight") | stroke | {source_bounds, highlight_fade} | set(highlight_defaults)
        if highlight_shadow:
            applicable |= highlight_shadow_fields
        if family == "Cursor":
            applicable |= (prefix("sp.cursor") - {"sp.cursor.image.texture","sp.cursor.tint","sp.cursor.shadowX","sp.cursor.shadowY","sp.cursor.shadow"})
            applicable |= {pointer_position,pointer_owner,"layout.aspectLock",*image_geometry["sizeLimits"]}
        if part in ("backdrop/image","image/vc_logo","cursor/sprite"):
            resource = {"backdrop/image":"sp.backdrop.image.texture","image/vc_logo":"sp.menu.logo.texture","cursor/sprite":"sp.cursor.image.texture"}[part]
            applicable |= (image - {"image.source"}) | {resource,"surface.opacity"}
            if part == "cursor/sprite":
                applicable.discard("image.tint")
                applicable |= {"sp.cursor.tint","layout.overflow",blend} | transforms | rectangle_defaults.keys()
            else:
                applicable |= placement | surface | {"source.placement"}
        if part == "cursor/shadow":
            applicable |= {"sp.cursor.shadow","sp.cursor.shadowX","sp.cursor.shadowY","surface.opacity",source_size,blend} | transforms
        measured_image_size = part in {"cursor/sprite", "cursor/shadow"}
        if measured_image_size:
            applicable |= {"layout.width", "layout.height"}
            applicable -= set(image_geometry["sizeLimits"])

        for field in sorted(applicable):
            if field not in fields:
                raise ValueError(f"Missing field record for {id_}: {field}")
            used.add(field)
            protected = field in {"core.parent","core.order"} and (part.startswith(("cursor/","backdrop/","highlight/")) or family in {"Cursor","Highlight"})
            fixed_logo_placement = part == "image/vc_logo" and field == "layout.placement"
            backdrop_placement = part == "backdrop" and field == "layout.placement"
            derived_image_size = measured_image_size and field in {"layout.width", "layout.height"}
            blend_readout = field == blend and (id_ in entries or frame_part or part in {"image/vc_logo","backdrop/image","cursor/sprite","cursor/shadow"})
            fixed_backdrop_parent = part == "backdrop" and field == "core.parent"
            protected = protected or fixed_backdrop_parent or fixed_logo_placement or backdrop_placement or blend_readout or derived_image_size
            source_action = id_ in entries and field in SOURCE_ACTION_FIELDS
            mode = "read" if field in readonly or protected else "editor" if field in editor or field=="core.name" else "edit"
            scopes = ["source"] if mode=="read" else ["editor"] if mode=="editor" else ["instance"]
            if (visual_navigation or source_action) and field=="behavior.trigger":
                mode, scopes = "read", ["instance"]
            if family=="Screen" and field.startswith("menu."):
                scopes = ["screen"]
            # Source registration, screen membership and hierarchy belong to the
            # instance. Shareable visual fields resolve both shared and local edits.
            if mode=="edit" and field != "text.mode" and (id_ in source_styles or family not in {"Screen","Cursor","Highlight","Backdrop","Shadow"}) and not field.startswith(("core.","behavior.","focus.","runtime.","input.")):
                scopes.append("shared-definition")
            image_placement = part == "backdrop/image" and field == "layout.placement"
            if image_placement:
                mode, scopes = "read", ["instance", "shared-definition"]
            if family == "Button" and field == source_size:
                scopes = ["instance", "shared-definition"]
            style_states = ["normal"]
            visual_state = visual_navigation and field in appearance["interactiveVisualFields"]["caption" if part=="heading" else "image"]
            if family=="Button" and field in state_style or visual_state:
                style_states.extend(states)
            for state in style_states:
                for scope in scopes:
                    supported = state=="normal" and scope in {"instance", "screen"} and field in baseline_fields.get(id_,{})
                    registered_interaction = (id_ in entries and field in (INTERACTION_FIELDS.keys() | SOURCE_ACTION_FIELDS)
                                              or visual_navigation and field in visual_interaction_fields
                                              or id_ == MAIN_MENU and field == "focus.initial")
                    visual_condition = (field == "runtime.condition" and scope == "instance"
                                        and id_ != MAIN_MENU and id_ not in entries and part != "cursor")
                    registered_geometry = (part not in {"backdrop", "backdrop/image"} and state == "normal" and (scope == "instance" or fixed_logo_placement)
                                           and "layout.x" in baseline_fields.get(id_, {}) and (field in GEOMETRY_FIELDS or
                                               part == "heading" and field in PADDING_FIELDS or visual_navigation and field in HIT_FIELDS or
                                               id_ in entries and (field in HIT_FIELDS or field in PADDING_FIELDS)))
                    caption_overflow = (field == "layout.overflow" and state == "normal" and (part == "heading" or id_ in entries)
                                        and scope in {"instance", "shared-definition"})
                    shared_padding = (state == "normal" and scope == "shared-definition" and field in PADDING_FIELDS
                                      and (part == "heading" or id_ in entries))
                    registered_caption = (state == "normal" and scope == "instance" and field in CAPTION_FIELDS
                                          and (id_ in entries or part == "heading"))
                    registered_colour = (scope == "instance" and field == "text.color"
                                         and (id_ in entries or part == "heading" and state == "normal"))
                    registered_button = family == "Button" and (
                        field == "state.pressScale" and scope == "source" or
                        field in button_fields and scope == "instance" or
                        field in button_shared_fields and scope == "shared-definition")
                    resource_owner = image_resources["owners"].get(id_, {})
                    registered_resource = (scope == "instance" and state == "normal" and resource_owner.get("field")
                                           and field in (resource_owner["field"], "image.mask"))
                    registered_tint = (scope == "instance" and state == "normal" and resource_owner.get("field")
                                       and field == image_tint["field"])
                    registered_backdrop_colour = (scope == "instance" and state == "normal"
                        and id_ == backdrop_appearance["owner"] and field in backdrop_appearance["colours"])
                    backdrop_motion = (id_ == backdrop_appearance["owner"] and scope == "instance"
                                       and (field == "motion.style" or field in backdrop_appearance["motionNumbers"]))
                    backdrop_phase = id_ == backdrop_appearance["owner"] and scope == "source" and field == "sp.backdrop.phase"
                    typography_owner = "text.size" in baseline_fields.get(id_, {})
                    font_axis = (typography_owner and field in HEADING_FONT_VARIANTS
                                 and (scope == "shared-definition" or state != "normal" and id_ in entries))
                    shared_image_owner = part in {"image/vc_logo", "backdrop/image", "cursor/sprite", "cursor/shadow"}
                    shared_association = (id_ in source_styles or typography_owner or shared_image_owner or part.startswith("backdrop/frame/")) and field == "core.shared" and scope == "instance"
                    shared_image = shared_image_owner and scope == "shared-definition" and (field in image_geometry["sharedFields"] or
                        field == resource_owner.get("field") or part == "cursor/sprite" and field == "sp.cursor.tint" or
                        part == "cursor/shadow" and field == "sp.cursor.shadow")
                    image_coordinate = (state == "normal" and field in {"layout.x", "layout.y"} and
                                        (part == "backdrop/image" or part == "image/vc_logo" and scope == "shared-definition"))
                    if field in {"layout.x", "layout.y"} and not image_coordinate:
                        shared_image = False
                    if part == "cursor/shadow" and field not in ({"sp.cursor.shadow", "sp.cursor.shadowX", "sp.cursor.shadowY", "surface.opacity"} | transforms):
                        shared_image = False
                    if field in {"layout.sizing", "layout.width", "layout.height"} and part not in {"image/vc_logo", "backdrop/image"}:
                        shared_image = False
                    shared_font = (typography_owner and field in {"text.size", "text.face"}
                                   and scope == "shared-definition" and (state == "normal" or id_ in entries))
                    shared_metric = (typography_owner and scope == "shared-definition" and state == "normal" and
                                    field in {"text.scaleX", "text.scaleY", "text.charSpace", "text.lineHeight", "text.lineSpace",
                                              "text.slant", "text.slantRefX", "text.slantRefY"})
                    shared_wrap = typography_owner and scope == "shared-definition" and state == "normal" and field in SHARED_CAPTION_LAYOUT
                    caption_effect = typography_owner and (field in CAPTION_EFFECT_FIELDS or part == "heading" and field in HEADING_PASS_FIELDS)
                    shared_caption_paint = part == "heading" and field in {"text.color", "surface.opacity"} and scope == "shared-definition"
                    registered_face = typography_owner and field == "text.face" and state == "normal" and scope == "instance"
                    registered_state_font = id_ in entries and state != "normal" and scope == "instance" and field in {"text.face", "text.size"}
                    cursor_spec = cursor_specs.get(id_, {}).get(field)
                    cursor_default = cursor_defaults.get(id_, {}).get(field)
                    registered_cursor = scope == "instance" and (cursor_spec is not None or cursor_default is not None)
                    registered_rectangle = (scope == "instance" and state == "normal"
                                            and part in {"image/vc_logo","backdrop/image","cursor/sprite"} and field in rectangle_defaults)
                    geometry_spec = None
                    image_part = frame_part or part in {"image/vc_logo","backdrop/image","cursor/sprite","cursor/shadow"}
                    if scope == "instance" and state == "normal":
                        if image_part:
                            geometry_spec = image_geometry["transform"].get(field)
                        if part and id_ not in entries and field == "runtime.visible":
                            geometry_spec = image_geometry["visibility"][field]
                        if part in {"image/vc_logo","backdrop/image","cursor/sprite"}:
                            geometry_spec = geometry_spec or image_geometry["overflow"].get(field) or sprite_uvs.get(field)
                        if part == "image/vc_logo":
                            geometry_spec = geometry_spec or image_geometry["logoAnchors"].get(field)
                        if part in {"backdrop/image", "image/vc_logo", "cursor"}:
                            geometry_spec = geometry_spec or image_geometry["sizeLimits"].get(field)
                    if scope == "editor" and part in {"backdrop/image","image/vc_logo","cursor"}:
                        geometry_spec = image_geometry["aspectLock"].get(field)
                    if scope == "editor" and part and field == "editor.visible":
                        geometry_spec = image_geometry["visibility"][field]
                    cursor_readout = id_ == cursor_catalogue["owner"] and field in {"sp.cursor.visible", pointer_position, pointer_owner}
                    shared_content = typography_owner and scope == "shared-definition" and state == "normal" and field in CAPTION_WORDING
                    caption_position = (typography_owner and state == "normal" and scope == "shared-definition"
                                        and field in {"layout.x","layout.y","layout.placement"})
                    caption_size = (typography_owner and scope == "shared-definition" and state == "normal"
                                    and field in {"layout.sizing","layout.width","layout.height"})
                    owned_image_size = (state == "normal" and
                        (part == "backdrop/image" and (scope in {"instance", "shared-definition"} and
                            field in {"layout.sizing", "layout.width", "layout.height", *image_geometry["sizeLimits"]} or
                            scope == "editor" and field == "layout.aspectLock") or
                         part == "image/vc_logo" and scope == "shared-definition" and field in {"layout.sizing", "layout.width", "layout.height"}))
                    registered_numeric = (supported and field not in HEADING_TYPOGRAPHY_OPTIONS
                                          and not (field in HEADING_TYPOGRAPHY_SWITCHES)
                                          or backdrop_motion and field != "motion.style"
                                          or registered_state_font and field == "text.size"
                                          or owned_image_size and field in {"layout.width", "layout.height", *image_geometry["sizeLimits"]}
                                          or caption_size and field in {"layout.width","layout.height"}
                                          or caption_position and field in {"layout.x","layout.y"}
                                          or image_coordinate
                                          or shared_wrap and field in CAPTION_WRAP_EDGES
                                          or caption_effect and field in {"text.shadowOffset", "text.outlineWidth", "header.passX", "header.passY"}
                                          or frame_part and scope == "instance" and field in frame_specs
                                          or scope == "instance" and field in highlight_specs
                                          or registered_cursor and cursor_spec is not None)
                    registered_role = typography_owner and field == "text.font" and scope == "source"
                    shared_frame = frame_part and scope == "shared-definition" and (field in frame_defaults or field in transforms or field == "surface.opacity")
                    registered_frame = frame_part and scope == "instance" and field in frame_defaults
                    frame_readout = frame_part and scope == "source" and field in {"core.parent", "polygon.order", source_bounds, frame_phase}
                    registered_highlight = scope == "instance" and field in highlight_defaults
                    highlight_readout = highlight_part and scope == "source" and field in {source_bounds, "sp.highlight.binding", "sp.highlight.phase"}
                    heading_readout = part == "heading" and scope == "source" and field in {"source.placement", source_bounds}
                    heading_property = part == "heading" and scope == "instance" and field in {
                        "header.passX", "header.passY", "header.passColor", "text.scaleX", "text.scaleY", "text.size", "text.face", "text.color", "surface.opacity"}
                    caption_typography = (part == "heading" or id_ in entries) and scope == "instance" and field in (
                        caption_number_fields | HEADING_FONT_VARIANTS | HEADING_TYPOGRAPHY_COLOURS |
                        ({"text.scaleY"} if id_ in entries else set()))
                    journey = {}
                    if supported and scope == "screen":
                        spec = baseline_fields[id_][field]
                        effect = {
                            "menu.startX": "Set the first automatic X. Automatic followers inherit the preceding X.",
                            "menu.startY": "Set the first automatic Y and recalculate following automatic rows.",
                            "menu.lineHeight": "Use the same row step for placement and strict Source hit bands.",
                            "menu.xMargin": "Constrain wrapping captions to the screen edge. A stored zero uses 10 design pixels.",
                            "menu.borderPolicy": "Clear the central Design area while retaining the four owned frame settings.",
                        }[field]
                        toggle = field == "menu.borderPolicy"
                        default = recorded_originals.get(id_, {}).get(field, spec["original"])
                        contract = dict(control="Switch" if toggle else "PropertyNumberField", scope=scope,
                            default=("On" if default else "Off") if toggle else default,
                            reset="Reset this field to the recorded Original", designEffect=effect,
                            editableWhen="Main Menu is selected in stopped Design", immediate=toggle,
                            calculatedIn=["Automatic row placement"] if field in {"menu.startX", "menu.startY", "menu.lineHeight"} else [])
                        if toggle:
                            contract["options"] = ["Off", "On"]
                        else:
                            contract.update(unit="design pixels", integer=True, limits=[spec["min"], spec["max"]])
                        if field in {"menu.startY", "menu.lineHeight"}:
                            contract["validation"] = "Reject values that raise automatic row Y above 65535."
                        journey = dict(contract=contract, editorJourney=property_journey(contract, tested_fields.get((id_, field), {})))
                    if registered_interaction:
                        contract = interaction_contract(field, entries.get(id_), scope)
                        observations_for_field = interaction_observations.get((id_, field), [])
                        if source_action:
                            observations_for_field = [label for label in observations_for_field if label == "Restored stock Action assignment"]
                        journey = dict(contract=contract,
                                       editorJourney=dict(outcome="Passed" if observations_for_field else "Pending",
                                                          verified=list(dict.fromkeys(observations_for_field)),
                                                          pending=[] if observations_for_field else ["Verify in stopped Windows Studio."]))
                        if field in SOURCE_ACTION_FIELDS and (observation := visual_action_observations.get(
                                (id_, field, state, scope))):
                            required = {"control", "effective-value", "reopen"}
                            required.update({"read-only"} if field == "behavior.trigger" else {
                                "setter", "design", "single-commit", "scoped-reset", "undo-redo", "cancel", "sibling-preserved"})
                            pending = sorted(required - set(observation["verified"]))
                            journey["editorJourney"] = dict(outcome="Partial" if pending else "Passed",
                                verified=observation["verified"], pending=pending, receipts=observation["receipts"],
                                testCases=["editor/visual-actions"])
                    if visual_condition:
                        contract = interaction_contract(field, None, scope)
                        contract.update(dependentFields=False, designEffect="Keep the source visibility rules and hide this owner's draw and descendants while the menu is unsettled.")
                        observation = visual_condition_observations.get((id_, field, state, scope), {})
                        journey = dict(contract=contract, editorJourney={**property_journey(contract, observation),
                                      "receipts": observation.get("receipts", [])})
                    if caption_overflow:
                        shared = scope == "shared-definition"
                        contract = dict(scope=scope, control="Select", options=["Visible", "Clip"],
                                        default="Instance Value" if shared else "Clip" if part == "heading" else "Visible on source text, Clip on authored typography",
                                        calculatedIn=[], dependentFields=False,
                                        reset="Reset to Creation Defaults" if shared else "Reset to Original or linked Shared Design",
                                        editableWhen="Writable caption Shared Design" if shared else "Fixed sizing on a writable caption",
                                        designEffect="Clip the fixed caption at its padded bounds or allow overflow. Preserve dimensions and input bounds.")
                        journey = dict(contract=contract, editorJourney=property_journey(contract, {}))
                    if shared_padding:
                        contract = geometry_contract(field, entries.get(id_), baseline_fields[id_], recorded_originals.get(id_, {}), part)
                        contract.update(scope=scope, default="Instance Value", reset="Reset to Creation Defaults",
                                        editableWhen="Editing a writable caption or Button Shared Design",
                                        designEffect="Pad linked content without changing local overrides or the stock hit band.")
                        journey = dict(contract=contract, editorJourney=property_journey(contract, {}))
                    backdrop_transform = part == "backdrop" and state == "normal" and (backdrop_placement or scope == "instance" and field in {"layout.x", "layout.y", *transforms})
                    if backdrop_transform:
                        if backdrop_placement:
                            contract = dict(control="Select", reset=None, scope="source", options=["Explicit"], default="Explicit", calculatedIn=[], dependentFields=False)
                        elif field in transforms:
                            contract = image_geometry_contract(field, image_geometry["transform"][field], recorded_originals.get(id_, {}), scope, part)
                        else:
                            contract = geometry_contract(field, None, baseline_fields[id_], recorded_originals.get(id_, {}), part)
                            contract.update(originalRule="Offset from the source viewport origin", calculatedIn=[], editableWhen="Writable Menu Backdrop in stopped Design")
                        contract.update(designEffect="Transform the backdrop Image and four framing Polygons together, preserving their authored source corners and timing.")
                        journey = dict(contract=contract, editorJourney=property_journey(contract, backdrop_transform_observations.get(field, {})))
                    backdrop_overflow = part == "backdrop" and scope == "instance" and state == "normal" and field == "layout.overflow"
                    if backdrop_overflow:
                        contract = dict(scope=scope, control="Select", options=["Visible", "Clip"], default="Clip",
                                        reset="Reset to Original", calculatedIn=[], dependentFields=False,
                                        editableWhen="The root and its owned parts are unlocked in stopped Design.",
                                        designEffect="Clip owned background draws to their projected surface or show their overhang up to the viewport.")
                        journey = dict(contract=contract, editorJourney=property_journey(contract, backdrop_overflow_observation))
                    if supported and part == "backdrop" and field in PADDING_FIELDS:
                        contract = geometry_contract(field, None, baseline_fields[id_], recorded_originals.get(id_, {}), part)
                        contract.update(originalRule="The source background and four frames use the full backdrop surface.",
                                        editableWhen="The group and its owned parts are unlocked in stopped Design.",
                                        designEffect="Content adds the inset to the outer extent. Fixed fits the owned draws inside the remaining space.")
                        journey = dict(contract=contract, editorJourney=property_journey(contract, backdrop_padding_observations.get(field, {})))
                    if registered_geometry:
                        contract = geometry_contract(field, entries.get(id_), baseline_fields[id_], recorded_originals.get(id_, {}), part)
                        observation = tested_fields.get((id_, field), {})
                        journey = dict(contract=contract, editorJourney=property_journey(contract, observation))
                        if field in HIT_FIELDS:
                            hit_observations = visual_action_observations if visual_navigation else caption_observations
                            if visual_navigation:
                                contract["editableWhen"] = "Assigned Action on an unlocked visual; edge values require Insets and a positive rectangle."
                            observation = hit_observations.get((id_, field, state, scope), {})
                            if part != "image/vc_logo":
                                contract["linkedFontSize"] = "Changing an inherited Font Size remeasures the affected Content sample in Element Bounds or Insets. Opposing insets must leave a positive rectangle."
                            journey["editorJourney"] = {**property_journey(contract, observation), "receipts": observation.get("receipts", [])}
                    if supported and (field in {"surface.opacity", "image.filter", "image.address", "image.fit", "image.alignX", "image.alignY"}
                                      or field.startswith("image.crop")):
                        contract = image_appearance_contract(part, field, baseline_fields[id_], recorded_originals.get(id_, {}))
                        journey = dict(contract=contract, editorJourney=property_journey(contract, tested_fields.get((id_, field), {})))
                    if registered_resource:
                        contract = image_resource_contract(field, resource_owner, image_resources)
                        journey = dict(contract=contract, editorJourney=property_journey(contract, tested_fields.get((id_, field), {})))
                    if registered_frame:
                        default = recorded_originals.get(id_, {}).get(field, frame_defaults[field])
                        contract = frame_contract(field, frame_specs.get(field), default)
                        journey = dict(contract=contract, editorJourney=property_journey(contract, tested_fields.get((id_, field), {})))
                    if shared_frame:
                        default = recorded_originals.get(id_, {}).get(field, frame_defaults.get(field))
                        contract = (image_geometry_contract(field, image_geometry["transform"][field], recorded_originals.get(id_, {}), scope, part)
                                    if field in transforms else frame_contract(field, frame_specs.get(field), default))
                        contract.update(scope=scope, reset="Reset to Creation Defaults", default="Captured treatment or inheriting instance value.")
                        observation = frame_shared_observations.get((id_, field, state, scope), {})
                        checked = property_journey(contract, observation)
                        checked["receipts"] = observation.get("receipts", [])
                        journey = dict(contract=contract, editorJourney=checked)
                    if registered_highlight:
                        default = recorded_originals.get(id_, {}).get(field, highlight_defaults[field])
                        contract = highlight_contract(field, highlight_specs.get(field), default, highlight_catalogue,
                                                      backdrop_appearance["motionStyles"])
                        journey = dict(contract=contract, editorJourney=property_journey(contract, tested_fields.get((id_, field), {})))
                    if highlight_readout:
                        journey = dict(contract=dict(control="Readout", scope=scope, reset=None,
                            designEffect="Read the measured focus sample from isolated Design without persisting it."))
                    if registered_cursor:
                        default = cursor_spec["original"] if cursor_spec else cursor_default
                        contract = (image_appearance_contract(part, field, cursor_specs[id_], recorded_originals.get(id_, {}))
                                    if cursor_spec and field.startswith("image.") else
                                    cursor_contract(field, cursor_spec, recorded_originals.get(id_, {}).get(field, default)))
                        journey = dict(contract=contract, editorJourney=property_journey(contract, tested_fields.get((id_, field), {})))
                    if registered_rectangle:
                        baseline = recorded_originals.get(id_, {}).get(field, rectangle_defaults[field])
                        contract = rectangle_surface_contract(field, rectangle_numbers.get(field), baseline)
                        journey = dict(contract=contract, editorJourney=property_journey(contract, tested_fields.get((id_, field), {})))
                    if geometry_spec:
                        contract = image_geometry_contract(field, geometry_spec, recorded_originals.get(id_, {}), scope, part)
                        journey = dict(contract=contract, editorJourney=property_journey(contract, tested_fields.get((id_, field), {})))
                    caption_transform = typography_owner and state == "normal" and scope in {"instance", "shared-definition"} and field in transforms
                    if caption_transform:
                        contract = image_geometry_contract(field, image_geometry["transform"][field], recorded_originals.get(id_, {}), scope, part)
                        contract.update(editableWhen="Writable caption or compatible Shared Design.",
                                        reset="Reset to Original or Shared" if scope == "instance" else "Reset to Creation Defaults",
                                        designEffect="Transform caption paint and explicit hit bounds around the measured box center. Preserve the source row hit band.")
                        observation = transform_observations.get((id_, field, scope), {})
                        journey = dict(contract=contract, editorJourney=property_journey(contract, observation))
                    caption_anchor = (typography_owner and state == "normal" and scope in {"instance", "shared-definition"}
                                      and field in image_geometry["logoAnchors"])
                    if caption_anchor:
                        spec = image_geometry["logoAnchors"][field]
                        contract = image_geometry_contract(field, spec, recorded_originals.get(id_, {}), scope, part)
                        contract.update(editableWhen="Free or absolute placement on a writable caption." if scope == "instance"
                                        else "Editing a caption or Button Shared Design.",
                                        reset="Reset to Original or Shared" if scope == "instance" else "Reset to Creation Defaults")
                        observation = caption_anchor_observations.get((id_, field, scope), {})
                        journey = dict(contract=contract, editorJourney=property_journey(contract, observation))
                    caption_limit = family in {"Button","Text"} and state == "normal" and (
                        field in image_geometry["sizeLimits"] and scope in {"instance","shared-definition"}
                        or field == "layout.aspectLock" and scope == "editor")
                    if caption_limit:
                        is_lock = field == "layout.aspectLock"
                        spec = image_geometry["aspectLock" if is_lock else "sizeLimits"][field]
                        contract = image_geometry_contract(field, spec, {}, scope, part)
                        contract.update(editableWhen="Fixed sizing on a writable caption owner." if scope != "shared-definition"
                                        else "Editing a compatible caption Shared Design.",
                                        reset="Reset to definition default" if scope == "shared-definition" else
                                              "Reset to Original" if is_lock else "Reset to Shared or Original as applicable",
                                        recordedOriginal="Off" if is_lock else "Unset")
                        observation = caption_bounds_observations.get((id_,field,scope), {})
                        journey = dict(contract=contract, editorJourney=property_journey(contract, observation))
                    if shared_image:
                        seen = list(dict.fromkeys(shared_image_steps.get((id_,field,scope), [])))
                        journey = dict(contract=dict(scope=scope, reset="Reset to the recorded definition baseline",
                            designEffect="Apply the treatment to inheriting images while preserving instance overrides and source slots."),
                            editorJourney=dict(outcome="Partial" if seen else "Pending", verified=seen,
                                pending=["Verify remaining options, local overrides, per-owner paint and recovery."]))
                    if caption_position:
                        modes = ["Automatic","Explicit"]
                        if id_ in entries and part != "entry/0":
                            modes.append("Automatic Y")
                        if field == "layout.placement":
                            contract = dict(control="Select", options=modes, calculatedIn=[])
                        else:
                            spec = baseline_fields[id_][field]
                            contract = dict(control="PropertyNumberField", unit="design px", limits=[spec["min"],spec["max"]],
                                            calculatedIn=["Automatic","Automatic Y"] if field == "layout.y" and "Automatic Y" in modes else ["Automatic"])
                        contract.update(default="Instance Value", scope=scope, reset="Reset to Creation Defaults",
                                        designEffect="Position inheriting captions and resolve dependent source rows.")
                        journey = dict(contract=contract, editorJourney=property_journey(contract, caption_positions.get((id_,field), {})))
                    if shared_content:
                        contract = dict(control="Combobox" if field == "text.key" else "Textarea",
                            default="Instance Value",scope=scope,calculatedIn=[],reset="Reset to Creation Defaults",
                            designEffect="Resolve the linked caption for the active language, measure and paint its glyphs.",
                            requiredFacets=["language","publication"] if field in ("text.literal","text.formatted") else [])
                        journey = dict(contract=contract,editorJourney=property_journey(contract,shared_content_observations.get((id_,field),{})))
                    if caption_size:
                        contract = (dict(control="Select", options=["Content","Fixed"], calculatedIn=[]) if field == "layout.sizing"
                                    else dict(control="PropertyNumberField",unit="design px",limits=[0,16384],calculatedIn=["Content"]))
                        contract.update(scope=scope, default="Instance Value", reset="Reset to Creation Defaults",
                                        designEffect="Measure each connected caption in Content and retain its captured dimensions in Fixed.")
                        journey = dict(contract=contract, editorJourney=property_journey(contract,caption_sizes.get((id_,field),{})))
                    if owned_image_size:
                        shared = scope == "shared-definition"
                        if field == "layout.sizing":
                            contract = dict(control="Select", options=["Content", "Fixed"], default="Instance Value" if shared else "Content", calculatedIn=[])
                        elif field in ("layout.width", "layout.height"):
                            contract = dict(control="PropertyNumberField", unit="design px", limits=[0, 16384],
                                            calculatedIn=["Content"], default="Instance Value" if shared else baseline_fields[id_][field]["original"])
                        else:
                            spec = (image_geometry["sizeLimits"].get(field) or image_geometry["aspectLock"][field])
                            contract = image_geometry_contract(field, spec, recorded_originals.get(id_, {}), scope, part)
                        contract.update(scope=scope, reset="Reset to Creation Defaults" if shared else
                                        "Reset to Original" if scope == "editor" else "Reset to Original or Shared",
                                        editableWhen="Editing a Shared Image size limit; the bound constrains Fixed dimensions." if shared and field in image_geometry["sizeLimits"] else
                                                     "An unlocked image. Dimensions and local bounds require Fixed sizing.",
                                        designEffect="Resize the image in parent coordinates, preserving its source texture and sibling draws.")
                        observed = image_size_observations.get((id_, field, scope), {})
                        journey = dict(contract=contract, editorJourney=property_journey(contract, observed))
                    if image_coordinate or image_placement:
                        if image_placement:
                            contract = dict(control="Select", scope=scope, options=["Explicit"], default="Explicit",
                                            reset=None, calculatedIn=[], editableWhen="Fixed source placement",
                                            designEffect="Keep the image anchored inside the Menu Backdrop.")
                        else:
                            spec = baseline_fields[id_][field]
                            shared = scope == "shared-definition"
                            contract = dict(control="PropertyNumberField", scope=scope, unit="design px",
                                            limits=[spec["min"], spec["max"]], calculatedIn=[],
                                            default="Instance Value" if shared else spec["original"],
                                            reset="Reset to Creation Defaults" if shared else "Reset to Shared or Original",
                                            editableWhen="Editing an Image Shared Design" if shared else "Unlocked Background Image and backdrop",
                                            designEffect="Position the image in its parent coordinates using its effective anchors.")
                        observed = position_observations.get((id_, field, scope), {})
                        journey = dict(contract=contract, editorJourney=property_journey(contract, observed))
                    backdrop_anchor = (part in {"backdrop", "backdrop/image"} and state == "normal" and field in image_geometry["logoAnchors"]
                                       and (scope == "instance" or part == "backdrop/image" and scope == "shared-definition"))
                    backdrop_size = (part == "backdrop" and state == "normal" and
                                     (scope == "instance" and field in {"layout.sizing", "layout.width", "layout.height", *image_geometry["sizeLimits"]}
                                      or scope == "editor" and field == "layout.aspectLock"))
                    if backdrop_size:
                        spec = image_geometry["sizeLimits"].get(field) or image_geometry["aspectLock"].get(field)
                        if spec:
                            contract = image_geometry_contract(field, spec, recorded_originals.get(id_, {}), scope, part)
                        elif field == "layout.sizing":
                            contract = dict(scope=scope, control="Select", options=["Content", "Fixed"], default="Content", calculatedIn=[])
                        else:
                            spec = baseline_fields[id_][field]
                            contract = dict(scope=scope, control="PropertyNumberField / calculated readout", unit="design px",
                                            limits=[spec["min"], spec["max"]], recordedOriginal=spec["original"], calculatedIn=["Content"])
                        contract.update(reset="Reset to Original", editableWhen="Unlocked backdrop and parts; Fixed for dimensions and limits.",
                                        designEffect="Size the viewport image and framing together on the backdrop's design grid. Preserve authored part geometry.")
                        journey = dict(contract=contract, editorJourney=property_journey(contract, backdrop_size_observations.get(field, {})))
                    if backdrop_anchor:
                        contract = image_geometry_contract(field, image_geometry["logoAnchors"][field], recorded_originals.get(id_, {}), scope, part)
                        contract.update(editableWhen="Writable backdrop with unlocked parts or editable Background Image." if scope == "instance"
                                        else "Editing an Image Shared Design.",
                                        reset="Reset to Creation Defaults" if scope == "shared-definition" else
                                              "Reset to Original or Shared" if part == "backdrop/image" else "Reset to Original",
                                        designEffect="Pin the source design rectangle to the selected edge or center of its parent on this axis.")
                        observed = backdrop_anchor_observations.get((id_, field, scope), {})
                        journey = dict(contract=contract, editorJourney=property_journey(contract, observed))
                    if blend_readout:
                        journey = dict(contract=dict(control="Readout", scope=scope, reset=None, default="Normal",
                            designEffect="Source-over blending with per-draw alpha."))
                    if derived_image_size:
                        journey = dict(contract=dict(control="Readout", scope=scope, reset=None, unit="design pixels",
                            designEffect=("Follow the logical backdrop viewport." if part == "backdrop/image"
                                          else "Follow the effective dimensions of the Game Cursor owner.")))
                    if cursor_readout:
                        journey = dict(contract=dict(control="Readout", scope=scope, reset=None,
                            designEffect="Read the private frontend pointer sample without persisting it."))
                    if backdrop_motion:
                        contract = dict(scope=scope, reset="Reset to Original at this instance and field",
                                        editableWhen="Writable source Backdrop in stopped Design", calculatedIn=[])
                        if field == "motion.style":
                            contract.update(control="Select", options=[option["label"] for option in backdrop_appearance["motionStyles"]],
                                            default="Source Timing", dependentFields=False,
                                            designEffect="Evaluate the frame geometry while retaining the fade clock and source layer order.")
                        else:
                            spec = backdrop_appearance["motionNumbers"][field]
                            effect = {
                                "sp.backdrop.fadeStep": "Advance the private preview clock by this many alpha units each tick.",
                                "sp.backdrop.fadeInterval": "Advance after the strict elapsed threshold or the stock logical-frame fallback.",
                                "sp.backdrop.jitter": "Evaluate the deterministic source target with this many random choices per coordinate.",
                            }[field]
                            contract.update(control="PropertyNumberField", unit=spec["unit"], default=spec["original"],
                                            limits=[spec["min"], spec["max"]], designEffect=effect,
                                            recordedOriginal=recorded_originals.get(id_, {}).get(field, spec["original"]))
                        journey = dict(contract=contract, editorJourney=property_journey(contract, tested_fields.get((id_, field), {})))
                    if backdrop_phase:
                        contract = dict(control="Readout", scope=scope, unit="Percent", reset=None,
                                        default="Target (100%)", designEffect="Display the isolated fade phase without persisting it.")
                        journey = dict(contract=contract)
                    if registered_tint or registered_backdrop_colour:
                        if registered_tint:
                            default = image_tint["sourceColour"]
                            effect = "Modulate the selected image RGB and alpha independently of surface opacity."
                        else:
                            default = backdrop_appearance["colours"][field]["sourceColour"]
                            effect = ("Colour the four owned frame draws without changing their per-frame or group opacity."
                                      if field == "sp.backdrop.frameTint" else
                                      "Modulate the backdrop texture RGB and alpha alongside its Image Tint.")
                        contract = dict(control="PropertyColour", unit="RGBA8 sRGB", limits=[0, 255], calculatedIn=[],
                                        scope="instance", default=recorded_originals.get(id_, {}).get(field, default),
                                        reset="Reset to Original at this instance and field",
                                        editableWhen="Writable source owner in stopped Design",
                                        designEffect=effect)
                        journey = dict(contract=contract, editorJourney=property_journey(contract, tested_fields.get((id_, field), {})))
                    if registered_role:
                        journey = dict(contract=dict(control="Readout", scope=scope, default=font_roles[id_], reset=None,
                            designEffect="Show the CFont role requested by the source owner."))
                    if registered_face or registered_state_font or field == "text.size" and supported:
                        verified = typography_checks.get((id_, field, state, scope), [])
                        face = field == "text.face"
                        default = "Inherit each field from the lower-priority active styles" if registered_state_font else (
                            face_ids[font_roles[id_]] if face else baseline_fields[id_][field]["original"])
                        contract = dict(scope=scope, reset="Reset to Original at this instance, state and field",
                                        editableWhen=(f"Writable row with {state} selected in Appearance States" if registered_state_font
                                                      else "Writable caption owner in stopped Design"),
                                        control="Font Family Combobox" if face else "NumberField",
                                        unit=None if face else "design pixels", default=default,
                                        options="Exact Studio-bundled faces" if face else None,
                                        limits=None if face else [baseline_fields[id_][field][bound] for bound in ("min", "max")],
                                        designEffect="Remeasure and paint the caption using native scalable glyphs.")
                        journey = dict(contract=contract, editorJourney=dict(outcome="Partial" if verified else "Pending",
                            verified=verified, pending=["Complete the applicable editor journey for this owner and scope."]))
                    if registered_caption:
                        observed = tested_captions.get(id_, {})
                        assertions = observed.get("assertions", [])
                        required = {
                            "text.mode":["undo-redo-and-reopen-in-all-modes"],
                            "text.key":["undo-redo-and-reopen-selected-resource"],
                            "text.literal":["undo-redo-and-reopen-literal", "invalid-control-and-byte-limit"],
                            "text.formatted":["all-applicable-token-and-byte-boundary-cases"],
                            "text.fallback":["recoverable-missing-resource-preview", "undo-redo-and-reopen-fallback",
                                             "invalid-control-and-byte-limit"],
                        }[field]
                        field_assertions = observed.get("fieldAssertions", {}).get(field, [])
                        if field == "text.fallback" and id_ in fallback_owners:
                            field_assertions = [*field_assertions, "recoverable-missing-resource-preview"]
                        pending = [facet for facet in required if facet not in field_assertions]
                        linked = linked_modes.get((id_, field, state, scope), {})
                        verified = sorted(set(assertions + field_assertions + linked.get("verified", [])))
                        receipts = ([caption_area] if field_assertions and caption_area else []) + linked.get("receipts", [])
                        journey["contract"] = stock_caption_contract(id_, field)
                        journey["editorJourney"] = dict(outcome="Partial" if verified else "Pending",
                                                       verified=verified, pending=pending, receipts=receipts,
                                                       testCases=["editor/main-menu-text"])
                    if registered_colour:
                        binding = (id_, state)
                        verified = []
                        if binding in colour_checks:
                            verified = ["control", "Design ink", "single commit", "scoped Reset", "peer ink preserved"]
                        pending = ["Complete the shared colour adapter interaction cases."]
                        if binding in colour_lifecycle:
                            verified += ["committed value and Design after reconnect", "scoped Reset preserved sibling fields",
                                         "Reset Undo/Redo", "Reset value and Design after reconnect"]
                        else:
                            pending.append("Verify the committed colour and Reset lifecycle on this owner and state.")
                        journey = dict(contract=colour_contract(state, colour_source),
                                       editorJourney=dict(outcome="Partial" if verified else "Pending",
                                                          verified=verified, pending=pending))
                    if registered_button and not registered_colour:
                        original = recorded_originals.get(id_, {})
                        if field == source_size:
                            contract = dict(control="Readout", scope=scope, reset=None, editableWhen="A Button Image resolves in this state.",
                                            designEffect="Report the assigned sprite's decoded width and height.")
                        elif field in artwork_sampling:
                            if field in artwork_uvs:
                                spec = dict(sprite_uvs[field], original=sprite_uvs[field]["original"] - uv_bias)
                                contract = image_geometry_contract(field, spec, original, scope, part)
                            else:
                                contract = image_appearance_contract(part, field, baseline_fields[MAIN_MENU + "/image/vc_logo"], original)
                                if field == "image.address":
                                    contract.update(default="Clamp", recordedOriginal=original.get(field, 3), options=["Clamp", "Wrap"])
                                if field.startswith("image.crop"):
                                    contract.update(default="Effective source extent" if field in {"image.cropWidth", "image.cropHeight"} else 0,
                                                    recordedOriginal=original.get(field))
                            contract.update(editableWhen="Assign artwork in any Button state." if field not in {"image.alignX", "image.alignY"}
                                            else "Assign artwork and choose a fitting mode other than Stretch.")
                            contract.setdefault("calculatedIn", [])
                        else:
                            contract = button_contract(field, state, scope, button_catalogue, original)
                        if field in {"button.art", "image.mask"}:
                            resource_kind = "images" if field == "button.art" else "masks"
                            none = "No Image" if field == "button.art" else "No Mask"
                            contract["options"] = [none, *(item["label"] for item in image_resources[resource_kind].values())]
                            if field == "button.art":
                                contract["resourceOptions"] = "Compatible imported images from the connected installation"
                            else:
                                contract["optionConditions"] = {"mask": "Dimensions must match the resolved Button Image"}
                        registered_numeric = contract["control"] == "PropertyNumberField"
                        if field != source_size and scope == "shared-definition":
                            contract["reset"] = "Reset to Creation Defaults"
                            contract["scope"] = scope
                        observed = button_observations.get((id_, field, state, scope), {})
                        verified = observed.get("verified", [])
                        if contract["control"] == "Readout":
                            missing = [] if verified else ["Exercise the readout in the selected context."]
                            checked = dict(outcome="Passed" if verified else "Pending", verified=verified, pending=missing)
                        else:
                            checked = property_journey(contract, observed)
                        journey = dict(contract=contract, editorJourney=checked)
                    if heading_readout:
                        journey = dict(contract=dict(control="Readout", scope=scope, reset=None,
                            designEffect="Read the original anchor or the selected face's measured foreground in isolated Design."))
                    if heading_property and not caption_effect:
                        observation = tested_fields.get((id_, field), {})
                        if field in {"text.face", "text.color"}:
                            if observation:
                                journey["editorJourney"]["verified"] = sorted(observation["verified"])
                                journey["editorJourney"]["outcome"] = "Partial"
                        else:
                            spec = baseline_fields[id_].get(field)
                            default = spec["original"] if spec else appearance["heading"]["shadowColour"]
                            contract = dict(scope=scope, calculatedIn=[], default=recorded_originals.get(id_, {}).get(field, default),
                                            control="PropertyNumberField" if spec else "PropertyColour",
                                            unit="stored ratio, displayed percent" if field == "surface.opacity" else "scale factor" if field.startswith("text.scale") else "design pixels" if spec else "sRGB RGBA8",
                                            limits=[spec["min"], spec["max"]] if spec else [0, 255],
                                            reset="Reset to Original at this instance and field",
                                            editableWhen="Writable Heading instance in stopped Design",
                                            designEffect="Multiply heading foreground, shadow and effect alpha without moving the layout." if field == "surface.opacity" else
                                                "Update foreground and shadow glyph geometry together." if field.startswith("text.") else
                                                "Update the independent heading shadow without moving or recolouring the foreground.")
                            if not spec:
                                contract["options"] = ["HEX", "RGB"]
                            journey = dict(contract=contract, editorJourney=property_journey(contract, observation))
                    if caption_effect:
                        contract = caption_effect_contract(field, state, scope, baseline_fields[id_],
                                                           recorded_originals.get(id_, {}), appearance["heading"])
                        observation = caption_observations.get((id_, field, state, scope), {})
                        journey = dict(contract=contract, editorJourney={**property_journey(contract, observation),
                                                                       "receipts": observation.get("receipts", [])})
                    elif caption_typography or shared_wrap or font_axis:
                        if font_axis:
                            observation = caption_observations.get((id_, field, state, scope), {})
                        else:
                            observation = shared_checks.get((id_, field, state, scope), {}) if shared_wrap else tested_fields.get((id_, field), {})
                        contract = caption_typography_contract(field, baseline_fields[id_], recorded_originals.get(id_, {}),
                                                               appearance["heading"]["captionColours"],
                                                               "Heading" if part == "heading" else "Menu row", scope)
                        if shared_wrap:
                            contract["default"] = "Captured treatment or inheriting instance value."
                        if font_axis:
                            contract.update(editableWhen="The sample resolves to an available exact bundled face.",
                                            options=observation.get("listedOptions", []),
                                            reset="Restore this exact face at the selected state and scope.")
                        checked = property_journey(contract, observation)
                        if shared_wrap or font_axis:
                            checked["receipts"] = observation.get("receipts", [])
                        if checked["verified"]:
                            checked["outcome"] = "Partial"
                            checked["pending"].append("Remaining combinations of caption modes and edit scopes.")
                        journey = dict(contract=contract, editorJourney=checked)
                    if shared_association or shared_font or shared_caption_paint:
                        observation = (frame_shared_observations if frame_part else shared_checks).get((id_, field, state, scope), {})
                        verified = observation.get("verified", [])
                        contract = dict(scope=scope, editableWhen="Compatible Shared Design in stopped Design",
                                        control="ReUI Base Color Picker" if shared_caption_paint and field == "text.color" else
                                        "Combobox" if field in {"core.shared", "text.face"} else "NumberField",
                                        reset="Reset to Shared, Original or Creation Defaults as applicable" if shared_font or shared_caption_paint else None,
                                        designEffect="Resolve the compatible definition and retain explicit instance values.")
                        journey = dict(contract=contract, editorJourney=dict(outcome="Partial" if verified else "Pending",
                                       verified=verified, receipts=observation.get("receipts", []),
                                       pending=["Finish applicable controls, states and scopes for the owner."]))
                    if shared_metric:
                        spec = baseline_fields[id_][field]
                        contract = dict(scope=scope, calculatedIn=[], control="PropertyNumberField",
                                        editableWhen="Normal sample of a writable caption definition" +
                                            (" with nonzero Slant." if field in {"text.slantRefX", "text.slantRefY"} else "."),
                                        limits=[spec["min"], spec["max"]],
                                        unit="scale factor" if field in {"text.scaleX", "text.scaleY"} else
                                             "slope" if field == "text.slant" else "design pixels",
                                        default="Captured value or instance value",
                                        reset="Reset this field to its captured definition baseline.",
                                        designEffect="Remeasure and paint eligible captions inheriting this field.")
                        observation = shared_checks.get((id_, field, state, scope), {})
                        journey = dict(contract=contract, editorJourney={**property_journey(contract, observation),
                                                                       "receipts": observation.get("receipts", [])})
                    if id_ in entries and field in {"text.scaleX", "text.scaleY"} and state == "normal" and scope == "instance":
                        observation = stock_scales.get((id_, field, state, scope), {})
                        contract = caption_typography_contract(field, baseline_fields[id_], recorded_originals.get(id_, {}),
                                                               appearance["heading"]["captionColours"], "Menu row", scope)
                        contract.update(editableWhen="Writable Main Menu caption in stopped Design, including its original Game Text Resource.",
                                        unit="scale factor", limits=[0.01, 16],
                                        designEffect="Change the glyph width or height and its measured geometry independently.")
                        checked = property_journey(contract, observation)
                        checked["receipts"] = observation.get("receipts", [])
                        journey = dict(contract=contract, editorJourney=checked)
                    if typography_owner and field == "text.size":
                        contract = journey["contract"]
                        contract["hitValidation"] = "A change to the effective Font Size must leave each linked actionable Content sample with positive hit dimensions in Element Bounds or Insets."
                        if scope == "instance":
                            observation = caption_observations.get((id_, field, state, scope), {})
                            checked = journey["editorJourney"]
                            if observation:
                                checked["verified"] = sorted(set(checked["verified"]) | set(observation["verified"]))
                                checked.update(outcome="Partial", receipts=observation["receipts"])
                    witness = None
                    if supported and observations.get("outcome")=="Passed":
                        if part=="entry/1":
                            witness = {"layout.x":"preview-sizes","layout.y":"number-entry","text.scaleX":"options-row"}.get(field)
                        if part=="image/vc_logo" and field=="layout.x":
                            witness = "embedded-logo"
                    hierarchy_field = field in {"core.parent", "core.order"} and family != "Screen"
                    if hierarchy_field:
                        option_checks = hierarchy_options.get((id_, field, state, scope), [])
                        label = hierarchy_observations.get((id_, field))
                        hierarchy_checks_seen = [label] if label else []
                        container_check = container_observations.get((id_, field))
                        if container_check:
                            hierarchy_checks_seen.append(container_check)
                        if fixed_backdrop_parent:
                            pending = [] if container_check else ["Inspect the fixed Screen parent with an available Container."]
                        elif mode == "read":
                            pending = [] if hierarchy_checks_seen else ["Inspect the guarded source property on this candidate."]
                        elif field == "core.parent":
                            if container_check:
                                pending = ["Verify all remaining compatible parents, edit scopes and rejected destinations."]
                            else:
                                pending = ["Exercise compatible Container/Group insertion and transformed reparenting."]
                        else:
                            pending = ["Verify ordering across all compatible visual parents."]
                        for check in option_checks:
                            hierarchy_checks_seen.append(check["id"] + (" on " + check["parent"] if check.get("parent") else ""))
                        if option_checks:
                            pending = []
                            if field == "core.order" and mode == "edit":
                                parents = {c.get("parent") for c in option_checks}
                                if MAIN_MENU not in parents:
                                    pending.append("Verify the sibling position on the Screen.")
                                if part != "backdrop" and not any(p and p.startswith(MAIN_MENU + "/instance/") for p in parents):
                                    pending.append("Verify the sibling position inside a Container.")
                        receipts = []
                        for receipt in ([hierarchy_area] if label else []) + ([container_area] if container_check else []) + [c["receipt"] for c in option_checks]:
                            if receipt not in receipts:
                                receipts.append(receipt)
                        journey = dict(contract=dict(control="Fixed Screen parent" if fixed_backdrop_parent else "Readout" if mode == "read" else
                            "Parent choice" if field == "core.parent" else "Integer sibling position",
                            scope=scope, reset=None if mode == "read" else "Original or Creation Defaults",
                            designEffect=fields[field]["observation"]),
                            editorJourney=dict(outcome=("Partial" if pending else "Passed") if hierarchy_checks_seen else "Pending",
                                               verified=hierarchy_checks_seen, pending=pending, receipts=receipts))
                    identity_readout = mode=="read" and (field in provenance or field=="core.parent")
                    identity_proven = identity_readout and id_ in checked_owners and not fixed_backdrop_parent
                    source_readout = (registered_role or frame_readout or highlight_readout or cursor_readout or heading_readout or backdrop_phase or blend_readout or field==resolved_caption and family in {"Button","Text"}
                                      or field==source_size and family=="Image" or field in placement_readouts)
                    source_verified = ((id_,field) in source_pairs or (frame_readout or highlight_readout or cursor_readout or heading_readout or backdrop_phase or blend_readout or field==source_size) and
                                       bool(tested_fields.get((id_,field), {}).get("verified")) or registered_role and
                                       bool(typography_checks.get((id_,field,state,scope))))
                    runtime_applicable = mode=="edit" or (mode=="read" and not identity_readout
                        and field!=source_size and field not in placement_readouts and not fixed_logo_placement and not image_placement and not heading_readout)
                    # The pre-inventory inspector displayed the descriptor on
                    # four selectable elements and the screen. Its Source ID
                    # readout appeared on the screen and the two unedited rows.
                    earlier_readout = mode=="read" and (
                        field=="core.descriptor" and part in {"","entry/0","entry/1","entry/2","image/vc_logo"} or
                        field=="core.id" and part in {"","entry/0","entry/2"})
                    numeric_witness = witness if witness in embedded_check_ids else None
                    new_row = supported and id_ in observed_rows and field in {"layout.x","layout.y","text.scaleX"}
                    cursor_proof = cursor_part_observations.get((id_,field,state,scope))
                    if cursor_proof:
                        observed = journey.setdefault("editorJourney", {})
                        for facet in ("verified", "listedOptions", "options"):
                            observed[facet] = sorted(set(observed.get(facet, [])) | set(cursor_proof[facet]))
                        observed["receipts"] = cursor_proof["receipts"]
                        if observed.get("outcome", "Pending") == "Pending":
                            observed["outcome"] = "Partial"
                    observed_inspector = inspector_observations.get((id_, field, state, scope))
                    if observed_inspector:
                        previous = journey.get("editorJourney", {})
                        if blend_readout and {"control", "effective-value", "read-only", "search", "zero-writes"} <= set(observed_inspector["verified"]):
                            source_verified = True
                            previous = {**previous, "outcome": "Passed"}
                        evidence = {
                            "verified": sorted(set(previous.get("verified", ())) | set(observed_inspector["verified"])),
                            "options": sorted(set(previous.get("optionsExercised", ())) | set(observed_inspector["options"])),
                            "listedOptions": sorted(set(previous.get("optionsListed", ())) | set(observed_inspector["listedOptions"])),
                        }
                        contract = journey.get("contract", {})
                        if mode == "edit" and {"control", "reset", "calculatedIn"} <= contract.keys():
                            merged = property_journey(contract, evidence)
                        else:
                            merged = {**previous, "outcome": previous.get("outcome", "Partial"),
                                      "verified": evidence["verified"]}
                            if merged["outcome"] == "Pending":
                                merged["outcome"] = "Partial"
                        prior_receipts = previous.get("receipts", [])
                        merged["receipts"] = prior_receipts + [r for r in observed_inspector["receipts"] if r not in prior_receipts]
                        journey["editorJourney"] = merged
                    source_style_scope = id_ in source_styles and scope == "shared-definition"
                    source_style_control = source_style_scope and field in source_styles[id_]
                    if source_style_scope:
                        registered_numeric = False
                        if source_style_control:
                            # Source-owner fields are inventoried in instance then shared scope.
                            instance = bindings[-1]
                            assert (instance["owner"],instance["field"],instance["state"],instance["scope"]) == (id_,field,state,"instance")
                            recorded = instance["contract"]
                            control = recorded["control"]
                            if field == "surface.backImage":
                                control = "ImageResourcePicker"
                            elif "NumberField" in control:
                                control = "PropertyNumberField / calculated readout" if field in ("layout.width","layout.height") else "PropertyNumberField"
                            registered_numeric = "NumberField" in control
                            contract = {key:recorded[key] for key in ("options","unit","limits","designEffect","requiredFacets") if key in recorded}
                            contract.update(control=control,default="Captured value or original",scope=scope,
                                            reset="Reset to Creation Defaults",calculatedIn=recorded.get("calculatedIn",[]) if field in ("layout.width","layout.height") else [],
                                            immediate=control in ("Switch","ToggleGroup"),
                                            dependentFields=field in {"layout.sizing","surface.fill","surface.border","sp.highlight.geometry","highlight.shadow","image.address"})
                            journey=dict(contract=contract,editorJourney=property_journey(contract,source_style_observations.get((id_,field,scope),{})))
                        else:
                            journey=dict(editorJourney=dict(outcome="Pending",verified=[],pending=["Implement and observe this source-owned shared property."]))
                    if shared_association and id_ in source_styles:
                        observed=source_style_observations.get((id_,field,scope),{})
                        journey["editorJourney"]=dict(outcome="Partial" if observed else "Pending",verified=observed.get("verified",[]),
                                                       pending=["Verify compatible creation, association and recovery."])
                    linked_heading = linked_heading_checks.get((id_, field, state, scope))
                    if linked_heading:
                        progress = journey.setdefault("editorJourney", {})
                        progress["verified"] = sorted(set(progress.get("verified", [])) | set(linked_heading["verified"]))
                        progress["receipts"] = [*progress.get("receipts", []), *linked_heading["receipts"]]
                        if progress.get("outcome", "Pending") == "Pending":
                            progress["outcome"] = "Partial"
                    if field in {"core.name", "editor.lock"} and scope == "editor":
                        name_field = field == "core.name"
                        observation = metadata_checks.get((id_, field))
                        receipt = name_area if name_field else lock_area
                        contract = (dict(control="Input", scope=scope, default=owner["name"], limits=[1, 128],
                                         unit="Unicode scalar values", reset="Restore Original Name",
                                         editableWhen="Writable owner in stopped Design",
                                         designEffect="Rename the tree and inspector owner while preserving its drawn content and bindings.")
                                    if name_field else dict(control="Switch", scope=scope, options=["Off", "On"],
                                         default=False, immediate=True, reset="Explicit unlock",
                                         editableWhen="Stopped Design without a locked enclosing owner",
                                         designEffect="Protect the owner's editable fields while retaining inspection."))
                        verified = observation["verified"] if observation else []
                        pending = [] if name_field and observation else (
                            ["Verify protected geometry and hierarchy commands, inherited locks and safe navigation where applicable."]
                            if observation else ["Complete the stopped owner journey."])
                        journey = dict(contract=contract, editorJourney=dict(
                            outcome=("Partial" if pending else "Passed") if observation else "Pending",
                            verified=verified, pending=pending, receipts=[receipt] if observation else []))
                    if scope == "editor" and field == "editor.visible":
                        visibility_observation = metadata_checks.get((id_, field))
                        if visibility_observation:
                            contract = image_geometry_contract(field, image_geometry["visibility"][field],
                                                               recorded_originals.get(id_, {}), scope, part)
                            journey = dict(contract=contract, editorJourney={
                                **property_journey(contract, visibility_observation), "receipts": [visibility_area]})
                    if scope == "editor" and field == "editor.lock" and id_ in inherited_locks:
                        observed = journey["editorJourney"]
                        observed["verified"] = [*observed["verified"], *inherited_locks[id_]["verified"]]
                        observed["receipts"].append(inherited_area)
                        observed["outcome"] = "Partial"
                        observed["pending"] = ["Check remaining direct lock commands and applicable gestures on this owner."]
                    bound_visual_state = visual_state and state != "normal"
                    if bound_visual_state:
                        registered_numeric = field == "surface.opacity"
                        contract = dict(scope=scope, control="PropertyNumberField" if registered_numeric else "ReUI Base Color Picker",
                                        setterKey=f"state.{state}.{field}", default="Inherit lower active state",
                                        calculatedIn=[],
                                        editableWhen="Eligible Image or Text with an assigned Action, or its reusable definition, with this paint channel enabled.",
                                        reset="Restore Original or Creation Defaults, or remove the instance difference with Reset to Shared.",
                                        designEffect="Apply to this owner in the isolated state sample and the bound focus, pointer or keyboard interaction.")
                        observation = visual_action_observations.get((id_, field, state, scope), {})
                        tested_state = (registered_numeric and state == "focused" and scope == "instance"
                                        or state == "hovered" and field in {"image.tint", "text.color"})
                        cases = ["editor/visual-actions"] if tested_state else []
                        journey = dict(contract=contract, editorJourney=dict(
                            property_journey(contract, observation), receipts=observation.get("receipts", []), testCases=cases))
                    if identity_proven or (id_, field) in source_pairs:
                        proofs = ([{key: receipt[key] for key in ("path", "candidate", "sha256", "current")}
                                   for receipt in identity_receipts if id_ in receipt["owners"]] if identity_proven else
                                  [receipt for receipt, checks in ((source_area, source_checks), (placement_area, placement_checks))
                                   if any(check.get("id") == "original-source-value" and
                                          (check.get("owner"), check.get("field")) == (id_, field) for check in checks)])
                        observed = journey.setdefault("editorJourney", {})
                        observed["receipts"] = [*observed.get("receipts", []), *proofs]
                    bindings.append(dict(owner=id_,field=field,state=state,scope=scope,access=mode,
                        consumer=consumer(family, field, mode),registeredNumericConsumer=registered_numeric,
                        identityReadout=identity_readout,readoutProven=(identity_proven or source_verified or
                            hierarchy_field and mode == "read" and journey["editorJourney"]["outcome"] == "Passed" or
                            (fixed_logo_placement or image_placement) and journey["editorJourney"]["outcome"]=="Passed"),
                        nameConsumer=field=="core.name",lockConsumer=field=="editor.lock",
                        editorImplementation=("Implemented" if source_style_control else "Open") if source_style_scope else "Implemented" if supported or registered_geometry or registered_caption or registered_colour or registered_resource or registered_tint or registered_backdrop_colour or backdrop_motion or registered_face or registered_state_font or registered_frame or shared_frame or registered_highlight or registered_cursor or heading_property or caption_typography or identity_readout or source_readout
                            or shared_association or shared_font or font_axis or shared_caption_paint or shared_metric or shared_wrap or caption_effect or shared_image or shared_content or caption_position or caption_size or owned_image_size or image_placement or geometry_spec or caption_limit or caption_anchor or backdrop_overflow or backdrop_size or backdrop_anchor or caption_transform or backdrop_transform or registered_rectangle or shared_padding or caption_overflow
                            or hierarchy_field or registered_interaction or visual_condition or registered_button or bound_visual_state or derived_image_size or field in {"core.name","editor.lock"} else "Open",
                        editorVerification="Passed" if identity_proven or source_verified else journey.get("editorJourney",{}).get("outcome","Pending"),
                        runtimeIntegration=("Partial" if supported and part.startswith("entry/") and field in {"layout.x","layout.y"}
                            else "Implemented" if supported and part not in {"heading", "backdrop", "backdrop/image"} and field in {"layout.x","layout.y","text.scaleX"}
                            else "Open" if runtime_applicable else "Not Applicable"),
                        runtimeVerification="Pending" if runtime_applicable else "Not Applicable",
                        preInventoryConsumer=(supported and part in {"image/vc_logo","entry/1"} and
                            field in {"layout.x","layout.y","text.scaleX"}) or earlier_readout,
                        observedEdit="main-menu-rows" if new_row else numeric_witness,
                        **journey,
                        validatedDevelopmentEvidence=identity_proven or source_verified or bool(journey.get("editorJourney",{}).get("verified")
                            or new_row and row_current
                            or field=="core.name" and id_ in named_owners and name_current
                            or field=="editor.lock" and id_ in locked_owners and lock_current)))
    stock_inspector = list(stock_inspector_bindings(
        [MAIN_MENU + ("/" + owner["path"] if owner["path"] else "") for owner in owners],
        entries, appearance["states"], fields, accepted, latest))
    bindings.extend(stock_inspector)
    used.update(binding["field"] for binding in stock_inspector)
    counts = Counter(b["access"] for b in bindings)
    presentations = field_decisions(load(CATALOGUE / "inspector-presentation.json"))
    for field in used:
        decision = presentations[field]
        fields[field]["presentation"] = dict(group=decision["fields"][0], treatment=decision["treatment"],
                                            originalDeliveryRequirement=f"A/phase/{decision['firstPhase']}", case=decision["case"])
    cursor = load(CATALOGUE / "main-menu-appearance.json")["cursor"]
    for group in cursor["geometryPresentation"].values():
        for binding in bindings:
            field = binding["field"]
            if (binding["owner"] != cursor[group["owner"]] or binding["scope"] not in group["scopes"]
                    or field not in group["fields"]):
                continue
            axis = group["fields"][field]
            binding["contract"].update(section=group["section"], order=group["order"], compound=group["label"],
                childOrder=list(group["fields"]).index(field), label=axis["label"], marker=axis["marker"],
                control="CompoundProperty / PropertyNumberField", unit="px", precision=2, coordinateSpace=group["space"],
                valueSource="Definition field or linked instance" if binding["scope"]=="shared-definition" else "Effective instance field",
                transaction="shared-set" if binding["scope"]=="shared-definition" else "set",
                reset="Creation Defaults" if binding["scope"]=="shared-definition" else
                      "Original or Shared" if "shared-definition" in group["scopes"] else "Original",
                narrow="Stack children in their original order when both number fields no longer fit.")
    return dict(screen=MAIN_MENU,profile=load(CATALOGUE/"wasm-menus.json")["profile"],
        specification=specification,
        evidenceEnvironmentError=evidence_error,
        historicalCoverageSpecification=coverage.get("productEvidenceSpecification", coverage["specification"]),
        owners=owners,fields={f:fields[f] for f in sorted(used)},bindings=bindings,
        counting="One row per distinct owner, canonical field, applicable state and edit scope. Original/default is the reset source, not another editable slot. Guards in the field's domain still apply.",
        counts=dict(bindings=len(bindings),owners=len(owners),access=dict(counts),
            registeredNumericConsumers=sum(b["registeredNumericConsumer"] for b in bindings),
            preInventoryConsumers=sum(b["preInventoryConsumer"] for b in bindings),
            workingConsumers=sum(b["editorImplementation"]=="Implemented" for b in bindings),
            editorVerified=sum(b["editorVerification"]=="Passed" for b in bindings),
            editorPartiallyVerified=sum(b["editorVerification"]=="Partial" for b in bindings),
            runtimeVerified=sum(b["runtimeVerification"]=="Passed" for b in bindings),
            editorNameConsumers=sum(b["nameConsumer"] for b in bindings),
            currentlyProvenReadouts=sum(b["readoutProven"] for b in bindings),
            observedWithValidEvidence=sum(b["validatedDevelopmentEvidence"] for b in bindings),
            independentlyObservedNumericEdits=sum(bool(b["observedEdit"]) for b in bindings)),
        numericEvidence=dict(run=observations.get("run"),build=observations.get("studio"),engine=observations.get("engine"),
            path="out/test-runs/embedded-engine/observations.json",currentStudioBuild=False),
        readoutEvidence=dict(current=bool(checked_owners),receipts=identity_receipts),
        sourceEvidence=source_area, placementEvidence=placement_area, captionAnchorEvidence=caption_anchor_area, captionTransformEvidence=transform_area, screenLayoutEvidence=layout_area,
        sizingEvidence=sizing_area, captionBoundsEvidence=caption_bounds_area, hitAreaEvidence=hit_area,
        paddingEvidence=padding_area, captionEvidence=caption_area, appearanceEvidence=appearance_area,
        logoAppearanceEvidence=logo_appearance_area,
        backdropOpacityEvidence=backdrop_opacity_area,
        backdropTintsEvidence=backdrop_tints_area,
        backdropMotionEvidence=backdrop_motion_area, backdropTransformEvidence=backdrop_transform_area, backdropAnchorEvidence=backdrop_anchor_area, backdropSizeEvidence=backdrop_size_area, backdropPaddingEvidence=backdrop_padding_area, backdropOverflowEvidence=backdrop_overflow_area,
        frameEvidence=frame_area, sharedFrameEvidence=shared_frame_area, hierarchyEvidence=hierarchy_area, containerEvidence=container_area,
        hierarchyOptionObservations=[check for checks in hierarchy_options.values() for check in checks],
        hierarchySelectionObservations=hierarchy_selections,
        highlightEvidence=highlight_area,
        cursorEvidence=cursor_area, headingEvidence=heading_area, headingTypographyEvidence=heading_typography_area,
        authoredCaptionTypographyEvidence=authored_typography_area,
        authoredRowTypographyEvidence=row_typography_area,
        headingResourceTypographyEvidence=heading_resource_area,
        resourceTypographyEvidence=resource_typography_area,
        imageLayoutEvidence=image_layout_area,
        imageGeometryEvidence=image_geometry_area,
        navigationSelectionObservations=[dict(check, receipt=focus_selection_receipt) for check in focus_selection_checks
                                         if check.get("scope") == "selection" and check.get("owners")
                                         and check.get("id") in {"selection-focus-order", "selection-focus-direction"}],
        captionSelectionObservations=[dict(check, receipt=caption_selection_receipt) for check in caption_selection_checks
                                      if check.get("scope") == "selection" and len(check.get("owners", [])) > 1
                                      and check.get("id") in {"selection-caption-mode", "selection-caption-wording",
                                                              "selection-caption-resource", "selection-caption-linked"}],
        interactionEvidence=interaction_area, visualConditionEvidence=visual_condition_area,
        buttonAppearanceEvidence=button_area,
        buttonSelectionObservations=[dict(check, receipt=button_selection_receipt) for check in button_selection_checks
                                     if check.get("scope") == "selection" and len(check.get("owners", [])) > 1
                                     and check.get("id") in {"selection-button-style", "selection-button-surface",
                                                             "selection-button-transition", "selection-button-linked", "selection-mixed-fill"}],
        authoredButtonAppearance=dict(
            presets=["button", "menu-text-button"], sourceOwners=sorted(entries),
            fields=sorted(button_fields), stateFields=button_catalogue["stateFields"],
            composition=dict(fields=sorted(artwork_composition), states={"button.arrange":["normal"], "button.gap":["normal"], "image.tint":["normal", *states]},
                             scopes=["instance", "selection", "shared-definition"], eligible="Button Image and caption, separated layout for spacing",
                             receipt=composition_area,
                             observations=[c for c in composition_checks if c.get("id") in {"artwork-composition", "source-pair-guard"}],
                             runtimeVerification="Pending"),
            mask=dict(field="image.mask", specificationLine=fields["image.mask"]["line"], eligible="Assigned image on a Button with artwork",
                      scopes=["instance", "selection", "shared-definition"], states=["normal", *states],
                      receipt=artwork_mask_area,
                      observations=[c for c in artwork_mask_checks if c.get("id") in {"artwork-mask", "source-mask-guard"}],
                      runtimeVerification="Pending"),
            imageLayout=dict(fields=sorted(artwork_layout), eligible="Assigned Button Image with a decoded source region",
                             scopes=["instance", "selection", "shared-definition"], appliesToStates=["normal", *states],
                             receipt=artwork_layout_area,
                             observations=[c for c in artwork_layout_checks if c.get("id") in {"artwork-layout", "source-layout-guard"}],
                             runtimeVerification="Pending"),
            textureCoordinates=dict(fields=sorted(artwork_uvs), eligible="A Button with a resolved Button Image in any state",
                                    scopes=["instance", "selection", "shared-definition"], appliesToStates=["normal", *states],
                                    receipt=artwork_uv_area,
                                    observations=[c for c in artwork_uv_checks if c.get("id") in {"artwork-uv", "source-uv-guard"}],
                                    runtimeVerification="Pending"),
            sampling=dict(fields=["image.filter", "image.address"], eligible="A Button with a resolved Button Image in any state",
                          scopes=["instance", "selection", "shared-definition"], appliesToStates=["normal", *states],
                          receipt=artwork_sampling_area,
                          observations=[c for c in artwork_sampling_checks if c.get("id") in {"artwork-sampling", "source-sampling-guard"}],
                          runtimeVerification="Pending"),
            sourceRasterSize=dict(field=source_size, specificationLine=fields[source_size]["line"],
                                  eligible="A resolved Button Image on an artwork-bearing Button",
                                  scopes=["instance", "selection", "shared-definition"], states=["normal",*states],
                                  receipt=artwork_size_area,
                                  observations=[c for c in artwork_size_checks if c.get("id") in {"artwork-source-size", "source-artwork-guard"}],
                                  runtimeVerification="Pending"),
            evidence=[check for check in button_observations.values() if "/instance/" in check["owner"]],
            runtimeVerification="Pending"),
        authoredButtonInteraction=dict(
            preset="menu-text-button", scope="instance", reset="Reset to Creation Defaults",
            fields=sorted((INTERACTION_FIELDS.keys() - {"focus.initial"}) | SOURCE_ACTION_FIELDS),
            evidenceOwners=sorted({owner for owner, field in interaction_observations
                                   if owner and "/instance/" in owner and field in INTERACTION_FIELDS}),
            runtimeVerification="Pending"),
        sharedImageEvidence=shared_image_area, sharedCursorPartEvidence=shared_cursor_area, sharedShadowOffsetEvidence=shadow_offset_area,
        imageResourceEvidence=image_resource_area, importedImageEvidence=imported_image_area,
        imageTintEvidence=image_tint_area,
        fontSizeEvidence=font_size_area, fontFamilyEvidence=font_family_area, stateTypographyEvidence=state_font_area,
        sharedTypographyEvidence=shared_typography_area, sharedCaptionMetricEvidence=shared_metrics_area,
        sharedCaptionLayoutEvidence=shared_layout_area,
        sharedCaptionEffectsEvidence=shared_effects_area, sharedHeadingPassEvidence=shared_pass_area,
        sharedCaptionFontHitEvidence=shared_hit_area,
        scopedCaptionObservations=[dict(owner=owner, field=field, state=state, scope=scope, **observation)
            for (owner, field, state, scope), observation in shared_property_observations(*caption_areas).items()],
        authoredCaptionLayoutObservations=[dict(owner=owner, field=field, state=state, scope=scope, **observation)
            for (owner, field, state, scope), observation in shared_checks.items()
            if "/instance/" in owner and field in SHARED_CAPTION_LAYOUT and scope == "shared-definition"],
        editorMetadataEvidence=dict(names=name_area, locks=lock_area, visibility=visibility_area, inheritedLocks=inherited_area,
                                    inheritedOwners=list(inherited_locks.values()),
                                    createdOwners=[c for c in metadata_checks.values() if c.get("preset")]),
        rowEvidence=dict(path=str(row_proof.relative_to(ROOT)),build=row_run.get("studio"),engine=row_run.get("engine"),current=row_current),
        nameEvidence=dict(path=str(name_proof.relative_to(ROOT)),build=name_run.get("studio"),current=name_current),
        lockEvidence=dict(path=str(lock_proof.relative_to(ROOT)),build=lock_run.get("studio"),current=lock_current),
        exclusions={"menu.declaredAlign":"Specializes text.align on each source row.",
            "menu.leftRightHelp":"No shared helper on the active Main Menu paths (Prompt.md START_MENU).",
            "layout.margin*":"Stock rows and framing are not children of an authored flow layout.",
            "state.pending/capturing/error/checked":"No settings application, binding capture, error or toggle provider on the three menu routes.",
            "sprite shadows":"Cursor uses one mouse/mousea resource for both draws.",
            "selection colours":"Batch editing over existing paint fields; no second property.",
            "setting.*, meter.*, list.*":"No setting, meter or list provider in the compiled three rows."})


def consumer(family, field, mode):
    if mode=="read":
        return "Selected source/provider → document model → Properties"
    if mode=="editor":
        return "Document workspace → Elements, Design and Properties"
    if field.startswith(("input.","focus.","behavior.","runtime.")):
        return "Document and authoring service → Design picking and real CMenuManager input/Action"
    if family in {"Button","Text"}:
        return "Document and authoring service → text/layout presenter → Design and reVC frontend"
    return "Document and authoring service → "+family+" presenter → Design and reVC frontend"


OWNER_FAMILY = {
    "Text": 1, "Image": 2, "Panel": 3, "Rectangle": 3, "Polygon": 4, "Shadow": 4,
    "Button": 5, "Menu Text": 5, "Toggle": 6, "Choice Selector": 7, "Slider": 8,
    "Segmented Meter": 8, "Progress": 9, "List": 10, "Scrollbar": 11, "Save Slot": 12,
    "Key Binding Table": 13, "Key Capture Field": 13, "Binding Row": 13, "Skin List": 14,
    "3D Preview": 14, "Radio Selector": 15, "Statistics": 16, "Briefs": 16, "Game Map": 17,
    "Map Legend": 17, "Marker Group": 17, "Crosshair": 17, "Controller Diagram": 18,
    "Message": 19, "Highlight": 20, "Cursor": 21, "Container": 22, "Backdrop": 23,
    "Stage": 24,
}

# Studio facilities are developer-owned surfaces, not game documents. Point
# to their real entry point and keep pending interfaces explicit.
SURFACES = {
    "shell": ("Application Window, Menu Bar and Toolbar", "src/studio/renderer/studio.tsx"),
    "connection": ("Connect Game and Native File Pickers", "src/studio/renderer/connect-dialog.tsx"),
    "documents": ("Documents and Tabs", "src/studio/renderer/documents.tsx"),
    "elements": ("Elements", "src/studio/renderer/features/interface-tool/elements/elements.tsx"),
    "properties": ("Properties and Actions Inspector", "src/studio/renderer/element-properties.tsx"),
    "assets": ("Assets and Shared Designs", "src/studio/renderer/assets-browser.tsx"),
    "design": ("Design, Selection, Alignment, Snapping, Zoom and Pan", "src/studio/renderer/design-canvas.tsx"),
    "navigation": ("Navigation Map", "src/studio/renderer/navigation-map.tsx"),
    "history": ("History, Persistence and Recovery", "src/studio/renderer/history.tsx"),
    "insert": ("Add Element", "src/studio/renderer/preset-insertion.ts"),
    "resources": ("Image and Resource Pickers", "src/studio/renderer/image-resource-picker.tsx"),
    "fonts": ("Font Picker", "src/studio/renderer/font-family-picker.tsx"),
    "colour": ("Colour Picker", "src/studio/renderer/components/ui/color-picker.tsx"),
    "language": ("Game Language", "src/services/connect.py"),
    "view-options": ("View Options, Preview State and Drawing Guides", "src/studio/renderer/drawing-guides.tsx"),
    "diagnostics": ("Diagnostics and Service Boundary", "src/studio/main/index.cjs"),
    "embedded": ("Embedded Play Game", "src/studio/runtime-host/server.cjs"),
    "export": ("Web ZIP Export", None),
}

LIFECYCLE = {
    "LoadingScreen": ("Loading and Startup Artwork", "engine/revc/src/core/main.cpp:653", {
        "image": ("Image", "LoadSplash", {"sp.loading.image":"LOADSC0 unless RANDOMSPLASH", "sp.loading.imageTint":[255,255,255,255]}),
        "progress": ("Progress", "NumberOfChunksLoaded / TOTALNUMCHUNKS", {"sp.loading.value":0, "sp.loading.left":40,
            "sp.loading.right":40, "sp.loading.randomRun":440, "sp.loading.bottom":14, "sp.loading.height":5}),
        "progress/border": ("Rectangle", "CSprite2d::DrawRect", {"sp.loading.border":[40,53,68,255], "sp.loading.borderThickness":1}),
        "progress/track": ("Rectangle", "CSprite2d::DrawRect", {"sp.loading.track":[155,50,125,255]}),
        "progress/fill": ("Rectangle", "CSprite2d::DrawRect", {"sp.loading.fill":[255,150,225,255]}),
        "status/primary": ("Text", "CHATTYSPLASH str1", {"sp.loading.status1":None, "sp.loading.status":[255,255,255,255]}),
        "status/secondary": ("Text", "CHATTYSPLASH str2", {"sp.loading.status2":None, "sp.loading.statusGap":22}),
    }),
    "LoadingIslandScreen": ("Island Loading Splash", "engine/revc/src/core/main.cpp:761", {
        "image": ("Image", "LoadSplash(nil)", {"sp.loading.islandImage":"Reuse current splash", "sp.loading.imageTint":[255,255,255,255]}),
        "background": ("Rectangle", "CSprite2d::DrawRect", {"surface.color":[0,0,0,255]}),
    }),
    "PlayMovieInWindow": ("Opening Movies", "engine/revc/src/skel/win/win.cpp:2289", {
        "movie": ("Movie", "Windows startup lifecycle", {"sp.startup.movie":["movies/Logo.mpg", "movies/GTAtitles.mpg"]}),
    }),
}

DEVELOPMENT_SEQUENCE = (
    MAIN_MENU, "MENUPAGE_NEW_GAME", "MENUPAGE_OPTIONS", "MENUPAGE_SOUND_SETTINGS", "MENUPAGE_DISPLAY_SETTINGS",
    "MENUPAGE_GRAPHICS_SETTINGS", "MENUPAGE_CONTROLLER_PC", "MENUPAGE_MOUSE_CONTROLS", "MENUPAGE_KEYBOARD_CONTROLS",
    "MENUPAGE_SKIN_SELECT", "MENUPAGE_PAUSE_MENU", "MENUPAGE_NEW_GAME_RELOAD", "MENUPAGE_CHOOSE_LOAD_SLOT",
    "MENUPAGE_LOAD_SLOT_CONFIRM", "MENUPAGE_LOADING_IN_PROGRESS", "MENUPAGE_LOAD_FAILED", "MENUPAGE_CHOOSE_SAVE_SLOT",
    "MENUPAGE_SAVE_OVERWRITE_CONFIRM", "MENUPAGE_SAVING_IN_PROGRESS", "MENUPAGE_SAVE_SUCCESSFUL", "MENUPAGE_SAVE_CUSTOM_WARNING",
    "MENUPAGE_SAVE_CHEAT_WARNING", "MENUPAGE_SAVE_UNUSED", "MENUPAGE_SAVE_FAILED", "MENUPAGE_SAVE_FAILED_2",
    "MENUPAGE_CHOOSE_DELETE_SLOT", "MENUPAGE_DELETE_SLOT_CONFIRM", "MENUPAGE_DELETING_IN_PROGRESS", "MENUPAGE_DELETE_SUCCESSFUL",
    "MENUPAGE_STATS", "MENUPAGE_BRIEFS", "MENUPAGE_MAP", "HUD", "MENUPAGE_MISSION_RETRY", "MENUPAGE_EXIT", "MENUPAGE_OUTRO",
    *LIFECYCLE,
)


def raw_screen_declarations(lines):
    start = lines.index('<a id="screen-inventory"></a>')
    entries = {}
    current_screen = None
    for number, line in enumerate(lines[start:], start + 1):
        if line.startswith("### ") and entries:
            break
        marker = re.fullmatch(r"#### `([A-Z][A-Z_0-9]+)`", line)
        if marker:
            current_screen = "MENUPAGE_" + marker[1]
            entries[current_screen] = {"line": number}
        if current_screen and line.startswith("**Rendered parts.**"):
            entries[current_screen]["renderer"] = line.removeprefix("**Rendered parts.** ")
    return entries


def binding_record(owner, field, scope, contract, fields, *, access="edit", state="normal", implementation="Source registered"):
    canonical = fields.get(field, {})
    runtime = not field.startswith(("core.", "editor."))
    return dict(owner=owner["id"], field=field, scope=scope, state=state, access=access,
                requirement=canonical.get("requirement"), specificationLine=canonical.get("line"),
                contract=contract, consumer=owner.get("source"), editorImplementation=implementation,
                editorVerification="Pending", runtimeIntegration="Open" if runtime else "Not Applicable",
                runtimeVerification="Pending" if runtime else "Not Applicable")


def owner_bindings(owner, originals, definitions, fields, *, preset=None):
    id_ = owner["id"]
    defaults = originals.get(id_, {})
    output = {}

    def add(field, scope, contract, access="edit", state="normal"):
        output[field, scope, state] = binding_record(owner, field, scope, contract, fields, access=access, state=state)

    def authored_contract(field, spec, *, shared=False):
        contract = {key: value for key, value in spec.items() if key != "original"}
        contract["default"] = defaults.get(field, spec.get("original"))
        contract["reset"] = ("Reset to Creation Defaults" if preset or shared else "Reset to Original or applicable Shared Design")
        presentation = definitions.get(field) or definitions.get(field.split(".", 2)[-1] if field.startswith("state.") else field)
        if presentation:
            contract["presentation"] = presentation["fields"][0]
        contract["persistence"] = "Shared Design definition" if shared else "Authoring journal"
        return contract

    for readout in owner.get("readouts", []):
        add(readout["id"], "source", {"control": "Readout", "default": readout["value"]}, "read")
    if preset or id_ in authoring.SOURCE_NAME_OWNERS:
        add("core.name", "editor", {"default": owner["name"], "reset": "Original or Creation Defaults"}, "editor")
    if authoring.has_menu_editor_flags(id_) or preset:
        for field, default in (("editor.lock", False), ("editor.visible", 1)):
            add(field, "editor", {"default": default, "persistence": "Document editor metadata"}, "editor")
    domain = authoring.numeric_fields(id_, preset)
    stored = domain.keys() | defaults.keys()
    kind = authoring.shared_kind(id_, preset)
    shared = authoring.shared_fields(kind) if kind else set()
    if not preset and kind not in authoring.SOURCE_STYLE:
        if kind == "image":
            shared = {target for field in shared if (target := authoring.shared_image_target(id_, field))}
        shared &= stored
    for field in sorted(stored | shared):
        spec = domain.get(field, {})
        state = "normal"
        canonical = field
        parts = field.split(".", 2)
        if len(parts) == 3 and parts[0] == "state":
            _, state, canonical = parts
        if canonical not in definitions:
            continue
        scope = "screen" if owner["kind"] == "screen" else "instance"
        if field in stored:
            add(canonical, scope, authored_contract(field, spec), state=state)
        if field in shared:
            add(canonical, "shared-definition", authored_contract(field, spec, shared=True), state=state)

    if setting := authoring.SETTING_ROWS.get(id_):
        options = [key for key, kind in authoring.SETTING_TYPES.items() if kind == setting["type"]]
        add(authoring.SETTING_FIELD, "instance", dict(control="Combobox", default=setting["id"], options=options,
            reset="Reset to Original", provider=setting, setter="src/services/authoring.py#validate_setting_assignment"))
    if entry := owner.get("entry"):
        action = entry["action"]
        if action not in {"MENUACTION_LABEL", "MENUACTION_NOTHING"}:
            for field in sorted(SOURCE_ACTION_FIELDS):
                value = {"behavior.action":action, "behavior.target":entry["target"], "behavior.trigger":"activate"}[field]
                assignable = action == "MENUACTION_CHANGEMENU" and field != "behavior.trigger"
                contract = interaction_contract(field, entry, "instance") if assignable else {"control": "Readout", "default": value}
                add(field, "instance", contract, "edit" if assignable else "read")
    return list(output.values())


def owner_record(row, originals, families):
    family = OWNER_FAMILY.get(row["type"])
    if row.get("entry", {}).get("saveSlotValue") in range(2, 10):
        family = 12
    elif row["type"] == "Menu Entry" and row.get("entry", {}).get("action") not in {None, "MENUACTION_NOTHING"}:
        family = 5
    defaults = originals.get(row["id"], {})
    values = {"creationDefaults" if row["kind"] == "instance" else "sourceDefaults": defaults}
    return {**row, **values, "family": families[family - 1]["requirement"] if family else None,
            "availability": "Source registered"}


def provider_owner(id_, parent):
    return dict(id=id_, screen=id_.partition("/")[0], parent=parent, kind="provider",
                name=id_.rsplit("/", 1)[-1], type="Text" if id_ in authoring.SOURCE_WORDING_KEYS else "",
                source=authoring.SOURCE_WORDING_KEYS.get(id_), children=[], readouts=[])


def authored_owner(id_, parent, preset, name):
    return dict(id=id_, screen=id_.partition("/")[0], parent=parent, kind="instance", name=name,
                type=authoring.PRESETS[preset]["type"].removesuffix("Element"), source="Creation Defaults",
                children=[], readouts=[])


def lifecycle_projection(id_, fields, families):
    name, source, parts = LIFECYCLE[id_]
    owners = [dict(id=id_, screen=id_, name=name, kind="lifecycle", type="Stage", source=source,
                   family=families[23]["requirement"], parent=None)]
    bindings = []
    readouts = {"sp.loading.value", "sp.loading.status1", "sp.loading.status2", "sp.startup.movie"}
    for path, (type_, consumer, defaults) in parts.items():
        owner = f"{id_}/{path}"
        parent_path = path.rpartition("/")[0]
        parent = id_ + "/" + parent_path if parent_path in parts else id_
        record = dict(id=owner, screen=id_, name=path, kind="source-part", type=type_, source=consumer,
                      family=families[OWNER_FAMILY.get(type_, 24) - 1]["requirement"], parent=parent, sourceDefaults=defaults)
        owners.append(record)
        bindings.extend(binding_record(record, field, "source" if field in readouts else "instance",
                        {"default": default, "renderer": source}, fields, access="read" if field in readouts else "edit",
                        implementation="Open") for field, default in defaults.items())
    return owners, bindings


def screen_features(owners, bindings, routes):
    core = defaultdict(set)
    specific = defaultdict(list)
    for binding in bindings:
        prefix = binding["field"].split(".", 1)[0]
        core[prefix].add(binding["owner"])
    for owner in owners:
        if owner.get("family"):
            specific[owner["family"]].append(owner["id"])
    return dict(core={key: sorted(values) for key, values in sorted(core.items())}, screenSpecific=dict(specific),
                crossScreen={route["id"]: route["target"] for route in routes})


def inventory(screen_id=None, *, authored_instances=None, accepted_editor=None):
    index = requirement_index()
    lines, coverage, specification, requirements, fields = index
    catalogue = load(CATALOGUE / "wasm-menus.json")
    compiled = {row["id"]: row for row in catalogue["screens"]}
    connected = {**compiled, authoring.HUD_CAPTIONS["screen"]["id"]: authoring.HUD_CAPTIONS["screen"]}
    declarations = raw_screen_declarations(lines)
    original_ids = [id_ for id_ in requirements if id_.startswith("A/family/")]
    presentation = load(CATALOGUE / "inspector-presentation.json")
    if original_ids != ["A/family/" + family["family"] for family in presentation["families"]]:
        raise ValueError("Reconcile the screen family projection with the original 24-family order")
    families = [{**family, "requirement": id_} for family, id_ in zip(presentation["families"], original_ids, strict=True)]
    definitions = field_decisions(presentation)
    source = json.loads(subprocess.check_output(["node", "tools/screen_owners.mjs"], cwd=CATALOGUE.parent.parent))
    originals = authoring.source_originals()
    owner_rows = {row["id"]: row for row in source["owners"]}
    parents = {**authoring.PARENTS, **{key: value[0] for key, value in authoring.PROMPT_RESOURCES.items()}}
    for id_ in sorted(set(parents) | set(originals)):
        if id_ not in owner_rows and "/" in id_ and id_.partition("/")[0] in connected:
            owner_rows[id_] = provider_owner(id_, parents.get(id_, id_.rsplit("/", 1)[0]))
    for id_, instance in (authored_instances or {}).items():
        if not authoring.authored_instance(id_) or instance.get("preset") not in authoring.PRESETS:
            raise ValueError("Use a validated Studio authoring snapshot with stable authored owner IDs")
        owner_rows[id_] = authored_owner(id_, instance["parent"], instance["preset"], instance["name"])
        owner_rows[id_]["preset"] = instance["preset"]
        originals[id_] = authoring.creation_defaults({"preset": instance["preset"], "creation": instance.get("creation", {})})
    by_screen = defaultdict(list)
    for row in owner_rows.values():
        by_screen[row["screen"]].append(owner_record(row, originals, families))
    routes = defaultdict(list)
    for edge in source["navigation"]["edges"]:
        routes[edge["source"]].append(edge)

    discovered = dict.fromkeys([*connected, *declarations, "MENUPAGE_DISABLED", *LIFECYCLE])
    sequence = [id_ for id_ in dict.fromkeys([*DEVELOPMENT_SEQUENCE, *discovered]) if id_ in discovered]
    if screen_id is not None and screen_id not in discovered:
        raise ValueError(f"Unknown source screen {screen_id}")
    screens = {}
    for order, id_ in enumerate(sequence):
        if screen_id is not None and id_ != screen_id:
            continue
        declaration = declarations.get(id_)
        menu = connected.get(id_)
        reason = {"MENUPAGE_LANGUAGE_SETTINGS": "Original Prompt excludes in-game language settings from the adapted product",
                  "MENUPAGE_NONE": "Source resolver sentinel with no independent screen renderer",
                  "MENUPAGE_DISABLED": "Source disabled sentinel with no document"}.get(id_)
        kind = "source-declaration" if not menu else "screen"
        name = menu["name"] if menu else id_
        if id_ in LIFECYCLE:
            kind = "lifecycle"
            name, source_path, _ = LIFECYCLE[id_]
            declaration = {"renderer": id_, "source": source_path}
        applicability = "Not Applicable" if reason else "Applicable" if menu or kind == "lifecycle" else "Review alternate profile"
        owners = by_screen[id_]
        status = dict(id=id_, name=name, order=order, kind=kind,
                      applicability=applicability, applicationReason=reason, inventoryComplete=False,
                      compiled=id_ in compiled, declaration=declaration, states=source["states"].get(id_, []),
                      routes=routes[id_], deliveryDependencies=coverage.get("screenDeliveryDependencies", {}).get(id_, ()),
                      sourceRequirements=[key for key, requirement in requirements.items()
                                          if key.startswith("A/section/") and declaration
                                          and declaration.get("line") in requirement["source"]])
        if id_ == MAIN_MENU:
            details = main_menu_details(index, compiled[MAIN_MENU], accepted_editor)
            # Keep its specialized stock contracts and enrich their owners from the
            # same selection projection used by every Studio document.
            stock = {MAIN_MENU + ("/" + entry["path"] if entry["path"] else ""): entry for entry in details.pop("owners")}
            owners = [{**owner, **stock.get(owner["id"], {}), "parent": owner["parent"]} for owner in owners]
            bindings = details["bindings"]
            for binding in bindings:
                field = details["fields"][binding["field"]]
                binding["requirement"] = field.get("requirement") or "A/case/" + field["presentation"]["case"]
            bindings.extend(binding for owner in owners if owner["id"] not in stock
                            for binding in owner_bindings(owner, originals, definitions, fields, preset=owner.get("preset")))
            details["counts"].update(bindings=len(bindings), owners=len(owners))
            screens[id_] = {**details, **status, "owners": owners,
                            "features": screen_features(owners, bindings, routes[id_])}
            continue
        if kind == "lifecycle":
            owners, bindings = lifecycle_projection(id_, fields, families)
        else:
            bindings = [binding for owner in owners for binding in owner_bindings(owner, originals, definitions, fields, preset=owner.get("preset"))]
        screens[id_] = {**status, "owners": owners, "bindings": bindings,
            "features": screen_features(owners, bindings, routes[id_]),
            "exclusions": {"screen": reason} if reason else {},
            "counts": {"owners": len(owners), "bindings": len(bindings)}}
    for screen in screens.values():
        # Review is tied to the enumerated source owners and binding identities.
        # Runtime observations and editor feedback do not change the review key.
        screen["inventoryFingerprint"] = fingerprint([
            catalogue["profile"], screen["id"], screen["applicability"], screen["declaration"], screen["states"], screen["routes"],
            screen["sourceRequirements"], screen["owners"],
            [{name: binding.get(name) for name in ("owner", "field", "state", "scope", "access", "requirement")}
             for binding in screen["bindings"]],
        ])
        review = coverage.get("screenEditorReviews", {}).get(screen["id"], {})
        reviewed = bool(review.get("review")) and review.get("inventoryFingerprint") == screen["inventoryFingerprint"]
        screen["inventoryComplete"] = reviewed and screen["applicability"] == "Applicable"
        if reviewed and screen["applicability"] == "Review alternate profile" and review.get("exclusionReason"):
            reason = review["exclusionReason"]
            screen.update(applicability="Not Applicable", applicationReason=reason, exclusions={"screen": reason})
    if screen_id:
        return screens[screen_id]
    surface_reviews = coverage.get("studioSurfaceReviews", {})
    surfaces = {id_: dict(id=id_, name=name, source=path,
                          inventoryComplete=(bool(surface_reviews.get(id_, {}).get("review"))
                                             and surface_reviews[id_].get("fingerprint") == fingerprint([id_, name, path, specification])),
                          inventoryFingerprint=fingerprint([id_, name, path, specification]),
                          stoppedEditorApplicable=id_ not in {"embedded", "export"},
                          implementation="Source registered" if path else "Deferred until Gate A")
                for id_, (name, path) in SURFACES.items()}
    features = {category: sorted({feature for screen in screens.values() for feature in screen["features"][category]})
                for category in ("core", "screenSpecific", "crossScreen")}
    features["system"] = ["installation", "source-catalogue", "authoring-journal", "electron-bridge",
                          "embedded-host", "diagnostics", "export", "release-verification"]
    reviewed = all(screen["inventoryComplete"] or screen["applicability"] == "Not Applicable" and screen["applicationReason"]
                   for screen in screens.values())
    reviewed &= bool(screens and surfaces) and all(surface["inventoryComplete"] for surface in surfaces.values()
                                                   if surface["stoppedEditorApplicable"])
    return dict(profile=catalogue["profile"], upstream=catalogue["upstream"], specification=specification,
                inventoryComplete=reviewed, screens=screens, surfaces=surfaces, families=families,
                fields=fields, features=features, presets=authoring.PRESETS, navigationNotices=source["navigation"]["notices"],
                counts=dict(screens=len(screens), compiledScreens=len(compiled), connectedScreens=len(connected),
                    surfaces=len(surfaces), families=len(families), owners=sum(s["counts"]["owners"] for s in screens.values()),
                    bindings=sum(s["counts"]["bindings"] for s in screens.values())))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("screen", nargs="?", help="Original screen ID")
    parser.add_argument("--authored-snapshot", type=Path, help="Explicit isolated authoring snapshot JSON")
    args = parser.parse_args()
    snapshot = load(args.authored_snapshot) if args.authored_snapshot else {}
    instances = {id_: record[authoring.INSTANCE] for id_, record in snapshot.get("overrides", {}).items()
                 if authoring.INSTANCE in record}
    report = inventory(args.screen, authored_instances=instances)
    if args.screen:
        print(json.dumps(report, indent=2))
    else:
        path = STATE / "screen-inventory.json"
        save(path, report)
        print(json.dumps({"output": str(path), **report["counts"]}))


if __name__ == "__main__":
    main()
