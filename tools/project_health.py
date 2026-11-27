"""Read-only preflight for the Windows Studio checkout and its local toolchain."""
import json
import re
import shutil
import subprocess
import sys

import build
import candidate
from installation import digest
from storage import ROOT


GAME_FILES = ("gta-vc.exe", "data/gta_vc.dat", "data/default.dat", "data/main.scm",
              "models/gta3.img", "models/gta3.dir", "anim/cuts.img", "anim/cuts.dir", "anim/ped.ifp",
              "models/fronten1.txd", "models/fronten2.txd", "models/fonts.txd", "models/hud.txd",
              "audio/sfx.raw", "audio/sfx.sdt", "text/american.gxt")
BUILD_FILES = ("docs/local-state/installation.json", "docs/local-state/engine-build.json",
               "docs/local-state/catalogue-build.json", "out/game-builds/wasm-release/compile_commands.json",
               *(f"out/game-builds/wasm-release/src/{file}" for file in
                 ("studio-design.mjs", "studio-design.wasm", "reVC.js", "reVC.wasm")),
               "node_modules/electron/dist/electron.exe")
PACKAGE_NAME = re.compile(r"(?:@[a-z0-9][a-z0-9._-]*/)?[a-z0-9][a-z0-9._-]*")
VERSION = re.compile(r"(\d{1,5})\.(\d{1,5})\.(\d{1,5})(?:[-+][0-9A-Za-z.+-]{1,64})?")


def check(identity, passed, method, summary, action, **details):
    return dict(id=identity, status="PASS" if passed else "FAIL", method=method, summary=summary,
                nextAction=None if passed else action, **details)


def metadata(path):
    with path.open("rb") as file:
        data = file.read(4 * 1024 * 1024 + 1)
    if len(data) > 4 * 1024 * 1024:
        raise ValueError("Metadata exceeds the preflight limit")
    parsed = json.loads(data)
    if not isinstance(parsed, dict):
        raise ValueError("Expected a JSON object")
    return parsed


def dependency_check(root):
    action = "Review package.json and package-lock.json. Use npm.cmd ci to restore the locked dependencies."
    issues = []
    try:
        manifest = metadata(root / "package.json")
        packages = metadata(root / "package-lock.json")["packages"]
        declarations = packages[""]
        declared = {}
        for group in ("dependencies", "devDependencies"):
            requested = manifest.get(group, {})
            if not isinstance(requested, dict):
                raise ValueError("Invalid package declarations")
            if requested != declarations.get(group, {}):
                issues.append(f"{group}: manifest and lock declarations differ")
            declared.update(requested)
        if not declared:
            raise ValueError("Missing direct dependency declarations")
        modules = root / "node_modules"
        for name, spec in sorted(declared.items()):
            if len(name) > 214 or not PACKAGE_NAME.fullmatch(name):
                raise ValueError("Invalid dependency name")
            expected = packages.get("node_modules/" + name, {}).get("version")
            if not isinstance(expected, str) or not VERSION.fullmatch(expected):
                issues.append(f"{name}: resolved lock version missing or invalid")
                continue
            if not isinstance(spec, str):
                raise ValueError("Invalid dependency specifier")
            if VERSION.fullmatch(spec) and expected != spec:
                issues.append(f"{name}: resolved lock version differs from exact manifest pin")
            path = modules / name / "package.json"
            try:
                if not path.resolve().is_relative_to(modules):
                    raise ValueError("Package resolves outside node_modules")
                installed = metadata(path).get("version")
            except (ValueError, OSError):
                issues.append(f"{name}: installed metadata missing or unreadable")
                continue
            if installed != expected:
                # Never echo arbitrary metadata, dependency specifications, registry URLs or command output.
                issues.append(f"{name}: installed version differs from lock")
    except (AttributeError, KeyError, TypeError, ValueError, OSError, RecursionError):
        return check("npm.direct", False, "version metadata", "Invalid or unreadable package or lock metadata", action)
    return check("npm.direct", not issues, "version metadata",
                 f"{len(declared)} direct dependencies checked, {len(issues)} issue(s)", action, issues=issues[:32])


def presence_check(root, identity, paths, action):
    missing = [p for p in paths if not (root / p).is_file()]
    return check(identity, not missing, "file presence", f"{len(paths) - len(missing)}/{len(paths)} files present",
                 action, missing=missing)


