# Current handoff

## Main Menu · stopped editor · 28 November 2026

Checkout `C:/Users/user/Documents/GitHub/gta-vice-city-studio`, HEAD `76292d8149a726fed7b9de36a43c5363f2d9a949`. Installation `ab9fdbe9`. Active screen `MENUPAGE_START_MENU` (source page 29), with stock actions on `entry/0`, `entry/1` and `entry/2`. See `76292d8:docs/continuation.md` for the retained Screen Properties retirement results at their original identities. [Delivery framework](../Prompt.md#screen-by-screen-delivery-framework) · [Coverage](coverage.json)

### Design cursor feedback

Cursor feedback covers `MENU-07`, `THMB-10`, `KBD-07` and continuous canvas dragging. Hover uses eligible hits. A held gesture owns the cursor across Studio controls. The rotation image uses a 24 × 24 SVG and centered hotspot. The same fixture exposed a resize direction tie and Chromium rounding during Space-pan. The fix treats opposite grips as one axis and tolerates under 0.01 CSS px of pan rounding. [Cursor specification](rotation.md#design-cursor) · [Defect](defects.json) · [Simulated artwork](../out/cursor-audit/chromium-cursor-artwork-probe-dpr-2.png)

At `368f00ff` the prior Electron launch failed. The next run opened Studio and recorded zero gameplay starts. Selection Transforms stopped at fixed-row Undo with `Saving…` after 168.294 s and the cursor bitmap probe found the named desktop inactive. Gesture Settlement reproduced the Space-pan interruption. Wheel Controls and Outro passed at that identity. [Launch attempt](../out/test-runs/editor-only/f51ce11c9f9f4e38b5175785f2648de4/report.json) · [Windows reproduction](../out/test-runs/editor-only/4d188672f550424194fb6b3392c044c0/report.json)

Candidate `adc94535`, renderer input `7826b33b`, output `ab8b1d37`. Default build, doctor, types, 21 targeted tests, control inventory and 26 regression suites (440 tests) passed. The Windows retest passed Gesture Settlement (11 checks, 135.060 s), Wheel Controls (46.002 s) and Outro (29.492 s), with zero game starts. The pan trace captured the width rounding to 599.99994 CSS px with the closed hand held. Selection Transforms passed the fixed-row Undo, then stopped in the grip probe (136.237 s). [Retest](../out/test-runs/editor-only/f4ff75528d9a41dc9b5a3e4ce0c752fe/report.json) · [Service checks](../out/cursor-audit/current-service-checks.json) · [Build manifest](local-state/studio-build.json)

At `1cb97308`, HUD Bank Font and Standard Menu Preview passed (55.0 and 49.3 s). Fixture fixes tracked the selected image, reopened window and CDP wheel scale. At `e81c4834`, Selection Transforms and Gesture Settlement passed 110 and 11 checks (305.274 s total) with zero game starts. The Win32 probe found the **Vice City Studio** desktop inactive. [Windows feedback](../out/test-runs/editor-only/90c9537aed9e4348aed2a97ac8928790/report.json)

Current candidate `4b685173` matches all six focused receipts at their original identities.

Next action with that desktop active is `python tools/studio.py verify --editor-only --editor-area main-menu-selection-transforms` to force a Win32 cursor bitmap and hotspot check. Then resume Image Geometry and shared-reset Caption Constraints. Main Menu acceptance, embedded Play and Web ZIP require their recorded prerequisites.

### Responsive constraints and compact inspector

Each axis uses five modes. Free layers default to Left and Top. Reset captures both axes in one edit. Schema 4 upgrades legacy records and preserves saved history. Stock starts from the original 800 × 600 frame. [Constraint behavior and migration](layout-constraints.md)

Engine patch `faba6e3c`, source `46ae62b3`, Design WASM `2b92b17a`, game JS `c045814d` and game WASM `c34cfd7f`. At the earlier layout identity, 60 geometry and host checks, 186 authoring cases and 24 GXT cases passed. Authoring retest 375.420 s. [Engine identities](local-state/engine-build.json) · [Renderer identities](local-state/studio-build.json) · [Passing 186-case log](../out/layout-audit/constraints-authoring-left-top-fixed-full.log)

At `c5f5e184`, Main Menu passed 15 observations (108.670 s) and matched stock for seven presets and one custom frame. Backdrop lacked its gameplay count. Caption, Image Geometry and Container Flow reproduced raster, selector and frame-scale fixture failures. [First Windows batch](../out/test-runs/editor-only/c58342192876419b9266015f8043b04a/report.json)

At `0b23d93c`, Caption passed 112 checks (239.811 s). The compact inspector follow-ups enlarged narrow Backdrop targets, wrapped labels and updated the Container Flow fixture to Ignore Auto Layout. [Compact inspector batch](../out/test-runs/editor-only/8ff096f82646479e891ce5568c90c3a6/report.json)

At `031e2624`, Container Flow passed 126 checks (162.467 s). Follow-ups corrected a duplicate caption offset, observed the visible Backdrop tooltip and cleared the fixture's caption capture before linking. [Left and Top probe](../out/test-runs/editor-only/0f06cedb4acc4456a032abb9ee09d7e8/report.json)

At `bb74583a`, Main Menu, Backdrop, Caption and Container Flow passed 15, 55, 102 and 126 checks (584.618 s total, zero gameplay starts). The stock raster matched. Both inspector widths and themes and the constraint reset were exercised. [Windows report](../out/test-runs/editor-only/59d79539488f43b2a3270b96775c8c26/report.json) · [Dark inspector at 224 CSS px](../out/test-runs/editor-only/59d79539488f43b2a3270b96775c8c26/backdrop-anchors/backdrop-constraints-dark-224.png)

At `e8e41e2c`, Selection Transforms passed 106 checks (141.532 s). The earlier 2 px group resize and reparent drift was traced to the pivot used by the rotated Hug frame. The repeat passed Main Menu, Backdrop, Caption and Container Flow (87.105, 112.270, 213.969 and 232.349 s). Image Geometry exited 1 and was invalidated after 719.558 s. All five recorded zero gameplay starts. Carry the prepared Shared Design reference update and live shared-reset Caption Constraints journey forward. [Transform retest](../out/test-runs/editor-only/9fcb4edcaff84e348adc45811c6f9ead/report.json) · [Prior drift](../out/test-runs/editor-only/a84936d6410c48b9a90563ad5c063beb/report.json) · [Repeat](../out/test-runs/editor-only/a23501aa6bbb4bbcb6a8d8e8ac3e71ae/report.json)

The engine host uses Constraints for the root logo. Other authored layers still require native render consumers. Embedded Play requires Main Menu acceptance, with 137 formal journeys, 2,326 bindings and 288 requirements outstanding. Web ZIP follows verified whole-product Gate A.

### Retained earlier evidence

Inspector direct inputs passed 109 observations at `68a38d7a` / `bfc59880` in 124.443 s. Instance Button, Highlight and Keyboard retain regression coverage. [Inspector groups](inspector-layout.md#group-inventory) · [Direct-input feedback](../out/test-runs/editor-only/f3f2cfc7147c47d195e2bbc77f1a6bd7/report.json) · [First probe](../out/test-runs/editor-only/a939e39efa0743bb9c734af57a3265b1/report.json) · [Earlier batch](../out/test-runs/editor-only/f5ac2380c57a4f65916b511b3325d4a6/report.json)

The earlier authorized reset preserved installation and player fingerprints. Placement passed 147 observations in 235.735 s. [Fresh-project proof](../out/layout-audit/fresh-project-reset.json) · [Layout batch](../out/test-runs/editor-only/7e47f997e4504888975aaf623e204f0c/report.json) · [Placement](../out/test-runs/editor-only/f7faa638ec51451a9a2f2db413619b95/report.json) · [Gestures](../out/test-runs/editor-only/d11db5b06bbb48709bd5e8479748e94/report.json)

At `762f2368` the earlier four-area run passed in 482.713 s. Carry decimal Wrap, cross-axis Fill, negative Gap and Grid dependencies forward. [Earlier feedback](../out/test-runs/editor-only/96a4973305464c83b2e561bdf043b722/report.json) · [Failed Wrap probe](../out/layout-evidence/nested-wrap-baseline.json) · [Passing Wrap probe](../out/layout-evidence/nested-wrap-retest.json) · [Windows Wrap feedback](../out/test-runs/editor-only/d00a7d92676a4b42847ca5bce4365b2c/report.json) · [Stock receipt](../out/test-runs/editor-only/45a65c7259f045889971b234e7242862/report.json)
