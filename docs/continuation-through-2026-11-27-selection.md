# Current handoff

## Phase 6 · Design selection feedback

Working tree `C:/Users/user/Documents/GitHub/gta-vice-city-studio`, base `f920fb1efd483ee7ecc58666006752e5ea06b4a6`. User request covers visible text bounds, independent editor picking and a connected rotation icon. Keep the original phase order. This batch exercises existing Phase 5/8 selection contracts inside the current stopped editor. [Previous handoff, input identities, outstanding text.key failure and gate work](continuation-through-2026-11-26-verifier-benchmark.md) · [Selection contract](selection-transform-verification.md) · [Control reference](input-validation.md)

**Scope.** THMB-02/03/10, MENU-07, ELTREE-06, NAV-07 and KBD-07. Geometry is transient per Design owner, language, state, font, draft, zoom and parent clipping. Content sizing, fixed layout dimensions, source hit policy and property storage retain their existing owners. The grip uses the existing rotation draft, pointer capture, revision check and single transform command. The attachment point and target dimensions are editor UI. No new storage or dependencies.

**Reproduction.** On the original build the stopped confirmation journey compared the two Mission Retry choices separately with the same region of the blank stock backdrop. At the same viewport, Yes painted through exclusive Y 287 and its outline ended at 279.09. No reached 324 against 316.33. Both choices also exceeded the right edge. Source inspection traced the missing row ink offset and the unmeasured shadow. Failure took 28.88 s, recorded zero game starts. [Baseline and PNGs](../out/test-runs/editor-only/f85c8ae464074404a87c9e09b2a798e0/confirmation-design/) · [Baseline receipt](../out/test-runs/editor-only/f85c8ae464074404a87c9e09b2a798e0/report.json)

**Implementation.** Text painting observes coverage inside the submitted atlas quads across visible paint passes. Standard rows, prompts, headings, status text and HUD captions use the owner's canvas-space bounds. Main Menu captions and buttons also account for authored composition. Fixed resize targets retain their layout geometry. The rotation grip uses RotateCw, a screen-space target and a decorative stem. The tests compare separately observed pixels and grip attachment, check draft cancellation and Undo, and distinguish CDP device-scale emulation from native desktop DPI.

**Verification in progress.** Use isolated QA and one named Windows desktop owner. Reproduce with the commands below. Formal receipts and native multi-DPI, integrated gameplay and extracted Web ZIP remain open.
```powershell
python tools/studio.py doctor
python tools/studio.py check --list
python scripts/verify_editor_batch.py --changed
npm.cmd run build
$areas = 'confirmation-design','caption-ink','main-menu-selection-transforms','hud-bank-font','standard-menu-preview'
python scripts/verify_editor_batch.py --plan --areas $areas --feedback
python scripts/verify_editor_batch.py --areas $areas --feedback
```
