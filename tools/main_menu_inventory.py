"""Expand the Main Menu owners against Prompt.md and the verifier's field index."""
import hashlib
import json
from collections import Counter
from candidate import current, verification_identity

from storage import ROOT, STATE, save
from studio import discover


SCREEN = "MENUPAGE_START_MENU"
CATALOGUE = ROOT / "resources/catalogue"
GEOMETRY_FIELDS = {"layout.placement", "layout.x", "layout.y", "layout.sizing", "layout.width", "layout.height"}
HIT_FIELDS = {"input.hitBounds", "input.insetLeft", "input.insetTop", "input.insetRight", "input.insetBottom"}
PADDING_FIELDS = {"layout.paddingLeft", "layout.paddingTop", "layout.paddingRight", "layout.paddingBottom"}
CAPTION_FIELDS = {"text.mode", "text.key", "text.literal", "text.formatted", "text.fallback"}


def colour_contract(state, source):
    baseline = "Inherit per-property from lower-priority active styles" if state != "normal" else source
    return dict(control="ReUI Base Color Picker", options=["HEX", "RGB"], unit="sRGB RGBA8", default=baseline,
                reset="Reset to Original at this instance, state and field", limits=[0,255], scope="instance",
                editableWhen="Selected, writable caption owner in Design; state variants belong to menu rows",
                designEffect="Paint the owner’s caption using the effective colour and alpha")


def editor_evidence(coverage, requirement, area, candidate):
    receipt = coverage["requirements"][requirement].get("editorAcceptance", {}).get("areas", {}).get(area, {})
    path = ROOT / receipt["evidence"] if receipt.get("evidence") else None
    proof = load(path) if path and path.is_file() else {}
    current_receipt = bool(candidate and receipt.get("candidate") == candidate and receipt.get("outcome") == "Passed"
                           and proof.get("outcome") == "Passed" and proof.get("gameplaySessionsStarted") == 0
                           and path and hashlib.sha256(path.read_bytes()).hexdigest() == receipt.get("sha256"))
    return dict(path=receipt.get("evidence"), candidate=receipt.get("candidate"), sha256=receipt.get("sha256"),
                current=current_receipt), proof.get("checks", []) if current_receipt else []


def geometry_contract(field, entry, specs, original):
    """The installed, unlinked source instance. Shared-definition obligations remain separate."""
    logo = entry is None
    placement = ["Explicit"] if logo else ["Automatic", "Explicit"]
    if entry and entry["slot"] > 0:
        placement.append("Automatic Y")
    base = dict(reset="Reset to Original at this instance and field", scope="instance")
    if field == "layout.placement":
        mode = "Explicit" if logo or (entry["x"], entry["y"]) != (0, 0) else "Automatic"
        if entry and entry["slot"] and entry["x"] and not entry["y"]:
            mode = "Automatic Y"
        base.update(control="Select", options=placement, default=mode, unit=None,
                    editableWhen="Never (fixed source anchor)" if logo else "Writable instance in stopped Design")
        if logo:
            base.update(reset=None, scope="source")
    elif field == "layout.sizing":
        base.update(control="Select", options=["Content", "Fixed"], default="Fixed" if logo else "Content",
                    unit=None, editableWhen="Writable instance in stopped Design; first Fixed row size requires a Design measurement")
    elif field == "input.hitBounds":
        base.update(control="Select", options=["Source", "Element Bounds", "Insets"], unit=None, default="Source",
                    originalRule="Strict Y band from row anchor to anchor plus row spacing; horizontal position is ignored",
                    editableWhen="Writable actionable row in stopped Design. Rectangle modes need measurable positive bounds; Insets must leave a nonempty region.")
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
            rule = "Source placement point" if logo else "Source row declaration, evaluated with first/previous row and spacing"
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
                options=list(resources["images"]) if image else ["No Mask", *resources["masks"]],
                default=owner["image"] if image else stock["embeddedMask"],
                editableWhen="Writable source-owned instance in stopped Design",
                validation=("Registered connected image with compatible mask and crop" if image
                            else "Optional same-size mask from the connected texture dictionary"),
                designEffect=("Resolve the new raster at the same fixed destination" if image
                              else "Apply optional coverage once, preserving embedded alpha when cleared"))


