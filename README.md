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

The first engine build downloads pinned source checkouts, submodules and a local Emscripten toolchain. Select your installation in **Connect Game**. Design opens without starting the game. Select **Vice City Logo** in Main Menu to change its location. Studio stores edits in the selected installation's `.vice-city-studio` directory. **Play Game** uses a read-only runtime copy of the game resources.

Studio lists compatible bundled fonts from `resources/fonts` in **Assets** and **Font Family**, including the Pricedown defaults. Studio uses this catalogue for assignments and rendering. The authoring folder stores font references by ID. Studio reports unavailable faces and unsupported glyphs.

HUD Design includes source-backed zone and vehicle caption samples. Their Bank default uses the bundled Kaushan Script Regular face and SIL Open Font License notice. Select either caption to inspect its active language sample or edit its font and size.

## Upgrade an older saved project

Close Studio, then run `python tools/upgrade_saved_project.py "C:\path\to\Vice City"` to check the installation's saved journals. Add `--apply` to upgrade them and keep byte-for-byte copies in the installation's `.vice-city-studio` folder. Open Studio and reconnect after the upgrade.

## Verification

Run `python tools/studio.py verify --editor-only --editor-area game-language` for a focused Windows editor check. Repeat `--editor-area` to run related checks together. The runner combines matching focused passes across invocations. A failed rerun invalidates the earlier pass for that area. Run `python tools/studio.py verify --editor-only` without area flags to execute all registered editor checks in one invocation.

Gate A requires passing focused editor evidence for all registered areas and applicable editor requirements on the current candidate before Play Game verification. Run `python tools/studio.py verify --gate A` after that editor milestone and `python tools/studio.py verify --gate final` for the complete product. Both return a nonzero status while required evidence is missing. The tests use the repository's `game-data` installation for the baseline and a separate authoring fixture under `out/qa-installation`. Local runtime observations and captures are in `out/test-runs`. The whole-product report records whether it executed the embedded Windows suite or reused a matching receipt. Add `--fresh` to run that suite again after editor acceptance. Reuse checks the nested engine source, build and test identities, retained captures, resource data and authored records.

## Game files

For the repository verification commands, copy your own classic Windows installation of **Grand Theft Auto: Vice City** into `game-data`. Keep the original directory structure. The executable should be at `game-data/gta-vc.exe`, with `data/` and `models/` alongside it.

For interactive use, **Connect Game** also accepts an existing installation elsewhere on your computer.

Game files under `game-data` stay local and are excluded from Git.
