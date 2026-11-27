"""Match a real embedded Windows observation to its current sources, inputs and retained files."""
import ctypes
import hashlib
import json
import os
import platform
from pathlib import Path
import shutil
import socket
import subprocess
import sys

from delivery_receipts import ATTEMPT, file_proof, fingerprint, retained
from installation import digest, inventory
from protected_inputs import player_state
from storage import ROOT, STATE, save


MAIN_MENU = "MENUPAGE_START_MENU"
ENGINE_RUNNER = "tests/e2e/embedded-engine.mjs"
MAIN_MENU_CHECKS = {
    "MENU-04/options-pointer": "options-pointer",
    "MENU-04/start-pointer": "start-pointer",
    "MENU-04/quit-confirmation": "quit-confirmation",
    "MENU-08/accepted-revisions": "accepted-revisions",
    "MENU-03/options-geometry": "options-geometry",
}


def screen_registrations(screen):
    # These are individual host assertions. Their broader original cases remain open.
    if screen != MAIN_MENU:
        return {}
    return {f"play/screen/{screen}/case/{name}": observed for name, observed in MAIN_MENU_CHECKS.items()}


def screen_obligations(screen):
    return {key: dict(requirement="A/case/" + key.split("/")[4], host="embeddedGame")
            for key in screen_registrations(screen)}


def git(directory, *args):
    return subprocess.check_output(["git", "--no-optional-locks", "-C", directory, *args])


def live_patch(engine, patch, *, canonical_text=False):
    # Older build checkouts have intent-to-add entries. Fresh builds leave patch additions untracked.
    # The retained diff uses seven hexadecimal digits regardless of the local object database size.
    args = ("diff", "--binary", "--abbrev=7", "--no-ext-diff", "--no-textconv")
    config = ("-c", "core.autocrlf=input" if canonical_text else "core.autocrlf=false", "-c", "core.safecrlf=false")
    unknown = {os.fsdecode(name) for name in git(engine, "ls-files", "-z", "--others", "--exclude-standard").split(b"\0")
               if name and name != b"vendor/rmlui/"}
    if not unknown:
        return git(engine, *config, *args, "HEAD", "--")
    declared = {os.fsdecode(row.split(b"\t", 2)[2]) for row in git(engine, "apply", "--numstat", "-z", patch).split(b"\0") if row}
    if unknown - declared:
        raise ValueError("The live engine contains source outside the retained patch")
    tracked = {os.fsdecode(name) for name in git(engine, *config, "diff", "--name-only", "-z", "HEAD", "--").split(b"\0") if name}
    if tracked - declared:
        raise ValueError("The live engine contains source outside the retained patch")
    parts = []
    for name in sorted(tracked | unknown):
        if name in tracked:
            parts.append(git(engine, *config, *args, "HEAD", "--", name))
        else:
            diff = subprocess.run(["git", "--no-optional-locks", *config, *args,
                                   "--no-index", "--", "/dev/null", name], cwd=engine, stdout=subprocess.PIPE)
            if diff.returncode != 1:
                raise ValueError(f"Cannot fingerprint the added engine source {name}")
            parts.append(diff.stdout)
    return b"".join(parts)


def patch_identity(engine, patch, *, legacy=False):
    retained = digest(patch)
    canonical = hashlib.sha256(live_patch(engine, patch, canonical_text=not legacy)).hexdigest()
    if canonical != retained:
        raise ValueError("The live reVC checkout differs from the retained patch")
    if legacy:
        return {"patch": retained}
    # Bind the physical build inputs independently of Git's clean filters and stat cache.
    # Nested repositories have their own pinned identity and cleanliness checks.
    tracked = git(engine, "ls-files", "--stage", "-z").split(b"\0")
    names = {entry.split(b"\t", 1)[1] for entry in tracked if entry and not entry.startswith(b"160000 ")}
    added = git(engine, "ls-files", "--others", "--exclude-standard", "-z").split(b"\0")
    names.update(name for name in added if name and name != b"vendor/rmlui/")
    physical = hashlib.sha256()
    for name in sorted(names):
        physical.update(name + b"\0")
        physical.update(bytes.fromhex(digest(engine / os.fsdecode(name))))
    return {"patch": retained, "workingSources": physical.hexdigest()}


