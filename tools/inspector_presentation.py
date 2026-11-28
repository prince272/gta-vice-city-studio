"""Reconcile presentation decisions with discovered requirements and real editor registrations."""
import json
import re
import sys
from pathlib import Path

from storage import ROOT


def field_decisions(catalogue):
    assignments = {}
    for group in catalogue["groups"]:
        for field in group["fields"]:
            if field in assignments:
                raise ValueError(f"Duplicate inspector assignment for {field}")
            assignments[field] = group
    return assignments


def compare(label, expected, actual):
    missing = sorted(expected - actual)
    extra = sorted(actual - expected)
    if missing or extra:
        raise ValueError(f"{label}: missing {missing}, unexpected {extra}")


def check_picker_previews(root, service, assignments, catalogue):
    previews = catalogue["pickerPreviews"]
    owners = {}
    for kind, fields in previews.items():
        for field in fields:
            if field not in assignments or field in owners:
                raise ValueError(f"Unregistered or repeated {kind} preview for {field}")
            owners[field] = kind
    for field in service.APPEARANCE_FIELDS:
        if owners.get(field.split(".", 2)[2] if field.startswith("state.") else field) != "swatch":
            raise ValueError(f"Register a colour swatch for {field}")
    for field in service.RESOURCE_FIELDS:
        base = field.split(".", 2)[2] if field.startswith("state.") and field not in assignments else field
        if owners.get(base) != ("mask" if base == "image.mask" else "image"):
            raise ValueError(f"Register a resource preview for {field}")
    for line in (root / "Prompt.md").read_text(encoding="utf-8-sig").splitlines():
        match = re.match(r"^\| `([^\s`]+)`[^|]*\|\s*([^|]+)", line)
        if not match or match[1] not in assignments:
            continue
        field, contract = match[1], match[2].strip()
        if (contract == "C" or contract.startswith(("Colour ·", "Color ·"))) and owners.get(field) != "swatch":
            raise ValueError(f"Missing in-picker colour for source field {field}")
        if (contract == "A" or field.endswith(".texture")) and owners.get(field) not in ("image", "model"):
            raise ValueError(f"Missing in-picker asset for source field {field}")
    return len(owners)


def check_cursor_projection(service, assignments, groups):
    cursor = service.CURSOR
    owners = [cursor[key] for key in ("owner", "sprite", "shadow")]
    expected = set()
    for owner in owners:
        for field in service.FIELDS[owner]:
            if field.startswith("sp.cursor."):
                expected.add((owner, "instance", field))
                if (field in service.shared_fields("image") and service.shared_image_target(owner, field) == field
                        or owner == cursor["owner"] and field in service.shared_fields("cursor")):
                    expected.add((owner, "shared-definition", field))
    presented = set()
    for group in groups.values():
        fields = list(group["fields"])
        decision = assignments[fields[0]]
        if decision["treatment"] != "Directly visible pair or strip" or fields != decision["fields"]:
            raise ValueError(f"Incorrect inspector grouping or child order for {fields}")
        for scope in group["scopes"]:
            for field in fields:
                binding = (cursor[group["owner"]], scope, field)
                if binding in presented:
                    raise ValueError(f"Duplicate inspector control for {binding}")
                presented.add(binding)
    compare("Cursor inspector owners, fields and scopes", expected, presented)
    return len(presented)


def check_image_alignment(service, assignments):
    group = service.IMAGE_GEOMETRY["alignmentPresentation"]
    fields = list(service.IMAGE_ALIGNMENT_FIELDS)
    decision = assignments[fields[0]]
    if (list(group["axes"]) != fields or decision["fields"] != fields
            or decision["treatment"] != "Directly visible pair or strip"):
        raise ValueError("Image Alignment must expose both registered axes in order")
    compare("Image Alignment scopes", {"instance", "selection", "shared-definition"}, set(group["scopes"]))
    owners = {**service.FIELDS, **service.PRESET_NUMBERS}
    bindings = 0
    for field, axis in group["axes"].items():
        if (field not in service.IMAGE_SELECTION_FIELDS or field not in service.shared_fields("image")
                or axis["label"] != service.IMAGE_GEOMETRY["sharedFields"][field]):
            raise ValueError(f"Image Alignment registration differs between scopes for {field}")
        for owner, numbers in owners.items():
            if field in numbers:
                if list(range(len(axis["options"]))) != numbers[field]["choices"]:
                    raise ValueError(f"Image Alignment options differ for {owner} {field}")
                bindings += 1
    return bindings


