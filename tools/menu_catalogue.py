"""Inspect Clang's effective initializer for the same translation unit used by reVC."""
import ctypes
import json
import os
import re
from pathlib import Path
import subprocess
import sys
from ctypes import wintypes

from storage import ROOT, STATE, save
from installation import digest
from gxt import main_strings

BUILD = ROOT / "out/game-builds/wasm-release"
SDK = ROOT / "vendors/emsdk"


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


def ast(symbol):
    commands = json.loads((BUILD / "compile_commands.json").read_text())
    entry = next(e for e in commands if Path(e["file"]).name == "MenuScreensCustom.cpp")
    args = arguments(entry["command"])
    # em++.bat delegates to em++.py. Invoke Python directly to preserve quoted paths.
    flags = args[1:args.index("-o")]
    call = [sys.executable, SDK / "upstream/emscripten/em++.py", *flags,
            "-fsyntax-only", "-Xclang", "-ast-dump=json", "-Xclang",
            "-ast-dump-filter=" + symbol, entry["file"]]
    env = dict(os.environ, EM_CONFIG=str(SDK / ".emscripten"))
    result = subprocess.run(call, cwd=entry["directory"], env=env, check=True, stdout=subprocess.PIPE)
    decoder = json.JSONDecoder()
    text = result.stdout.decode().strip()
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
    save(output, dict(schema=1, upstream="acde392e0ba582156fcf516dbaeb73b73adebb3e",
         profile="Emscripten / GL3 / SDL2 / OpenAL / English", screens=layouts,
         englishExtensions=english_extensions(ROOT / "engine/revc")))
    save(STATE / "catalogue-build.json", dict(table=digest(ROOT / "engine/revc/src/core/MenuScreensCustom.cpp"),
         flags=digest(BUILD / "compile_commands.json"), output=digest(output)))
    print(f"{len(layouts)} active layouts; {sum(len(s['entries']) for s in layouts)} static rows")


if __name__ == "__main__":
    project()