def source_identity(built):
    engine = ROOT / "engine/revc"
    flags = ROOT / "out/game-builds/wasm-release/compile_commands.json"
    patch = ROOT / "tools/patches/studio-diagnostics.patch"
    submodules = git(engine, "submodule", "status", "--recursive").decode().splitlines()
    dependencies = {}
    if any(not row.startswith(" ") for row in submodules):
        raise ValueError("The engine's checked-out submodule revision differs from its pin")
    for row in submodules:
        commit, name, *_ = row.split()
        dependencies[name] = commit
    dependencies["vendor/rmlui"] = built["rmlui"]
    for name, expected in dependencies.items():
        checkout = engine / name
        if git(checkout, "rev-parse", "HEAD").decode().strip()!=expected or git(checkout,"status","--porcelain"):
            raise ValueError("Unmatched nested source: " + name)
    live = patch_identity(engine, patch, legacy="workingSources" not in built)
    if (git(engine, "rev-parse", "HEAD").decode().strip()!=built["upstream"] or live["patch"]!=built["patch"]
            or live.get("workingSources")!=built.get("workingSources") or digest(flags)!=built["compileCommands"]):
        raise ValueError("The live reVC checkout, retained patch or build flags differ from the compiled candidate")
    return dict(**live, compileCommands=built["compileCommands"], upstream=built["upstream"], nested=dependencies)


def run_context(candidate, source):
    return dict(candidate=candidate,source=source,windows=platform.version(),python=sys.version,
                node=subprocess.check_output(["node","--version"],text=True).strip(),
                electron=digest(ROOT/"node_modules/electron/dist/electron.exe"),
                display=[ctypes.windll.user32.GetSystemMetrics(n) for n in (0,1,76,77,78,79,80)],
                dpi=ctypes.windll.user32.GetDpiForSystem(),override=os.environ.get("STUDIO_TEST_INSTALL"))


def records():
    names = ("game-data", "out/qa-installation")
    return {name:digest(file) if (file:=ROOT/name/".vice-city-studio/installation.json").is_file() else None for name in names}


def accepted_checkpoints(editor_evidence):
    authored = editor_evidence["authored"]
    if set(authored) != {"edited", "restored", "resources"}:
        raise ValueError("The formal screen editor receipt requires edited and restored checkpoints")
    resources = authored["resources"]
    # The first registered fixture uses installed resources only. Future asset
    # fixtures must retain and stage their authored files with their checksums.
    if resources.get("assets") != fingerprint([]):
        raise ValueError("The embedded fixture cannot stage these authored assets")
    for name in ("edited", "restored"):
        checkpoint = authored[name]
        path = ROOT / checkpoint["path"]
        if (path.name != f"authored-{name}.json" or not path.is_relative_to(ROOT / "out/test-runs/editor-only")
                or not retained(ROOT, [checkpoint])):
            raise ValueError(f"The {name} stopped-editor journal is missing or differs from its formal acceptance")
        journal = json.loads(path.read_bytes())
        for key in ("revision", "runtimeRevision", "base"):
            if journal[key] != checkpoint[key]:
                raise ValueError(f"The {name} journal no longer matches formal editor {key}")
    if authored["edited"]["base"] != authored["restored"]["base"]:
        raise ValueError("The editor journals came from different installations")
    return authored


def screen_run_root(screen, attempt):
    if not screen_registrations(screen) or not isinstance(attempt, str) or not ATTEMPT.fullmatch(attempt):
        raise ValueError("No registered runner for this embedded screen attempt")
    return ROOT / "out/test-runs/embedded-play" / screen / attempt


