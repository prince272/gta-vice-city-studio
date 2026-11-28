"""Reconcile the Studio control reference with source registrations and retained stopped observations."""
import json
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

from control_contracts import command_contracts
from control_indirect import indirect_inputs
from control_journeys import journey_index, stock_counts
from editor_areas import EDITOR_AREAS
from inspector_presentation import field_decisions
from screen_inventory import inventory as screen_inventory
from storage import ROOT, save
from studio import discover, editor_snapshot

sys.path.insert(0, str(ROOT / "src/services"))
import authoring


def contracts_by_field(lines, catalogue):
    contracts = {}
    definitions = discover(lines)
    for field, presentation in field_decisions(catalogue).items():
        record = {"presentation": presentation["decision"], "treatment": presentation["treatment"],
                  "case": presentation["case"], "originalDeliveryRequirement": f"A/phase/{presentation['firstPhase']}"}
        record["caseSourceLines"] = definitions["A/case/" + presentation["case"]]["source"]
        definition = definitions.get("A/field/" + field)
        record["fieldOrigin"] = "Prompt field" if definition else "Inspector catalogue specialization"
        if definition:
            record["requirements"] = []
            for line in definition["source"]:
                header = line - 1
                while header > 0 and lines[header-1].startswith("|"):
                    header -= 1
                record["requirements"].append({"line":line, "columns":lines[header], "row":lines[line-1]})
        contracts[field] = record
    return contracts


def resolved_number_domains(owner, preset, baseline, hierarchy, candidates, source=None):
    """Include separately dispatched choice, ordering and per-state setters."""
    service = "src/services/authoring.py"
    specs = dict(authoring.numeric_fields(owner, preset))
    if authoring.PLACEMENT in baseline:
        specs[authoring.PLACEMENT] = dict(choices=list(authoring.placement_choices(owner)),
            original=baseline[authoring.PLACEMENT], setter=service + "#placement_choices")
    if authoring.SIZING in baseline:
        specs[authoring.SIZING] = dict(choices=[authoring.CONTENT, authoring.FIXED],
            original=baseline[authoring.SIZING], setter=service + "#size_edit",
            dependency="Content and Fixed need compatible measurements, hit bounds and size limits for the active owner.")
    if authoring.HIT_AREA in baseline:
        choices = [authoring.ELEMENT_BOUNDS, authoring.INSET_HIT]
        if owner in authoring.ROW_IDS or source in authoring.ROW_IDS:
            choices.insert(0, authoring.SOURCE_HIT)
        specs[authoring.HIT_AREA] = dict(choices=choices, original=baseline[authoring.HIT_AREA],
            setter=service + "#hit_edit", dependency="The selected rectangle must have positive width and height.")
    if authoring.menu_button(preset, owner):
        bases = dict.fromkeys(authoring.STATE_FONT_SIZES, authoring.FONT_SIZE)
        bases.update({field:authoring.BUTTON_STATE_BASE[field] for field in authoring.STATE_BUTTON_NUMBERS})
        for field, base in bases.items():
            spec = {key:value for key,value in specs[base].items() if key != "original"}
            spec.update(base=base, layers=authoring.APPEARANCE["previewLayers"][field.split(".")[1]],
                        defaultSource="The most specific assigned state or the effective base value.")
            if field in baseline:
                spec["original"] = baseline[field]
            specs[field] = spec
    if authoring.interaction_owner(owner, preset):
        spec = dict(integer=True, min=0, maxFrom="Eligible focus owners minus the number being moved.",
                    setter=service + "#interaction_edit", defaultSource="Index in the effective focus order.",
                    dependency="Requires a visible, enabled, focusable owner with an activation binding.")
        if owner in candidates:
            spec.update(stockIndex=candidates.index(owner), stockIndividualMax=len(candidates)-1)
        specs[authoring.FOCUS_ORDER] = spec
    if preset or owner in hierarchy["movable"]:
        spec = dict(integer=True, min=0, maxFrom="Smallest sibling count minus the selected count in that parent.",
                    defaultSource="Source or insertion position within its parent.", setter=service + "#hierarchy_projection",
                    dependency="The target position must respect fixed source ordering and locks.")
        if owner in hierarchy["parents"]:
            siblings = hierarchy["children"][hierarchy["parents"][owner]]
            spec.update(stockIndex=siblings.index(owner), stockIndividualMax=len(siblings)-1)
        specs["core.order"] = spec
    return specs


