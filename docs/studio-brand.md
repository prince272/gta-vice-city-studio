# Vice City Studio application icon

The selected artwork is the **Dark** panel of the supplied three-panel VCS reference. Studio uses its black rounded tile, pale interlocking V/C and pink S in both interface themes. Two Bézier paths define the monogram. A two-unit downward offset gives the overlapping strokes depth. Windows uses a fixed icon across shell themes.

The user's 750 × 270 attachment and the saved design comparison have identical decoded RGBA pixels. The 1024 × 1024 render from the editable master also matches the previously exported dark design pixel for pixel. This revision reused that vector. **No image-generation prompt was submitted for the selected revision.** Earlier generated folder concepts are separate designs. The accepted dark exports are retained in the project. The original comparison, alternate designs and protected reference collection are kept locally. [Accepted icon set](../branding/README.md) · [Original comparison](../out/branding/delivery/logo-family.png) · [Reference collection](../out/branding/references.png)

## Project and integration

Studio is a Windows desktop editor for a connected classic Vice City PC installation. Electron 45.4.1 hosts a React 19.3.1 / TypeScript renderer built by Vite. The main process owns one BrowserWindow and an embedded guest WebContentsView. The application uses a custom title bar with native Windows caption controls. Theme selection changes the interface colours. The mark appears beside the existing title and in the existing Help → About dialog. Images are decorative alongside their accessible text. Other menu, editing and game graphics retain their own meanings.

| Surface | Implementation |
| --- | --- |
| Custom title bar and About | Both import the same bundled SVG at 24 and 40 CSS pixels. Both display the selected dark tile. |
| Native window and task switcher | A development window loads the multi-resolution ICO. The packaged process loads its own executable icon. Native checks query actual small and large window icon handles. |
| Taskbar and pin identity | Development uses a separate AppUserModelID and explicit relaunch command, executable/icon path and name. The packaged identity is `com.electron.vice-city-studio`, matching the installed shortcuts. Explorer owns pin state and icon caching. |
| Executable, Start, Desktop, Explorer and installed listing | electron-builder discovers `build/icon.ico`. The private NSIS build installs the signed-in user's shortcuts and icon references. The shell can resolve index 0 from the installed executable without accessing retail files. |
| Installer and uninstaller | Both embed Win32 icon resources. Packaging proof uses the project's selected future packager with an allowlist and local test configuration. |
| Other placements | Studio's current dialogs use the main window. Game loading screens, engine artwork and splash textures are game content. No standalone secondary Studio branding surface, tray, Studio splash, file association, installed PWA or native mobile app was found. |
| Android, iOS and web | These are optional design exports. Android has adaptive foreground, background and themed monochrome resources. iOS receives an opaque square. Web receives two maskable images and a manifest fragment. |

The master is embedded during the renderer build. A fallback game installation or network connection is unnecessary to display it. The desktop package does not ship original game art. The private installer proof is unsigned and sets `asar: false` to make the existing Python services accessible. Phase 10 owns production packaging, ASAR/unpacked policy, runtime manifests, signing and release acceptance. The product version remains **0.1.0**. No release or tag was created. [Master](../src/studio/renderer/brand/studio.svg) · [Windows resource](../build/icon.ico) · [Main process](../src/studio/main/index.cjs) · [Renderer](../src/studio/renderer/studio.tsx) · [Delivery phases](../Prompt.md)

## Original reference evidence

