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
python scripts/verify_editor_batch.py --plan main-menu-button main-menu-sizing
python scripts/verify_editor_batch.py main-menu-button main-menu-sizing
```

`check` runs the independent authoring, GXT, engine-evidence and resource-host integration suites concurrently. Use `--suite authoring-journal` to select one. The Placement diagnostic opens stopped Studio with a private stock Options fixture, chooses Explicit and immediately edits X. Its measurements stay in a diagnostic folder. The selection-nudge diagnostic opens a private Group fixture at X 123.46, selects it with Start Game, and checks Shift+Right and Undo. The full Placement journey includes creation of its own state, resets, Undo/Redo and reopen.

Supply all affected area names at a batch boundary. The planner compares the latest attempt in each area with its retained observation, captures, protected player fingerprints, installed resources, host, assertion mapping, implementation and test dependencies. The shared renderer and its emitted bytes affect all stopped areas. The gameplay guest and independent test entry points have separate scopes. Unknown editor helpers are shared. The reviewed isolated Main Menu journeys check that every Connect Game opens a fixture inside the area’s own run directory. Their receipts bind the QA journal and both protected installations. Other journeys also bind the retail authoring journal. Old receipts without dependency identities require execution once. Reused receipts keep their original candidate. Use `--exact` for a batch on one formal candidate. Use `python tools/studio.py verify --editor-only --editor-area game-language` for an intentional rerun or omit the area flags for the whole inventory. Every started area supersedes its previous receipt, and each finished area is checkpointed. Resume an interrupted batch with the same batch command.

The native verifier owns the named desktop and QA installation. Freeze its checkout during execution. To implement independent work, run `python tools/storage.py` then `python scripts/start_worktree.py ..\vice-city-next`. This snapshots the Git working state including unstaged source and nonignored new files into a detached sibling worktree. Install dependencies there as needed. Run isolated checks such as `python tools/studio.py check --suite authoring-journal` there. Keep native verification and connected installations with the integration owner. Review changes relative to the printed snapshot commit, then integrate just the intended delta once the run closes. Retain worktrees containing unfinished changes.

`python scripts/profile_editor_run.py out/test-runs/editor-only/<run-id>` reports per-area timings and available operation counts. New runs record elapsed time directly. Historical estimates depend on original file timestamps. [Execution records](docs/continuation-through-2026-11-24.md) link the retained diagnostics. [The workflow measurements](docs/workflow-measurements.md) describe the comparison and remaining limits.

`python tools/studio.py verify --gate A` and `python tools/studio.py verify --gate final` write the current [formal gate decision](docs/local-state/completion.json). The command returns before Play Game if editor mappings or exact-candidate evidence are outstanding. The standalone npm engine test uses the same gate and desktop owner. Runtime-only cases stay open at their applicable host. Whole-product verification uses the retail baseline in `game-data` and separate authoring QA in `out/qa-installation`. Use `--fresh` for a new embedded run after editor acceptance. Gate B requires the accepted revision in an independently hosted extracted Web ZIP. Keep the product goal active until both gates pass.

## Game files

For the repository verification commands, copy your own classic Windows installation of **Grand Theft Auto: Vice City** into `game-data`. Keep the original directory structure. The executable should be at `game-data/gta-vc.exe`, with `data/` and `models/` alongside it.

For interactive use, **Connect Game** also accepts an existing installation elsewhere on your computer.

Game files under `game-data` stay local and are excluded from Git.
