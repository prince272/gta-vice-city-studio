# Vice City Studio

This Windows development build opens an Electron editor and embeds the adapted reVC WebAssembly game when you choose **Play Game**. The current delivery status, test results and open acceptance requirements are recorded in [the continuation record](docs/continuation.md).

## Run the development build

Use a Windows desktop session with Git, Python 3.12 or later, Node.js 22.12 or later, npm, CMake and Ninja. The build also searches Visual Studio's bundled CMake and Ninja. From the repository root, run the following commands in PowerShell.

```powershell
npm.cmd ci
node node_modules/electron/install.js
python tools/studio.py inventory
python tools/studio.py build
python tools/menu_catalogue.py
npm.cmd run build
npm.cmd start
```

Development launches and Electron tests share one Windows virtual desktop named **Vice City Studio**. Press **Win+Tab** and select it to watch or use Studio. The native pickers for Browse, Import Image and Replace Image stay with the Studio window. You can use another desktop while tests open or close a picker. If you close the named desktop, the next launch creates it again.

The first launch downloads a checksum-verified copy of the [PSVirtualDesktop helper](https://github.com/MScholtes/PSVirtualDesktop/tree/175367d111f86b465fcf54e46a3cbcb96163521f) into the current user's local app data. Later launches use that copy offline. Use a desktop session with Windows 10 version 2004 or later, or Windows 11, for named desktops.

The first engine build downloads pinned source checkouts, submodules and a local Emscripten toolchain. Select your installation in **Connect Game**. Design opens without starting the game. Select **Vice City Logo** in Main Menu to change its location. Studio stores edits in the selected installation's `.vice-city-studio` directory. **Play Game** uses a read-only runtime copy of the game resources.

Studio lists compatible bundled fonts from `resources/fonts` in **Assets** and **Font Family**, including the Pricedown defaults. Studio uses this catalogue for assignments and rendering. The authoring folder stores font references by ID. Studio reports unavailable faces and unsupported glyphs.

HUD Design includes source-backed zone and vehicle caption samples. Their Bank default uses the bundled Kaushan Script Regular face and SIL Open Font License notice. Select either caption to inspect its active language sample or edit its font and size.

## Upgrade an older saved project

Close Studio, then run `python tools/upgrade_saved_project.py "C:\path\to\Vice City"` to check the installation's saved journals. Add `--apply` to upgrade them and keep byte-for-byte copies in the installation's `.vice-city-studio` folder. Open Studio and reconnect after the upgrade.

## Verification

Start with [the active batch](docs/continuation.md). The [product goal](Goal.txt) supplies the resumable /goal instruction. Use the original IDs and source references in [the coverage index](docs/coverage.json) to look up the relevant parts of Prompt.md. The handoff points to historical records when needed. Run these from the integration checkout.

```powershell
python tools/studio.py status A/field/core.parent
python tools/main_menu_inventory.py
python tools/studio.py check
python tools/studio.py diagnose placement-publication
python tools/studio.py diagnose selection-nudge
python scripts/verify_editor_batch.py --plan --areas <affected-area-1> <affected-area-2> --feedback
python scripts/verify_editor_batch.py --areas <affected-area-1> <affected-area-2> --feedback
```

`check` runs the independent authoring, GXT, engine-evidence and resource-host integration suites concurrently. Use `--suite authoring-journal` to select one. The Placement diagnostic opens stopped Studio with a private stock Options fixture, chooses Explicit and immediately edits X. Its measurements stay in a diagnostic folder. The selection-nudge diagnostic opens a private Container fixture at X 123.46, selects it with Start Game, and checks Shift+Right and Undo. The full Placement journey includes creation of its own state, resets, Undo/Redo and reopen.

Supply all affected registered area names or their unique screen-neutral aliases with `--areas` at a batch boundary. The planner compares the latest attempt in each area with its retained observation, captures, protected player fingerprints, installed resources, host, assertion mapping, implementation and test dependencies. The shared renderer and its emitted bytes affect all stopped areas. The gameplay guest and independent test entry points have separate scopes. Unknown editor helpers are shared. The reviewed isolated Main Menu journeys check that every Connect Game opens a fixture inside the area’s own run directory. Their receipts bind the QA journal and both protected installations. Other journeys also bind the retail authoring journal. Old receipts without dependency identities require execution once. Reused receipts keep their original candidate. Use `--acceptance` for candidate-bound formal evidence. Use `python tools/studio.py verify --editor-only --editor-area <registered-area-or-alias>` for an intentional rerun or omit the area flags for the whole inventory. Every started area supersedes its previous receipt, and each finished area is checkpointed. Resume an interrupted batch with the same batch command.

Run verification from the working tree and continue editing there. Each area records its own starting candidate and inputs. Rerun the same feedback batch after a confirmed fix to pick up affected areas.

### Feedback loop and acceptance evidence across all phases

Use the same loop for editor features, embedded game integration and Web ZIP. First implement a dependency-ready group; run applicable programmatic checks and isolated fixtures before a host journey. During iteration, select only the affected checks for the current host. For stopped Studio areas, run them in feedback mode:

```powershell
python scripts/verify_editor_batch.py --plan --areas <affected-area> --feedback
python scripts/verify_editor_batch.py --areas <affected-area> --feedback
```

This runs focused checks and writes feedback to `docs/local-state/editor-feedback.json`; it may reuse formal or feedback receipts only when their area inputs still match. It cannot overwrite `docs/local-state/editor-acceptance.json`. A failure is recorded and returned as a failure. Identify whether the cause is product behavior, fixture, assertion, or runner; fix the relevant source in the working tree, then rerun the same feedback command. Failed and invalidated areas run again, while unaffected matching areas can be reused. The runner records evidence and schedules checks; the fix comes from changing the identified source before rerunning. Because all stopped areas share one renderer, changes to shared renderer sources invalidate their area inputs. For embedded-game or export work, use the corresponding focused checks and host rather than the Studio-area command. Keep the single shared desktop free for the active Studio verifier, and continue implementation only when it does not change that run’s inputs.

At a stable phase or gate boundary, run the affected regressions together on the same candidate, build and host. For Studio, plan and run candidate-bound acceptance areas once:

```powershell
python scripts/verify_editor_batch.py --plan --areas <affected-area> --acceptance
python scripts/verify_editor_batch.py --areas <affected-area> --acceptance
```

Acceptance runs write candidate-bound formal receipts to `docs/local-state/editor-acceptance.json`. Do not treat feedback reports as formal acceptance evidence.

If a check fails, investigate it with its isolated fixture, make the smallest confirmed fix to the source, fixture, assertion, or runner, then rerun the affected batch in feedback mode. Failed receipts cannot count as passes. The planner identifies affected checks after a source change; matching receipts for unaffected areas remain usable. Run candidate-bound acceptance after the changes stabilize. Before Gate A, pass the complete editor-only inventory and then embedded-game cases. Only after Gate A passes, verify the extracted Web ZIP on an independent HTTP host for Gate B.

`python scripts/profile_editor_run.py out/test-runs/editor-only/<run-id>` reports per-area timings and available operation counts. New runs record elapsed time directly. Historical estimates depend on original file timestamps. [Execution records](docs/continuation-through-2026-11-24.md) link the retained diagnostics. [The workflow measurements](docs/workflow-measurements.md) describe the comparison and remaining limits.

`python tools/studio.py verify --gate A` and `python tools/studio.py verify --gate final` write the current [formal gate decision](docs/local-state/completion.json). The command returns before Play Game if editor mappings or candidate-bound acceptance evidence are outstanding. The standalone npm engine test uses the same gate and desktop owner. Runtime-only cases stay open at their applicable host. Whole-product verification uses the retail baseline in `game-data` and separate authoring QA in `out/qa-installation`. Use `--fresh` for a new embedded run after editor acceptance. Gate B requires the accepted revision in an independently hosted extracted Web ZIP. Keep the product goal active until both gates pass.

## Game files

For the repository verification commands, copy your own classic Windows installation of **Grand Theft Auto: Vice City** into `game-data`. Keep the original directory structure. The executable should be at `game-data/gta-vc.exe`, with `data/` and `models/` alongside it.

For interactive use, **Connect Game** also accepts an existing installation elsewhere on your computer.

Game files under `game-data` stay local and are excluded from Git.