The local executable is a 3,088,896-byte classic Windows PE. SHA-256 is `1b0beb66f9e8d0f2cf0c35627de8886d1176716fe1c4a6170410204c1e9864a7`. Its signature at VA 0x667BF0 matches English-compatible PC 1.0. The alternative 1.1 and Steam signatures do not match. The executable has no version-information resource. A 2014 repack notice describes recompressed audiovisual files. Edition evidence therefore identifies the executable and individually fingerprinted textures. It does not certify every installation file as retail-original. [Plugin SDK version signatures](https://github.com/DK22Pac/plugin-sdk/blob/master/shared/GameVersion.cpp)

| Inspected local source | Finding |
| --- | --- |
| `game-data/models/fronten1.txd` | Studio's frontend decoder identified `vc_logo` (256², DXT3 with alpha), `background` (512², DXT1) and `mouse` (32², DXT3). The isolated logo had opaque white and black regions and two equally frequent decoded pinks, #EF96C6 and #EF9AC6. Compression makes those pinks unsuitable as a unique fill specification. The reVC frontend applies a white sprite tint and varying fade alpha. |
| `models/fronten2.txd`, `models/hud.txd`, `models/fonts.txd` | Inspected map/radio/navigation artwork, HUD/radar/aim graphics and font1/font2. These establish game context. The Studio monogram uses custom paths. |
| `txd/LOADSC0.TXD` through `LOADSC13.TXD` | Indexed 512² loading artwork. The loading cover depicts the publisher logo and copyright. The first cover's SHA-256 matches an independent NSRL software record. The tenth numbered artwork supplies the lit panel used in the chosen gradient treatment. [Independent cover record](https://hashlookup.circl.lu/lookup/md5/F56D7BC5E7A8CDB90D5BF6942488E2BD) |
| `txd/SPLASH1.TXD`, `SPLASH2.TXD`, `SPLASH3.TXD`, `models/INTRO.TXD` | Two 512 × 256 splash images, an empty third dictionary, and legacy PS2-format intro chunks. The PC decoder cannot verify individual PS2 pixels. The actual installed loading-art directory is `txd/`. |
| `gta-vc.exe` and local `Icons/` | Resource group 100 contained a 32px 8-bit icon. Its image payload matches `Icons/app.ico`. The separate `bin.ico` differs. |
| Publisher and press references | The official game page is script-rendered. Rockstar's classic Steam listing supplied a publisher-distributed logo for visual cross-checking. Hidden Palace records the October 2002 press kit but its download was unavailable. MobyGames gallery and logo and the secondary iGrandTheftAuto logo returned HTTP 403 during review. No local original press kit was found. [Rockstar](https://www.rockstargames.com/games/ViceCity/) · [Steam artwork](https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/12110/logo.png) · [Hidden Palace](https://hiddenpalace.org/Assets/Grand_Theft_Auto:_Vice_City/Grand_Theft_Auto:_Vice_City_EPK) · [MobyGames gallery](https://www.mobygames.com/game/7626/grand-theft-auto-vice-city/promo/group-160062/) · [MobyGames logo](https://www.mobygames.com/game/7626/grand-theft-auto-vice-city/promo/group-160062/image-1257620/) · [Secondary archive](https://www.igrandtheftauto.com/gtavc/images/gtavc-logo) |

## Colour measurements

The extraction script decodes indexed texture bytes through Studio's splash reader, keeps RGBA channels and compares exact texels at a fixed artwork location. RGB values are treated as display sRGB. The TXDs provide no embedded ICC profile. The selected gradients follow the sampled order and relative vertical distances of the lit left panel. Four independently inspected columns at x = 14, 30, 50 and 58 agree. The letter geometry, direction across the letters, short depth and black backing are Studio design choices. The values below are artwork samples. No official colour standard was identified.

| Role | HEX | RGB, alpha 255 | File, region and method |
| --- | --- | --- | --- |
| Pink S, top | #FC99CC | 252,153,204 | LOADSC10 lit panel y128, exact decoded texels |
| Pink S, 25% | #FD60A3 | 253,96,163 | Same, y127 |
| Pink S, 50% | #FA4B8E | 250,75,142 | Same, y126 |
| Pink S, 75% | #D93B63 | 217,59,99 | Same, y125 |
| Pink S, base | #C52B45 | 197,43,69 | Same, y124 |
| V/C, top | #FFFFFF | 255,255,255 | LOADSC10 y130, also 5,426 exact cover pixels in LOADSC0 x206–305, y59–180 |
| V/C, middle | #FEF6FE | 254,246,254 | LOADSC10 y129 |
| V/C, foot | #FC99CC | 252,153,204 | LOADSC10 y128 |
| Narrow depth | #6E2232 | 110,34,50 | LOADSC10 x30, y30, exact decoded texel |
| Black tile / one-colour ink | #000000 | 0,0,0 | LOADSC0 x206–305, y59–180, 2,557 exact opaque logo-region pixels |

The independently matched LOADSC0 SHA-256 is `39cc0161d24f5c026b6af771df976bc285bdd3c4f078bd5f2075601843ec311d`. The independently matched LOADSC10 SHA-256 is `5c60109f740f83efb280d47aa08a2887fc85f747ac73ea3813e5511a2f476755`. The image generator's intermediate colours are not used as pixel evidence. SVG gradients interpolate the listed stops. Raster antialiasing adds intermediate edge values and alpha coverage. [Independent LOADSC10 record](https://hashlookup.circl.lu/lookup/sha256/5c60109f740f83efb280d47aa08a2887fc85f747ac73ea3813e5511a2f476755) · [Extraction script](../scripts/studio-brand-palette.cjs) · [Pixel measurements](../out/branding/dark/palette.json) · [Swatches](../branding/previews/swatches.png)

## Reproduce the assets

The application has no new runtime dependencies. For offline generation from the checked-in SVG and optional original-colour verification, use an isolated environment from the repository root.

```powershell
python -m venv out/icon-venv
out/icon-venv/Scripts/python -m pip install Pillow==13.0.0 resvg-py==0.5.0
out/icon-venv/Scripts/python scripts/build_studio_icon.py --review out/branding/dark/previews --platforms out/branding/dark/platforms
out/icon-venv/Scripts/python scripts/build_studio_icon.py --check
node scripts/studio-brand-palette.cjs game-data
npm.cmd run build
node tests/e2e/studio-brand.mjs
```

The ICO carries 16, 20, 24, 32, 40, 48, 64, 96 and 256px frames. The small frames use 32-bit DIBs with transparency masks, and the 256px frame uses PNG. Windows selects the frame for each DPI and shell surface. SVG supplies arbitrary renderer DPI. The handoff also includes a 1024px master PNG, single-colour SVG, 192/512px web icons, 432px Android xxxhdpi adaptive foreground and 1024px opaque iOS artwork. Current Windows scope provides no consumer for ICNS, Windows Store tile assets or a second independent logo design. [Desktop frame sheet](../branding/previews/contact.png) · [Platform sheet](../branding/previews/platform-contact.png) · [Windows guidance](https://learn.microsoft.com/en-us/windows/apps/design/iconography/app-icon-construction) · [Electron window icons](https://www.electronjs.org/docs/latest/api/base-window) · [electron-builder icons](https://www.electron.build/docs/features/icons-and-images/) · [NSIS](https://www.electron.build/docs/nsis/) · [Android](https://developer.android.com/develop/ui/compose/system/icon_design_adaptive) · [Apple](https://developer.apple.com/design/human-interface-guidelines/app-icons) · [Web manifest](https://www.w3.org/TR/appmanifest/#icons-member)

The renderer and build identity include the branding assets. Check or regenerate the ICO before recording a candidate. The private packaging experiment and isolated screenshots stay in `out/branding/`. The ordinary product setup, protected game installation and formal acceptance sequence are as described in the developer guide. [Developer guide](development.md)

## Verification record for the selected dark artwork

**PARTIALLY VERIFIED** across all requested platforms. Windows development, the local installer and shell icon resources were exercised on Windows 11. The Android, iOS and web exports are handoff resources. The product gates remain with the active delivery phase.

| Result | Check | Observation or evidence |
| --- | --- | --- |
| PASS | Match to selection | Identical RGBA across the supplied 750 × 270 comparison and saved comparison. Resvg's 1024px dark raster matches the original dark export exactly. SVG SHA-256 `39676f72a3d02c573690770e92f6810f58ccb93a15c60996301c2397e81c0e7f`. |
| PASS | Asset generation and source palette | `python scripts/build_studio_icon.py --check` compared every decoded ICO pixel with a fresh SVG render at all nine sizes. ICO SHA-256 `974a81d1339359ac0ac9f666f00122e440619f503beb6eb44fa2656677acd12c`. `node scripts/studio-brand-palette.cjs game-data` verified the gradient stop values and positions from the original files. Invalid and truncated ICO samples were rejected. [Asset metrics](../out/branding/dark/assets.json) |
| PASS | Fresh setup and builds | An isolated checkout installed 322 packages via `npm.cmd ci`. `npm.cmd run build` completed there and in the working tree. `tsc.cmd --noEmit` passed against the isolated checkout. The working tree passed all 11 doctor checks. [Fresh install](../out/branding/fresh-npm-ci.log) · [Isolated build](../out/branding/dark/fresh-build.log) · [Working build](../out/branding/dark/working-build.log) · [Doctor](../out/branding/dark/doctor.log) |
| PASS | Real Windows Studio | `node tests/e2e/studio-brand.mjs` launched ordinary Electron on the named desktop, cancelled Connect Game, used the Theme and Help menus and captured the caption and About. The mark retained its white rear face and black tile in each theme. The 20px and 40px HICONs returned by Windows contained 26 and 128 accent pixels at 120 DPI. [Native receipt](../out/branding/dark/screenshots/report.json) · [Light UI](../out/branding/dark/screenshots/Light-about.png) · [Dark UI](../out/branding/dark/screenshots/Dark-about.png) · [Caption](../out/branding/dark/screenshots/Light-caption.png) |
| PASS | Private x64 NSIS build | From the isolated checkout, `node ../package-tools/node_modules/electron-builder/cli.js --config icon-dark-proof.json --win nsis --x64 --publish never` built with electron-builder 26.18.0. Inspect the fixture's allowlist and ASAR setting before reusing it. [Local configuration](../out/branding/checkout/icon-dark-proof.json) · [Build log](../out/branding/dark/package.log) |
| PASS | Executable, setup and installed uninstaller | `python scripts/verify_studio_icon_resources.py "out/branding/package-dark/win-unpacked/Vice City Studio.exe" "out/branding/package-dark/Vice City Studio Setup 0.1.0.exe" "out/branding/final/sandbox/uninstaller.exe"` used pefile 2024.8.26. Every PE has a group containing all nine byte-identical image resources. [Resource hashes and groups](../out/branding/dark/pe.json) |
| PASS | Installed desktop and Start shortcuts, Explorer, taskbar | The isolated installation produced two shortcuts targeting executable icon 0. The Windows shell returned 32px mark images for both shortcuts and the executable. A real desktop screenshot displays the dark mark on the running taskbar button. The 30px image region matches the selected raster with mean absolute RGB-channel error 6.771/255. [Original shell capture](../out/branding/dark/screenshots/installed-desktop.png) · [Taskbar crop](../out/branding/dark/screenshots/installed-taskbar.png) · [Shortcut](../out/branding/dark/screenshots/shortcut-0.png) · [Shell measurements](../out/branding/dark/shell-icons.json) |
| PASS | Mobile/web export structure | Android SDK Build Tools 36.0.0 `aapt2 compile --dir out/branding/dark/platforms/android/res -o out/branding/dark/android.zip`, then `aapt2 link --manifest out/branding/AndroidManifest.xml -I <SDK>/platforms/android-37.0/android.jar -o out/branding/dark/icon.apk out/branding/dark/android.zip` and `aapt2 dump resources out/branding/dark/icon.apk`. The linked resource table contains both adaptive icon versions and monochrome. Android foreground radius measured 0.261 of the width within its 33/108 safe radius. Web 192/512 measured 0.336 and 0.335 within the 0.4 safe radius. The iOS PNG is RGB and opaque at 1024². [Resource table](../out/branding/dark/android.txt) |
| PASS | Service regressions and documentation | The working-tree run of `python tools/studio.py check --json` passed **246 tests in 16 suites**. `python scripts/check_documentation.py` reported zero link problems. The final diff passed `git diff --check`. [Service results](../out/branding/dark/services.json) · [Documentation results](../out/branding/dark/documentation.log) |
| PASS | Installed launch, Start registration and same-version reinstall | In Windows Sandbox the installer returned 0. The Start and Desktop shortcuts carried the packaged AppUserModelID. Windows registered the app and its DisplayIcon. Launching the installed shortcut reached the ordinary Connect Game interface without a retail install. A second installation returned 0 and kept the executable SHA-256. An initial evidence helper failed to compile because PowerShell's C# compiler needed an explicit System.Drawing reference. The fixed helper resumed against the verified installed executable. The sandbox was stopped after verification. [Installation receipt](../out/branding/dark/installation.json) · [First helper failure](../out/branding/dark/sandbox-reporter-first.json) |
| NOT RUN | Physical mobile launchers, iOS asset compilation, PWA installation, other Windows DPI settings | No mobile product target or web install is configured. Xcode and device-launcher captures were unavailable. Only 125% scaling was exercised in the Windows development session. |
| NOT RUN | Manual pin/re-pin, Alt+Tab and Task Manager screenshot, system search UI, cross-version upgrade | Shortcut metadata, Start registration, executable resources and small/large native handles supply evidence for the associated shell paths. The UI and cache of each individual surface were not exercised. Only one product version was available. |
| BLOCKED | Additional single-area stopped editor rerun | `python scripts/verify_editor_batch.py --plan --areas studio-tabs --feedback` identified the area on the new candidate. Another owner began a 15-area stopped batch on the shared desktop. The dedicated title/caption/About journey finished before that batch. No separate tabs result is credited here. [Plan](../out/branding/dark/tabs-plan.log) |

### Change inventory and release scope

- `src/studio/renderer/brand/studio.svg` is the authoritative dark design. `build/icon.ico` is its packaged Windows resource. `scripts/build_studio_icon.py` renders exports and verifies the ICO. `scripts/studio-brand-palette.cjs` verifies the original texels and gradient positions.
- `src/studio/main/index.cjs` sets window icons and Windows identifiers. `src/studio/renderer/studio.tsx` and the caption rule in `src/studio/renderer/styles/studio.css` place the SVG in the two existing Studio surfaces.
- `tools/candidate.py` and `tools/editor_evidence.py` fingerprint the icon. `tests/e2e/studio-brand.mjs` and `tests/e2e/studio-window-icons.ps1` check the real UI. `scripts/verify_studio_icon_resources.py` independently reads PE resource groups.
- The README, developer guide and current handoff link this record. The repository has no separate release changelog. The product and package version stay at 0.1.0. Source, configuration, packaging and observations are local. No original game file was edited or included in the icon kit.
- Temporary concept and reference material is isolated under ignored `out/branding`. The original Studio alternatives were preserved. Automatic approval review blocked recursive cleanup of earlier private packaging directories by policy. Those ignored intermediates are excluded from the kit.

Re-run the native journey and PE checks for the eventual signed release, observe pin/cache behaviour on that installer, then follow the product handoff for its phase and gate checks. [Current handoff](continuation.md) · [Project icon set and checksums](../branding/README.md) · [Local ZIP](../out/branding/dark/Vice-City-Studio-dark-icons.zip)
