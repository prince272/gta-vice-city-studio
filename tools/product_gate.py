"""Execute and validate shared Windows Gate A observations."""
import json
from pathlib import Path
import subprocess
import sys

from candidate import current, verification_identity
from engine_evidence import source_identity
from installation import digest, inventory
from menu_catalogue import catalogue_provenance
from protected_inputs import player_state
from delivery_receipts import file_proof, retained
from service_checks import PRODUCT_SUITES
from storage import ROOT, STATE, save


# These existing observations cover the sourced case or its named increment.
# Partial observations remain increments and cannot satisfy a broader parent.
SHARED_CASES = {
    "A/case/CONN-02": "window-layout.mjs",
    "A/case/CAPTION-02": "window-caption.mjs",
    "A/case/CAPTION-03": "window-caption.mjs",
    "A/case/CAPTION-05": "window-caption.mjs",
    "A/case/CAPTION-06": "window-caption.mjs",
    "A/case/CLEAN-01": "embedded-engine.mjs",
    "A/case/TAB-03": "embedded-engine.mjs",
    "A/case/CONN-08": "embedded-engine.mjs",
    "A/case/CONN-03": "embedded-engine.mjs",
    "A/case/CAPTION-09": "embedded-engine.mjs",
}
SHARED_INCREMENTS = {
    "installation": "tools/installation.py",
    **{suite.name: suite.script for suite in PRODUCT_SUITES},
    **dict.fromkeys(("disconnected-shell", "embedded-navigation", "english-catalogue",
                     "design-backdrop", "logo-authoring", "options-row", "document-camera",
                     "document-workspace", "numeric-draft", "preview-sizes", "keyboard-move",
                     "number-entry", "bound-design-navigation", "element-search", "folder-drop",
                     "property-inspector", "history-dock", "drag-transaction", "disconnect",
                     "protected-inputs"), "tests/e2e/embedded-engine.mjs"),
    "window-layout": "tests/e2e/window-layout.mjs",
}


def shared_registrations():
    from delivery_scope import obligation_id

    return {**{obligation_id("A", None, "embeddedGame", key): "tests/e2e/" + script
               for key, script in SHARED_CASES.items()},
            **{obligation_id("A", None, "embeddedGame", "A/increment/" + key): script
               for key, script in SHARED_INCREMENTS.items()}}


def verified_rows(rows, gate, root):
    required = [row for row in rows.values() if row["gate"] == gate]
    return bool(required) and all(row.get("result") == "Passed" and row.get("tests")
                                  and not row.get("blocker") and retained(root, row.get("evidence"))
                                  for row in required)


def service_witness(suite, result):
    # Keep evidence for independent suites if a registered source disappears.
    # A missing input can never support a passing service witness.
    hashes = {}
    for site in (suite.script, *suite.sites):
        try:
            hashes[site] = digest(ROOT / site)
        except OSError:
            hashes[site] = None
    if not all(hashes.values()) and result["status"] == "PASS":
        result = dict(result, status="BLOCKED", id="CHECK_EVIDENCE_UNAVAILABLE",
                      nextAction="Restore the registered inputs and rerun this suite.")
    return dict(result, test=hashes[suite.script], inputs={site: hashes[site] for site in suite.sites})