def registered_values():
    """Use the same resolved owner identities as a service call, including generated instances."""
    owners = {}
    domains = {}
    originals = authoring.source_originals()
    state = {"originals":originals, "overrides":{}}
    hierarchy = authoring.hierarchy_projection(state)
    candidates = authoring.focus_candidates(state, hierarchy["parents"])
    for owner in sorted(originals.keys() | authoring.SOURCE_NAME_OWNERS | authoring.PARENTS.keys()):
        baseline = originals.get(owner, {})
        specs = resolved_number_domains(owner, None, baseline, hierarchy, candidates)
        owners[owner] = {"sourceDefaults": baseline, "canRename": owner in authoring.SOURCE_NAME_OWNERS
                         or owner in authoring.PARENTS}
        if specs:
            domains[owner] = specs
    presets = {}
    sample = authoring.MAIN + "/instance/" + "0" * 32
    for preset, definition in authoring.PRESETS.items():
        defaults = authoring.creation_defaults({"preset":preset, "creation":definition["defaults"]})
        presets[preset] = {"name":definition["label"], "parents":definition["parents"], "defaults":defaults}
        domains["preset/" + preset] = resolved_number_domains(sample, preset, defaults, hierarchy, candidates)
    for owner in (authoring.HEADING, authoring.LOGO, *authoring.ROW_IDS):
        preset = "text" if owner == authoring.HEADING else "image" if owner == authoring.LOGO else "menu-text-button"
        defaults = {**presets[preset]["defaults"], **originals[owner]}
        # Copies use the new instance's placement options, original source hit
        # policy and a creation snapshot taken from the selected source.
        copy_specs = resolved_number_domains(sample, preset, defaults, hierarchy, candidates, source=owner)
        for field, spec in copy_specs.items():
            spec = {key:value for key,value in spec.items() if key != "original"}
            if field in defaults:
                spec["defaultSource"] = "The creation snapshot after source overrides and copy-specific materialization."
            if field in originals[owner]:
                spec["sourceValueBeforeCopy"] = originals[owner][field]
            copy_specs[field] = spec
        domains["copy/" + owner] = copy_specs
    kinds = sorted(set(authoring.SOURCE_STYLE) | {"polygon", "container", "image", "button-caption", "caption"})
    shared = {kind: sorted(authoring.shared_fields(kind)) for kind in kinds}
    return owners, presets, domains, shared


def colour_domains():
    """Enumerate saved colour slots and the source of an unassigned state value."""
    source = authoring.source_originals()
    sample = authoring.MAIN + "/instance/" + "0" * 32
    targets = [(key, key, None, fields) for key, fields in source.items()]
    presets = {key: authoring.creation_defaults(dict(preset=key, creation=descriptor["defaults"]))
               for key, descriptor in authoring.PRESETS.items()}
    targets.extend(("preset/" + key, sample, key, fields) for key, fields in presets.items())
    for key in (authoring.HEADING, authoring.LOGO, *authoring.ROW_IDS):
        preset = "text" if key == authoring.HEADING else "image" if key == authoring.LOGO else "menu-text-button"
        fields = {field: source[key].get(field, original) for field, original in presets[preset].items()}
        if key == authoring.HEADING:
            fields[authoring.HEADING_SHADOW_COLOUR] = source[key][authoring.HEADING_SHADOW_COLOUR]
        targets.append(("copy/" + key, sample, preset, fields))
    domains = {}
    for key, owner, preset, baseline in targets:
        fields = authoring.APPEARANCE_FIELDS.intersection(baseline)
        button = authoring.menu_button(preset, owner)
        if button:
            fields.update(authoring.STATE_COLOURS)
        else:
            fields.update(field for field in authoring.STATE_COLOURS
                          if authoring.visual_state_field(owner, preset, field)
                          and authoring.BUTTON_STATE_BASE[field] in baseline)
        if not fields:
            continue
        kind = authoring.shared_kind(owner, preset)
        records = {}
        for field in sorted(fields):
            base = authoring.BUTTON_STATE_BASE.get(field, field)
            record = {"original": baseline.get(field, baseline[base])}
            if field != base:
                record.update(base=base, layers=authoring.APPEARANCE["previewLayers"][field.split(".")[1]])
                if not button:
                    record["instanceRequires"] = "Assigned Action"
            shared = authoring.shared_image_key(owner, field) if kind == "image" else field
            if kind and shared in authoring.shared_fields(kind):
                record.update(sharedKind=kind, sharedField=shared)
            records[field] = record
        domains[key] = records
    return domains


