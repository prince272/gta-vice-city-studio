"""Inspect Clang's effective initializer for the same translation unit used by reVC."""
import ctypes
import json
import re
from pathlib import Path
import subprocess
import sys
from ctypes import wintypes

from build import SDK, compiler_environment
from storage import ROOT, STATE, save
from installation import digest
from gxt import main_strings

BUILD = ROOT / "out/game-builds/wasm-release"


def arguments(command):
    count = ctypes.c_int()
    parse = ctypes.windll.shell32.CommandLineToArgvW
    parse.restype = ctypes.POINTER(wintypes.LPWSTR)
    result = parse(command, ctypes.byref(count))
    if not result:
        raise ctypes.WinError()
    try:
        return result[:count.value]
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.cast(result, ctypes.c_void_p))


def clang(unit, options):
    commands = json.loads((BUILD / "compile_commands.json").read_text())
    entry = next(e for e in commands if Path(e["file"]).name == unit)
    args = arguments(entry["command"])
    # em++.bat delegates to em++.py. Invoke Python directly to preserve quoted paths.
    flags = args[1:args.index("-o")]
    call = [sys.executable, SDK / "upstream/emscripten/em++.py", *flags, *options, entry["file"]]
    return subprocess.check_output(call, cwd=entry["directory"], env=compiler_environment()).decode("utf-8")


def ast(symbol):
    text = clang("MenuScreensCustom.cpp", ["-fsyntax-only", "-Xclang", "-ast-dump=json", "-Xclang",
                                          "-ast-dump-filter=" + symbol]).strip()
    decoder = json.JSONDecoder()
    while text:
        node, end = decoder.raw_decode(text)
        yield node
        text = text[end:].lstrip()


def scalar(node):
    while len(node.get("inner", [])) == 1 and node["kind"] != "ConstantExpr":
        node = node["inner"][0]
    if "referencedDecl" in node:
        return node["referencedDecl"]["name"]
    if node["kind"] in ("IntegerLiteral", "ConstantExpr"):
        return int(node["value"])
    if node["kind"] == "StringLiteral":
        return json.loads(node["value"])
    if node["kind"] == "ImplicitValueInitExpr":
        return 0
    raise ValueError(f"Unrecognized menu initializer {node['kind']}")


def enums(nodes):
    values = {}
    value = -1
    for item in nodes[0]["inner"]:
        value = scalar(item["inner"][0]) if item.get("inner") else value + 1
        values[item["name"]] = value
    return values


def english_extensions(engine):
    source = (engine / "utils/gxt/american.txt").read_bytes()
    _, marker, extension = source.partition(b"{ reVC updates }")
    if not marker:
        raise ValueError("The English reVC extension section is missing")
    _, compiled = main_strings((engine / "gamefiles/TEXT/american.gxt").read_bytes())
    keys = (match.decode("ascii") for match in re.findall(rb"^\[([A-Z0-9_]{1,7})\]", extension, re.M))
    return {key: compiled[key] for key in keys if key in compiled and not key.startswith("FEL_")}


def navigation_profile():
    """Read the active Frontend.cpp definitions through its actual compilation command."""
    defines = clang("Frontend.cpp", ["-E", "-dM"])
    defined = {line.split()[1] for line in defines.splitlines() if line.startswith("#define ")}
    features = ("XBOX_MESSAGE_SCREEN", "MISSION_REPLAY", "CUSTOM_FRONTEND_OPTIONS", "STUDIO_ENGLISH_ONLY")
    return dict(features={name:name in defined for name in features})


def visual_commands(screens):
    """Project parameterless Select commands backed by the compiled menu and its real toggle handler."""
    dispatcher = (ROOT / "engine/revc/src/core/Frontend.cpp").read_text()
    handler = "CMenuManager::ProcessOnOffMenuOptions()"
    start = dispatcher.index(handler)
    commands = {}
    for action, label, preference in (
            ("MENUACTION_SUBTITLES", "Toggle Subtitles", "m_PrefsShowSubtitles"),
            ("MENUACTION_LEGENDS", "Toggle Map Legend", "m_PrefsShowLegends")):
        sources = [row for screen in screens for row in screen["entries"] if row["action"] == action]
        if not sources:
            continue
        matches = re.search(r"case " + action + r":\s*" + preference + " = !" + preference +
                            r";\s*(SaveSettings\(\);\s*)?break;", dispatcher[start:])
        if not matches or len({row["actionValue"] for row in sources}) != 1:
            raise ValueError("Review the compiled toggle command " + action)
        commands[action] = dict(label=label, trigger="activate", actionValue=sources[0]["actionValue"],
            sourceOwners=[row["id"] for row in sources], handler=handler,
            dispatchLine=dispatcher.count("\n", 0, start + matches.start()) + 1, preference=preference,
            savesSettings=bool(matches.group(1)))
    return commands


