"""Inventory inputs below the editor controls, including the pinned browser-to-SDL bridge."""
from collections import Counter
import hashlib
import json
import re

from storage import ROOT, save


PATCH = "tools/patches/studio-diagnostics.patch"
ENGINE = "engine/revc/src/"
VENDOR = "vendors/wasm-com-br/packages/runtime/src/"
SDL = "src/video/emscripten/SDL_emscriptenevents.c"

# Domains belong to the named consumer. A source location is not a behavioral receipt.
ABI = {
    "StudioInitializeRevision": "Nondecreasing nonnegative signed revision, finite stock positions within ±16384 and exactly 14 floats. Three rows use font scales 0.01–16. A 0–3 mask marks responsive logo axes with finite positions within ±1e9 and extents within 0–16384. Reject before applying.",
    "StudioSuspendFrame": "Integer mapped to boolean; ignore unchanged state or a session without frames. Suspend timers/audio, clear pads and flush keyboard through wheel events.",
    "StudioMenuRequest": "Diagnostic sequence, expected screen and command. Only a settled active Main Menu → Options or Options → Back with a newer sequence may queue.",
    "StudioInspectMenuCaption": "Diagnostic slot -1 or a valid menu slot; require active screen, a real action and key. Copies a bounded caption and source identity for inspection.",
    "studioArrangeContainer": "Pointer-backed float structures with four child size bounds. Finite nonnegative extents and minimums, maximum −1 or at least the minimum, whole columns ≥1, supported flow/alignment/spacing/track, signed stack gap and margins, wrap flag 0 or 1, nonnegative wrap gap and definite fill axes. Invalid input returns 0.",
    "studioDesignFace": "Font byte buffer with positive length and nonnegative collection index. Return a handle only when both font readers accept the exact face.",
    "studioDesignCoverage": "Registered face handle and array of up to 4096 unsigned Unicode values. Replace each with its coverage result.",
    "studioText": "Explicit UTF-8 byte length, font handle, raster dimensions, position, design size, scale, fixed-spacing flag and tracking. Select supported glyphs from the registered face.",
    "studioFrame": "Integer raster dimensions passed from the Design presenter. Compute source frame geometry.",
    "studioKeyboardGeometry": "Validated table fields, the active Standard or Classic method and measured Back caption width determine the panel, both cell columns, selected rectangles and Back hit area for the stopped presenter.",
    "studioBackdrop": "Source screen index, unsigned seed, span, style and byte-scale fade. Produce interpolated frame corners; callers supply the domain.",
    "studioLogo": "Integer raster dimensions and signed design X/Y. Resolve the scaled logo rectangle.",
    "studioHighlight": "Current and previous focus rectangles, unsigned sample seed, jitter spans, interpolation style, byte blend, authored target height or stock sentinel, and optional previous four-corner pose. Compute the source bounds and interpolated visual corners.",
    "studioAtlas": "Unsigned atlas identity. Return the matching retained atlas or null.",
    "ViceSetResolution": "Integer width/height. Engine ignores sizes below 320×240 and repeated sizes; Studio publishes a catalogue preview pair.",
    "ViceSyncSaves": "Schedule a debounced MEMFS → IndexedDB flush. This is the guest userfiles mount.",
    "ViceStartGame": "Upstream diagnostic operation leaves the frontend. It is outside the ordinary Studio Play Game acceptance journey.",
}

