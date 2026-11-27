# Current handoff

## Main Menu foundation and editor feedback · 27 November 2026

Testing is authorized. Work in C:/Users/user/Documents/GitHub/gta-vice-city-studio at base f920fb1efd483ee7ecc58666006752e5ea06b4a6. Keep changes unstaged. Follow the [ordered phases and foundation procedure](../Prompt.md#delivery-phases). Complete Main Menu first, remaining screens, 24 families and shared surfaces next. Finish stopped Windows verification with zero starts, then embedded Gate A, then extracted Web ZIP Gate B. Both gates must pass the final verifier.

[Implementation before testing](continuation-through-2026-11-27-before-testing.md) retains the checkpoint, Briefs, Statistics and slot implementations and outstanding cases. [Selection, typography, insertions, surfaces and original requirement IDs](continuation-through-2026-11-27-takeover.md) · [Control reference](input-validation.md) · [Windows workflow](development.md#windows-editor-verification).

### Inputs and private results

The [installation manifest](local-state/installation.json) records 1,431 files, SHA-256 ab9fdbe9adeefbe5dbd398f3057eee2cf0dff5977f1853c4d1305f9390bb4b2a. Isolated QA uses that base. The [engine record](local-state/engine-build.json) identifies acde392e0ba582156fcf516dbaeb73b73adebb3e, patch 48f0c73e525950e40c969fee990e2693638b7fda24294bcd03b3cd0bfb9fe0d9 and SDK c0bb220cb6e6f4e0fabb6f6db9efd53390ef5e56. Storage preflight passed. Doctor initially reported stale Studio bytes. Regenerated 41 layouts and 152 static rows with python tools/menu_catalogue.py, then ran npm.cmd run build. [Studio build](local-state/studio-build.json) compiled 54396338f9dfcc7c39f9ca1843481781403c27d17f3a547a225758ef67bffcf6, renderer compiled 3df632cb1f2325555ec86378e7c82076b0bc2a41a15be45719ed361237e070d0. Doctor and TypeScript passed. The shared renderer affects all 147 registered stopped areas.

- The regenerated [Main Menu inventory](local-state/main-menu-bindings.json) contains 17 owners and 2,220 bindings (238 read, 57 editor, 1,925 edit). Editor and runtime verified counts at regeneration were zero. The [control inventory](../out/input-validation/inventory.json) initially rejected three undocumented checkpoint commands. Added their contracts and regenerated 1,802 numeric and 589 colour bindings across the project.
- All four private snapping tests pass. A spacing fixture placed another edge 2 px away from the moving edge while the equal-spacing target required 3 px. The revised fixture checks both isolated spacing and closest-target priority. All seven navigation tests passed, including the compiled 140-owner text projection.
- GXT-03 and caption-mode migration fixtures now retry the prepared transaction by token, verify both independently translated source rows after duplication, and supply the measured Content envelope used by Studio on Reset. Original suite failed in 30.818 s. Both targeted regressions passed after correction and all 24 GXT tests passed in 33.851 s. The private named-checkpoint and Briefs rollback fixtures also passed. Full service-suite result pending.

### Stopped Windows observations

Main Menu text covers text.mode, text.literal, text.key, text.formatted, text.fallback and PROP-UX-03/04/05/08. The [original Options failure](../out/test-runs/editor-only/d85a0d2138cd4b80b34e9e720e892431/report.json) took 141.928 s on eda534815f364b0945f66b7bff78487b5d020e7baf9339e7b0f11cd006f267f1. Its first capture preceded publication. The runner now waits for the chosen revision and its short diagnostic exercises Options.

Run python tools/studio.py diagnose caption-resource-redo. The [diagnostic](../out/test-runs/editor-only/diagnostic-1471f48558df43ec8455d4711b4c398c/caption-resource-redo.json) passed in 25.7 s. Options chose ACCURA at revision 1, Undo restored the stock caption at 2, Redo restored identical 800 × 600 pixels at 3, and contextual Reset removed the override at 4. Both retained PNG hashes are 57e712e2002fbace64eef79cd01706b6f539ccaaf47dbe002e0da20f09864366. Zero gameplay starts. Reopen, modes, languages, other owners, movement and parity have separate assertions.

The receipt-aware plan scheduled main-menu-text for candidate 1e74f2bb1a2d8a8703674d3f42b8cdc59840bcafe0d61ae9a0a2ad2fa1709f8c. Full feedback started on this candidate. Inspect its report before another desktop launch. For a failure run python tools/studio.py triage out/test-runs/editor-only/<run> main-menu-text --json. Replan and run with python scripts/verify_editor_batch.py --plan --areas main-menu-text --feedback followed by the same command without --plan. Retain each original receipt identity.

### Next batches

Complete the Options foundation across placement, appearance, invalid draft, cancellation, commit, reopen, Undo/Redo and Original. Continue Main Menu captions, selection, navigation, arrangement, recovery and all owner/state/scope combinations under their registered IDs. The [Mission Retry failure and images](continuation-through-2026-11-27-selection.md) still require confirmation-design and caption-ink feedback. Reconcile all 17 owners with the stopped UI, then carry the [remaining inventory and unfinished provider implementations](continuation-through-2026-11-27-before-testing.md) forward. Use one desktop owner and isolated QA. Formal stopped acceptance, both product gates and whole-product verification remain open.