def standard_menu_text(screens, frontend):
    """Font consumers in the standard centered menus and source-label presenter."""
    centered = {"MENUPAGE_OPTIONS", "MENUPAGE_NEW_GAME", "MENUPAGE_PAUSE_MENU"}
    centered_actions = {"MENUACTION_CHANGEMENU", "MENUACTION_GOBACK", "MENUACTION_RESUME",
                        "MENUACTION_LOADRADIO", "MENUACTION_PLAYERSETUP"}
    choices = {"MENUACTION_NO", "MENUACTION_YES", "MENUACTION_NEWGAME", "MENUACTION_CHANGEMENU",
               "MENUACTION_RESUME_FROM_SAVEZONE", "MENUACTION_GOBACK", "MENUACTION_DONTCANCEL",
               "MENUACTION_CANCELGAME", "MENUACTION_REJECT_RETRY"}
    display = json.loads((ROOT / "resources/catalogue/display-settings.json").read_bytes())
    graphics = json.loads((ROOT / "resources/catalogue/graphics-settings.json").read_bytes())
    audio = json.loads((ROOT / "resources/catalogue/audio-settings.json").read_bytes())
    controller = json.loads((ROOT / "resources/catalogue/controller-settings.json").read_bytes())
    keyboard = json.loads((ROOT / "resources/catalogue/keyboard-controls.json").read_bytes())
    game_map = json.loads((ROOT / "resources/catalogue/game-map.json").read_bytes())
    skin = json.loads((ROOT / "resources/catalogue/skin-setup.json").read_bytes())
    owners = {}
    legacy = json.loads((ROOT / "resources/catalogue/legacy-menus.json").read_bytes())
    for screen in screens:
        entries = screen["entries"]
        if screen["id"] in legacy["screens"]:
            owners[screen["id"] + "/heading"] = "heading"
            for row in entries:
                owners[row["id"]] = "row"
                if row["action"] in legacy["flags"]:
                    owners[row["id"] + "/value"] = "setting-value"
            continue
        if screen["id"] == game_map["screen"]:
            if len(entries) != 1 or entries[0]["action"] != "MENUACTION_GOBACK":
                raise ValueError("Review the Map Back action against the compiled menu.")
            owners.update({screen["id"]+"/"+path:role for path,role in game_map["roles"].items()})
            continue
        if screen["id"] == keyboard["screen"]:
            if entries or screen["titleKey"] != "FET_STI":
                raise ValueError("Review the dedicated Keyboard Controls drawer")
            owners[screen["id"] + "/heading"] = "heading"
            continue
        if screen["id"] == skin["screen"]:
            if screen["titleKey"] != "FET_PS" or [row["action"] for row in entries] != ["MENUACTION_GOBACK"]:
                raise ValueError("Review the dedicated Skin Setup drawer")
            owners[screen["id"] + "/heading"] = "heading"
            owners[entries[0]["id"]] = "skin-command"
            for part in skin["parts"]:
                path = part["path"]
                if path == "use-skin":
                    role = "skin-command"
                elif part["type"] == "Text":
                    role = "skin-row" if path in ("skin-list/name", "skin-list/date") else "skin-heading"
                else:
                    continue
                owners[screen["id"] + "/" + path] = role
            continue
        if not screen["titleKey"] or not entries:
            continue
        dynamic_warning = screen["id"] == "MENUPAGE_SAVE_CUSTOM_WARNING"
        if any(row["slot"] != slot or not row["captionKey"] and not (dynamic_warning and slot == 0)
               for slot, row in enumerate(entries)):
            continue
        centered_menu = screen["id"] in centered and all(
            row["align"] == "MENUALIGN_CENTER" and row["action"] in centered_actions for row in entries)
        prompt_menu = entries[0]["action"] == "MENUACTION_LABEL" and all(
            row["action"] in choices and row["align"] in (0, "MENUALIGN_CENTER") for row in entries[1:])
        provider_menu = (screen["id"] in ("MENUPAGE_BRIEFS", "MENUPAGE_STATS") and len(entries) == 1
                       and entries[0]["action"] == "MENUACTION_GOBACK" and entries[0]["align"] == "MENUALIGN_RIGHT")
        slot_menu = (screen["id"] in ("MENUPAGE_CHOOSE_LOAD_SLOT","MENUPAGE_CHOOSE_SAVE_SLOT","MENUPAGE_CHOOSE_DELETE_SLOT")
                     and len(entries) == 9 and all(row["saveSlotValue"] == i+2 for i,row in enumerate(entries[:8])))
        mouse_menu = screen["id"] == "MENUPAGE_MOUSE_CONTROLS"
        if mouse_menu and [(row["captionKey"], row["action"]) for row in entries] != [
                ("FEC_MSH","MENUACTION_MOUSESENS"), ("FEC_IVV","MENUACTION_INVVERT"),
                ("FEC_ILU","MENUACTION_CFO_SELECT"), ("FET_MST","MENUACTION_MOUSESTEER"), ("FEDS_TB","MENUACTION_GOBACK")]:
            raise ValueError("Review the Mouse Settings providers against the compiled options")
        display_menu = screen["id"] == display["screen"]
        if display_menu and [(row["captionKey"], row["action"]) for row in entries] != [(row["key"], row["action"]) for row in display["rows"]]:
            raise ValueError("Review the Display Setup providers against the compiled options")
        audio_menu = screen["id"] == audio["screen"]
        if audio_menu and [(row["captionKey"], row["action"]) for row in entries] != [(row["key"], row["action"]) for row in audio["rows"]]:
            raise ValueError("Review the Sound Setup providers against the compiled options")
        controller_menu = screen["id"] == controller["screen"]
        if controller_menu and [(row["captionKey"], row["action"]) for row in entries] != [(row["key"], row["action"]) for row in controller["rows"]]:
            raise ValueError("Review the Controller Setup rows against the compiled options")
        graphics_menu = screen["id"] == graphics["screen"]
        if graphics_menu and [(row["captionKey"], row["action"]) for row in entries] != [(row["key"], row["action"]) for row in graphics["rows"]]:
            raise ValueError("Review the Graphics Setup providers against the compiled options")
        if not (centered_menu or prompt_menu or provider_menu or slot_menu or mouse_menu or display_menu or audio_menu or controller_menu or graphics_menu):
            continue
        owners[screen["id"] + "/heading"] = "heading"
        for row in entries:
            owners[row["id"]] = "prompt" if row["action"] == "MENUACTION_LABEL" else "row"
            if mouse_menu and row["action"] in ("MENUACTION_INVVERT","MENUACTION_CFO_SELECT","MENUACTION_MOUSESTEER"):
                owners[row["id"] + "/value"] = "setting-value"
            if display_menu and "choices" in display["rows"][row["slot"]]:
                owners[row["id"] + "/value"] = "setting-value"
            if audio_menu and "id" in audio["rows"][row["slot"]]:
                owners[row["id"] + "/value"] = "setting-value"
            if graphics_menu and "id" in graphics["rows"][row["slot"]]:
                owners[row["id"] + "/value"] = "setting-value"
            if slot_menu and row["slot"] < 8:
                owners[row["id"]] = "slot"
                owners[row["id"] + "/date"] = "slot-date"
        if screen["id"] in ("MENUPAGE_OPTIONS", "MENUPAGE_MOUSE_CONTROLS", display["screen"], audio["screen"], controller["screen"], graphics["screen"]):
            owners[screen["id"] + "/helper"] = "helper"
        if provider_menu and screen["id"] == "MENUPAGE_STATS":
            owners[screen["id"] + "/helper"] = "helper"
            layout = json.loads((ROOT / "resources/catalogue/statistics-layout.json").read_bytes())
            for part in layout["parts"]:
                if part["type"] == "Text":
                    owners[screen["id"] + "/" + part["path"]] = "rating-heading" if part["source"] == "CRIMRA" else "stat"
        if provider_menu and screen["id"] == "MENUPAGE_BRIEFS":
            layout = json.loads((ROOT / "resources/catalogue/briefs-layout.json").read_bytes())
            for slot in range(layout["slots"]):
                owners[f"{layout['owner']}/slot/{slot}"] = "brief"
    # File-operation screens have titles and no static entries in aScreens.
    # Their status text is chosen by the active C++ draw/dispatch branches.
    def function_body(name):
        _, marker, tail = frontend.partition("CMenuManager::" + name + "(")
        body, end, _ = tail.partition("\n}")
        if not marker or not end:
            raise ValueError(f"Cannot locate CMenuManager::{name} in the preprocessed dispatcher")
        return body

    standard = function_body("DrawStandardMenus")
    audio_help = re.search(r'case MENUPAGE_OPTIONS:\s*if\s*\([^;]*MENUACTION_LOADRADIO\)\s*DisplayHelperText\("(\w+)"\);', standard)
    mouse_help = re.search(r'm_nCurrScreen != MENUPAGE_STATS\s*\?\s*TheText\.Get\("(\w+)"\)', function_body("DisplayHelperText"))
    if not audio_help or not mouse_help or not re.search(r'case MENUPAGE_MOUSE_CONTROLS:\s*DisplayHelperText\(', standard):
        raise ValueError("Review the Options and Mouse Settings helper text in Frontend.cpp")
    helper_keys = {"MENUPAGE_OPTIONS/helper": audio_help[1], "MENUPAGE_MOUSE_CONTROLS/helper": mouse_help[1]}
    helper_keys[display["screen"] + "/helper"] = mouse_help[1]
    helper_keys[graphics["screen"] + "/helper"] = mouse_help[1]
    helper_keys["MENUPAGE_STATS/helper"] = "FEH_SSA"
    helper_keys[audio["screen"] + "/helper"] = mouse_help[1]
    helper_keys[controller["screen"] + "/helper"] = mouse_help[1]
    helper_keys[game_map["screen"]+"/helper"] = game_map["wording"]["helper"]
    quit_question = re.search(
        r'case MENUPAGE_EXIT:\s*if\s*\(m_bGameNotLoaded\)\s*str = TheText\.Get\("(\w+)"\);\s*'
        r'else\s*str = TheText\.Get\(aScreens\[m_nCurrScreen\]\.m_aEntries\[0\]\.m_EntryName\);\s*break;', standard)
    quit_screen = next((screen for screen in screens if screen["id"] == "MENUPAGE_EXIT"), None)
    first = quit_screen["entries"][0] if quit_screen and quit_screen["entries"] else None
    if not quit_question or not first or owners.get(first["id"]) != "prompt":
        raise ValueError("Review the Quit Game question in DrawStandardMenus and the compiled EXIT screen")
    conditional_keys = {first["id"]: {"unloaded": quit_question[1], "loaded": first["captionKey"]}}
    methods = dict(re.findall(r'case CONTROL_(STANDARD|CLASSIC):\s*leftText = TheText\.Get\("(\w+)"\);', standard))
    if set(methods) != {"STANDARD", "CLASSIC"}:
        raise ValueError("Review the two Control Method caption keys in DrawStandardMenus")
    method_keys = {"standardControls": methods["STANDARD"], "classicControls": methods["CLASSIC"]}
    conditional_keys[controller["screen"] + "/entry/0"] = method_keys
    conditional_keys[keyboard["screen"] + "/heading"] = method_keys
    load = next(screen for screen in screens if screen["id"] == "MENUPAGE_LOAD_SLOT_CONFIRM")["entries"][0]
    overwrite = next(screen for screen in screens if screen["id"] == "MENUPAGE_SAVE_OVERWRITE_CONFIRM")["entries"][0]
    early_load = re.search(r'case MENUPAGE_LOAD_SLOT_CONFIRM:\s*if\s*\(m_bGameNotLoaded\)\s*'
                           r'str = TheText\.Get\("(\w+)"\);\s*else\s*str = TheText\.Get\(aScreens\[m_nCurrScreen\]\.m_aEntries\[0\]\.m_EntryName\);', standard)
    slot = re.search(r'case MENUPAGE_SAVE_OVERWRITE_CONFIRM:\s*if\s*\(Slots\[m_nCurrSaveSlot\] == SLOT_OK\)\s*'
                     r'str = TheText\.Get\("(\w+)"\);\s*else if\s*\(Slots\[m_nCurrSaveSlot\] == SLOT_CORRUPTED\)\s*'
                     r'str = TheText\.Get\("(\w+)"\);\s*else\s*str = TheText\.Get\(aScreens\[m_nCurrScreen\]\.m_aEntries\[0\]\.m_EntryName\);', standard)
    if not early_load or not slot or owners.get(load["id"]) != "prompt" or owners.get(overwrite["id"]) != "prompt":
        raise ValueError("Review the load and overwrite prompt states in DrawStandardMenus")
    conditional_keys[load["id"]] = {"unloaded": early_load[1], "loaded": load["captionKey"]}
    conditional_keys[overwrite["id"]] = {"empty": overwrite["captionKey"], "occupied": slot[1], "corrupt": slot[2]}

    messages = dict(re.findall(
        r'if\s*\(m_nCurrScreen == (MENUPAGE_\w+)\)\s*\{\s*SmallMessageScreen\("(\w+)"\);',
        standard))
    warning = "MENUPAGE_SAVE_CUSTOM_WARNING"
    warning_sources = {"MENUPAGE_DELETING_IN_PROGRESS": "deleteFailed", "MENUPAGE_SAVING_IN_PROGRESS": "saveFailed"}
    warning_keys = {}
    for screen, body in re.findall(r"case (MENUPAGE_\w+):(.*?)(?=\bcase\b|\bdefault\s*:|\Z)",
                                   function_body("ProcessFileActions"), re.S):
        loaded = re.search(r'if\s*\(!m_bGameNotLoaded\)\s*MessageScreen\("(\w+)", true\);', body)
        if loaded:
            messages[screen] = loaded[1]
        if screen in warning_sources:
            pair = re.search(r'SwitchToNewScreen\(MENUPAGE_SAVE_CUSTOM_WARNING\);\s*'
                r'strncpy\(aScreens\[m_nCurrScreen\]\.m_ScreenName,\s*"(\w+)",\s*8\);\s*'
                r'strncpy\(aScreens\[m_nCurrScreen\]\.m_aEntries\[0\]\.m_EntryName,\s*"(\w+)",\s*8\);', body)
            if pair:
                warning_keys[warning_sources[screen]] = pair.groups()
    if set(warning_keys) != set(warning_sources.values()) or owners.get(warning + "/entry/0") != "prompt":
        raise ValueError("Review the active save and delete failure captions in ProcessFileActions")
    conditional_keys[warning + "/heading"] = {state: pair[0] for state, pair in warning_keys.items()}
    conditional_keys[warning + "/entry/0"] = {state: pair[1] for state, pair in warning_keys.items()}
    for screen in screens:
        if screen["id"] in messages:
            if not screen["titleKey"] or screen["entries"]:
                raise ValueError("Review the file-operation screen " + screen["id"])
            owners[screen["id"] + "/heading"] = "heading"
            owners[screen["id"] + "/small-message/text"] = "message"

    channels = r"(\d+),\s*(\d+),\s*(\d+),\s*"
    label = re.search(r"const CRGBA LABEL_COLOR\(" + channels + r"(\d+)\);", frontend)
    panel = re.search(r"CSprite2d::DrawRect\([^;]+,\s*CRGBA\(" + channels + r"FadeIn\((\d+)\)\)\);",
                      function_body("SmallMessageScreen"))
    if not label or not panel:
        raise ValueError("Review standard menu text and SmallMessageScreen panel colours in Frontend.cpp")
    return dict(owners=owners, helperKeys=helper_keys, normalColour=list(map(int, label.groups())),
                statusPanelColour=list(map(int, panel.groups())), fileMessages=messages, conditionalCaptionKeys=conditional_keys)