def stock_observation(matches):
    for area, scope in (("stock-control-inventory", "connected screen inventory"),
                        ("main-menu-stock-controls", "MENUPAGE_START_MENU")):
        receipt = matches.get(area)
        if not receipt:
            continue
        observed = json.loads((ROOT / receipt["evidence"]).read_bytes())
        return {"status":"OBSERVED", "scope":scope, "candidate":receipt["candidate"], "sha256":receipt["sha256"],
                "evidence":receipt["evidence"], "screens":observed["screens"],
                "counts":stock_counts(observed["screens"])}
    return {"status":"NOT RUN on matching inputs", "screens":[]}


def jsx_source_index(source):
    """Index component declarations, imports and explicit label associations at authored locations."""
    import re

    modules = {}
    label_targets = defaultdict(list)
    identified = defaultdict(list)
    for file in {site["path"] for site in source["sites"] if site["kind"].startswith("jsx-")}:
        text = (ROOT / file).read_text(encoding="utf-8")
        lines = text.splitlines(keepends=True)
        starts = [0]
        for line in lines:
            starts.append(starts[-1] + len(line))
        declarations = {}
        for match in re.finditer(r"^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function|const|class)\s+([A-Z][\w$]*)\b", text, re.M):
            declarations[match[1]] = f"{file}:{text.count(chr(10), 0, match.start()) + 1}"
        imports = {}
        for match in re.finditer(r"(?:^|\n)import\s+\{([^{}]+)\}\s+from\s+[\"']([^\"']+)", text):
            for binding in match[1].split(","):
                names = binding.strip().split(" as ")
                if names[0] and not names[0].startswith("type "):
                    imports[names[-1]] = (match[2], names[0])
        modules[file] = (text, starts, imports, declarations)
    for site in source["sites"]:
        if not site["kind"].startswith("jsx-"):
            continue
        file, owner = site["path"], site["owner"]
        binding = site.get("bindings", {})
        text, starts, _, _ = modules[file]
        position = starts[site["line"] - 1] + site["column"] - 1
        # A child supplied through a primitive's JSX render prop receives its
        # interaction on cloning. Keep the conditional fallback in the same
        # expression in scope as well. Ambiguous nearby expressions are retained.
        run_up = text[max(0, position - 500):position]
        if re.search(r"\brender\s*=\s*\{[^\n;]{0,400}$", run_up) or re.search(r"\brender\s*=\s*\{\s*$", run_up):
            site["possibleRenderTarget"] = True
        if "alt" in site["attributes"]:
            match = re.match(r"""<[^<>]*?\balt\s*=\s*(?:\{([^{}<>]+)\}|("[^"]*"|'[^']*'))""", text[position:position + 800])
            if match:
                site.setdefault("bindings", {})["alt"] = match[1] or match[2]
        if identifier := binding.get("id"):
            identified[file, owner, identifier].append(site)
        if "htmlFor" not in site["attributes"] or site["name"] not in ("FieldLabel", "Label", "label"):
            continue
        # Read simple JSX label links only. Compound expressions stay unresolved.
        match = re.match(r"""<[^<>]*?\bhtmlFor\s*=\s*(?:\{([\w.]+)\}|("[^"]*"|'[^']*'))[^<>]*>\s*(?:\{([^{}<>]+)\}|([^{}<>]+))""", text[position:position + 800])
        if match:
            label_targets[file, owner, match[1] or match[2]].append({
                "source": "associated label", "value": (match[3] or match[4]).strip(),
                "location": f'{file}:{site["line"]}:{site["column"]}'})
    return modules, identified, label_targets


def component_origin(site, modules):
    file, name = site["path"], site["name"].split(".")[0]
    _, _, imports, declarations = modules[file]
    if name in declarations:
        return declarations[name]
    if name not in imports:
        return None
    package, symbol = imports[name]
    if package.startswith("@/"):
        path = ROOT / "src/studio/renderer" / package[2:]
    elif package.startswith("."):
        path = (ROOT / file).parent / package
    else:
        return f"{package}#{symbol}"
    for extension in (".tsx", ".ts"):
        relative = path.with_suffix(extension).resolve().relative_to(ROOT).as_posix()
        if relative in modules:
            return modules[relative][3].get(symbol, relative)
        if (ROOT / relative).is_file():
            return relative
    return None


