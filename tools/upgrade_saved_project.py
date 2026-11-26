"""Upgrade older journals explicitly, with byte-for-byte recovery copies."""
import argparse
from copy import deepcopy
import hashlib
import os
from pathlib import Path
import sys

from gxt import discover
from installation import ENGLISH_GXT, TRANSLATED_GXT, direct_dictionary, resource_fingerprint
from storage import ROOT, save, windows_io_path

sys.path.insert(0, str(ROOT / "src/services"))
from authoring import (
    CAPTION_CONTENT, DEFAULT_LANGUAGE, EXPLICIT, PLACEMENT, ROW_IDS, TEXT_CAPTION, TEXT_MODE,
    TRANSLATABLE_FIELDS, X, Y, authored_dictionary_payloads, caption_key, plain,
    PROJECT_SCHEMA, migrate_caption_record, preserve_destination_caption_resources, read_authoring_json, source_originals,
    transaction, validate_caption_field, verify_record, write_authoring_bytes,
)
from connect import validate


def snapshots(state):
    yield from state["overrides"].items()
    for event in state.get("history", []):
        if event.get("scope", "runtime") == "runtime":
            for edge in ("before", "after"):
                yield event["element"], event[edge]


def upgrade_records(folder, manifest, dictionaries, occupied, *, apply=False):
    identity = manifest["projectIdentity"]
    stock = {"american": ENGLISH_GXT, **{name.casefold(): digest for digest, name in TRANSLATED_GXT.items()}}
    old_entries = [entry for entry in manifest["entries"] if not direct_dictionary(entry["path"])
                   or stock.get(Path(entry["path"]).stem.casefold()) == entry["sha256"]]
    accepted = {identity, manifest["sha256"], resource_fingerprint(old_entries)}
    recorded = {}
    for name in ("installation.json", "installation.previous.json"):
        path = folder / name
        if os.path.lexists(path):
            plain(path)
            data = path.read_bytes()
            state = read_authoring_json(data.decode("utf-8"))
            if (not isinstance(state, dict) or type(state.get("schema")) is not int or state["schema"] not in (1, PROJECT_SCHEMA)
                    or not isinstance(state.get("base"), str) or state["base"] not in accepted):
                raise ValueError(f"{name} belongs to a different installation or Studio schema.")
            recorded[path] = data, state
    if folder / "installation.json" not in recorded:
        raise ValueError("Connect a saved Studio project before upgrading.")

    keys = {}
    changes = {}
    for path, (data, state) in recorded.items():
        changed = state["base"] != identity
        state["base"] = identity
        originals = state.get("originals", source_originals())
        for owner, values in snapshots(state):
            if (owner in ROW_IDS and originals[owner][PLACEMENT] != EXPLICIT
                    and PLACEMENT not in values and (X in values or Y in values)):
                values[PLACEMENT] = EXPLICIT
                changed = True
            english = {field: values[field] for field in CAPTION_CONTENT.values() if field in values}
            if not english:
                continue
            for field, value in english.items():
                validate_caption_field(field, value)
            field = CAPTION_CONTENT.get(values.get(TEXT_MODE))
            if field not in english:
                field = next(iter(english))
            caption = values.get(TEXT_CAPTION)
            if caption is None:
                if owner not in keys:
                    key = caption_key(state, owner, occupied)
                    keys[owner] = key
                caption = dict(key=keys[owner],
                               original=dict(language=DEFAULT_LANGUAGE, field=field, value=english[field]),
                               translations={})
                values[TEXT_CAPTION] = caption
            variant = caption["translations"].setdefault(DEFAULT_LANGUAGE, dict(field=field, values={}))
            variant["values"] = {**english, **variant["values"]}
            for field in TRANSLATABLE_FIELDS:
                values.pop(field, None)
            changed = True
        if state["schema"] != PROJECT_SCHEMA:
            state = migrate_caption_record(state)
            changed = True
        if preserve_destination_caption_resources(state):
            changed = True
        # Validation fills other source baselines for use in Studio.
        verify_record(deepcopy(state), identity)
        authored_dictionary_payloads(state, dictionaries, occupied)
        if changed:
            changes[path] = data, state

    if apply:
        for path, (data, _) in changes.items():
            archive = windows_io_path(folder / f"before-upgrade-{path.stem}-{hashlib.sha256(data).hexdigest()}.json")
            if not os.path.lexists(archive):
                write_authoring_bytes(archive, data)
            plain(archive)
            if archive.read_bytes() != data:
                raise ValueError(f"The recovery copy differs for {path.name}.")
        # Leave the primary record as the last commit point.
        for path, (_, state) in reversed(changes.items()):
            save(path, state)
    return len(changes)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("installation", type=Path)
    parser.add_argument("--apply", action="store_true", help="Save the upgraded journals and retain original copies.")
    args = parser.parse_args()
    root = args.installation.absolute()
    try:
        manifest = validate(root)
        occupied = set()
        dictionaries = discover(root, occupied=occupied)
        folder = root / ".vice-city-studio"
        with transaction(folder):
            count = upgrade_records(folder, manifest, dictionaries, occupied, apply=args.apply)
    except (OSError, ValueError, KeyError, TypeError) as error:
        sys.exit(str(error))
    print(f"{count} saved project journal(s) {'upgraded' if args.apply else 'require an upgrade'}.")