def catalogue_provenance(flags):
    core = ROOT / "engine/revc/src/core"
    catalogue = ROOT / "resources/catalogue"
    return dict(table=digest(core / "MenuScreensCustom.cpp"), dispatcher=digest(core / "Frontend.cpp"),
                flags=flags, output=digest(catalogue / "wasm-menus.json"),
                navigationProfile=digest(catalogue / "menu-navigation-profile.json"),
                menuCommands=digest(catalogue / "menu-commands.json"),
                briefsLayout=digest(catalogue / "briefs-layout.json"),
                statisticsLayout=digest(catalogue / "statistics-layout.json"),
                controllerSettings=digest(catalogue / "controller-settings.json"),
                graphicsSettings=digest(catalogue / "graphics-settings.json"),
                standardScreenLayouts=digest(catalogue / "standard-screen-layouts.json"),
                keyboardControls=digest(catalogue / "keyboard-controls.json"), skinSetup=digest(catalogue / "skin-setup.json"), gameMap=digest(catalogue / "game-map.json"),
                slotLayout=digest(catalogue / "file-slot-layout.json"), settingBars=digest(catalogue / "setting-bars.json"),
                mouseSettings=digest(catalogue / "mouse-settings.json"), displaySettings=digest(catalogue / "display-settings.json"), audioSettings=digest(catalogue / "audio-settings.json"),
                settingValueCaptions=digest(catalogue / "setting-value-captions.json"),
                helperLayout=digest(catalogue / "menu-helper-layout.json"), standardMenuText=digest(catalogue / "standard-menu-text.json"))


