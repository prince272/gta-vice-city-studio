"""Read the Bank HUD caption inputs and source placement for stopped Design QA."""
import argparse
import hashlib
import json
import re
from pathlib import Path

from gxt import discover
from installation import digest


def rows(path, section):
    in_section = False
    for line in path.read_text(encoding="latin-1").splitlines():
        row = line.partition("#")[0].strip()
        if not in_section:
            in_section = row == section
            continue
        if row == "end":
            return
        if row:
            yield [field.strip() for field in row.split(",")]
    raise ValueError(f"{path.name}: missing or unterminated {section} section")


def bank_owner(hud, section, caption, adjusted_languages):
    begin = hud.index(f"\n\t\t\t{section}\n")
    end = hud.index("\n\t\t/*", begin)
    block = hud[begin:end]
    print_call = re.search(
        r"CFont::PrintStringFromBottom\(SCREEN_SCALE_FROM_RIGHT\(([\d.]+)f\), "
        rf"SCREEN_SCALE_FROM_BOTTOM\(([\d.]+)f\), {caption}\);",
        block,
    )
    if not print_call:
        raise ValueError(f"{section}: expected bottom-aligned source caption")
    before_print = block[:print_call.start()]
    styles = re.findall(r"CFont::SetFontStyle\((.*?)\);", before_print)
    if styles[-1:] != ["FONT_BANK"] or "CFont::SetRightJustifyOn();" not in before_print:
        raise ValueError(f"{section}: expected right-aligned Bank role")
    scales = re.findall(
        r"CFont::SetScale\(SCREEN_SCALE_X\(([\d.]+)f(?: \* ([\d.]+)f)?\), "
        r"SCREEN_SCALE_Y\(([\d.]+)f\)\);",
        before_print,
    )
    normal = [(float(x), float(y)) for x, factor, y in scales if not factor]
    adjusted = [(float(x) * float(factor), float(y)) for x, factor, y in scales if factor]
    languages = set(re.findall(r"CMenuManager::LANGUAGE_([A-Z]+)", before_print))
    if len(normal) != 1 or len(adjusted) != 1 or languages != set(adjusted_languages):
        raise ValueError(f"{section}: source language scale conditions changed")
    right, bottom = map(float, print_call.groups())
    return dict(role="Bank", sourceFunction="CHud::Draw", sourceSection=section,
                bankCallLine=hud.count("\n", 0, begin + before_print.rfind("CFont::SetFontStyle(FONT_BANK);")) + 1,
                right=right, bottom=bottom, scale=normal[0],
                languageScale={language.lower(): adjusted[0] for language in adjusted_languages})


def fixture(engine, installation, zone_key, vehicle_model):
    hud_path = engine / "src/renderer/Hud.cpp"
    zone_path = installation / "data/navig.zon"
    vehicle_path = installation / "data/default.ide"
    if not any(row[0] == zone_key for row in rows(zone_path, "zone")):
        raise ValueError(f"Unknown navigation zone: {zone_key}")
    keys = {row[5] for row in rows(vehicle_path, "cars")
            if len(row) > 5 and row[1].casefold() == vehicle_model.casefold()}
    if len(keys) != 1:
        raise ValueError(f"Expected one stock name key for vehicle: {vehicle_model}")
    vehicle_key = keys.pop()

    hud = hud_path.read_text(encoding="utf-8")
    zone = bank_owner(hud, "DrawZoneName", "m_ZoneToPrint", ("SPANISH",))
    vehicle = bank_owner(hud, "DrawVehicleName", "m_pVehicleNameToPrint", ("ITALIAN", "SPANISH"))
    dictionaries = discover(installation)
    if dictionaries["diagnostics"]:
        raise ValueError(f"Bank sample dictionary diagnostics: {dictionaries['diagnostics']}")
    if not dictionaries["languages"]:
        raise ValueError("No supported GXT dictionary for the Bank samples")
    samples = {}
    for language in dictionaries["languages"]:
        captions = {}
        for owner, key, site in (("zone", zone_key, zone), ("vehicle", vehicle_key, vehicle)):
            caption = language["strings"].get(key)
            if not caption:
                raise ValueError(f"{language['filename']}: missing Bank sample key {key}")
            captions[owner] = dict(
                key=key, sha256=hashlib.sha256(caption.encode("utf-8")).hexdigest(),
                codepoints=len(caption), scale=site["languageScale"].get(language["normalizedId"], site["scale"]),
            )
        samples[language["normalizedId"]] = dict(
            filename=language["filename"], dictionarySha256=language["sha256"], **captions)
    return dict(
        status="Read-only fixture. No editor or gameplay verification.",
        inputs={"src/renderer/Hud.cpp": digest(hud_path), "data/navig.zon": digest(zone_path),
                "data/default.ide": digest(vehicle_path)},
        owners={"zone": zone, "vehicle": vehicle}, languages=samples,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--engine", required=True, type=Path)
    parser.add_argument("--installation", required=True, type=Path)
    parser.add_argument("--zone-key", default="A_PORT")
    parser.add_argument("--vehicle-model", default="infernus")
    args = parser.parse_args()
    try:
        print(json.dumps(fixture(args.engine, args.installation, args.zone_key, args.vehicle_model), indent=2))
    except (OSError, ValueError) as error:
        parser.exit(1, f"Bank fixture unavailable: {error}\n")