def check_caption_pairs(service, assignments, pairs):
    projected = set()
    for pair in pairs:
        fields = pair["fields"]
        if len(fields) != 2 or pair["unit"] not in {"×", "px"} or projected.intersection(fields):
            raise ValueError(f"Invalid caption axes or units for {pair['label']}")
        if assignments[fields[0]]["fields"] != fields or assignments[fields[0]]["treatment"] != "Directly visible pair or strip":
            raise ValueError(f"Caption inspector disagrees with the registered group for {fields}")
        for field in fields:
            if field not in service.shared_fields("caption") or field not in service.FIELDS[service.HEADING]:
                raise ValueError(f"Missing registered caption metric for {field}")
        projected.update(fields)
    compare("Heading scale, slant reference and separate shadow pass", {
        "text.scaleX", "text.scaleY", "text.slantRefX", "text.slantRefY", "header.passX", "header.passY"
    }, projected)
    return len(projected)


def check_frame_vertices(service, assignments):
    corners = service.FRAME["corners"]
    for corner in corners:
        axes = ["polygon." + corner["id"] + axis for axis in "XY"]
        decision = assignments[axes[0]]
        if decision["fields"] != axes or decision["treatment"] != "Expandable compound":
            raise ValueError(f"Frame corner requires its own X and Y pair: {corner['label']}")
        for owner in service.FRAME_OWNERS:
            if not all(field in service.FIELDS[owner] and service.supports_owned_selection_field(owner, field) for field in axes):
                raise ValueError(f"Missing frame selection axes for {owner} {corner['label']}")
    return len(service.FRAME_OWNERS) * len(corners) * 2


def check_frame_materials(service, assignments):
    bindings = 0
    for corner in service.FRAME["corners"]:
        uv = ["uv." + corner["id"] + axis for axis in "UV"]
        colour = "color." + corner["id"]
        if assignments[uv[0]]["fields"] != uv or assignments[uv[0]]["treatment"] != "Expandable compound":
            raise ValueError(f"Texture coordinates must retain their U/V pair for {corner['label']}")
        if assignments[colour]["fields"] != [colour] or assignments[colour]["treatment"] != "One picker per value":
            raise ValueError(f"Missing independent RGBA picker for {colour}")
        for owner in service.FRAME_OWNERS:
            for field in [*uv, colour]:
                if field not in service.shared_fields("polygon") or field not in service.SELECTION_FIELDS or not service.supports_owned_selection_field(owner, field):
                    raise ValueError(f"Missing material selection binding for {owner} {field}")
                bindings += 1
    return bindings


