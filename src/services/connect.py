"""Validate the selected PC installation and open its own authored store."""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
from installation import inventory, verified_english
from storage import linked
from authoring import state_for_ui,open_record,transaction


def directory_identity(root):
    if root.resolve() != root.absolute() or any(linked(p.lstat()) for p in (root, *root.parents)):
        raise ValueError("Choose a game folder without linked directories")
    stat = root.stat()
    return [str(stat.st_dev), str(stat.st_ino)]


def validate(root):
    directory = directory_identity(root)
    english_id, english = verified_english(root)
    manifest = inventory(root)
    if not any(e["path"].casefold()=="text/american.gxt" and e["sha256"]==english_id for e in manifest["entries"]):
        raise ValueError("English text changed during validation. Connect again.")
    catalogue = Path(__file__).resolve().parents[2] / "resources/catalogue/wasm-menus.json"
    screens = json.loads(catalogue.read_text(encoding="utf-8"))["screens"]
    for screen in screens:
        screen["titleCaption"] = english.get(screen["titleKey"])
        for row in screen["entries"]:
            row["caption"] = english.get(row["captionKey"])
    manifest["screens"] = screens
    manifest["directory"] = directory
    return manifest


def initialize(root, candidate):
    if directory_identity(root) != candidate["directory"]:
        raise ValueError("The installation folder changed. Choose the folder again.")
    folder = root / ".vice-city-studio"
    try:
        folder.mkdir()
    except FileExistsError:
        if linked(folder.lstat()) or not folder.is_dir():
            raise ValueError("The Studio data directory is unsafe")
    with transaction(folder):
        stored=open_record(folder,candidate["sha256"])
    return state_for_ui(stored)


if __name__ == "__main__":
    try:
        root = Path(sys.argv[2]).absolute()
        if sys.argv[1] == "validate":
            result = validate(root)
        elif sys.argv[1] == "initialize":
            result = initialize(root, json.load(sys.stdin))
        else:
            raise ValueError("Unknown connection operation")
        print(json.dumps(result))
    except (OSError, ValueError, KeyError) as error:
        sys.exit(str(error))