def live_screen_identity(authored):
    from candidate import current, verification_identity

    if not current():
        raise ValueError("Build the current Studio renderer and embedded guest before Play Game")
    engine_path = STATE / "engine-build.json"
    studio_path = STATE / "studio-build.json"
    built = json.loads(engine_path.read_bytes())
    artifacts = ROOT / "out/game-builds/wasm-release/src"
    pair = built["artifacts"]
    if set(pair) != {"reVC.js", "reVC.wasm"}:
        raise ValueError("The adapted reVC build does not register its WASM and loader")
    for name, expected in {**pair, "studio-design.wasm": built["design"], "studio-design.mjs": built["designLoader"]}.items():
        if digest(artifacts / name) != expected:
            raise ValueError(f"The runtime build artifact {name} differs from its build record")
    source = source_identity(built)
    candidate = verification_identity()
    host = run_context(candidate, source)
    if host["override"]:
        raise ValueError("Embedded Play requires the protected installation and isolated QA")
    host.update(machine=socket.gethostname(), nodeExecutable=digest(Path(shutil.which("node"))),
                pythonExecutable=digest(Path(sys.executable)))
    installed = json.loads((STATE / "installation.json").read_bytes())
    if installed["sha256"] != authored["resources"]["installation"]:
        raise ValueError("The stopped-editor installation does not match the runtime fixture")
    for folder in ("game-data", "out/qa-installation"):
        actual = inventory(ROOT / folder)
        if actual["sha256"] != installed["sha256"] or actual["entries"] != installed["entries"]:
            raise ValueError(f"{folder} differs from the protected resource inventory")
    release = dict(source=source,engine=digest(engine_path),studio=digest(studio_path),
                   installation=installed["sha256"],resources=authored["resources"]["assets"])
    return dict(release=release,host=host,records=records(),player=player_state(),authored=authored)


def screen_observations(screen, attempt, authored, observed, run):
    if (observed.get("platform"), observed.get("host"), observed.get("scope"), observed.get("screen"),
            observed.get("run"), observed.get("editorAuthored"), observed.get("outcome")) != (
            "win32", "Windows Electron Studio", "screen", screen, attempt, authored, "Passed"):
        return {}, []
    checks = {check["id"]: check for check in observed["checks"]}
    registered = screen_registrations(screen)
    if len(checks) != len(observed["checks"]) or set(checks) != {"startup", "invalid-connection", *registered.values()}:
        return {}, []
    if not (checks["startup"] == dict(id="startup", windows=1, gameViews=0, playDisabled=True)
            and checks["invalid-connection"] == dict(id="invalid-connection", dialogRetained=True, gameViews=0)):
        return {}, []
    routes = {"options-pointer": (1, 27, "edited"), "start-pointer": (0, 1, "restored"),
              "quit-confirmation": (2, 28, "restored")}
    for name, (slot, target, variant) in routes.items():
        check = checks[name]
        expected = dict(owner=f"{screen}/entry/{slot}", source=29, target=target, back=29,
                        revision=authored[variant]["runtimeRevision"],
                        input="native-pointer" if variant == "restored" and slot == 2 else "native-pointer-and-escape")
        if any(check.get(field) != value for field, value in expected.items()):
            return {}, []
    if checks["options-pointer"].get("actionDelta") != 1 or checks["quit-confirmation"].get("choice") != "No":
        return {}, []
    revisions = checks["accepted-revisions"]
    if revisions.get("returnsToDesign") != 2 or revisions.get("cleanStop") is not True:
        return {}, []
    captures = []
    for variant in ("edited", "restored"):
        evidence = revisions[variant]
        initial = evidence["initial"]
        checkpoint = authored[variant]
        if (evidence["journal"] != checkpoint["sha256"] or initial["screen"] != 29
                or initial["firstRevision"] != checkpoint["runtimeRevision"] or initial["revision"] != checkpoint["runtimeRevision"]
                or not initial["isolated"] or not initial["active"] or initial["fade"] != 255
                or [initial["width"], initial["height"]] != [800, 600]
                or not (0 < initial["revisionRaster"] <= initial["raster"]) or initial["glyphs"] <= 0):
            return {}, []
        for host, hash_key in (("design", "designCapture"), ("play", "frame")):
            path = run / f"{variant}-{host}.png"
            captures.append(dict(path=path.relative_to(ROOT).as_posix(), sha256=evidence[hash_key]))
    if not retained(ROOT, captures):
        return {}, []
    geometry = checks["options-geometry"]
    if geometry.get("tolerance") != 5 or geometry.get("viewports") != dict(design=[800, 600],play=[800, 600]):
        return {}, []
    boxes = geometry["boxes"]
    for variant in ("edited", "restored"):
        design, play = (boxes[variant][host] for host in ("design", "play"))
        if min(design["count"], play["count"]) <= 50 or any(abs(design[key] - play[key]) >= 5
                                                           for key in ("left", "top", "width", "height")):
            return {}, []
    if not all(boxes["edited"][host]["width"] > boxes["restored"][host]["width"] + 5 for host in ("design", "play")):
        return {}, []
    return registered, captures