# Each named definition is a distinct parsing, storage, selection or transport boundary.
PYTHON_SITES = {
    "tools/gxt.py": {
        "is_dictionary_name":"A nonempty stem and case-insensitive .gxt extension identify a candidate; decoding validates contents.",
        "_chunk":"Check expected four-byte tag, header and bounded extent.",
        "_ascii_name":"Read nonempty printable ASCII up to the first NUL; preserve the identifier.",
        "_strings":"Read PC TKEY/TDAT records, even byte offsets and terminated UTF-16 strings; reject duplicate keys.",
        "main_strings":"Validate the classic PC dictionary table/chunk layout and decode MAIN; report occupied references.",
        "authored_main":"Encode a Studio-owned MAIN table from text keys and their values.",
        "discover":"Enumerate local TEXT dictionaries, identify by filename and digest and keep per-file diagnostics.",
    },
    "tools/installation.py": {
        "archive":"Read fixed-size DIR records; nonempty names, nonzero count and sector ranges must fit IMG.",
        "direct_dictionary":"Test the candidate path for a dictionary directly inside TEXT.",
        "resource_fingerprint":"Derive the connected resource identity from installation records.",
        "verified_english":"Read installed English dictionary identity and validate its text.",
        "validate_raster_levels":"Check dimensions, palette, mip counts and each D3D8 payload length.",
        "textures":"Parse bounded RenderWare chunks and inspect native texture declarations.",
        "inventory":"Read the selected installation tree; collect compatible source identities, archive/dictionary and raster metadata.",
    },
    "src/services/imported_images.py": {
        "decode":"Decode contiguous PNG chunks with CRC checks. Input ≤16 MiB, RGB/RGBA 8-bit, noninterlaced, dimensions ≤4096 per side and ≤4194304 pixels.",
        "validate_asset":"Validate stored asset metadata, hash references, dimensions, byte length and flags.",
        "publish":"Publish content-addressed bytes into the installation's private journal resources.",
        "stage":"Inspect the selected file type, size and bytes and derive the image and source digests.",
        "publish_image":"Publish both PNG and normalized RGBA payloads for the accepted asset.",
    },
    "src/services/image_resources.py": {
        "validate_reference":"Check owner and resource field against the compiled stock image/mask roles and authored identifiers.",
        "resolve_image":"Resolve effective image from authored and source values.",
        "validate_dictionary":"Compare expected public frontend texture declarations against connected data.",
        "verify_dictionary":"Recheck the actual connected dictionary digest before assigning its assets.",
    },
    "src/services/connect.py": {
        "directory_identity":"Require a real accessible directory and inspect the directory identity.",
        "validate":"Validate the selected PC installation, English dictionary, frontend resources, compiled screens and HUD.",
        "initialize":"Check the installation identity again; open, verify or initialize its isolated authored store under the transaction lock.",
        "refresh_dictionaries":"Recheck the directory, rediscover dictionaries and publish derived authored resources under the journal lock.",
    },
    "tools/asset_base.py": {
        "runtime_resource":"Select the seven runtime resource roots and exclude executable/config extensions.",
        "ensure_directory":"Require the intended directory and reject linked or unexpected cache paths.",
        "prepare":"Materialize verified source bytes under the manifest digest; validate relative paths, available storage, aliases and hashes.",
    },
    "tools/upgrade_saved_project.py": {
        "snapshots":"Read versioned stored snapshots for migration.",
        "upgrade_records":"Verify proposed changes; require explicit apply for the journal upgrade and preserve protected recovery copies.",
    },
    "src/studio/main/windows-picker.py": {
        "guard_activation":"Use a thread-local CBT hook and current-desktop membership to keep the native dialog with its owner.",
        "allow_activation":"On HCBT_ACTIVATE (code 5), suppress activation when the Studio owner is off-desktop.",
        "pick":"Require the parent process HWND. Read internally supplied title, directory/file mode and filters; require an existing filesystem path. Cancel returns null.",
    },
}

BINARY = {
    "src/studio/main/splash-assets.cjs": {
        "chunks":"Bound each RenderWare header and payload.",
        "splashRaster":"Require the named palette-based PC texture, valid dimensions and complete raster payload.",
        "verifiedBytes":"Require an eligible splash TXD path, bounded size, canonical regular file and exact digest.",
        "listSplashAssets":"Index installed loading, island and outro dictionaries, reporting unusable entries individually.",
        "readSplashPixels":"Resolve a verified selected raster into four-byte-per-pixel RGBA.",
    },
    "src/studio/main/font-library.cjs": {
        "names":"Bound OpenType name records, UTF-16 string lengths and accepted platform/encoding pairs.",
        "inspectFont":"Parse a bounded sfnt or collection, valid table extents, metrics and glyph tables.",
        "permitsPreview":"Apply OS/2 embedding flags for local preview.",
        "readFont":"Require a regular font file ≤32 MiB.",
        "discoverStudioFaces":"Walk bundled font directories, skip symlinks and retain usable digest/index identities.",
        "requireStudioFace":"Reject an assignment outside the connected face collection.",
    },
}