def property_journey(contract, observation):
    required = {"control", "effective-value"}
    if contract["control"] == "Select":
        if contract["reset"]:
            required.update(("setter", "single-commit", "design", "scoped-reset", "undo-redo", "reopen", "sibling-preserved", "cancel"))
            if contract.get("dependentFields", True):
                required.add("dependent-fields")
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


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def inventory():
    spec = ROOT / "Prompt.md"
    lines = spec.read_text(encoding="utf-8-sig").splitlines()
    coverage = load(ROOT / "docs/coverage.json")
    specification = hashlib.sha256(spec.read_bytes()).hexdigest()
    discovered = discover(lines)
    field_ids = {key for key in discovered if key.startswith("A/field/")}
    if field_ids != {key for key in coverage["requirements"] if key.startswith("A/field/")}:
        raise ValueError("Reconcile the changed catalogue field IDs before expanding Main Menu properties")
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

    def prefix(name):
        return {key for key in fields if key.startswith(name+".")}

    # Additional named controls in the inspector blueprint have no dotted field
    # record. Their keys below identify the required meaning for this audit.
    def named(key, line, observation):
        fields[key] = dict(line=line, domain="Inspector blueprint", observation=observation)
        return key

    transforms = {named(key, 2620, effect) for key, effect in {
        "transform.rotation":"Rotate around the same pivot in both hosts.",
        "transform.flipX":"Reflect horizontally, including the transformed child bounds.",
        "transform.flipY":"Reflect vertically, including the transformed child bounds."}.items()}
    blend = named("surface.blend", 2622, "Compare source compositing at a translucent overlap.")
    stroke_position = named("surface.strokePosition", 2624, "Change the painted stroke extent while retaining the chosen input policy.")
    source_size = named("source.rasterSize", 2713, "Report the selected decoded sprite's actual width and height.")
    resolved_caption = named("source.resolvedCaption", 2706, "Show the active-language caption supplied to measurement and drawing.")
    source_bounds = named("source.bounds", 2731, "Report host-evaluated bounds at the selected viewport and pose.")
    pointer_position = named("source.pointerPosition", 2732, "Track the active host pointer without writing a transaction.")
    placement_readouts = {named(field, 2708, effect) for field, effect in {
        "source.placementRule":"Show the captured row placement rule.",
        "source.declaredLocation":"Show the compiled entry coordinates before evaluation.",
        "source.evaluatedLocation":"Show the evaluated original row coordinates.",
        "source.hitPolicy":"Report the original row-band input policy.",
        "source.placement":"Show the original logo destination anchor.",
    }.items()}
    menu = next(s for s in load(CATALOGUE / "wasm-menus.json")["screens"] if s["id"] == SCREEN)
    entries = {row["id"]: row for row in menu["entries"]}
    parts = load(CATALOGUE / "main-menu-parts.json")
    owners = [dict(path="", name=menu["name"], type="Screen", source=menu["titleKey"])]
    owners += parts
    owners += [dict(path=row["id"][len(SCREEN)+1:], parent="", name=row["captionKey"],
                    type="Button", source=row["captionKey"], target=row["target"]) for row in menu["entries"]]
    assert [row["slot"] for row in menu["entries"]] == [0, 1, 2]

    provenance = set("core.id core.type core.source core.descriptor core.role core.screen".split())
    editor = {"editor.visible", "editor.lock", "layout.aspectLock"}
    identity = provenance | set("core.parent core.order core.name core.shared editor.visible editor.lock runtime.visible runtime.condition".split())
    layout = {f for f in prefix("layout") if not f.startswith(("layout.margin", "layout.padding"))}
    placement = layout | transforms
    padding = {f for f in fields if f.startswith("layout.padding")}
    image = prefix("image") | prefix("uv") | {source_size}
    surface = prefix("surface") | {blend, stroke_position}
    stroke = {f for f in surface if f.startswith("surface.border")} | {stroke_position}
    polygon = prefix("polygon") | prefix("uv") | prefix("color") | (surface - {"surface.corner","surface.radius"})
    text = prefix("text") | {resolved_caption}
    behavior = set("behavior.action behavior.trigger behavior.target".split())
    button = placement | padding | prefix("focus") - {"focus.initial"} | prefix("input") | behavior
    button |= text | surface | prefix("button") | prefix("state") | {"runtime.enabled"}
    image_art = (image - {"image.source"}) | {"button.art"}
    states = ("selected","hovered","focused","pressed","disabled")
    state_style = set("text.face text.size text.color text.backgroundColor text.shadowColor text.outlineColor button.art surface.fill surface.color surface.backImage surface.opacity surface.borderColor image.tint image.source".split())
    readonly = provenance | set("text.font polygon.order state.pressScale sp.highlight.binding sp.highlight.phase sp.backdrop.phase sp.cursor.visible".split())
    readonly |= {source_size,resolved_caption,source_bounds,pointer_position} | placement_readouts
    bindings = []
    used = set()
    observations = load(ROOT / "out/test-runs/embedded-engine/observations.json")
    checks = {c["id"]:c for c in observations["checks"]}
    owner_proof = ROOT/"out/test-runs/main-menu-owners/observations.json"
    actual_build = load(STATE/"studio-build.json") if current() else None
    candidate = verification_identity() if actual_build else None
    source_area, source_checks = editor_evidence(coverage, "A/case/PROP-UX-01", "main-menu-source", candidate)
    placement_area, placement_checks = editor_evidence(coverage, "A/field/layout.placement", "main-menu-placement", candidate)
    sizing_area, sizing_checks = editor_evidence(coverage, "A/field/layout.sizing", "main-menu-sizing", candidate)
    hit_area, hit_checks = editor_evidence(coverage, "A/field/input.hitBounds", "main-menu-hit-area", candidate)
    padding_area, padding_checks = editor_evidence(coverage, "A/field/layout.paddingLeft", "main-menu-padding", candidate)
    caption_area, caption_checks = editor_evidence(coverage, "A/field/text.mode", "main-menu-text", candidate)
    appearance_area, appearance_checks = editor_evidence(coverage, "A/field/text.color", "main-menu-appearance", candidate)
    logo_appearance_area, logo_appearance_checks = editor_evidence(
        coverage, "A/field/surface.opacity", "main-menu-logo-appearance", candidate)
    backdrop_opacity_area, backdrop_opacity_checks = editor_evidence(
        coverage, "A/field/surface.opacity", "main-menu-backdrop-opacity", candidate)
    image_layout_area, image_layout_checks = editor_evidence(
        coverage, "A/field/image.fit", "main-menu-image-layout", candidate)
    image_resource_area, image_resource_checks = editor_evidence(
        coverage, "A/field/image.mask", "main-menu-image-resources", candidate)
    image_tint_area, image_tint_checks = editor_evidence(
        coverage, "A/field/image.tint", "main-menu-image-tint", candidate)
    font_size_area, font_size_checks = editor_evidence(coverage, "A/field/text.size", "main-menu-font-size", candidate)
    font_family_area, font_family_checks = editor_evidence(coverage, "A/field/text.face", "main-menu-font-family", candidate)
    state_font_area, state_font_checks = editor_evidence(coverage, "A/field/text.face", "main-menu-state-typography", candidate)
    typography_checks = {(check["owner"], check["field"], check["state"], check["scope"]): check["verified"]
                         for check in font_size_checks + font_family_checks + state_font_checks if check.get("id") == "property-observations"}
    image_resources = load(CATALOGUE / "frontend-image-resources.json")
    appearance = load(CATALOGUE / "main-menu-appearance.json")
    colour_source = appearance["sourceColour"]
    image_tint = appearance["imageTint"]
    colour_checks = {(check["owner"], check.get("state", "normal").lower()) for check in appearance_checks
                     if check.get("id") in {"base-colour", "state-colour"}}
    colour_lifecycle = {(check["owner"], check["state"].lower()) for check in appearance_checks
                        if check.get("id") == "colour-reset-undo-redo-reopen"}
    tested_captions = {check["owner"]:check for check in caption_checks if check.get("id") == "caption-journey"}
    fallback_owners = {check["owner"] for check in caption_checks if check.get("id") == "unavailable-caption-resource"}
    source_is_current = source_area["current"]
    source_pairs = {(check["owner"], check["field"]) for check in source_checks + placement_checks
                    if check.get("id") == "original-source-value"}
    checked_source_owners = {owner["id"] for check in source_checks if check["id"]=="main-menu-owners" for owner in check["owners"]}
    tested_fields = {}
    for check in (placement_checks + sizing_checks + hit_checks + padding_checks + logo_appearance_checks +
                  backdrop_opacity_checks + image_layout_checks + image_resource_checks + image_tint_checks):
        if check.get("id") != "property-observations":
            continue
        evidence = tested_fields.setdefault((check["owner"], check["field"]), {})
        for facet in ("verified", "listedOptions", "options"):
            evidence.setdefault(facet, set()).update(check.get(facet, []))
    engine = load(STATE/"engine-build.json")
    proof = load(owner_proof) if owner_proof.exists() else {}
    checked_owners = {o["id"] for o in proof.get("owners",[])} if (
        proof.get("outcome")=="Passed" and proof.get("build")==actual_build and proof.get("gameViews")==0) else set()
    row_proof = ROOT/"out/test-runs/main-menu-rows/observations.json"
    row_run = load(row_proof) if row_proof.is_file() else {}
    observed_rows = set()
    for measurement in row_run.get("rows", []):
        slot = measurement["id"].rsplit("/", 1)[-1]
        image_path = row_proof.parent / f"play-main-row-{slot}.png"
        if (slot in {"0","2"} and measurement["first"] == measurement["revision"]
                and measurement["destination"] == {"0":1,"2":28}[slot] and image_path.is_file()
                and hashlib.sha256(image_path.read_bytes()).hexdigest() == measurement["capture"]):
            observed_rows.add(measurement["id"])
    row_current = row_run.get("studio")==actual_build and row_run.get("engine")==engine
    name_proof = ROOT/"out/test-runs/main-menu-names/observations.json"
    name_run = load(name_proof) if name_proof.is_file() else {}
    name_measurements = name_run.get("names",{})
    named_owners = {m["id"] for m in name_measurements.get("owners",[])
                    if m["alias"] != m["original"] and m["revision"] < name_measurements["restored"]}
    name_current = (name_measurements.get("optionsTarget")==27 and name_run.get("studio")==actual_build
                    and name_run.get("engine")==engine)
    lock_proof = ROOT/"out/test-runs/main-menu-locks/observations.json"
    lock_run = load(lock_proof) if lock_proof.is_file() else {}
    locked_owners={m["id"] for m in lock_run.get("locks",{}).get("owners",[]) if m["restored"]>m["locked"]}
    lock_current = bool(locked_owners) and lock_run.get("studio")==actual_build
    embedded_current = observations["studio"]==actual_build and observations["engine"]==engine
    baseline_fields = load(CATALOGUE / "main-menu-fields.json")
    qa_journal = ROOT / "out/qa-installation/.vice-city-studio/installation.json"
    recorded_originals = load(qa_journal).get("originals", {}) if qa_journal.is_file() else {}
    for owner in owners:
        part, family = owner["path"], owner["type"]
        id_ = SCREEN + ("/"+part if part else "")
        if family == "Screen":
            applicable = provenance | {"core.name","focus.initial"} | (prefix("menu") - {"menu.declaredAlign","menu.leftRightHelp"})
        else:
            applicable = identity.copy()
        if family == "Backdrop":
            applicable |= placement | padding | prefix("sp.backdrop") - {"sp.backdrop.image.texture"} | {"motion.style","surface.opacity"}
        if family == "Polygon":
            applicable |= polygon | {source_bounds}
        if family == "Text":
            applicable |= placement | text | prefix("header") | {"surface.opacity"}
        if family == "Button":
            applicable |= button | image_art | (placement_readouts - {"source.placement"})
        if family == "Highlight":
            applicable |= prefix("sp.highlight") | stroke | {"motion.style","surface.backImage","surface.opacity",source_bounds}
            applicable |= {named("highlight.shadow",2731,"Observe the separately evaluated shadow of the focus polygon.")}
        if family == "Cursor":
            applicable |= (prefix("sp.cursor") - {"sp.cursor.image.texture","sp.cursor.tint","sp.cursor.shadowX","sp.cursor.shadowY","sp.cursor.shadow"})
            applicable |= {pointer_position}
        if part in ("backdrop/image","image/vc_logo","cursor/sprite"):
            resource = {"backdrop/image":"sp.backdrop.image.texture","image/vc_logo":"sp.menu.logo.texture","cursor/sprite":"sp.cursor.image.texture"}[part]
            applicable |= (image - {"image.source"}) | {resource,"surface.opacity"}
            if part == "cursor/sprite":
                applicable.discard("image.tint")
                applicable.add("sp.cursor.tint")
            else:
                applicable |= placement | surface
            if part == "image/vc_logo":
                applicable.add("source.placement")
        if part == "cursor/shadow":
            applicable |= {"sp.cursor.shadow","sp.cursor.shadowX","sp.cursor.shadowY",source_size}

        for field in sorted(applicable):
            if field not in fields:
                raise ValueError(f"Missing field record for {id_}: {field}")
            used.add(field)
            protected = field in {"core.parent","core.order"} and (part.startswith(("cursor/","backdrop/")) or family in {"Cursor","Highlight"})
            fixed_logo_placement = part == "image/vc_logo" and field == "layout.placement"
            protected = protected or fixed_logo_placement
            mode = "read" if field in readonly or protected else "editor" if field in editor or field=="core.name" else "edit"
            scopes = ["source"] if mode=="read" else ["editor"] if mode=="editor" else ["instance"]
            # Source registration, screen membership and hierarchy belong to the
            # instance. Shareable visual fields resolve both shared and local edits.
            if mode=="edit" and family not in {"Screen","Cursor","Highlight","Backdrop"} and not field.startswith(("core.","behavior.","focus.","runtime.","input.")):
                scopes.append("shared-definition")
            style_states = ["normal"]
            if family=="Button" and field in state_style:
                style_states.extend(states)
            for state in style_states:
                for scope in scopes:
                    supported = state=="normal" and scope=="instance" and field in baseline_fields.get(id_,{})
                    registered_geometry = (state == "normal" and (scope == "instance" or fixed_logo_placement)
                                           and "layout.x" in baseline_fields.get(id_, {}) and (field in GEOMETRY_FIELDS or
                                               id_ in entries and (field in HIT_FIELDS or field in PADDING_FIELDS)))
                    registered_caption = (state == "normal" and scope == "instance" and field in CAPTION_FIELDS
                                          and (id_ in entries or part == "heading"))
                    registered_colour = (scope == "instance" and field == "text.color"
                                         and (id_ in entries or part == "heading" and state == "normal"))
                    resource_owner = image_resources["owners"].get(id_, {})
                    registered_resource = (scope == "instance" and state == "normal" and resource_owner.get("field")
                                           and field in (resource_owner["field"], "image.mask"))
                    registered_tint = (scope == "instance" and state == "normal" and resource_owner.get("field")
                                       and field == image_tint["field"])
                    typography_owner = "text.size" in baseline_fields.get(id_, {})
                    registered_face = typography_owner and field == "text.face" and state == "normal" and scope == "instance"
                    registered_state_font = id_ in entries and state != "normal" and scope == "instance" and field in {"text.face", "text.size"}
                    registered_numeric = supported or registered_state_font and field == "text.size"
                    registered_role = typography_owner and field == "text.font" and scope == "source"
                    journey = {}
                    if registered_geometry:
                        contract = geometry_contract(field, entries.get(id_), baseline_fields[id_], recorded_originals.get(id_, {}))
                        observation = tested_fields.get((id_, field), {})
                        journey = dict(contract=contract, editorJourney=property_journey(contract, observation))
                    if supported and (field in {"surface.opacity", "image.filter", "image.fit", "image.alignX", "image.alignY"}
                                      or field.startswith("image.crop")):
                        contract = image_appearance_contract(part, field, baseline_fields[id_], recorded_originals.get(id_, {}))
                        journey = dict(contract=contract, editorJourney=property_journey(contract, tested_fields.get((id_, field), {})))
                    if registered_resource:
                        contract = image_resource_contract(field, resource_owner, image_resources)
                        journey = dict(contract=contract, editorJourney=property_journey(contract, tested_fields.get((id_, field), {})))
                    if registered_tint:
                        contract = dict(control="PropertyColour", unit="RGBA8 sRGB", limits=[0, 255], calculatedIn=[],
                                        scope="instance", default=image_tint["sourceColour"],
                                        reset="Reset to Original at this instance and field",
                                        editableWhen="Writable source-owned image in stopped Design",
                                        designEffect="Modulate the selected image RGB and alpha independently of surface opacity.")
                        journey = dict(contract=contract, editorJourney=property_journey(contract, tested_fields.get((id_, field), {})))
                    if registered_face or registered_state_font or field == "text.size" and supported:
                        verified = typography_checks.get((id_, field, state, scope), [])
                        role = "Heading" if part == "heading" else "Standard"
                        face = field == "text.face"
                        default = "Inherit each field from the lower-priority active styles" if registered_state_font else (
                            role if face else baseline_fields[id_][field]["original"])
                        contract = dict(scope=scope, reset="Reset to Original at this instance, state and field",
                                        editableWhen=(f"Writable row with {state} selected in Appearance States" if registered_state_font
                                                      else "Writable caption owner in stopped Design"),
                                        control="Font Family Combobox" if face else "NumberField",
                                        unit=None if face else "design pixels", default=default,
                                        options="Validated exact managed faces" if face else None,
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
                        journey["editorJourney"] = dict(outcome="Partial" if assertions else "Pending",
                                                       verified=assertions + field_assertions, pending=pending)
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
                    witness = None
                    if supported and observations.get("outcome")=="Passed":
                        if part=="entry/1":
                            witness = {"layout.x":"preview-sizes","layout.y":"number-entry","text.scaleX":"options-row"}.get(field)
                        if part=="image/vc_logo" and field=="layout.x":
                            witness = "embedded-logo"
                    identity_readout = mode=="read" and (field in provenance or field=="core.parent")
                    identity_proven = identity_readout and (id_ in checked_owners or source_is_current and id_ in checked_source_owners)
                    source_readout = (registered_role or field==resolved_caption and family in {"Button","Text"}
                                      or field==source_size and family=="Image" or field in placement_readouts)
                    source_verified = ((id_,field) in source_pairs or registered_role and
                                       bool(typography_checks.get((id_,field,state,scope))))
                    runtime_applicable = mode=="edit" or (mode=="read" and not identity_readout
                        and field!=source_size and field not in placement_readouts and not fixed_logo_placement)
                    # The pre-inventory inspector displayed the descriptor on
                    # four selectable elements and the screen. Its Source ID
                    # readout appeared on the screen and the two unedited rows.
                    earlier_readout = mode=="read" and (
                        field=="core.descriptor" and part in {"","entry/0","entry/1","entry/2","image/vc_logo"} or
                        field=="core.id" and part in {"","entry/0","entry/2"})
                    numeric_witness = witness if witness in checks else None
                    new_row = supported and id_ in observed_rows and field in {"layout.x","layout.y","text.scaleX"}
                    bindings.append(dict(owner=id_,field=field,state=state,scope=scope,access=mode,
                        consumer=consumer(family, field, mode),registeredNumericConsumer=registered_numeric,
                        identityReadout=identity_readout,readoutProven=(identity_proven or source_verified or
                            fixed_logo_placement and journey["editorJourney"]["outcome"]=="Passed"),
                        nameConsumer=field=="core.name",lockConsumer=field=="editor.lock",
                        editorImplementation="Implemented" if supported or registered_geometry or registered_caption or registered_colour or registered_resource or registered_tint or registered_face or registered_state_font or identity_readout or source_readout
                            or field in {"core.name","editor.lock"} else "Open",
                        editorVerification="Passed" if identity_proven or source_verified else journey.get("editorJourney",{}).get("outcome","Pending"),
                        runtimeIntegration=("Partial" if supported and part.startswith("entry/") and field in {"layout.x","layout.y"}
                            else "Implemented" if supported and field in {"layout.x","layout.y","text.scaleX"}
                            else "Open" if runtime_applicable else "Not Applicable"),
                        runtimeVerification="Passed" if new_row and row_current or numeric_witness and embedded_current
                            else "Pending" if runtime_applicable else "Not Applicable",
                        preInventoryConsumer=(supported and part in {"image/vc_logo","entry/1"} and
                            field in {"layout.x","layout.y","text.scaleX"}) or earlier_readout,
                        observedEdit="main-menu-rows" if new_row else numeric_witness,
                        **journey,
                        evidenceOnCurrentBuild=identity_proven or source_verified or bool(journey.get("editorJourney",{}).get("verified")
                            or new_row and row_current or numeric_witness and embedded_current
                            or field=="core.name" and id_ in named_owners and name_current
                            or field=="editor.lock" and id_ in locked_owners and lock_current)))
    counts = Counter(b["access"] for b in bindings)
    return dict(screen=SCREEN,profile=load(CATALOGUE/"wasm-menus.json")["profile"],
        specification=specification,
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
            observedOnCurrentBuild=sum(b["evidenceOnCurrentBuild"] for b in bindings),
            independentlyObservedNumericEdits=sum(bool(b["observedEdit"]) for b in bindings)),
        numericEvidence=dict(run=observations["run"],build=observations["studio"],engine=observations["engine"],
            path="out/test-runs/embedded-engine/observations.json",currentStudioBuild=observations["studio"]==actual_build),
        readoutEvidence=dict(path=str(owner_proof.relative_to(ROOT)),build=proof.get("build"),current=bool(checked_owners)),
        sourceEvidence=source_area, placementEvidence=placement_area, sizingEvidence=sizing_area, hitAreaEvidence=hit_area,
        paddingEvidence=padding_area, captionEvidence=caption_area, appearanceEvidence=appearance_area,
        logoAppearanceEvidence=logo_appearance_area,
        backdropOpacityEvidence=backdrop_opacity_area,
        imageLayoutEvidence=image_layout_area,
        imageResourceEvidence=image_resource_area,
        imageTintEvidence=image_tint_area,
        fontSizeEvidence=font_size_area, fontFamilyEvidence=font_family_area, stateTypographyEvidence=state_font_area,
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


if __name__ == "__main__":
    report = inventory()
    save(STATE / "main-menu-bindings.json",report)
    print(json.dumps(report["counts"]))