def run_embedded_play(screen, attempt, editor_evidence):
    run = screen_run_root(screen, attempt)
    authored = accepted_checkpoints(editor_evidence)
    before = live_screen_identity(authored)
    proc = subprocess.run(["node", ENGINE_RUNNER, "--screen", screen, "--attempt", attempt], cwd=ROOT)
    output = run / "observations.json"
    if not output.is_file():
        return dict(status="Blocked", error="The authorized Windows embedded runner produced no observations",
                    observations={}, evidence=[])
    observed = {}
    observations, captures = {}, []
    after = None
    failure = None
    try:
        observed = json.loads(output.read_bytes())
        after = live_screen_identity(accepted_checkpoints(editor_evidence))
        if proc.returncode == 0 and before == after:
            observations, captures = screen_observations(screen, attempt, authored, observed, run)
    except (KeyError, TypeError, ValueError, OSError, subprocess.SubprocessError) as error:
        failure = str(error)
    identity = dict(before, protected=dict(retailUnchanged=bool(after and before["release"]["installation"] == after["release"]["installation"]),
                                            playerBefore=before["player"], playerAfter=after["player"] if after else None))
    metadata = run / "identity.json"
    save(metadata, dict(scope="screen", gate="play", screen=screen, attempt=attempt, before=before, after=after,
                       exitCode=proc.returncode, unchanged=before == after,error=failure))
    evidence = [file_proof(ROOT, path) for path in (output,metadata,run/"studio.log") if path.is_file()]
    evidence.extend(captures or [file_proof(ROOT, path) for path in sorted(run.glob("*.png"))])
    supported = bool(observations)
    return dict(attempt=attempt, status="Passed" if supported else "Failed", identity=identity,
                observations=observations,evidence=evidence, error=None if supported else (
                    failure or observed.get("failure") or "The required embedded observations or protected input comparisons are incomplete"))


def validate_embedded_play(screen, result, editor_evidence):
    try:
        if result["status"] != "Passed":
            return False
        authored = accepted_checkpoints(editor_evidence)
        run = screen_run_root(screen, result["attempt"])
        identity = json.loads((run / "identity.json").read_bytes())
        output = run / "observations.json"
        observed = json.loads(output.read_bytes())
        observations, captures = screen_observations(screen, result["attempt"], authored, observed, run)
        now = live_screen_identity(authored)
        expected = dict(now, protected=dict(retailUnchanged=True, playerBefore=now["player"], playerAfter=now["player"]))
        required = [file_proof(ROOT,path) for path in (output,run/"identity.json",run/"studio.log")] + captures
        return bool(observations and observations == result["observations"] and result["identity"] == expected
                    and identity["scope"] == "screen" and identity["gate"] == "play" and identity["screen"] == screen
                    and identity["attempt"] == result["attempt"] and identity["exitCode"] == 0 and identity["unchanged"] is True
                    and identity["before"] == now == identity["after"] and retained(ROOT, result["evidence"])
                    and required == result["evidence"] and observed["engine"] == json.loads((STATE/"engine-build.json").read_bytes())
                    and observed["studio"] == json.loads((STATE/"studio-build.json").read_bytes()))
    except (KeyError, TypeError, ValueError, OSError, subprocess.SubprocessError):
        return False
