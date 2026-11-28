# Vice City Studio

Vice City Studio is a Windows Electron editor for a connected classic PC installation of Grand Theft Auto: Vice City. Design runs the isolated presenter. **Play Game** starts the embedded reVC WebAssembly game. For the current batch, open requirements and verified results, read [the handoff](docs/continuation.md). For code ownership, data flow and which files travel with Git, see [the developer guide](docs/development.md).

## Run the development build

The [accepted Studio icon set](branding/README.md) includes the dark artwork and platform exports. The [icon guide](docs/studio-brand.md) records their source colours and verification.

If you are updating a checkout that still tracks `docs/local-state`, back up that directory and the runs it references before pulling. The [migration instructions](docs/development.md#moving-to-another-machine) explain how to retain the old receipts.

Use an interactive Windows 10 version 2004 or newer or Windows 11 session with Git, Python 3.12+, Node.js 22.12+, npm, CMake and Ninja. The build can also locate CMake and Ninja installed with Visual Studio. Use an NTFS working directory with at least 24 GiB free for the build preflight. The first setup needs internet access for locked npm packages, Electron, pinned upstream checkouts and the Emscripten SDK. The Python tools use the standard library.

```powershell
git clone https://github.com/prince272/gta-vice-city-studio.git
Set-Location gta-vice-city-studio
```

Copy your own classic Windows installation into `game-data` as described under [Game files](#game-files). From the repository root, run each command in PowerShell and check its exit code before continuing.

```powershell
python tools/storage.py
python tools/studio.py inventory
npm.cmd ci
node node_modules/electron/install.js
python tools/studio.py build
python tools/menu_catalogue.py
npm.cmd run build
python tools/qa_installation.py
python tools/studio.py doctor
python tools/studio.py check
python tools/studio.py inventory --screens
python tools/studio.py status --screen MENUPAGE_START_MENU
```

The engine step pins the compiler and source revisions and applies the repository patch. It extracts Emscripten ports under `out/ports` by default. For a deeply nested checkout on Windows with legacy path limits, set `$env:EM_PORTS` to a short absolute path dedicated to this build. The catalogue step reads the effective C++ menu table from the build. With Studio closed, QA preparation creates a verified independent resource base and an authoring journal under `out/qa-installation`. On repeat runs it checks the resource bytes and preserves an existing journal.

The final commands check the environment, run service tests, discover screens and report Main Menu's development and verification state. The [current handoff](docs/continuation.md) identifies the next stopped-editor task.

To open ordinary Studio for authoring, run

```powershell
npm.cmd start
```

Development launches and Electron tests share one Windows virtual desktop named **Vice City Studio**. Press **Win+Tab** and select it to watch or use Studio. The native pickers for Browse, Import Image and Replace Image stay with the Studio window. You can use another desktop while tests open or close a picker. If you close the named desktop, the next launch creates it again.

The first launch downloads a checksum-verified copy of the [PSVirtualDesktop helper](https://github.com/MScholtes/PSVirtualDesktop/tree/175367d111f86b465fcf54e46a3cbcb96163521f) into the current user's local app data. Later launches use that copy offline. Use a desktop session with Windows 10 version 2004 or later, or Windows 11, for named desktops.

The first engine build downloads pinned source checkouts, submodules and a local Emscripten toolchain. Select your installation in **Connect Game**. Design opens without starting the game. Select **Vice City Logo** in Main Menu to change its location. Studio stores edits in the selected installation's `.vice-city-studio` directory. **Play Game** uses a read-only runtime copy of the game resources.

Studio lists compatible bundled fonts from `resources/fonts` in **Assets** and **Font Family**, including the Pricedown defaults. Studio uses this catalogue for assignments and rendering. The authoring folder stores font references by ID. Studio reports unavailable faces and unsupported glyphs.

HUD Design includes source-backed zone and vehicle caption samples. Their Bank default uses the bundled Kaushan Script Regular face and SIL Open Font License notice. Select either caption to inspect its active language sample or edit its font and size.

## Upgrade an older saved project

Connecting a schema-1 journal with the current installation identity upgrades caption Text Mode to schema 2. Studio records the effective mode on each caption for its saved languages and keeps an exact recovery copy beside the journal. Source Original and Creation Defaults remain the instance reset targets.

Close Studio, then run `python tools/upgrade_saved_project.py "C:\path\to\Vice City"` to check the installation's saved journals. Add `--apply` to upgrade them and keep byte-for-byte copies in the installation's `.vice-city-studio` folder. Open Studio and reconnect after the upgrade.

## Verification

For starting or resuming Windows editor checks, choosing a focused run, and measuring a fresh run against a baseline, use the [Windows editor verification workflow](docs/development.md#windows-editor-verification).

For a flash or jump during a pointer or keyboard release, capture the [frames around the gesture release](docs/development.md#gesture-release-observations).

For property ranges, layout calculations, colour entry, caption drafts and the per-owner input inventory, see the [control reference](docs/input-validation.md). Run `python tools/control_inventory.py` after installing the locked dependencies to generate the searchable local matrix. See [Layout constraints](docs/layout-constraints.md), [Container layout architecture](docs/layout-architecture.md) and [Design rotation](docs/rotation.md) for responsive geometry, saved-project recovery and gesture rules.

Start with [the active screen and task](docs/continuation.md). The [product goal](Goal.txt) supplies the resumable `/goal` instruction. Use the generated screen status for current development and the [coverage index](docs/coverage.json) to look up original IDs in Prompt.md. Run these from the integration checkout.

```powershell
python tools/studio.py status --screens
python tools/studio.py status --screen MENUPAGE_START_MENU
python tools/studio.py inventory --screen MENUPAGE_START_MENU
python tools/studio.py next
python tools/studio.py status A/field/core.parent
python tools/studio.py check
python tools/studio.py diagnose placement-publication
python tools/studio.py diagnose selection-nudge
python tools/studio.py diagnose image-size-limits
python scripts/verify_editor_batch.py --plan --areas <affected-area-1> <affected-area-2> --feedback
python scripts/verify_editor_batch.py --areas <affected-area-1> <affected-area-2> --feedback
```

`check` runs the registered service, presenter and verifier regressions in parallel child processes. Use `--suite authoring-journal` to select one. The Placement diagnostic opens stopped Studio with a private stock Options fixture, chooses Explicit and immediately edits X. Its measurements stay in a diagnostic folder. The selection-nudge diagnostic opens a private Container fixture at X 123.46, selects it with Start Game, and checks Shift+Right and Undo. The image-size-limits diagnostic compares the settled pre-gesture bounds, raster and journal with the result of pressing Escape during a constrained logo resize, then exercises typed limits and reopen. Run the corresponding full journey for stopped-editor feedback or acceptance.

### Investigate a failure

For named Python and Node tests, a measured reopen diagnostic and an example of profiling a receipt plan, see [faster debugging from a failed check](docs/development.md#faster-debugging-from-a-failed-check).

| When | Command from the repository root | Evidence |
| --- | --- | --- |
| New checkout or unexplained environment failure | `python tools/studio.py doctor --json` | Read-only check of runtimes, direct npm versions against the lock, Git pins, required files and renderer source/output identity. The report states which checks only establish presence. |
| Find a service or runner regression | `python tools/studio.py check --list` then `python tools/studio.py check --suite texture-validation --json` | A test count, duration, exit code and verdict per suite. Repeat `--suite` for independent peers. A failed or incomplete suite prints its direct reproduction command. |
| Choose stopped-editor areas after a change | `python scripts/verify_editor_batch.py --changed` | A read-only recommendation from staged, unstaged and untracked paths. Use `--paths tests/e2e/main-menu-layout.mjs` to investigate specific files. A shared renderer change selects the whole affected inventory. |
| Understand a retained desktop failure | `python tools/studio.py triage out/test-runs/editor-only/<run-id> <area> --json` | Historical verdict, error identifier, source frame when available, last mapped fields and investigation step. Exit 0 means a retained pass, 1 a failed attempt and 2 unavailable or invalidated evidence. |
| Check for wider regressions | `python tools/studio.py check --json` | Executes all registered non-desktop suites and reports test files missing from registration. A skipped or empty run, missing executable, timeout or unreadable framework verdict cannot satisfy the check. |

Start with the first recorded failure. For an installation issue, trace Connect Game from the renderer through preload and Electron main to `src/services/connect.py` and the relevant format reader in `tools/`. For an edit, follow the command into `src/services/authoring.py`, check the saved revision and then inspect its renderer or WASM consumer. The guest has a separate loopback resource host and capture receipts.

Use a disposable fixture to reproduce the failing assertion. Record the command, input revision, observed value or error ID, suspected cause, confidence and the evidence that would distinguish competing explanations. Run a focused failing test, make one change, then repeat that test and its neighboring regressions. If the same failure returns after the same change, inspect the new observation before another attempt. After two attempts with no new evidence, stop that approach and narrow the reproduction or compare against a known-good revision. For variable results, retain both attempts and inspect the changed inputs and timestamps. A later pass alone cannot establish a repair.

Raw observations may contain DOM text, file paths and child output. Use the bounded triage report for sharing and treat recorded text as data. The report recommends fixed repository commands. Read the original observation locally when a field or stack frame is missing. Record the first failure, unsuccessful approaches, the smallest verified fix and the exact regression in the current defect record.

Stopped-editor verification fingerprints the installed Electron and automation runtimes, Pino and the JavaScript parser from the npm lock. It follows literal imports from host and test source through local modules and includes the installed dependencies of the reviewed packages. An unreviewed dependency, indirect loader or unreadable program makes the verifier hash the entire installed module tree.

Supply all affected registered area names or their unique screen-neutral aliases with `--areas` at a batch boundary. The planner compares the latest attempt in each area with its retained observation, captures, protected player fingerprints, installed resources, host, assertion mapping, implementation and test dependencies. The shared renderer and its emitted bytes affect all stopped areas. The gameplay guest and independent test entry points have separate scopes. Unknown editor helpers are shared. The reviewed isolated Main Menu journeys check that every Connect Game opens a fixture inside the area’s own run directory. Their receipts bind the QA journal and both protected installations. Other journeys also bind the retail authoring journal. Old receipts without dependency identities require execution once. Reused receipts keep their original candidate. Use `--acceptance` for candidate-bound formal evidence. Use `python tools/studio.py verify --editor-only --editor-area <registered-area-or-alias>` for an intentional area rerun. Omit the area flags to reconcile the whole stopped inventory after all screens complete embedded Play verification. Every started area supersedes its previous receipt, and each finished area is checkpointed. Resume an interrupted batch with the same batch command.

Run verification from the working tree and continue editing there. Each area records its own starting candidate and inputs. Rerun the same feedback batch after a confirmed fix to pick up affected areas. Requirement status reports an area as failed or interrupted when its current inputs and original run record match. Copied indexes from an older machine can show stale evidence. Use triage on the original run directory to investigate its recorded outcome.

### Screen feedback and formal acceptance

Use the same loop for editor features, embedded game integration and Web ZIP at their respective delivery boundaries. Implement a related group within the active screen, then run programmatic checks, applicable builds and isolated fixtures. Select affected registered areas with `--areas` or plan the active screen by source ID. Use feedback mode for iteration.

```powershell
python scripts/verify_editor_batch.py --screen MENUPAGE_START_MENU --plan --feedback
python scripts/verify_editor_batch.py --screen MENUPAGE_START_MENU --feedback
```

The fresh baseline writes feedback to `docs/local-state/screen-development/editor-feedback.json`. It may reuse matching feedback or acceptance receipts from this baseline. Identify whether a recorded failure comes from product behavior, fixture, assertion or runner. Fix the relevant source in the working tree and rerun feedback. Changes to shared renderer sources invalidate all stopped-area inputs. Use the matching host and focused checks during embedded-game or export work. One Studio verifier owns the shared desktop and tested inputs stay fixed during its run.

At the screen's formal editor milestone, run all applicable stopped-editor journeys and shared prerequisites on a compatible candidate, build and host. Plan and run Main Menu acceptance before starting its embedded integration.

```powershell
python scripts/verify_editor_batch.py --screen MENUPAGE_START_MENU --plan --acceptance
python scripts/verify_editor_batch.py --screen MENUPAGE_START_MENU --acceptance
```

Formal receipts are written to `docs/local-state/screen-development/editor-acceptance.json`. Only candidate-bound acceptance runs supply formal receipts. Earlier receipt indexes and run directories remain available for investigation at their original paths.

The screen needs all applicable owners, mappings, journeys, shared prerequisites and regressions to pass with zero gameplay starts. Implementation feedback and passing service tests help diagnose gaps. Current formal editor acceptance permits embedded Play verification.

`python scripts/profile_editor_run.py out/test-runs/editor-only/<run-id>` reports per-area timings and available operation counts. New runs record elapsed time directly. Historical estimates depend on original file timestamps.

### Embedded Play and whole-product verification

| Command | Required evidence |
|---|---|
| `python tools/studio.py verify --embedded-play --screen MENUPAGE_START_MENU` | Current formal editor acceptance for Main Menu and its applicable shared prerequisites. Prove the accepted revision, real rendering and behavior through Connect Game and explicit Play Game. Keep Main Menu active until its embedded Play verification passes. |
| `python tools/studio.py verify --gate A` | Current editor and embedded Play evidence for every applicable screen, plus all mandatory shared and product-wide Gate A obligations on compatible inputs. |
| `python tools/studio.py verify --gate B --screen MENUPAGE_START_MENU` | Current Verified whole-product Gate A, a compatible actual extracted ZIP and independently hosted browser evidence for the named screen. The unscoped `--gate B` reconciles all applicable screens and shared export obligations. |
| `python tools/studio.py verify --gate final` | Both whole-product gates Verified, complete executable mappings, protected installation and player integrity, and compatible final release evidence. |

Gate A is the whole-product decision. The direct engine runner uses the same prerequisites and desktop owner as its applicable verification command. Use `--fresh` to request new applicable observations with prerequisites intact. Status and planning are read-only. Protected retail inputs remain in `game-data` and authoring QA uses isolated state. Retain formal and historical receipts under their original identities. When accepted inputs or assertions change, rerun the affected journeys if compatibility cannot be established.

Start Web ZIP implementation only after whole-product Gate A is Verified. Use the read-only `python tools/studio.py gate-prerequisite --gate B` interlock to inspect eligibility. Suspend Gate B when that prerequisite becomes stale. The final extracted ZIP must run through independent HTTP(S) hosting with browser evidence for every applicable screen and mandatory shared export requirement. See [receipt compatibility and invalidation](docs/development.md#delivery-evidence-and-invalidation).

## Game files

For the repository verification commands, copy your own classic Windows installation of **Grand Theft Auto: Vice City** into `game-data`. Keep the original directory structure. The executable should be at `game-data/gta-vc.exe`, with `data/` and `models/` alongside it.

For interactive use, **Connect Game** also accepts an existing installation elsewhere on your computer.

Game files under `game-data` stay local and are excluded from Git.
