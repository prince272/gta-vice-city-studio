"""Locate menu, action, typography and renderer ownership in the pinned C++ checkout."""
import re
import subprocess
from storage import ROOT, STATE, save
from installation import digest


def audit():
    src = ROOT / "engine/revc/src"
    tables = {}
    for name in ("MenuScreens", "MenuScreensCustom"):
        file = src / f"core/{name}.cpp"
        screen = None
        screens = []
        for line_no, line in enumerate(file.read_text(encoding="utf-8-sig").splitlines(), 1):
            marker = re.match(r"\s*//\s*(MENUPAGE_\w+)", line)
            if marker:
                screen = dict(symbol=marker[1], line=line_no, entries=[])
                screens.append(screen)
            match = re.search(r'\b(MENUACTION_\w+)\s*,\s*"([^"]*)"', line)
            if screen is not None and match:
                screen["entries"].append(dict(action=match[1], key=match[2], line=line_no))
        tables[name] = dict(path=file.relative_to(src).as_posix(), sha256=digest(file), screens=screens)
    pattern = re.compile(r"(CFont::\w+|CSprite2d::\w+|FrontendOptionAdd\w+|"
                         r"CMenuManager::(?:Draw\w+|Print\w+|ProcessUserInput|SwitchToNewScreen|"
                         r"ProcessFileActions|DisplaySlider)|DoRWStuffEndOfFrame|FrontendIdle)\s*\(")
    sites = {}
    for file in sorted(src.rglob("*.cpp")):
        matches = []
        for number, line in enumerate(file.read_text(encoding="utf-8", errors="replace").splitlines(), 1):
            for match in pattern.finditer(line.partition("//")[0]):
                matches.append([number, match[1]])
        if matches:
            sites[file.relative_to(src).as_posix()] = matches
    pin = subprocess.check_output(["git", "-C", src, "rev-parse", "HEAD"], text=True).strip()
    save(STATE / "source-audit.json", dict(revision=pin, tables=tables, occurrences=sites,
         scope="Lexical source sites and named table sections. Conditional branches and macro expansions require compiler projection; runtime eligibility still requires engine observation."))
    print("Indexed", sum(map(len, sites.values())), "source occurrences in", len(sites), "translation units")


if __name__ == "__main__":
    audit()