def project():
    declarations = {}
    for symbol in ("aScreens", "eMenuScreen", "eMenuAction", "eSaveSlot"):
        declarations[symbol] = list(ast(symbol))
    screens = enums(declarations["eMenuScreen"])
    actions = enums(declarations["eMenuAction"])
    save_slots = enums(declarations["eSaveSlot"])
    names = {value: key for key, value in screens.items() if key != "MENUPAGES"}
    spec = (ROOT / "Prompt.md").read_text(encoding="utf-8-sig")
    table_text = spec.partition("### Screen names across the pinned inventory")[2].split("\n### ", 1)[0]
    aliases = {}
    for line in table_text.splitlines():
        match = re.match(r"^\| `([A-Z_0-9]+)` \|", line)
        if match:
            aliases["MENUPAGE_" + match[1]] = line.split("|")[4].strip()
    table = next(n for n in declarations["aScreens"] if n.get("inner"))
    while len(table.get("inner", [])) == 1:
        table = table["inner"][0]
    layouts = []
    table_source = (ROOT / "engine/revc/src/core/MenuScreensCustom.cpp").read_bytes()
    def source_line(node):
        loc = node["range"]["begin"]
        return table_source.count(b"\n",0,loc.get("expansionLoc",loc)["offset"]) + 1

    for index, init in enumerate(table["inner"]):
        symbol = names[index]
        title, previous, _layout, _back, array = init["inner"]
        entries = []
        # Clang emits the default fill value before the explicit initializers.
        explicit = array["array_filler"][1:] if "array_filler" in array else array.get("inner", [])
        for ordinal, row in enumerate(explicit):
            if row["kind"] != "InitListExpr":
                continue
            op, key, info, x, y, align = row["inner"]
            action = scalar(op)
            if not action or action == "MENUACTION_NOTHING":
                continue
            save_slot = scalar(info["inner"][1])
            target = scalar(info["inner"][2])
            entries.append(dict(id=f"{symbol}/entry/{ordinal}", slot=ordinal, captionKey=scalar(key),
                sourceLine=source_line(row), action=action, actionValue=actions[action], target=target,
                targetValue=screens.get(target,target), saveSlot=save_slot, saveSlotValue=save_slots.get(save_slot,save_slot),
                x=scalar(x), y=scalar(y), align=scalar(align)))
        if symbol == "MENUPAGE_LANGUAGE_SETTINGS":
            if entries or scalar(title):
                raise ValueError("The reserved language slot still contains a compiled menu or action")
            continue
        if symbol == "MENUPAGE_NONE":
            continue
        if any(e["action"].startswith("MENUACTION_LANG_") or e["target"]=="MENUPAGE_LANGUAGE_SETTINGS" for e in entries):
            raise ValueError(f"Unexpected language action or target in {symbol}")
        previous_value = scalar(previous)
        layouts.append(dict(id=symbol, name=aliases[symbol], screenNumber=index, titleKey=scalar(title),
                            sourceLine=source_line(init), previous=previous_value,
                            previousValue=screens.get(previous_value,previous_value), entries=entries))
    output = ROOT / "resources/catalogue/wasm-menus.json"
    navigation = navigation_profile()
    text = standard_menu_text(layouts, clang("Frontend.cpp", ["-E", "-P"]))
    commands = visual_commands(layouts)
    save(output, dict(schema=1, upstream="acde392e0ba582156fcf516dbaeb73b73adebb3e",
         profile="Emscripten / GL3 / SDL2 / OpenAL / English", screens=layouts,
         englishExtensions=english_extensions(ROOT / "engine/revc")))
    save(output.with_name("menu-navigation-profile.json"), navigation)
    save(output.with_name("standard-menu-text.json"), text)
    save(output.with_name("menu-commands.json"), commands)
    save(STATE / "catalogue-build.json", catalogue_provenance(digest(BUILD / "compile_commands.json")))
    print(f"{len(layouts)} active layouts; {sum(len(s['entries']) for s in layouts)} static rows")


if __name__ == "__main__":
    project()