def verify_ready(attempt, delivery, service_results):
    """Collect shared observations after every screen's embedded Play is verified."""
    if delivery.execution_blockers("A", None):
        raise ValueError("Whole-product Gate A prerequisites are incomplete")
    from delivery_scope import obligation_id

    rows = {key: dict(row) for key, row in delivery.snapshot["rows"].items()}
    editor_candidate = delivery.snapshot["candidate"]
    run_root = ROOT / "out/test-runs/shared-gate-a" / attempt
    retained_root = run_root / "shared"
    retained_root.mkdir(parents=True, exist_ok=False)

    def archive(files, name):
        proof = []
        target = retained_root / name
        target.mkdir()
        for source_file in files:
            if source_file.is_file():
                path = target / source_file.name
                path.write_bytes(source_file.read_bytes())
                proof.append(file_proof(ROOT, path))
        return proof
    if missing_tests := unregistered_tests(ROOT):
        raise ValueError(f"{len(missing_tests)} unregistered test file(s). Run python tools/studio.py check --list.")
    manifest_path = STATE / "installation.json"
    observed = inventory(ROOT / "game-data")
    player_before = player_state()
    baseline = json.loads(manifest_path.read_text(encoding="utf-8"))
    same = baseline["entries"] == observed["entries"] and baseline["sha256"] == observed["sha256"]
    # Partial witnesses have their own IDs. Never promote the broader named case
    # on the strength of a subset (e.g. ENG-01 still needs player-save isolation).
    def witness(key, name, sites, test, evidence, passed, blocked=False):
        rows["A/increment/" + key] = dict(gate="A", name=name, section="Shared Windows observation",
             implementation=sites, tests=[test], evidence=evidence,
             result="Blocked" if blocked else "Passed" if passed else "Failed")

    witness("installation", "Installed resource inventory matches its protected baseline",
        ["tools/installation.py"], "python tools/studio.py inventory",
        [dict(path="docs/local-state/installation.json", sha256=digest(manifest_path))], same)
    for suite, result in service_results():
        path = retained_root / (suite.name + "-test.json")
        record = service_witness(suite, result)
        save(path, record)
        proof = dict(path=path.relative_to(ROOT).as_posix(),sha256=digest(path))
        passed = record["status"] == "PASS"
        command = " ".join(suite.reproduction())
        witness(suite.name, suite.description, list(suite.sites), command, [proof], passed,
                blocked=record["status"] == "BLOCKED")
    shell_test = "tests/e2e/embedded-engine.mjs"
    command = ["node", shell_test, "--shell", "--attempt", attempt]
    shell_path = run_root / "shell/observations.json"
    shell_ok = False
    shell_evidence = []
    if (ROOT / "out/studio-build/renderer/index.html").is_file():
        if current():
            ret = subprocess.run(command, cwd=ROOT)
            if ret.returncode == 0 and shell_path.is_file():
                observed_shell = json.loads(shell_path.read_text())
                shell_ok = (observed_shell["platform"] == "win32" and observed_shell["outcome"] == "Passed"
                    and [r["id"] for r in observed_shell["checks"]] == ["startup", "invalid-connection"])
                shell_evidence = archive([shell_path], "shell")
    witness("disconnected-shell", "Windows startup, disabled Play and invalid installation rejection with zero guests",
        ["src/studio/main/index.cjs", "src/studio/renderer/connect-dialog.tsx"],
        " ".join(command), shell_evidence, shell_ok)
    layout_case = "tests/e2e/window-layout.mjs"
    layout_file = run_root / "window-layout/observations.json"
    layout_ok = shell_ok and subprocess.run(["node", layout_case, "--attempt", attempt], cwd=ROOT).returncode == 0
    layout_proof = archive([layout_file], "layout") if layout_ok else []
    witness("window-layout", "Native window bounds and keyboard/pointer pane sizes survive exiting and reopening Studio",
        ["src/studio/main/index.cjs","src/studio/renderer/studio.tsx"], "node " + layout_case,
        layout_proof, layout_ok)
    dialogs = json.loads(layout_file.read_text()).get("dialogs",[]) if layout_ok else []
    expected_paths = {(origin,end) for origin in ("startup","File","Not Connected") for end in ("Cancel","Escape","Outside")}
    one_shell = dict(windows=1,attached=0,otherContents=0)
    dialogs_ok = (len(dialogs)==9 and {(d["origin"],d["dismissal"]) for d in dialogs}==expected_paths
                  and all(d["opened"]==one_shell and d["closed"]==one_shell and d["focusReturned"]=="Not Connected"
                          and d["focus"]==["Cancel","Installation Folder","Browse","Cancel","Installation Folder"]
                          and d["colors"]["popover"]==d["colors"]["background"] for d in dialogs))
    dialog_sources=["src/studio/renderer/components/ui/dialog.tsx","src/studio/renderer/connect-dialog.tsx","src/studio/renderer/studio.tsx"]
    rows["A/case/CONN-02"].update(implementation=dialog_sources,tests=["node "+layout_case],evidence=layout_proof,
        result="Passed" if dialogs_ok else "Failed",next="Recheck official dialog controls, tokens and focus on shell changes.")
    caption_test="tests/e2e/window-caption.mjs"
    caption_dir = run_root / "window-caption"
    caption_file=caption_dir/"observations.json"
    caption_ok = shell_ok and subprocess.run(["node", caption_test, "--attempt", attempt], cwd=ROOT).returncode == 0
    caption=json.loads(caption_file.read_text()) if caption_ok else {}
    caption_artifacts = archive([caption_file, *caption_dir.glob("*.png")], "caption") if caption_ok else []
    caption_index = {Path(item["path"]).name: item for item in caption_artifacts}
    for case,theme in (("CAPTION-02","dark"),("CAPTION-03","light")):
        entry=caption.get("cases",{}).get(theme,{})
        picture=caption_dir/(theme+".png")
        ok=(caption.get("outcome")=="Passed" and entry.get("systemCommands",{}).get("maximizeRestore")
            and picture.is_file() and digest(picture)==entry.get("sha256"))
        rows["A/case/"+case].update(implementation=["src/studio/main/index.cjs","src/studio/renderer/studio.tsx",
                "src/studio/renderer/styles/studio.css"], tests=["node "+caption_test,"tests/e2e/native_caption.py"],
            evidence=[caption_index[p.name] for p in (caption_file,picture) if p.name in caption_index],
            result="Passed" if ok else "Failed",next="Recheck on changes to the native window, styling, theme or Electron.")
    caption_proof=[caption_index[caption_file.name]] if caption_file.name in caption_index else []
    aligned=caption_ok and set(caption.get("cases",{}))=={"dark","light","system"}
    for theme,case in caption.get("cases",{}).items():
        picture=caption_dir/(theme+".png")
        aligned=aligned and len(case.get("alignment",{}).get("nativeGlyphs",[]))==3 and picture.is_file() and digest(picture)==case["sha256"]
        if aligned:
            caption_proof.append(caption_index[picture.name])
    interaction=caption.get("interaction",{})
    optically_checked=aligned and interaction.get("escapeRetainedFocus") and interaction.get("reopenedTheme")=="dark"
    for state_name in ("focus","hover"):
        picture=caption_dir/(state_name+".png")
        capture=interaction.get("statePictures",{}).get(state_name,{})
        optically_checked=optically_checked and picture.is_file() and capture.get("sha256")==digest(picture)
        if optically_checked:
            caption_proof.append(caption_index[picture.name])
    for key,passed in (("CAPTION-05",aligned),("CAPTION-06",optically_checked)):
        rows["A/case/"+key].update(implementation=["src/studio/renderer/studio.tsx","src/studio/renderer/styles/studio.css"],
            tests=["node "+caption_test,"tests/e2e/native_caption.py"],evidence=caption_proof,
            result="Passed" if passed else "Failed",next="Repeat the native target and glyph measurements when caption geometry changes.")
    engine_test = "python tools/studio.py verify --gate A"
    engine_proof = []
    suite_mode="Not Run"
    source = None
    source_error=None
    engine_ok = False
    editing_ok = row_ok = drag_ok = camera_ok = inspector_ok = history_ok = False
    warm_ok = False
    modal_ok = False
    disconnect_ok=False
    commit_guard_ok=False
    english_ok=False
    live_theme_ok=False
    design_ok = False
    workspace_ok = False
    draft_ok = False
    close_ok = False
    sizes_ok = False
    nudge_ok = False
    number_ok = False
    bound_navigation_ok = False
    search_ok = False
    drop_ok = False
    build_report = STATE / "engine-build.json"
    if shell_ok and build_report.exists():
        built = json.loads(build_report.read_text())
        artifacts = ROOT / "out/game-builds/wasm-release/src"
        pair_current = all((artifacts / name).is_file() and digest(artifacts / name) == h
                           for name, h in built["artifacts"].items())
        glue=artifacts / "studio-design.mjs"
        design_current = ((artifacts/"studio-design.wasm").is_file() and digest(artifacts / "studio-design.wasm") == built["design"] and glue.is_file()
                          and digest(glue) == built.get("designLoader"))
        try:
            source=source_identity(built)
        except (ValueError,OSError,subprocess.CalledProcessError) as exc:
            source_error=str(exc)
        if pair_current and design_current and source and current() and verification_identity() == editor_candidate:
            suite_mode = "Executed"
            run = subprocess.run(["node", shell_test, "--shared", "--attempt", attempt], cwd=ROOT)
            exit_code = run.returncode
            if (run_root / "observations.json").is_file():
                result = json.loads((run_root / "observations.json").read_text())
                checks = {x["id"]: x for x in result["checks"]}
                def retained(name, expected):
                    path=run_root / name
                    if not path.is_file() or not expected or digest(path)!=expected:
                        return False
                    engine_proof.append(dict(path=path.relative_to(ROOT).as_posix(),sha256=expected))
                    return True
                same_candidate=(result.get("run")==attempt and result.get("scope")=="shared" and result.get("platform")=="win32"
                                and result.get("engine")==built and
                                result.get("studio")==json.loads((STATE/"studio-build.json").read_text()))
                if same_candidate:
                    retained("observations.json",digest(run_root/"observations.json"))
                    catalogue=checks.get("english-catalogue",{})
                    translated=checks.get("translated-candidate",{})
                    compiled_table=STATE/"catalogue-build.json"
                    catalogue_matches=(compiled_table.is_file() and
                                       json.loads(compiled_table.read_text())==catalogue_provenance(built["compileCommands"]))
                    english_ok=(catalogue_matches and catalogue.get("screenSlots")==43 and catalogue.get("layouts")==41 and
                                catalogue.get("rows")==152 and catalogue.get("runtimeAdditions")==0 and
                                catalogue.get("menuCaption",{}).get("text")=="Options" and
                                catalogue.get("optionsTitle",{}).get("text")=="OPTIONS" and
                                catalogue.get("browserLanguage","").startswith("fr") and
                                translated.get("metadataCreated") is False and translated.get("gameViews")==0 and
                                retained("registered-menus.json",catalogue.get("table")))
                    guard=checks.get("commit-guard",{})
                    live_theme=checks.get("theme-live",{})
                    choices=live_theme.get("choices",[])
                    live_theme_ok=(bool(live_theme.get("session")) and len(choices)==3 and
                                   {c["choice"] for c in choices}=={"light","dark","system"} and
                                   all(c["focused"] and c["resumed"]>c["parked"] for c in choices))
                    cancelled=checks.get("cancel-validation",{})
                    commit_guard_ok=(guard.get("accepted") is False and guard.get("disabled") is True and
                                     guard.get("open") is True and cancelled.get("recordUnchanged") and
                                     cancelled.get("duplicateRejected") and cancelled.get("gameViews")==0)
                    options=checks.get("options",{})
                    engine_ok=(checks.get("back",{}).get("ack")==2 and options.get("ack")==1 and
                               retained("main-menu.png",options.get("mainCapture")) and retained("options.png",options.get("optionsCapture")))
                    modal=checks.get("change-game-modal",{})
                    modal_ok=bool(modal.get("hiddenMuted") and modal.get("staleRejected") and modal["gameViewsAfterChange"]==0
                                  and modal["oldSession"]!=modal["newSession"] and modal["acceptedConnections"]==2)
                    dropped=checks.get("folder-drop",{})
                    drop_ok=bool(modal_ok and dropped.get("preservedOnFile") and dropped.get("preservedOnMultiple") and
                        dropped.get("unicodePath") and dropped.get("pendingOnly") and modal.get("invalidDropRecovered") and
                        modal.get("validDropAcceptedOnce") and modal.get("qaRecordUnchanged"))
                    design_ok=(checks.get("design-navigation",{}).get("gameViews")==0 and
                               retained("design-backdrop.png",checks.get("design-backdrop",{}).get("capture")))
                    camera=checks.get("canvas-view",{})
                    camera_ok=bool(camera.get("tabRoundTrip") and camera["gameViews"]==0)
                    strip=checks.get("document-strip",{})
                    documents=checks.get("document-workspace",{})
                    workspace_ok=bool(exit_code==0 and strip.get("gameViews")==0 and strip.get("keyboardClose") and
                        strip.get("geometry",{}).get("pairVisible") and documents.get("restoredAfterChange") and
                        documents.get("restoredAfterRestart") and documents.get("returnedFromPlay") and documents.get("staleRejected") and
                        retained("document-strip.png",strip.get("capture")))
                    edit=checks.get("design-authoring",{})
                    history=checks.get("history-dock",{})
                    history_ok=bool(history.get("time") and history.get("undo") and history.get("redo") and history.get("restored"))
                    logo=checks.get("embedded-logo",{})
                    editing_ok=(bool(edit.get("reopenedApplication")) and bool(checks.get("return-to-design",{}).get("sameGuest"))
                        and retained("design-logo-moved.png",edit.get("movedDesign"))
                        and retained("play-logo-moved.png",logo.get("moved",{}).get("capture"))
                        and retained("play-logo-restored.png",logo.get("restored",{}).get("capture"))
                        and retained("play-logo-restarted.png",checks.get("restart",{}).get("capture")))
                    row=checks.get("options-row",{})
                    sizes=checks.get("preview-sizes",{})
                    nudge=checks.get("keyboard-move",{})
                    entry=checks.get("number-entry",{})
                    navigation=checks.get("bound-design-navigation",{})
                    routes=navigation.get("cases",[])
                    bound_navigation_ok=bool(exit_code==0 and [r["mode"] for r in routes]==["stopped","paused"] and
                        all(r["target"]=="MENUPAGE_OPTIONS" and r["initial"]+1==r["committed"] and
                            r["startsDuringNavigation"]==0 and r["invalidRecovered"] for r in routes) and
                        routes[0]["reconnected"] and routes[1]["parked"]["revision"]==routes[1]["initial"] and
                        routes[1]["resumed"]["revision"]==routes[1]["committed"] and
                        routes[1]["resumed"]["optionsActions"]==routes[1]["parked"]["optionsActions"] and
                        routes[1]["actualTarget"]["screen"]==27 and
                        routes[1]["actualTarget"]["optionsActions"]==routes[1]["resumed"]["optionsActions"]+1 and
                        navigation["restored"]==routes[1]["committed"]+1)
                    number_ok=bool(exit_code==0 and entry.get("invalid")=="17001" and entry.get("escaped") and
                        entry["committed"]==entry["initial"]+1 and entry["published"]==entry["committed"]+2 and
                        entry["value"]==241.75 and entry["play"]["rendered"]["firstMainRevision"]==entry["published"] and
                        retained("play-typed-position.png",entry["play"]["capture"]))
                    nudge_ok=bool(exit_code==0 and nudge.get("cancelled") and nudge.get("geometry")=={"layout.x":325,"layout.y":259} and
                        nudge["fine"]==nudge["baseline"]+3 and nudge["coarse"]==nudge["fine"]+1 and
                        nudge["saved"]==nudge["coarse"]+2 and nudge["restored"]==nudge["saved"]+4 and
                        nudge["optionsActions"]==1 and nudge["play"]["rendered"]["firstMainRevision"]==nudge["saved"] and
                        retained("play-keyboard-move.png",nudge["play"]["capture"]))
                    samples=sizes.get("samples",[])
                    sizes_ok=bool(exit_code==0 and sizes.get("initial")==[800,600] and sizes["guestStarts"]==1 and
                        sizes["optionsActions"]==1 and sizes["baseRevision"]+1==sizes["editedRevision"]==sizes["undoRevision"]-1 and
                        [(s["width"],s["height"]) for s in samples]==[(800,600),(1280,720)] and all(
                            s["raster"]["revision"]==sizes["editedRevision"] and
                            [s["width"],s["height"]]==[s["raster"]["width"],s["raster"]["height"]] and
                            retained(f'design-viewport-{s["width"]}x{s["height"]}.png',s["design"]) and
                            retained(f'play-viewport-{s["width"]}x{s["height"]}.png',s["capture"]) for s in samples))
                    row_ok=(row.get("restoredFocus")==1 and
                            retained("design-options-edited.png",row.get("designCapture")) and
                            retained("design-options-restored.png",row.get("stockDesignCapture")) and
                            retained("play-options-edited.png",row.get("edited",{}).get("capture")) and
                            retained("play-options-restored.png",row.get("restored",{}).get("capture")))
                    found=checks.get("element-search",{})
                    search_ok=bool(row_ok and found.get("selected")=="MENUPAGE_START_MENU/entry/1" and
                        found.get("filterRestored") and found.get("revealFocused") and found.get("tabLocalSearch") and
                        found.get("gameViews")==0 and len(found.get("layouts",[]))==2)
                    inspector=checks.get("property-inspector",{})
                    draft=checks.get("numeric-draft",{})
                    draft_ok=bool(exit_code==0 and draft.get("element")=="MENUPAGE_START_MENU/entry/1" and
                        draft.get("field")=="layout.y" and draft.get("partial")=="-" and draft.get("journal") and
                        draft.get("recoveredAfterClose") and draft.get("isolatedByOwner") and draft.get("reconnected") and
                        draft["corrected"]==draft["baseline"]+1 and draft["undone"]==draft["corrected"]+1 and
                        draft["play"]["rendered"]["firstMainRevision"]==draft["undone"] and
                        retained("play-options-draft-undo.png",draft["play"]["capture"]))
                    close=checks.get("safe-document-close",{})
                    routes={(entry["route"],entry["active"]) for entry in close.get("closed",[])}
                    close_ok=bool(draft_ok and workspace_ok and {("mouse-menu",False),("button",False),
                        ("button",True),("keyboard-menu",True),("shortcut",True)}<=routes and
                        close.get("restoredElement")=="true" and close.get("final")==["MENUPAGE_START_MENU"] and
                        close.get("unchangedJournal")==draft["journal"] and close.get("validCommit")==draft["corrected"] and
                        close.get("restoredRevision")==draft["undone"] and close.get("gameStarts")==0)
                    inspector_ok=(row_ok and inspector.get("searchByCategory") and inspector.get("searchByField")
                        and inspector.get("restoredCollapsed") and inspector.get("clearedOnSelection") and inspector["gameViews"]==0)
                    drag=checks.get("drag-transaction",{})
                    drag_ok=(exit_code==0 and result["outcome"]=="Passed" and drag.get("cancelledWithoutWrite") and
                             drag["endRevision"]==drag["startRevision"]+1 and drag["pointerActionCount"]==1 and
                             retained("play-options-dragged.png",drag.get("appliedDrag",{}).get("capture")))
                    warm=checks.get("clean-01",{})
                    warm_ok=(drag_ok and warm.get("before")==warm.get("after") and
                             warm.get("pointerActions")==1 and len(warm["sessions"])==3 and
                             warm["before"]["retail"]==baseline["sha256"] and
                             retained("play-options-repeat.png",warm.get("repeatedCapture")))
                    disconnected=checks.get("disconnect",{})
                    disconnect_ok=(exit_code==0 and disconnected.get("hostClosed") and disconnected.get("oldGuestReleased")
                        and disconnected.get("readEditPlayRejected") and disconnected["reloadedGeneration"]>disconnected["generation"]
                        and retained("play-before-disconnect.png",disconnected.get("beforeDisconnect",{}).get("capture")))
    witness("embedded-navigation", "Real reVC raster progression, Main Menu to Options to Back and Stop",
            ["src/studio/runtime-host/server.cjs", "tools/patches/studio-diagnostics.patch"],
            engine_test, engine_proof, engine_ok)
    witness("english-catalogue","Reject translated GXT, connect in English and compare the populated engine tables with compiled layouts",
            ["tools/installation.py","src/services/connect.py","tools/menu_catalogue.py","tools/patches/studio-diagnostics.patch"],
            engine_test,engine_proof,english_ok and engine_ok)
    witness("design-backdrop","Installed Main Menu artwork in isolated Design and connected document navigation",
            ["src/designer/texture-dictionary.ts","src/studio/renderer/design-canvas.tsx"],engine_test,engine_proof,design_ok)
    witness("logo-authoring","Isolated logo position edit, undo, redo, reconnect, pause, reset and measured game pixels",
            ["src/services/authoring.py","src/studio/renderer/element-properties.tsx","tools/patches/studio-diagnostics.patch"],
            engine_test,engine_proof,editing_ok)
    witness("options-row","Options row GXT caption, shared scalable glyph layout, isolated position and horizontal scale edits, reopen and real pointer Action",
            ["src/core/menu-document.ts","src/designer/menu-text.ts","src/services/authoring.py","tools/patches/studio-diagnostics.patch"],
            engine_test,engine_proof,row_ok)
    witness("document-camera","Zoom shortcut, middle-button pan, Fit and per-tab view restoration",
            ["src/studio/renderer/design-canvas.tsx","src/studio/renderer/studio.tsx"],engine_test,engine_proof,camera_ok)
    witness("document-workspace","Open source screens, switch and close overflowing tabs, recover each installation's selections and camera on reconnect and after Play",
            ["src/studio/renderer/documents.tsx","src/studio/main/index.cjs","src/studio/renderer/studio.tsx"],
            engine_test,engine_proof,workspace_ok)
    witness("numeric-draft","Recover incomplete Options coordinates across document close and installation changes, correct once, Undo, reconnect and Play the saved revision",
            ["src/studio/renderer/element-properties.tsx","src/studio/renderer/documents.tsx","src/studio/main/index.cjs"],
            engine_test,engine_proof,draft_ok)
    witness("preview-sizes","Choose 800 by 600 and 1280 by 720, move Options at half zoom, reconnect and verify the same authored coordinates, ink and action in the resized game",
            ["src/studio/renderer/design-canvas.tsx","src/studio/runtime-host/guest/boot.ts","tools/patches/studio-diagnostics.patch"],
            engine_test,engine_proof,sizes_ok)
    witness("keyboard-move","Fine and coarse canvas nudges, cancellation, separate field stepping, saved geometry and real Options navigation after restarting Studio",
            ["src/core/menu-document.ts","src/studio/renderer/design-canvas.tsx","src/studio/renderer/studio.tsx"],
            engine_test,engine_proof,nudge_ok)
    witness("number-entry","Validate, recover and cancel invalid input, preview fractional geometry, commit on Enter and verify the saved revision in Play",
            ["src/studio/renderer/element-properties.tsx","src/studio/renderer/studio.tsx"],engine_test,engine_proof,number_ok)
    witness("bound-design-navigation","Author and follow Main Menu Options across Design, Elements, history, reconnect and explicit Play",
            ["src/studio/renderer/documents.tsx","src/studio/renderer/design-canvas.tsx","src/studio/renderer/studio.tsx",
             "src/studio/renderer/element-properties.tsx","src/services/authoring.py","tools/patches/studio-diagnostics.patch"],
            engine_test,engine_proof,all([bound_navigation_ok,row_ok,nudge_ok,draft_ok,number_ok,drag_ok,close_ok,sizes_ok]))
    witness("element-search","Inspect grouped source layouts, filter Elements by type and name, restore focus and edit the selected Options instance through real Play",
            ["src/core/menu-document.ts","src/studio/renderer/features/interface-tool/elements/elements.tsx","src/studio/renderer/documents.tsx"],
            engine_test,engine_proof,search_ok)
    witness("folder-drop","Select one OS folder in Connect Game, reject malformed drops and recover or replace the live connection after explicit submission",
            ["src/studio/preload/bridge.cjs","src/studio/main/index.cjs","src/studio/renderer/connect-dialog.tsx"],
            engine_test,engine_proof,drop_ok and workspace_ok)
    witness("property-inspector","Search Properties, collapsible categories, selection identity, responsive axis fields and saved edits",
            ["src/studio/renderer/element-properties.tsx","src/studio/renderer/styles/studio.css"],
            engine_test,engine_proof,inspector_ok)
    witness("history-dock","Collapsible History presents the timestamped transaction, Undo/Redo cursor and restored record",
            ["src/services/authoring.py","src/studio/renderer/history.tsx","src/studio/renderer/studio.tsx"],
            engine_test,engine_proof,history_ok)
    witness("drag-transaction","Cancelled and committed Options drags, one journal transaction, live pointer Action and warm runtime base reuse",
            ["src/studio/renderer/design-canvas.tsx","src/services/authoring.py","tools/asset_base.py"],engine_test,engine_proof,drag_ok)
    witness("disconnect","Disconnect closes the suspended guest and HTTP host, clears documents and restores the saved geometry after reconnect",
            ["src/studio/main/index.cjs","src/studio/renderer/documents.tsx","src/studio/renderer/design-canvas.tsx"],engine_test,engine_proof,disconnect_ok)
    player_after=player_state()
    same = same and inventory(ROOT / "game-data")["sha256"] == baseline["sha256"]
    candidate=verification_identity()
    suite_passed = (suite_mode == "Executed" and exit_code == 0 and all([same, player_before == player_after, engine_ok,
        editing_ok, row_ok, camera_ok, design_ok, drag_ok, warm_ok, inspector_ok, history_ok, modal_ok,
        disconnect_ok, commit_guard_ok, english_ok, live_theme_ok, workspace_ok, search_ok, drop_ok,
        draft_ok, close_ok, sizes_ok, nudge_ok, number_ok, bound_navigation_ok])
        and candidate == editor_candidate and source_identity(built) == source)
    protected = dict(playerBefore=player_before,playerAfter=player_after,retailUnchanged=same)
    protected_path=retained_root / "player-integrity.json"
    save(protected_path,protected)
    witness("protected-inputs","Retail installation and ordinary Windows player folder retain their fingerprints across the suite",
            ["tools/protected_inputs.py","tools/installation.py"], engine_test,
            [dict(path=protected_path.relative_to(ROOT).as_posix(),sha256=digest(protected_path))],
            engine_ok and same and player_before==player_after)
    rows["A/case/CLEAN-01"].update(
        implementation=["tools/asset_base.py","src/studio/main/index.cjs","src/studio/renderer/design-canvas.tsx"],
        tests=[engine_test, "python tests/e2e/warm_inputs.py"], evidence=[*engine_proof,
            dict(path=protected_path.relative_to(ROOT).as_posix(),sha256=digest(protected_path))],
        result="Passed" if warm_ok and same and player_before==player_after else "Failed",
        next="Repeat when engine, resource preparation, drag or session lifecycle inputs change.")
    rows["A/case/TAB-03"].update(implementation=["src/studio/renderer/documents.tsx","src/studio/renderer/studio.tsx",
        "src/studio/renderer/element-properties.tsx"],tests=[engine_test,"tests/e2e/document-close.mjs"],evidence=engine_proof,
        result="Passed" if close_ok and same and player_before==player_after else "Failed",
        next="Recheck pointer and keyboard close, pending edits, empty workspace, reconnect and explicit Play when documents change.")
    rows["A/case/CONN-08"].update(implementation=["src/studio/main/index.cjs","src/studio/runtime-host/guest/boot.ts",
        "src/studio/renderer/connect-dialog.tsx","src/studio/renderer/studio.tsx"],tests=[engine_test],evidence=engine_proof,
        result="Passed" if modal_ok and same and player_before==player_after else "Failed",
        next="Recheck actual modal focus, cancellation and accepted transitions after host or connection changes.")
    rows["A/case/CONN-03"].update(implementation=[*dialog_sources,"src/studio/main/index.cjs","src/services/connect.py"],
        tests=["node "+layout_case,engine_test],evidence=[*layout_proof,*engine_proof],
        result="Passed" if dialogs_ok and commit_guard_ok and same and player_before==player_after else "Failed",
        next="Repeat the three clean launches, cancellation and commit checks on connection or dialog changes.")
    rows["A/case/CAPTION-09"].update(implementation=["src/studio/renderer/studio.tsx","src/studio/main/index.cjs"],
        tests=[engine_test],evidence=engine_proof,result="Passed" if live_theme_ok and same and player_before==player_after else "Failed",
        next="Recheck all theme choices and input ownership in an active embedded session.")
    passed = {obligation_id("A", None, "embeddedGame", key): row for key, row in rows.items()
              if row.get("result") == "Passed" and row.get("evidence")
              and (key in SHARED_CASES or key.removeprefix("A/increment/") in SHARED_INCREMENTS)}
    proof = {entry["path"]: entry for row in passed.values() for entry in row["evidence"]}
    observations = retained_root / "shared-observations.json"
    save(observations, dict(scope="product", gate="A", attempt=attempt, candidate=candidate,
                            embeddedSuite=suite_mode, embeddedPassed=suite_passed, source=source,
                            sourceError=source_error, protected=protected, requirements=rows))
    proof[observations.relative_to(ROOT).as_posix()] = file_proof(ROOT, observations)
    return dict(observations=sorted(passed), evidence=list(proof.values()), suitePassed=suite_passed,
                status="Passed" if suite_passed else "Failed" if suite_mode == "Executed" else "Blocked",
                candidate=candidate, attempt=attempt, protected=protected,
                release=delivery.contracts["A", None]["inputs"]["release"])