def source_name_candidates(site, identified, labels):
    """Source candidates in naming precedence order. Runtime composition can change the result."""
    file, owner = site["path"], site["owner"]
    binding = site.get("bindings", {})
    result = []
    if reference := binding.get("aria-labelledby"):
        entry = {"source": "aria-labelledby", "value": reference}
        if isinstance(reference, str) and reference.startswith(('"', "'")) and reference[-1] == reference[0]:
            targets = []
            for token in reference[1:-1].split():
                for quote in ('"', "'"):
                    targets.extend(identified.get((file, owner, quote + token + quote), []))
            if targets:
                entry["candidateTargets"] = [f'{file}:{row["line"]}:{row["column"]}' for row in targets]
        result.append(entry)
    if explicit := binding.get("aria-label"):
        result.append({"source": "aria-label", "value": explicit})
    if identifier := binding.get("id"):
        result.extend(labels.get((file, owner, identifier), []))
    if label := binding.get("label"):
        result.append({"source": "component label prop", "value": label})
    if site["name"] == "img" and "alt" in binding:
        result.append({"source": "image alternative", "value": binding["alt"]})
    if site["name"] in ("button", "summary", "label", "option", "Button", "Label", "FieldLabel") or site["name"].endswith(("Item", "Trigger")):
        if text := site.get("text"):
            result.append({"source": "direct child text", "value": text})
    if title := binding.get("title"):
        result.append({"source": "title", "value": title})
    return result


