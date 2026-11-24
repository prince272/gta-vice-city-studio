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

Large implementation batches are the project default across all twelve phases. Follow the [project-wide batching instructions](AGENTS.md#implementation-batches-across-all-twelve-phases) when starting or resuming work. The commands below cover editor acceptance and the subsequent product gates.

For a quick editor diagnostic, exercise the authoring command with an isolated project for rules such as inheritance or Undo. For a UI failure late in a journey, use the existing [private QA fixture](tests/e2e/stopped-editor.mjs) to prepare the state immediately before the interaction. Open that state in ordinary Studio, perform the interaction, and check its visible result. For example, to investigate a linked image reset, open a project with a linked image and a local override, use the Reset menu, and check both the resulting pixels and the journal transaction. The full batch still verifies the required setup, edits and reopen on the stable candidate.

Finish the related implementation for the screen or shared feature, using quick checks for feedback as needed. Then pass every affected registered area to the batch command. For example, a change confined to Button and Sizing can be checked with the following commands.

```powershell
python scripts/verify_editor_batch.py --plan main-menu-button main-menu-sizing
python scripts/verify_editor_batch.py main-menu-button main-menu-sizing
```

The plan reads the current build and receipts. Execution sends all outstanding areas to the editor verifier in one invocation on the same build. The verifier records each area's outcome, and the batch command returns a failure if any area fails. On success it rechecks every requested pass. The verification runner validates the candidate, specification, script, evidence hash, zero gameplay starts and protected player fingerprints. The integration owner runs one verifier at a time on the Windows desktop. Use the direct command below for an intentional rerun, including when investigating an intermittent failure.

Use `python scripts/profile_editor_run.py out/test-runs/editor-only/<run-id>` on the original completed Windows run directory to estimate time per area. For Frames it also shows elapsed time between the stock, texture and pre-reopen captures. These intervals include all work between captures. Copying files can change their timestamps.

Run `python tools/studio.py verify --editor-only --editor-area game-language` for a focused Windows editor check. Repeat `--editor-area` to run related checks together. The runner combines matching focused passes across invocations. A failed rerun invalidates the earlier pass for that area. Run `python tools/studio.py verify --editor-only` without area flags to execute all registered editor checks in one invocation.

Gate A requires passing focused editor evidence for all registered areas and applicable editor requirements on the current candidate before Play Game verification. Run `python tools/studio.py verify --gate A` after that editor milestone and `python tools/studio.py verify --gate final` for the complete product. Both return a nonzero status while required evidence is missing. The tests use the repository's `game-data` installation for the baseline and a separate authoring fixture under `out/qa-installation`. Local runtime observations and captures are in `out/test-runs`. The whole-product report records whether it executed the embedded Windows suite or reused a matching receipt. Add `--fresh` to run that suite again after editor acceptance. Reuse checks the nested engine source, build and test identities, retained captures, resource data and authored records.

## Game files

For the repository verification commands, copy your own classic Windows installation of **Grand Theft Auto: Vice City** into `game-data`. Keep the original directory structure. The executable should be at `game-data/gta-vc.exe`, with `data/` and `models/` alongside it.

For interactive use, **Connect Game** also accepts an existing installation elsewhere on your computer.

Game files under `game-data` stay local and are excluded from Git.