def validate_shared(result, delivery):
    manifest = json.loads((STATE / "installation.json").read_bytes())
    protected = result["protected"]
    return (result["suitePassed"] is True and result["candidate"] == delivery.snapshot["candidate"]
            and result["release"] == delivery.contracts["A", None]["inputs"]["release"]
            and protected["retailUnchanged"] is True and protected["playerBefore"] == protected["playerAfter"] == player_state()
            and inventory(ROOT / "game-data")["sha256"] == manifest["sha256"])


class HostChecks:
    """Dispatch only registered journeys on their ordinary application hosts."""

    def mandatory(self, gate, screen):
        if gate == "play":
            from engine_evidence import screen_obligations
            return screen_obligations(screen)
        if gate == "A":
            from delivery_scope import obligation_id
            return {obligation_id("A", None, "embeddedGame", "A/increment/" + name):
                    dict(requirement="A/increment/" + name, host="embeddedGame") for name in SHARED_INCREMENTS}
        return {}

    def registrations(self, gate, screen):
        if gate == "play":
            from engine_evidence import screen_registrations
            return screen_registrations(screen)
        if gate == "A":
            return shared_registrations()
        from browser_evidence import BROWSER_RUNNER
        return BROWSER_RUNNER.registrations(screen) if BROWSER_RUNNER is not None else {}

    def package(self, root, product_a):
        from browser_evidence import BROWSER_RUNNER, package_for_attempt
        return package_for_attempt(root, product_a) if BROWSER_RUNNER is not None else None

    def readiness(self, gate, screen, delivery):
        if gate in {"A", "play"}:
            return None if self.registrations(gate, screen) else f"No embedded journey is registered for {screen}."
        from browser_evidence import BROWSER_RUNNER
        if BROWSER_RUNNER is None:
            return "The Web ZIP exporter and independent browser runner are pending implementation."
        if not self.registrations(gate, screen):
            return "Register the applicable independent browser journeys."
        if not delivery.current_package:
            return "Generate and independently extract a compatible Web ZIP for the current Gate A release."
        return None

    def run(self, gate, screen, attempt, delivery):
        if delivery.execution_blockers(gate, screen):
            raise ValueError("The selected host prerequisites are incomplete")
        running = delivery.decisions.read(gate, screen)
        if (running.get("attempt") != attempt or running.get("status") != "In Progress"
                or running.get("contract") != delivery.contracts[gate, screen]["identity"]):
            raise ValueError("No current verifier attempt authorizes this host operation")
        if gate == "play":
            from engine_evidence import run_embedded_play
            return run_embedded_play(screen, attempt, delivery.editors[screen])
        if gate == "A":
            from service_checks import service_results
            return verify_ready(attempt, delivery, service_results)
        from browser_evidence import BROWSER_RUNNER
        product_a = delivery.get("A")
        package = delivery.current_package
        if BROWSER_RUNNER is None or package is None:
            raise ValueError("Current browser runner and compatible Web ZIP are required")
        expected = delivery.contracts["B", screen]["inputs"].get("package")
        if expected is not None and expected != package:
            raise ValueError("Shared browser checks must use the ZIP accepted for every screen")
        return BROWSER_RUNNER.run(screen, attempt, product_a, package)

    def validate(self, gate, screen, result, delivery):
        if gate == "play":
            from engine_evidence import validate_embedded_play
            return validate_embedded_play(screen, result, delivery.editors[screen])
        if gate == "A":
            return validate_shared(result, delivery)
        from browser_evidence import BROWSER_RUNNER, validate_browser
        expected = delivery.contracts["B", screen]["inputs"].get("package")
        return (BROWSER_RUNNER is not None and (expected is None or expected == result["package"])
                and delivery.current_package == result["package"]
                and validate_browser(delivery.root, screen, result, delivery.get("A"), BROWSER_RUNNER))