def site_role(site, origin):
    """Describe the site's local input mechanism independently of area or suite registration."""
    kind, name, owner = site["kind"], site["name"], site["owner"]
    if kind.startswith("python-"):
        roles = {"python-cli": ("command-line-input", "command-line argument or command declaration"),
                 "python-decode": ("decoder", "serialization or resource conversion"),
                 "python-file": ("file-operation", "path, filesystem or file-content operation"),
                 "python-service": ("service-entry", "service entry point")}
        role, behavior = roles[kind]
        return role, f"{owner} · {behavior} · {name}"
    if kind in ("listener", "callback-property", "bridge-call", "ipc-command", "bridge-members", "boundary-call", "listener-assignment"):
        detail = site.get("event", "") or ", ".join(site.get("members", []))
        return kind, f"{owner} · {name}" + (f" · {detail}" if detail else "")
    attrs = set(site.get("attributes", ()))
    binding = site.get("bindings", {})
    handlers = site.get("handlers", {})
    events = [key for key in handlers if key.startswith("on")]
    callbacks = [key for key in handlers if key not in events and key != "open"]
    if events:
        return "event-handler", f"{owner} binds {', '.join(events)} on {name}."
    if callbacks:
        return "component-callback", f"{owner} passes {', '.join(callbacks)} to {name}."
    native = kind == "html-control" or name[:1].islower()
    if native:
        if name in ("a", "button", "canvas", "details", "dialog", "form", "input", "label", "option", "select", "summary", "textarea"):
            return "native-input-or-association", f"{owner} declares a {name} surface, native interaction or label association."
        if site.get("possibleRenderTarget"):
            return "possible-render-target", f"{owner} places {name} in or near a primitive render expression. Inspect composed target props."
        passive_roles = {'"alert"', '"group"', '"heading"', '"img"', '"list"', '"none"', '"presentation"', '"region"', '"status"', '"tooltip"'}
        if ("role" in attrs and binding.get("role") not in passive_roles or
                attrs & {"autoFocus", "contentEditable", "draggable", "tabIndex", "tabindex", "useMap", "accessKey", "controls", "popoverTarget"}):
            return "semantic-or-focus-target", f"{owner} declares a role, focus or other interaction attribute on {name}."
        if any(attr.startswith("...") for attr in attrs):
            return "forwarded-props", f"{owner} forwards caller properties to {name}. Inspect the supplied properties at each use."
        if "ref" in attrs or "id" in attrs or any(attr.startswith("data-") for attr in attrs):
            return "referenced-markup", f"{owner} exposes {name} to a ref or selector. Inspect consumers of that reference."
        if name in {"dd", "div", "dl", "dt", "fieldset", "h1", "h2", "h3", "header", "i", "img", "legend", "li",
                    "main", "nav", "ol", "output", "p", "path", "section", "small", "span", "strong", "svg", "time", "ul"}:
            return "passive-native-markup", f"{owner} renders {name} with no independent input declared at this site."
        return "unresolved-native", f"Inspect {name} inside {owner} for implicit behavior."
    if origin and origin.startswith("lucide-react#") and not any(a.startswith("...") for a in attrs) and "ref" not in attrs:
        return "icon", f"{owner} renders the {name} icon. The surrounding control supplies any action."
    if any(attr.startswith("...") for attr in attrs):
        return "forwarded-props", f"{owner} forwards caller properties to {name}. Inspect the supplied properties at each use."
    if name.endswith(".Provider") or name in ("Fragment", "Suspense"):
        return "composition", f"{owner} supplies React context or composes children through {name}."
    if "ref" in attrs:
        return "component-ref", f"{owner} takes a reference to {name}. Inspect consumers of the reference."
    if name in ("InspectorSection", "CompoundProperty", "RadiusDetails", "EdgeProperty", "FontProperty"):
        return "inspector-disclosure", f"{owner} composes {name} for its labelled inspector group and expansion state."
    if name in ("FieldError", "FieldDescription", "FieldLegend", "FieldLabel", "PropertyLabel", "FieldTitle"):
        return "field-text", f"{owner} supplies the field's label, help or error content through {name}."
    if name.endswith(("Trigger", "TriggerButton")):
        return "component-trigger", f"{owner} exposes the {name} trigger through its primitive or render target."
    if name.endswith(("MenuItem", "RadioItem", "CheckboxItem", "SelectItem", "ComboboxItem")):
        return "component-option", f"{owner} supplies an action or selectable item through {name}."
    if name in ("Field", "FieldGroup", "FieldSet", "InputGroup", "InputGroupAddon", "PropertyPair", "FrameVertexPair",
                "TextureCoordinatePair", "CropPair", "NumberFieldGroup", "SectionHeading"):
        return "field-group", f"{owner} groups or arranges child property controls through {name}."
    if name in ("EdgeSchematic", "EdgeLegend", "MixedEdgePreview", "PaddingPreview", "MarginPreview", "SourceBlend",
                "HitRegionPreview", "ArtworkSourceSize", "ResourceThumbnail", "SplashPreview", "FontSample", "FontChoicePreview"):
        return "preview-or-readout", f"{owner} presents a value, sample or schematic through {name}."
    if name.endswith(("Content", "Group", "List", "Positioner", "Portal", "Sub", "Overlay")):
        return "component-container", f"{owner} composes the {name} container and its content."
    if name in ("Button", "InputGroupButton", "ResizableHandle", "ScrollBar", "ColorPickerSlider", "ColorPickerArea",
                "ColorPickerEyeDropper", "ColorPickerCopy", "Toggle", "ElementPicker", "ComboboxClear", "DialogPrimitive.Close"):
        return "composed-control", f"{owner} renders {name}. Its primitive or enclosing component can supply the interaction."
    if origin:
        return "component-use", f"{owner} composes {name}. Follow its implementation and the properties at this call site."
    return "dynamic-component", f"Resolve {name} in {owner} for the mounted instance."


