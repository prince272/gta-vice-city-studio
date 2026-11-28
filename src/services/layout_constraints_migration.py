"""One-time schema-2 layout conversion before an installation journal is opened."""


PREVIOUS_SCHEMA = 2
CONSTRAINTS_SCHEMA = 3
PROJECT_SCHEMA = 4
LAYOUT_FIELDS = {"layout.anchorX": "layout.constraintX", "layout.anchorY": "layout.constraintY"}
NATIVE_PROJECTION = 3


def migrate_layout_constraints(state, snapshot_id):
    """Convert working values, restore points and the entire undo/redo branch in place."""
    if state.get("schema") != PREVIOUS_SCHEMA:
        return False

    def values(record, *, local=False):
        for old, new in LAYOUT_FIELDS.items():
            if old not in record:
                continue
            prior = record.pop(old)
            if type(prior) is not int or not 0 <= prior <= NATIVE_PROJECTION or new in record:
                raise ValueError("Invalid previous layout mode. The saved project was preserved.")
            if prior != NATIVE_PROJECTION:
                record[new] = prior
            elif local and "core.shared" in record:
                pins = record.setdefault("core.sharedBaseline", [])
                if old not in pins:
                    pins.append(old)
        if "core.sharedBaseline" in record:
            pins = record["core.sharedBaseline"]
            if not isinstance(pins, list) or any(not isinstance(field, str) for field in pins):
                raise ValueError("Invalid saved Shared Design baseline. The saved project was preserved.")
            converted = [LAYOUT_FIELDS.get(field, field) for field in pins]
            if len(set(converted)) != len(converted):
                raise ValueError("Conflicting saved Shared Design baseline fields. The saved project was preserved.")
            record["core.sharedBaseline"] = sorted(converted)
        if "core.instance" in record:
            values(record["core.instance"]["creation"])

    def definition(record):
        for layer in ("baseline", "fields"):
            if layer in record:
                values(record[layer])

    def pair(record, convert):
        convert(record["before"])
        convert(record["after"])

    def local_values(record):
        values(record, local=True)

    for record in state.get("originals", {}).values():
        values(record)
    for record in state["overrides"].values():
        local_values(record)
    for record in state.get("sharedDesigns", {}).values():
        definition(record)

    snapshots = state.get("design-snapshots", {})
    replacements = {}
    for old, snapshot in snapshots.items():
        if snapshot_id(snapshot) != old:
            raise ValueError("The saved checkpoint geometry differs from its digest.")
        for record in snapshot["runtime"].values():
            local_values(record)
        for record in snapshot["shared"].values():
            definition(record)
        replacements[old] = snapshot_id(snapshot)
    if "design-snapshots" in state:
        state["design-snapshots"] = {replacements[old]: record for old, record in snapshots.items()}
    for point in state.get("named-checkpoints", {}).values():
        point["snapshot"] = replacements[point["snapshot"]]

    for event in state.get("history", []):
        if event.get("command") == "checkpoint-rollback":
            event["before"] = replacements[event["before"]]
            event["after"] = replacements[event["after"]]
            continue
        scope = event.get("scope", "runtime")
        if scope == "runtime":
            pair(event, local_values)
        elif scope == "shared":
            pair(event, definition)
        field = event.get("field")
        if isinstance(field, str) and field in LAYOUT_FIELDS:
            event["field"] = LAYOUT_FIELDS[field]
        for slot in ("placements", "bindingChanges"):
            for record in event.get(slot, {}).values():
                pair(record, local_values)
        subtree = event.get("subtree", {})
        for record in subtree.get("children", {}).values():
            local_values(record)
        for record in subtree.get("runtime", {}).values():
            pair(record, local_values)
    state["schema"] = CONSTRAINTS_SCHEMA
    return True


def migrate_constraint_defaults(state, source_defaults):
    """Give every supported stock axis an explicit default at the schema boundary."""
    if state.get("schema") != CONSTRAINTS_SCHEMA:
        return False
    for owner, original in state.get("originals", {}).items():
        for field, start in source_defaults.get(owner, {}).items():
            original.setdefault(field, start)
    state["schema"] = PROJECT_SCHEMA
    return True