def indirect_inputs(root=ROOT):
    rows, files, unavailable, missing = [], {}, [], []
    contents = {}

    def read(name):
        if name not in contents:
            try:
                data = (root/name).read_bytes()
            except FileNotFoundError:
                unavailable.append(name)
                contents[name] = ""
            else:
                contents[name] = data.decode("utf-8-sig")
                files[name] = hashlib.sha256(data).hexdigest()
        return contents[name]

    def add(name, line, site, kind, domain, phase, witness=None):
        rows.append(dict(file=name, line=line, site=site, kind=kind, contract=domain,
                         milestone=phase, evidence=witness, verification="Source inspected; candidate journey pending"))

    def definitions(name, rules, template, kind, phase, witness=None):
        body = read(name)
        if not body:
            return
        for symbol, contract in rules.items():
            match = re.search(template.format(re.escape(symbol)), body, re.MULTILINE)
            if match:
                add(name, body.count("\n",0,match.start())+1, symbol, kind, contract, phase,witness)
            else:
                missing.append({"file":name, "site":symbol})

    for name, rules in PYTHON_SITES.items():
        phase = "Gate A embedded" if name.endswith("asset_base.py") else "Stopped Studio / service"
        definitions(name,rules,r"^[ \t]*def {}\(", "native/service consumer",phase)
    for name, rules in BINARY.items():
        definitions(name,rules,r"^(?:async )?function\*? {}\(","binary resource input","Stopped Studio / service")

    def occurrences(name, pattern):
        text = read(name)
        for match in re.finditer(pattern,text,re.MULTILINE):
            yield text.count("\n",0,match.start())+1,match

    exports = {}
    cpp = r'^\+extern "C" (?:EMSCRIPTEN_KEEPALIVE )?[^\n(]*?\b(?P<name>[Ss]tudio\w+)\((?P<args>[^;{}]*)\)\s*\n?\+?\s*\{'
    for line, match in occurrences(PATCH,cpp):
        name=match["name"]
        params=match["args"].replace("\n+"," ").strip()
        info=ABI.get(name)
        if not info and params:
            missing.append({"file":PATCH,"site":name,"reason":"Review newly exported input signature."})
        contract=info or "No arguments. Read the current diagnostic value or presenter buffer."
        add(PATCH,line,name,"C ABI",contract,"Stopped Design" if name.startswith("studio") else "Gate A embedded")
        exports[name]=line
    design_exports=re.search(r'-sEXPORTED_FUNCTIONS=([^"]+)',read(PATCH))
    if design_exports:
        for name in design_exports[1].split(","):
            if name.startswith("_studio") and name[1:] not in exports:
                missing.append({"file":PATCH,"site":name,"reason":"Linker export lacks a matched definition."})

    sdl=ENGINE+"skel/sdl2/sdl2.cpp"
    for name in (sdl,ENGINE+"core/main.cpp"):
        for line,match in occurrences(name,r'^extern "C" EMSCRIPTEN_KEEPALIVE (?:\w+\s+)+(?P<name>Vice\w+)\((?P<args>[^)]*)\)'):
            symbol=match["name"]
            contract=ABI.get(symbol)
            if not contract:
                contract=("Read the upstream diagnostic value." if match["args"] in ("void","") else
                          "Inspect upstream ABI arguments: "+match["args"])
            add(name,line,symbol,"upstream guest ABI",contract,"Gate A embedded")
    for line,match in occurrences(sdl,r'^[ \t]*case (SDL_\w+):'):
        symbol=match[1]
        add(sdl,line,symbol,"SDL switch case","Consume the SDL event or window subevent in the active backend. The event tag selects the typed union member.","Gate A embedded")
    for name in (sdl,ENGINE+"core/Pad.cpp"):
        for line,match in occurrences(name,r'\b(SDL_(?:GetMouseState|GetRelativeMouseState|GameControllerGetButton|GameControllerGetAxis))\(([^)]*)\)'):
            add(name,line,match[1],"polled input",{
                "SDL_GetMouseState":"Read current button bit mask and absolute pointer position.",
                "SDL_GetRelativeMouseState":"Use signed motion deltas in pointer-lock mode.",
                "SDL_GameControllerGetButton":"Read the selected button on the open gamepad.",
                "SDL_GameControllerGetAxis":"Read the selected signed controller axis and convert it to the gamepad scale.",
            }[match[1]],"Gate A embedded")

    port_spec="vendors/emsdk/upstream/emscripten/tools/ports/sdl2.py"
    version=re.search(r"""^VERSION\s*=\s*['"]([.\d]+)['"]""",read(port_spec),re.MULTILINE)
    port=None
    if version:
        for cache in ("out/ports/sdl2","vendors/emsdk/upstream/emscripten/cache/ports/sdl2"):
            source=root/cache/("SDL-release-"+version[1])
            if (source/SDL).is_file():
                port=source
                break
    if port:
        for path in (port/SDL,port/"src/joystick/emscripten/SDL_sysjoystick.c"):
            name=path.relative_to(root).as_posix()
            for line,match in occurrences(name,r'emscripten_set_(\w+)_callback\(([^;]+?)\);'):
                event,args=match.groups()
                handler=args.split(",")[-1].strip()
                if handler=="NULL":
                    continue
                add(name,line,event,"browser event",f"SDL installs {handler} for {event}; the Emscripten event payload is translated into SDL input or window state.","Gate A embedded")
    else:
        unavailable.append("SDL2 Emscripten port sources (out/ports or SDK cache)")

    markers = {
        "src/studio/main/development-desktop.ps1": {
            "param(":"Read a mandatory signed 64-bit window handle.",
            "$mutex.WaitOne(":"Serialize simultaneous development launches with the named mutex and a 45-second wait.",
            "Invoke-WebRequest":"Fetch the pinned desktop helper only if absent, then verify its SHA-256.",
            "$matching =":"Find the single named desktop; reject duplicates, create it if absent.",
            "IsWindowPinned(":"Reject handles pinned to all desktops before moving the owned window.",
            "$target.MoveWindow(":"Move only the Studio window to the selected virtual desktop and verify membership.",
        },
        "src/studio/runtime-host/guest/boot.ts": {
            "new MutationObserver(":"Read canvas raster width/height and update the displayed aspect ratio.",
            'Object.defineProperty(globalThis,"studioPause"':"Suspend a running guest once, release pointer lock and blur the game canvas.",
            "const entries = runtimeEntries(":"Validate published paths, sizes and file identities before the FS mount.",
            "streamer.mount(module":"Mount a large asset via the worker at the published size.",
            "module.FS.writeFile(":"Require a successful full response of exactly the declared byte length before mounting a small asset.",
            "return gameRevision(":"Validate three typed rows, signed revision, positions, scales and a supported preview pair before crossing the engine ABI.",
            "async function boot(":"Require an isolated browser context before loading the pinned engine module.",
            "onRuntimeInitialized(this":"Apply the published revision and expose only the available guest lifecycle controls.",
            'Object.defineProperty(globalThis,"studioResume"':"Resume an existing pause barrier and return focus to the canvas.",
            'Object.defineProperty(globalThis,"studioApplyRevision"':"Read and validate a fresh revision, submit it to the engine, update size when changed and resume.",
            "function failed(reason":"Keep the failed readiness promise and surface the loader/engine error through the status element.",
        },
        "src/studio/runtime-host/server.cjs": {
            "http.createServer(":"Check method, exact host/origin, fetch site and per-session path before dispatch.",
            'key === "revision"':"Serialize the current logo, responsive logo axes, three row positions and font scales, revision identity and preview frame.",
            'key === "ViceAssets"':"Expose the approved runtime listing with a 4 MiB threshold for streaming.",
            "function extent(":"Validate single byte ranges for GET/HEAD; send 416 for malformed or unsatisfiable ranges.",
        },
        PATCH: {
            "static void StudioCaptureMenuCatalogue(":"Capture the compiled menu/entry tables, stopping at the source terminator; compiler registration is separate from live draw evidence.",
            "void StudioDrawMenuText(const wchar* caption, float":"Draw the Play caption from the supplied source text, position and scale.",
            "void StudioObserveMenuRaster()":"Observe a frame submission before giving a diagnostics-only revision credit for a raster.",
        },
        VENDOR+"streaming.ts": {
            "onmessage = async":"Worker receives file/range start/end and a shared buffer; read file slices or request HTTP ranges, then signal success/error.",
            "this.worker.postMessage(":"Send the worker a range request and shared-memory synchronization state.",
            'addEventListener("message"':"Accept the private worker's startup signal before mounting archive nodes.",
            "protected fetchChunkSync(":"Read a positive window of 256 KiB chunks; the shared-memory timeout/error returns an empty read.",
            "private takeChunk(":"Resolve a requested archive chunk from cache or bounded readahead.",
            "mount(module:":"Mount a validated game asset as a read-only filesystem node.",
            "llseek:":"Convert whence and offset to a position within the mounted stream.",
            "read: (":"Copy the requested archive bytes into the engine destination, respecting file length.",
        },
        VENDOR+"saves.ts": {
            "export async function mountPersistent(":"Mount the guest userfiles directory in IDBFS.",
            "FS.syncfs(true":"Load stored browser files into the guest and handle failure or timeout.",
            'addEventListener("unhandledrejection"':"Convert browser database rejection during startup to a diagnostic.",
        },
        sdl: {
            "var tags =":"Map browser locale to a supported game language, checking optional dictionaries.",
            "const int previewWidth =":"Read Studio-published raster dimensions to select a source video mode.",
            'localStorage.getItem("vice.mode")':"Consider a saved mode index in upstream fallback when no Studio preview size matches.",
            'localStorage.getItem("vice.aspect")':"Use stored 4:3 aspect in source fallback only if an explicit Studio size or saved mode did not resolve.",
            "FS.syncfs(false":"Flush guest userfiles to its IndexedDB mount after the debounce.",
        },
    }
    for name, rules in markers.items():
        phase="Stopped Windows shell" if name.endswith(".ps1") else "Gate A embedded"
        definitions(name,rules,r"^[^\n]*?{}","native/runtime input",phase)

    for name in ("src/services/authoring.py","src/services/connect.py","src/services/imported_images.py",
                 "src/studio/main/windows-picker.py","tools/asset_base.py","tools/upgrade_saved_project.py"):
        definitions(name,{"__main__":"Executable product or upgrade entry point. Decode the path arguments and operation-specific input documented by the corresponding consumer."},
                    r'^if __name__\s*==\s*"{}"', "process entry point","Native service or maintenance")
    for row in rows:
        if row["file"] in ("src/studio/runtime-host/server.cjs","src/studio/runtime-host/guest/boot.ts") and row["site"] in (
                "return gameRevision(", 'key === "revision"', 'key === "ViceAssets"', "function extent("):
            row.update(verification="Contract/HTTP fixture; embedded uptake pending.",
                       evidence="tests/integration/resource-host.test.cjs")
    return {"files":files, "rows":rows,"counts":dict(sorted(Counter(row["kind"] for row in rows).items())),
            "unavailable":unavailable,"unmatched":missing,
            "limits":["The compiled SDK may contain additional general-purpose input APIs. Only the game's SDL backend, active guest imports, patch exports and reviewed helpers appear here.",
                      "The legacy archive import, arbitrary-folder web picker and vendor demo shell are not imported by Studio's guest entry point.",
                      "An ABI declaration or registered event does not establish physical input, runtime state or exported behavior. Use the phase-appropriate host."],
            "wireEvidence":"out/input-validation/host-compatibility.json",
            "secondPass":["Compared CMake's explicit Design exports with patch definitions. A newly exported input without a known shape is listed in unmatched.",
                          "Compared the port's DOM registrations with C++ SDL event consumers and the separately polled mouse/controller state. Registrations for touch and fullscreen alone do not establish a Studio feature.",
                          "Inspected the archive worker message, FS operations, IDBFS restoration and debounced write, browser locale and fallback video settings, private native picker callback and named-desktop helper separately from JSX/IPC.",
                          "The runtime HTTP projection publishes explicit Main Menu row overrides or static originals; it currently does not resolve authored automatic screen layout or publish all edited properties."],
            "applicableChecks":["host-resources","workspace-inputs","authoring-journal","gxt","texture-validation","splash-asset-index","container-presentation"]}


if __name__ == "__main__":
    report=indirect_inputs()
    save(ROOT/"out/input-validation/indirect-inputs.json",report)
    print(json.dumps({key:report[key] for key in ("counts","unavailable","unmatched")},indent=2))