def site_coverage(source, fields, commands):
    """Link discoverable sites to known contracts. A shared profile or registered test is not execution."""
    profiles = {
        "numeric": ("Numeric properties", "Source baseline, preset creation snapshot or linked treatment.", ["number-format"]),
        "colour": ("Names, captions and pickers", "Resolved source paint, creation snapshot or linked treatment.", ["main-menu-appearance"]),
        "caption": ("Names, captions and pickers", "Selected locale, content mode and resource provider.", ["main-menu-selection-caption-content"]),
        "names": ("Names, captions and pickers", "Source or creation name, or the named definition.", ["main-menu-editor-names", "shared-definition-names"]),
        "choice": ("Names, captions and pickers", "Selected owner's effective option or read-only mixed value.", ["main-menu-parent-options"]),
        "reset": ("Names, captions and pickers", "Source, creation or linked treatment for the specific field.", ["inspector-appearance-measures"]),
        "shared": ("Names, captions and pickers", "Selected definition and its eligible linked owners.", ["shared-caption-content"]),
        "elements": ("Other routes to state", "Current selected tree owner and its workspace.", ["main-menu-editor-names", "screen-discovery"]),
        "canvas": ("Other routes to state", "Current viewport, selection and effective geometry.", ["main-menu-selection-transforms"]),
        "documents": ("Other routes to state", "Restored workspace or the connected source screen.", ["document-transition"]),
        "navigation": ("Other routes to state", "Connected screen graph, active document and current owner.", ["navigation-map"]),
        "shell": ("Other routes to state", "Workspace, connection, shell command or local view state.", []),
        "assets": ("Names, captions and pickers", "Connected resource catalogue and current typed reference.", ["splash-assets", "font-uses"]),
        "connect": ("Other routes to state", "Connection dialog path and active operation.", []),
        "native": ("Native and journal command contracts", "Operation-specific sender, session, revision and arguments.", []),
        "journal": ("Native and journal command contracts", "Current installation document, source baselines and revision.", []),
        "guest": ("Other routes to state", "Accepted runtime revision and active guest session.", []),
        "inspector": ("Look up an individual control", "Current inspector selection, section, filter and field bindings.", []),
        "primitive": ("Look up an individual control", "Caller-supplied properties, UI primitive and rendered target.", []),
        "serviceFiles": ("Native and journal command contracts", "Selected installation, referenced resource, project or local evidence file.", []),
        "cli": ("Native and journal command contracts", "Parsed developer command, arguments and selected evidence or project path.", []),
        "preview": ("Other routes to state", "Active preview sample and preview-only menu selection.", []),
        "source": ("Look up an individual control", "See the source binding. Individual domain and instance evidence need reconciliation.", []),
    }
    by_field = defaultdict(list)
    for area, (_, requirements) in EDITOR_AREAS.items():
        for requirement in requirements:
            if requirement.startswith("field/"):
                by_field[requirement[6:]].append(area)
    for field, record in fields.items():
        record["registeredTestAreas"] = sorted(by_field[field])
    for profile, (_, _, areas) in profiles.items():
        if missing := set(areas) - EDITOR_AREAS.keys():
            raise ValueError(f"Update {profile} test area references: {sorted(missing)}")

    files = {"connect-dialog":"connect", "design-canvas":"canvas", "documents":"documents", "elements":"elements",
             "color-picker":"colour", "property-colour":"colour", "selection-colours":"colour",
             "number-field":"numeric", "number-format":"numeric", "workspace":"documents", "authoring":"journal",
             "navigation-map":"navigation","navigation-graph":"navigation","history":"shell"}
    controls = {"PropertyNumberField":"numeric", "CalculatedNumber":"numeric", "CaptionText":"caption",
                "CaptionResource":"caption", "InstanceName":"names", "PropertyColour":"colour",
                "PropertyChoice":"choice","CaptionLayoutChoice":"choice","NumericSwitch":"choice","ConstraintControls":"choice",
                "PropertyReset":"reset","SharedDesignPicker":"shared","ImageResourcePicker":"assets","FontFamilyPicker":"assets"}
    # Each link below identifies a related test source, independently of execution.
    # Match narrow functions/components before consulting the containing module.
    area_by_symbol = {
        "BackdropPreviewMenu":"main-menu-backdrop-motion", "HighlightPreviewMenu":"main-menu-highlight",
        "CursorPreviewMenu":"main-menu-cursor", "SharedDesignUses":"shared-definition-uses",
        "HierarchyParentProperty":"main-menu-parent-options", "SelectionVisualOrder":"main-menu-selection-order",
        "SpacingEdges":"main-menu-padding", "PaddingPreview":"main-menu-padding", "HitRegionPreview":"main-menu-hit-area",
        "FrameVertexPair":"main-menu-frames", "TextureCoordinatePair":"button-artwork-uv",
        "SharedPolygonProperties":"shared-frame-design", "ContainerProperties":"container-flow",
        "GameLanguageProperty":"game-language", "ImageAlignmentPair":"main-menu-image-layout",
        "PropertyNumberField":"number-format", "CaptionText":"main-menu-selection-caption-content",
        "PropertyColour":"inspector-selection-colours", "StrokeContents":"inspector-stroke",
        "StrokeSection":"inspector-stroke", "SelectionColourRows":"inspector-selection-colours",
        "FontProperty":"main-menu-font-family", "InstanceName":"main-menu-editor-names",
        "CanvasViewCommands":"canvas-wheel-controls", "DocumentsBar":"document-transition", "Pane":"studio-tabs",
        "ImageResourcePicker":"main-menu-image-resources", "FontFamilyPicker":"main-menu-font-family",
        "ElementActions":"visual-actions", "DesignCanvas":"canvas-selection"}
    area_by_file = {
        "backdrop-preview":"main-menu-backdrop-motion", "highlight-preview":"main-menu-highlight",
        "cursor-preview":"main-menu-cursor", "outro-stage":"outro-stage", "design-zoom":"canvas-wheel-controls",
        "navigation-layout":"navigation-map", "navigation-map":"navigation-map", "assets-browser":"assets-search",
        "selection-colours":"inspector-selection-colours", "splash-assets":"splash-assets",
        "font-assets":"font-uses", "dictionary-assets":"dictionary-assets", "image-resource-picker":"main-menu-image-resources",
        "property-colour":"inspector-visual-pickers", "number-field":"number-format", "documents":"document-transition",
        "history":"studio-feedback", "font-family-picker":"main-menu-font-family"}
    related_python = {
        "authoring":"test_authoring.py", "caption_mode_migration":"test_authoring.py",
        "upgrade_saved_project":"test_authoring.py", "visual_hierarchy":"test_authoring.py",
        "gxt":"test_gxt.py", "connect":"test_gxt.py", "image_resources":"test_texture_validation.py",
        "imported_images":"test_texture_validation.py"}
    modules, identified, labels = jsx_source_index(source)
    count = Counter()
    role_counts = Counter()
    status_counts = Counter()
    name_counts = Counter()
    locations = Counter()
    literal_count = 0
    for site in source["sites"]:
        file, name, kind = site["path"], site["name"], site["kind"]
        bindings = site.get("bindings", {})
        expression = bindings.get("field", "")
        literal = None
        if isinstance(expression, str) and len(expression) > 2 and expression[0] in "'\"" and expression[0] == expression[-1]:
            literal = expression[1:-1]
        profile = controls.get(name) or controls.get(site["owner"]) or files.get(Path(file).stem)
        command = None
        if kind == "ipc-command":
            command = site.get("event", "").strip('"')
        elif kind == "bridge-call":
            command = name.removeprefix("window.studio.")
        if command in commands["Native commands"]:
            site["nativeCommand"] = command
            profile = "native"
        if not profile:
            stem = Path(file).stem
            if kind.startswith("python-"):
                profile = "cli" if kind == "python-cli" or stem == "studio" else "serviceFiles"
            elif "runtime-host/" in file:
                profile = "guest"
            elif "src/studio/main/" in file or "/preload/" in file:
                profile = "native"
            elif "asset" in Path(file).stem or "picker" in Path(file).stem:
                profile = "assets"
            elif stem == "studio":
                profile = "shell"
            elif "/components/ui/" in file:
                profile = "primitive"
            elif stem in ("element-properties", "property-label", "composition-blur"):
                profile = "inspector"
            elif stem in ("backdrop-preview", "highlight-preview", "cursor-preview", "outro-stage"):
                profile = "preview"
            elif stem == "design-zoom":
                profile = "canvas"
            elif stem == "workspace-drafts":
                profile = "documents"
            elif stem == "navigation-layout":
                profile = "navigation"
            else:
                profile = "source"
        # Nested calls can share a start position (e.g. Path(...).read_bytes()).
        location = f'{file}:{site["line"]}:{site["column"]}'
        locations[location] += 1
        site["siteId"] = location if locations[location] == 1 else f"{location}/{locations[location]}"
        site["profile"] = profile
        origin = component_origin(site, modules) if kind.startswith("jsx-") and name[:1].isupper() else None
        if origin:
            site["componentSource"] = origin
        role, behavior = site_role(site, origin)
        role_counts[role] += 1
        site["sourceRole"] = role
        site["sourceBehavior"] = behavior
        if kind.startswith("jsx-") or kind == "html-control":
            candidates = source_name_candidates(site, identified, labels)
            if candidates:
                site["nameSourceCandidates"] = candidates
                name_counts.update({entry["source"] for entry in candidates})
        area = area_by_symbol.get(name) or area_by_symbol.get(site["owner"]) or area_by_file.get(Path(file).stem)
        if area:
            site["relatedTestSource"] = EDITOR_AREAS[area][0]
        elif kind.startswith("python-") and (test := related_python.get(Path(file).stem)):
            site["relatedTestSource"] = f"tests/integration/{test}"
        if literal in fields:
            literal_count += 1
            site["fieldRef"] = literal
        if "defaultValue" in bindings:
            site["defaultExpression"] = bindings["defaultValue"]
        if role == "passive-native-markup":
            status = "passiveMarkup"
        elif role in ("dynamic-component", "unresolved-native", "forwarded-props", "referenced-markup", "component-ref", "possible-render-target"):
            status = "runtimeResolution"
        elif literal in fields:
            status = "literalField"
        else:
            status = "sourceOnly" if profile == "source" else "profile"
        site["statusRef"] = status
        status_counts[status] += 1
        count[profile] += 1
    source["coverageProfiles"] = {name:dict(reference="docs/input-validation.md#" + section.lower().replace(",", "").replace(" ", "-"),
        baselineContext=baseline, registeredTestAreas=areas) for name, (section, baseline, areas) in profiles.items()}
    source["statuses"] = {name:dict(discovery="SOURCE LOCATED", implementation="INDIVIDUAL BEHAVIOR NOT VERIFIED",
        testing="NO EXECUTION ATTRIBUTED TO THIS SITE", documentation=scope) for name, scope in (
        ("literalField","Field contract and general profile linked. Inspect owner, state and scope at the call site."),
        ("profile","General profile linked. Review dynamic arguments and each mounted instance."),
        ("passiveMarkup","Native markup has no independent input declared here. Ancestor or enclosing control behavior is indexed separately."),
        ("runtimeResolution","Trace caller props, selected component, DOM reference or selector for the mounted instance."),
        ("sourceOnly","Source role located. The site's contract still requires reconciliation."))}
    source["nameEvidence"] = "Candidates from JSX, static HTML, component props and unambiguous source links. Inspect mounted accessibility output for the effective name, including dynamic and conditional labels."
    source["testEvidence"] = "Related test sources and registered area names identify where to look. Use a matching journey receipt or suite result for execution evidence."
    source["coverageCounts"] = dict(profiles=dict(sorted(count.items())), literalFieldSites=literal_count,
        roles=dict(sorted(role_counts.items())), statuses=dict(sorted(status_counts.items())),
        withComponentSource=sum("componentSource" in row for row in source["sites"]),
        withRelatedTestSource=sum("relatedTestSource" in row for row in source["sites"]),
        withNameCandidates=sum("nameSourceCandidates" in row for row in source["sites"]), nameSources=dict(sorted(name_counts.items())))