def engine_build_check(root):
    build_dir = root / "out/game-builds/wasm-release"
    try:
        record = metadata(root / "docs/local-state/engine-build.json")
        expected = {
            root / "tools/patches/studio-diagnostics.patch": record["patch"],
            build_dir / "compile_commands.json": record["compileCommands"],
            build_dir / "src/studio-design.mjs": record["designLoader"],
            build_dir / "src/studio-design.wasm": record["design"],
            build_dir / "src/reVC.js": record["artifacts"]["reVC.js"],
            build_dir / "src/reVC.wasm": record["artifacts"]["reVC.wasm"],
        }
        matches = (record["upstream"] == build.PIN and record["sdk"] == build.SDK_PIN
                   and all(digest(path) == expected_hash for path, expected_hash in expected.items()))
    except (KeyError, TypeError, ValueError, OSError, RecursionError):
        matches = False
    return check("build.engine", matches, "patch, flags and emitted SHA-256",
                 "Matches engine build record" if matches else "Missing, stale or unreadable engine build",
                 "Inspect the source patch and run python tools/studio.py build, then refresh the catalogue and Studio build.")


def version_output(command, pattern):
    try:
        result = subprocess.run(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                timeout=5, check=True)
        match = re.fullmatch(pattern, result.stdout.strip().decode("ascii"))
        return match.group(1) if match else None
    except (OSError, subprocess.SubprocessError, UnicodeError):
        return None


def health_report():
    windows = sys.getwindowsversion() if sys.platform == "win32" else None
    checks = [check("host.windows", windows is not None and windows.build >= 19041, "OS build",
                    f"Windows build {windows.build}" if windows else "Windows desktop unavailable",
                    "Use a Windows 10 version 2004 or newer desktop session."),
              check("host.python", sys.version_info >= (3, 12), "runtime version",
                    ".".join(map(str, sys.version_info[:3])), "Use Python 3.12 or later.")]
    node = shutil.which("node")
    version = version_output([node, "--version"], r"v(\d{1,5}\.\d{1,5}\.\d{1,5})") if node else None
    checks.append(check("host.node", version and tuple(map(int, version.split("."))) >= (22, 12, 0),
                        "runtime version", version or "Node version unavailable", "Use Node.js 22.12 or later."))
    missing = [name for name in ("git", "npm.cmd") if not shutil.which(name)]
    for name in ("cmake", "ninja"):
        try:
            build.program(name)
        except (KeyError, OSError, StopIteration):
            missing.append(name)
    checks.append(check("host.build-tools", not missing, "executable lookup",
                        f"{4 - len(missing)}/4 build tools located", "Install the missing tools listed in README.md.",
                        missing=missing))
    checks.append(dependency_check(ROOT))
    for identity, paths, base, action in (
        ("files.retail", GAME_FILES, ROOT / "game-data", "Review the game-data installation before running inventory."),
        ("files.qa", (*GAME_FILES, ".vice-city-studio/installation.json"), ROOT / "out/qa-installation",
         "Run python tools/qa_installation.py after verifying the retail inventory."),
        ("files.build", BUILD_FILES, ROOT, "Review the build and inventory steps in README.md."),
    ):
        checks.append(presence_check(base, identity, paths, action))
    for name, path, pin in (("engine", "engine/revc", build.PIN), ("sdk", "vendors/emsdk", build.SDK_PIN)):
        # A missing checkout can otherwise resolve to its parent repository.
        head = (version_output(["git", "--no-optional-locks", "-C", ROOT / path, "rev-parse", "HEAD"],
                               r"([0-9a-f]{40})") if (ROOT / path / ".git").exists() else None)
        checks.append(check("pin." + name, head == pin, "Git HEAD", head or "Checkout identity unavailable",
                            "Inspect the checkout against its build.py pin and preserve local changes.", expected=pin))
    checks.append(engine_build_check(ROOT))
    try:
        renderer = candidate.current(editor_only=True)
    except (AttributeError, KeyError, ValueError, TypeError, OSError, RecursionError):
        renderer = False
    checks.append(check("build.renderer", renderer, "source and emitted SHA-256",
                        "Matches Studio build record" if renderer else "Missing, stale or unreadable Studio build",
                        "Review the build record and run npm.cmd run build."))
    return dict(schema=1, status="PASS" if all(c["status"] == "PASS" for c in checks) else "FAIL", checks=checks)


def doctor(as_json=False):
    report = health_report()
    if as_json:
        print(json.dumps(report))
    else:
        for row in report["checks"]:
            print(f"{row['status']} {row['id']} ({row['method']}) {row['summary']}")
            for issue in row.get("issues", []) + row.get("missing", []):
                print("  " + issue)
            if row["nextAction"]:
                print("  " + row["nextAction"])
    return int(report["status"] != "PASS")
