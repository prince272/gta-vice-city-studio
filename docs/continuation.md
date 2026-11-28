# Current handoff

## Main Menu · stopped editor · 28 November 2026

Checkout `C:/Users/user/Documents/GitHub/gta-vice-city-studio`, base `907fe3606234bf979d8fc866dc486ffa49334700`. Installation `ab9fdbe9`. Active screen `MENUPAGE_START_MENU` (page 29), with existing actions on `entry/0`, `entry/1` and `entry/2`. The [editor engineering execution brief](editor-engineering-execution.md) records the source and interaction research, experimental workloads, and original redesign. The [repository delivery framework](../Prompt.md#screen-by-screen-delivery-framework) governs formal editor acceptance, embedded Play and Web ZIP. Earlier receipts and decisions remain at their original identities in `907fe36:docs/continuation.md`.

### Image Geometry

Fresh feedback at candidate `4b685173` reached 107 observations and zero gameplay starts. It passed the prior Cursor Sprite stroke reset and stopped at logo resize cancellation after setting Max Height at revision 525. It took 712.7 s, including 702.8 s for the journey and 9.9 s for evidence checks. The raster comparison sampled before the limits and Zoom change. The preceding Reset scenario also left responsive references. The fixture now restores its incoming responsive reference, chooses limits around the calibrated stock projection and compares exact post-limit geometry, paint and journal through Escape. The separate held-to-commit projection hypothesis needs a native observation. [Failure and evidence](../out/test-runs/editor-only/1f96e170bcbc4cf2a78b59952859ab3f/report.json)

`python tools/studio.py triage out/test-runs/editor-only/1f96e170bcbc4cf2a78b59952859ab3f main-menu-image-geometry --json` records an exception at the raster wait. The earlier `e8e41e2c` run had changed inputs and stopped after 719.558 s. [Invalidated attempt](../out/test-runs/editor-only/a23501aa6bbb4bbcb6a8d8e8ac3e71ae/report.json)

`python tools/studio.py diagnose image-size-limits` passed nine observations in 64.7 s with zero gameplay starts. The focused result covers the resize cancellation, independent limits and reopen. [Diagnostic](../out/test-runs/editor-only/diagnostic-38f4109fd9da41aa8255a2d2b2524d23/image-size-limits.json)

### Shared constraints and marquee

A Constraint definition edit or Reset now saves each eligible visible linked use's reference on affected inherited axes within one revision. Linked Caption, Image and Backdrop cases check mode ownership, preservation and Undo/Redo. A same-screen service projection is reused across linked uses. [Constraints contract](layout-constraints.md) · [Synthetic service comparison](../out/layout-audit/shared-constraint-preparation.json)

An isolated reviewer probe found that a sparse Shared Design with Y Bottom can reject Reset when a linked use has X Right in its creation default. The renderer submits only Y, and the service requires both axes after resolving inherited and original values. The fix is to compute the changed axes per linked owner. Hold the current verification inputs fixed through the running batch.

Marquee uses direct overlap for an axis-aligned unclipped rectangle when its overlap covers a full pixel. Mask coverage still handles subpixel boundaries, complex shapes and clipping. An isolated Chromium comparison matched the selected IDs and order across 301 edge observations and four workloads. The working-tree mixed scene improved from 12.2 to 3.0 ms p95 at 250 elements and from 82.1 to 25.8 ms at 2,000. These measure region coverage with prepared paths. [Measurements](studio-performance.md#dense-marquee-selection)

Renderer input `59128098`, output `087482ce`. Build, type check, Doctor, targeted checks and all 14 constraint journal cases passed. The regenerated inventory found 50 screens, 691 owners and 17,914 bindings. Shared renderer changes invalidate the earlier stopped-area input identities. Prior Selection Transforms and Gesture Settlement passed 110 and 11 observations at `e81c4834` (305.274 s total, zero gameplay starts). The Win32 bitmap and hotspot remained unobserved while Desktop 1 was active. The user controls switching to **Vice City Studio**. [Build record](local-state/studio-build.json) · [Prior Windows feedback](../out/test-runs/editor-only/90c9537aed9e4348aed2a97ac8928790/report.json)

### Original Main Menu design

Private project `out/main-menu-redesign/installation`, revision 51. Native clicks, Shift drag, corner resize with Escape, Undo and Redo were observed. The reopened journal and 800 × 600 pixels matched byte for byte. A mouse click on Options selected it and a double-click opened its stopped Design. There are also 640 × 448 and 1280 × 720 captures. The project retains the existing caption bindings and focus order. [Evidence and editable project](editor-engineering-execution.md#native-authoring-evidence) · [Reopened render](../out/main-menu-redesign/reopened-800x600.png)

### Next verification

1. Inspect `python scripts/verify_editor_batch.py --areas canvas-selection caption-anchors shared-image-design shared-backdrop-layout main-menu-image-geometry --feedback`, running at candidate `f1663a8d`. Canvas Selection passed 11 observations in 70.430 s with zero gameplay starts. Apply the sparse Shared Design capture correction after the input freeze and repeat its linked geometry checks. [Current feedback](../out/test-runs/editor-only/3a29bbd81ca34af2a21bdd5efd64dad2/report.json)
2. With the named desktop active, force `python tools/studio.py verify --editor-only --editor-area main-menu-selection-transforms` for native cursor bitmaps and hotspots (`MENU-07`, `THMB-10`, `KBD-07`). Use the protected desktop policy and original observations.
3. Run Main Menu formal acceptance after focused issues and shared regressions settle. The previous status found 137 registered obligations, 2,326 bindings and 288 requirements. The runtime only consumes root logo Constraints today. Main Menu embedded Play follows current formal editor acceptance. Product-wide Gate A must verify before Web ZIP.

