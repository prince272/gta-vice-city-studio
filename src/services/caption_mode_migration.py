"""One-time conversion of schema-1 caption ownership, including all undo branches."""
from copy import deepcopy


CAPTION_MODE_SCHEMA = 2
MODE = "text.mode"
MODES = "text.languageModes"
INHERITED_LANGUAGES = "text.sharedModeLanguages"
LINK = "core.shared"
INSTANCE = "core.instance"


def local_caption_modes(state, *, source_modes, caption_presets, valid_language):
    if not isinstance(state, dict) or state.get("schema") != 1:
        return state
    result = deepcopy(state)

    def valid_mode(mode):
        if mode not in ("gxt", "literal", "formatted"):
            raise ValueError("Invalid saved caption mode.")
        return mode

    def localize(owner, local, designs):
        design = designs.get(local.get(LINK), {})
        instance = local.get(INSTANCE, {})
        markers = local.get(INHERITED_LANGUAGES, [])
        applicable = owner in source_modes or instance.get("preset") in caption_presets
        if INHERITED_LANGUAGES in local and (not applicable or LINK not in local or not isinstance(markers, list) or not markers
                        or not all(valid_language(locale) and locale == locale.casefold() and locale != "american"
                                   and locale not in local.get(MODES, {}) for locale in markers)
                        or sorted(set(markers)) != markers):
            raise ValueError("Invalid saved caption mode language ownership.")
        if not applicable or LINK not in local:
            return local
        shared = design.get("content", {})
        localized = dict(local)
        localized.pop(INHERITED_LANGUAGES, None)
        mask = local.get("core.sharedBaseline", [])
        if MODE in mask:
            mask = [field for field in mask if field != MODE]
            if mask:
                localized["core.sharedBaseline"] = mask
            else:
                localized.pop("core.sharedBaseline")
        if MODE in shared and MODE not in localized:
            localized[MODE] = valid_mode(shared[MODE])
        modes = {**shared.get(MODES, {}), **local.get(MODES, {})}
        if markers:
            baseline = (instance["creation"][MODE] if instance else
                        state.get("originals", {}).get(owner, {}).get(MODE, source_modes[owner]))
            for locale in markers:
                modes[locale] = shared.get(MODES, {}).get(locale, shared.get(MODE, baseline))
        if modes:
            localized[MODES] = modes
        # A mode-only definition used to select a local caption's published
        # GXT form even when the last edited form was different. Store the
        # actual selection alongside its existing words before removing it.
        caption = local.get("text.caption")
        if caption and (MODE in shared or MODES in shared or markers):
            variants = caption["translations"]
            normalized = {}
            for locale, variant in variants.items():
                mode = modes.get(locale, localized.get(MODE))
                field = {"literal": "text.literal", "formatted": "text.formatted"}.get(mode)
                if field in variant["values"] and field != variant["field"]:
                    normalized[locale] = {**variant, "field": field}
            if normalized:
                localized["text.caption"] = {**caption, "translations": {**variants, **normalized}}
        return localized

    def clean_design(design):
        if design.get("kind") not in ("caption", "button-caption"):
            return design
        cleaned = dict(design)
        for slot in ("fields", "baseline", "content", "baselineContent"):
            if slot not in design:
                continue
            values = dict(design[slot])
            if MODE in values:
                valid_mode(values.pop(MODE))
            for locale, mode in values.pop(MODES, {}).items():
                if not valid_language(locale) or locale != locale.casefold():
                    raise ValueError("Invalid Shared Design caption language.")
                valid_mode(mode)
            if values or slot in ("fields", "baseline"):
                cleaned[slot] = values
            else:
                cleaned.pop(slot)
        return cleaned

    def store_snapshot(owner, snapshot, store):
        if snapshot:
            store[owner] = snapshot
        else:
            store.pop(owner, None)

    def runtime_edges(event):
        # References into the original event also locate each corresponding migrated edge.
        if event.get("scope", "runtime") == "runtime":
            yield event["element"], event
        for key in ("placements", "bindingChanges"):
            yield from event.get(key, {}).items()
        tree = event.get("subtree", {})
        yield from tree.get("runtime", {}).items()
        for owner, child in tree.get("children", {}).items():
            yield owner, {"before": {}, "after": child}

    def replay(event, direction):
        prior, following = ("before", "after") if direction == "forward" else ("after", "before")
        for owner, edge in runtime_edges(event):
            if runtime.get(owner, {}) != edge[prior]:
                raise ValueError("Saved properties and undo history disagree.")
            store_snapshot(owner, edge[following], runtime)
        if event.get("scope") == "shared":
            owner = event["element"]
            if designs.get(owner, {}) != event[prior]:
                raise ValueError("Saved Shared Design and undo history disagree.")
            store_snapshot(owner, event[following], designs)

    history = state.get("history", [])
    cursor = state.get("cursor", 0)
    if not isinstance(history, list) or type(cursor) is not int or not 0 <= cursor <= len(history):
        raise ValueError("Invalid authoring journal header.")
    if not isinstance(state.get("overrides"), dict) or not isinstance(state.get("sharedDesigns", {}), dict):
        raise ValueError("Invalid saved project properties.")
    runtime = dict(state["overrides"])
    designs = dict(state.get("sharedDesigns", {}))
    result["overrides"] = {owner: localize(owner, local, designs) for owner, local in runtime.items()}
    if "sharedDesigns" in state:
        result["sharedDesigns"] = {owner: clean_design(design) for owner, design in designs.items()}
    for event in reversed(history[:cursor]):
        replay(event, "backward")
    for i, old in enumerate(history):
        event = result["history"][i]
        shared = old.get("scope") == "shared"
        shared_mode = shared and old.get("field") == MODE
        owner = old["element"]
        changed = dict(runtime_edges(old))
        if shared_mode:
            for use, local in runtime.items():
                if local.get(LINK) == owner:
                    changed.setdefault(use, None)
        prior = {use: localize(use, runtime.get(use, {}), designs) for use in changed}
        replay(old, "forward")
        after = {use: localize(use, runtime.get(use, {}), designs) for use in changed}
        for use, edge in runtime_edges(event):
            edge.update(before=prior[use], after=after[use])
        children = event.get("subtree", {}).get("children", {})
        for use in children:
            children[use] = after[use]
        if shared:
            event.update(before=clean_design(old["before"]), after=clean_design(old["after"]))
        if shared_mode:
            if (old.get("command") not in ("shared-set", "shared-reset") or event["before"] != event["after"]
                    or not valid_language(old.get("language"))):
                raise ValueError("Invalid shared caption mode history.")
            pairs = {use: dict(before=prior[use], after=after[use]) for use in changed if prior[use] != after[use]}
            for key in ("owners", "placements", "resetTarget"):
                event.pop(key, None)
            if pairs:
                uses = list(pairs)
                event.update(scope="runtime", command="set", element=uses[0], **pairs.pop(uses[0]))
                if pairs:
                    event.update(owners=uses, placements=pairs)
            else:
                event["command"] = "checkpoint"
                event.pop("field")
                event.pop("language")
        elif event.get("field") == MODE and event.get("resetTarget") == "shared":
            event["command"] = "set"
            event.pop("resetTarget")
    result["schema"] = CAPTION_MODE_SCHEMA
    return result
