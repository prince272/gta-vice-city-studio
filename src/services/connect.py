"""Validate the selected PC installation and open its own authored store."""
import json
import hashlib
from pathlib import Path
import stat
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
from gxt import discover
from installation import inventory, verified_english
from storage import linked
from authoring import PENDING_WRITE, TEXT_CAPTION, caption_publication, open_record, pending_write, plain, state_for_ui, transaction, verify_record
from image_resources import DICTIONARY, RADIO_DICTIONARY, HUD_DICTIONARY, validate_dictionary


def directory_identity(root):
    try:
        if root.resolve() != root.absolute() or any(linked(p.lstat()) for p in (root, *root.parents)):
            raise ValueError("Choose a game folder without linked directories.")
        identity = root.stat()
    except (FileNotFoundError, NotADirectoryError) as error:
        raise ValueError("Folder not found. Check the path or use Browse.") from error
    except PermissionError as error:
        raise ValueError("Can’t access this folder. Check your permissions.") from error
    except OSError as error:
        raise ValueError("Can’t open this folder. Check the path or use Browse.") from error
    if not stat.S_ISDIR(identity.st_mode):
        raise ValueError("Choose the game installation folder.")
    return [str(identity.st_dev), str(identity.st_ino)]


def report_check(check):
    print("studio-check:" + check, file=sys.stderr, flush=True)


def validate(root, report=lambda _check: None):
    directory = directory_identity(root)
    report("folder")
    try:
        executable = (root / "gta-vc.exe").lstat()
    except FileNotFoundError:
        executable = None
    if not executable or not stat.S_ISREG(executable.st_mode) or linked(executable) or not executable.st_size:
        raise ValueError("Choose a classic PC installation containing gta-vc.exe.")
    report("executable")
    english_id, english = verified_english(root)
    game_text = discover(root, include_missions=True)
    if not any(language["id"].casefold() == "american" and language["sha256"] == english_id
               for language in game_text["languages"]):
        raise ValueError("English text changed during validation. Connect again.")
    manifest = inventory(root, game_text["languages"])
    for dictionary in (DICTIONARY, RADIO_DICTIONARY, HUD_DICTIONARY):
        validate_dictionary(manifest["frontendTextures"][Path(dictionary).stem],dictionary)
    catalogue = Path(__file__).resolve().parents[2] / "resources/catalogue/wasm-menus.json"
    compiled = json.loads(catalogue.read_text(encoding="utf-8"))
    hud = json.loads(catalogue.with_name("hud-bank-captions.json").read_text(encoding="utf-8"))
    screens = [*compiled["screens"], hud["screen"]]
    english = {**compiled.get("englishExtensions", {}), **english}
    for screen in screens:
        screen["titleCaption"] = english.get(screen["titleKey"])
        for row in screen["entries"]:
            row["caption"] = english.get(row["captionKey"])
    manifest["screens"] = screens
    manifest["englishText"] = english
    manifest["gameText"] = game_text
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
        stored=open_record(folder, candidate["projectIdentity"])
        recovery = None
        try:
            item = pending_write(folder, stored)
            if item:
                recovery = dict(state="save-failed", token=item["token"], command=item["command"],
                                detail=f"The previous {item['command']} edit was interrupted before it finished saving.")
        except (OSError, ValueError, KeyError) as error:
            recovery = dict(state="recovery-required", detail=str(error))
            path = folder / PENDING_WRITE
            try:
                plain(path)
                recovery["archive"] = hashlib.sha256(path.read_bytes()).hexdigest()
            except (OSError, ValueError):
                pass
        if any(TEXT_CAPTION in values for values in stored["overrides"].values()) or (folder / "assets/text-publication.json").exists():
            occupied = set()
            game_text = discover(root, occupied=occupied)
            with caption_publication(folder, stored, game_text, occupied):
                pass
    result = state_for_ui(stored)
    if recovery:
        result["pendingWrite"] = recovery
    return result


def refresh_dictionaries(root, candidate):
    if directory_identity(root) != candidate["directory"]:
        raise ValueError("The installation folder changed. Reconnect to refresh languages.")
    occupied = set()
    game_text = discover(root, occupied=occupied, include_missions=True)
    folder = root / ".vice-city-studio"
    try:
        with transaction(folder, wait=True):
            stored = open_record(folder, candidate["projectIdentity"])
            with caption_publication(folder, stored, game_text, occupied):
                pass
    except (ValueError, KeyError, OSError) as error:
        message = ("Can’t refresh Studio’s authored dictionaries. Check the data folder and reconnect."
                   if isinstance(error, OSError) else str(error))
        game_text["diagnostics"].append(dict(filename="Authored dictionaries", message=message))
    return game_text


if __name__ == "__main__":
    try:
        root = Path(sys.argv[2]).absolute()
        if sys.argv[1] == "validate":
            result = validate(root, report_check) if "--report-checks" in sys.argv[3:] else validate(root)
        elif sys.argv[1] == "dictionaries":
            result = refresh_dictionaries(root, json.load(sys.stdin))
        elif sys.argv[1] == "initialize":
            result = initialize(root, json.load(sys.stdin))
        else:
            raise ValueError("Unknown connection operation")
        print(json.dumps(result))
    except OSError:
        if sys.argv[1] == "initialize":
            sys.exit("Can’t open Studio data. Check your folder permissions.")
        sys.exit("Can’t read the game files. Check the installation and try again.")
    except (ValueError, KeyError) as error:
        sys.exit(str(error))