def audit(rows, root=ROOT):
    sys.path.insert(0, str(root / "src/services"))
    import authoring

    catalogue = json.loads((root / "resources/catalogue/inspector-presentation.json").read_bytes())
    assignments = field_decisions(catalogue)
    non_inspector = set(catalogue["nonInspectorFields"])
    compare("Non-inspector fields assigned a control", set(), non_inspector & assignments.keys())
    inline_groups = (
        ["text.face", "text.weight", "text.style", "text.size"],
        *(["layout." + group + side for side in ("Left", "Top", "Right", "Bottom")]
          for group in ("padding", "margin")),
        ["input.inset" + side for side in ("Left", "Top", "Right", "Bottom")],
    )
    for fields in inline_groups:
        decision = assignments[fields[0]]
        expected = ("Expandable compound", fields)
        if (decision["treatment"], decision["fields"]) != expected:
            raise ValueError(f"Incorrect inline group or child order for {fields}")
    paint_fields = set()
    for group in catalogue["captionPaint"]:
        measure, colour = group["fields"]
        if (paint_fields.intersection(group["fields"]) or assignments[measure]["fields"] != [measure, colour]
                or assignments[measure]["treatment"] != "Expandable compound"
                or authoring.CAPTION_EFFECT_DEPENDENCIES.get(colour) != measure):
            raise ValueError(f"Caption effect dependency or presentation mismatch for {measure}, {colour}")
        paint_fields.update(group["fields"])
    compare("Text Shadow and Text Outline", {"text.shadowOffset", "text.shadowColor", "text.outlineWidth", "text.outlineColor"}, paint_fields)
    for label, (field, short) in catalogue["shortLabels"].items():
        if field not in assignments or not short.strip() or len(short) >= len(label):
            raise ValueError(f"Invalid short inspector label for {field}: {label}")
    indexed = {key.removeprefix("A/field/") for key in rows if key.startswith("A/field/")}
    compare("Gate B field mirror", indexed, {key[8:] for key in rows if key.startswith("B/field/")})
    families = [family["family"] for family in catalogue["families"]]
    compare("Family projections", {key[9:] for key in rows if key.startswith("A/family/")}, set(families))
    if len(families) != len(set(families)):
        raise ValueError(f"Repeated inspector family: {[f for f in families if families.count(f) > 1]}")
    for field, group in assignments.items():
        # The catalogue's firstPhase records original source lineage only.
        if f"A/case/{group['case']}" not in rows or f"A/phase/{group['firstPhase']}" not in rows:
            raise ValueError(f"Unknown original delivery requirement or acceptance case for {field}")

    # New service registrations and new literal readouts also require a decision,
    # including fields first introduced on an authored preset or a Shared Design.
    registered = set(indexed)
    for fields in authoring.source_originals().values():
        registered.update(fields)
    for preset in authoring.PRESETS:
        registered.update(authoring.numeric_fields("", preset))
        registered.update(authoring.PRESETS[preset]["defaults"])
    for kind in ("caption", "button-caption", "container", "image", "polygon"):
        registered.update(authoring.shared_fields(kind))
    registered.update(authoring.APPEARANCE_FIELDS)
    literal = re.compile(r'''(?:data-property-id=|\bfield=|\b(?:field|id):\s*)["']([a-z]\w*(?:\.[\w-]+)+)["']''')
    for path in [*sorted((root / "src/studio/renderer").rglob("*.tsx")), root / "src/core/menu-document.ts"]:
        fields = set(literal.findall(path.read_text(encoding="utf-8-sig")))
        compare(f"Non-inspector field controls in {path.name}", set(), non_inspector & fields)
        registered.update(fields)

    state_fields = set(authoring.BUTTON_STATE_BASE) | authoring.STATE_FONT_FIELDS
    state_bases = {key.split(".", 2)[2] for key in state_fields}
    projected = {f"state.{state}.{field}" for state in authoring.BUTTON_STATES for field in state_bases if field in assignments}
    compare("Generated appearance editors", state_fields, projected)
    # Weight and Style select exact compatible faces. Their derived keys are never persisted.
    face_axes = set(re.findall(r'field:"(text\.\w+)"', (root / "src/studio/renderer/element-properties.tsx")
                               .read_text(encoding="utf-8-sig").split("const fontAxes=[", 1)[1].split("] as const", 1)[0]))
    compare("Exact-face controls", {"text.weight", "text.style"}, face_axes)
    registered.update(face_axes)
    compare("Inspector field decisions", registered - state_fields, assignments.keys() | non_inspector)
    cursor_bindings = check_cursor_projection(authoring, assignments, authoring.CURSOR["geometryPresentation"])
    picker_fields = check_picker_previews(root, authoring, assignments, catalogue)
    return dict(indexed=len(indexed), additional=len(assignments.keys() - indexed), families=len(families),
                generated=len(state_fields), derivedFaceControls=len(authoring.STATE_FONT_FACES) * len(face_axes),
                cursorGeometryBindings=cursor_bindings, visualPickerFields=picker_fields,
                imageAlignmentOwnerAxes=check_image_alignment(authoring, assignments), shortLabels=len(catalogue["shortLabels"]),
                captionPairAxes=check_caption_pairs(authoring, assignments, catalogue["captionPairs"]), captionPaintFields=len(paint_fields),
                frameVertexOwnerAxes=check_frame_vertices(authoring, assignments),
                frameMaterialOwnerFields=check_frame_materials(authoring, assignments))