def main():
    catalogue = json.loads((ROOT / "resources/catalogue/inspector-presentation.json").read_bytes())
    lines = (ROOT / "Prompt.md").read_text(encoding="utf-8-sig").splitlines()
    owners, presets, domains, shared = registered_values()
    source = json.loads(subprocess.check_output(["node", "tools/control_sites.cjs"], cwd=ROOT))
    fields = contracts_by_field(lines, catalogue)
    commands = command_contracts()
    site_coverage(source, fields, commands)
    inventory = screen_inventory()
    evidence = editor_snapshot()
    specification, latest, matches = (evidence[key] for key in ("specification", "latest", "development"))
    stock = stock_observation(matches)
    colours = colour_domains()
    indirect = indirect_inputs()
    report = {
        "specification":specification, "reference":"docs/input-validation.md",
        "commands":commands, "sourceSites":source, "indirectInputs":indirect,
        "desktopJourneys":journey_index(latest, matches),
        "evidenceEnvironmentError":evidence["environmentError"],
        "screens":{id_: {key: screen[key] for key in ("id", "name", "kind", "owners", "bindings", "exclusions")}
                   for id_, screen in inventory["screens"].items()},
        "fields":fields, "families":catalogue["families"], "nonInspectorFields":catalogue["nonInspectorFields"],
        "sourceOwners":owners, "presets":presets, "numericDomains":domains, "colourDomains":colours, "sharedFields":shared,
        "stockInspector":stock,
        "counts":{"indirectConsumers":len(indirect["rows"]), "numericBindings":sum(map(len, domains.values())), "colourBindings":sum(map(len, colours.values())),
                  "registeredDesktopJourneys":len(EDITOR_AREAS), "matchingDesktopJourneys":len(matches),
                  "inspectorFamilies":len(catalogue["families"]), "stockScreensInspected":len(stock["screens"]),
                  "stockOwnersInspected":sum(len(screen["rows"]) for screen in stock["screens"]),
                  "screenInventory":inventory["counts"], "sourceSites":source["counts"]},
    }
    output = ROOT / "out/input-validation/inventory.json"
    save(output, report)
    print(json.dumps({"output":str(output), **report["counts"]}, indent=2))


if __name__ == "__main__":
    main()
