# Current handoff

## Phase 6 · Studio input validation

Working tree `C:/Users/user/Documents/GitHub/gta-vice-city-studio`, master `4756078a62d9c94f2fff8a78ac0ca12132fc68d9`. The requested validation audit covers shell, Design, services, saved data and the local runtime wire. The [audit](input-validation-audit.md), [control reference](input-validation.md) and [previous caption handoff](continuation-through-2026-11-26-caption-content.md) preserve the results and outstanding original assertions. The user controls staging, commits, pushes and desktop switching. Use the named **Vice City Studio** desktop, Connect Game, separate QA and the original phase order.

**Inputs and build.** Prompt `2dafd1f0d63f51c98c0be34facfa10e808804faa5a9431229daa50fe40e1dc74`, retail manifest `ab9fdbe9adeefbe5dbd398f3057eee2cf0dff5977f1853c4d1305f9390bb4b2a`, reVC `acde392e0ba582156fcf516dbaeb73b73adebb3e`, patch `48f0c73e525950e40c969fee990e2693638b7fda24294bcd03b3cd0bfb9fe0d9`, SDK `c0bb220cb6e6f4e0fabb6f6db9efd53390ef5e56`. The production build compiled to `42f7b73a4df0eae67014cca2eb79e2e4d913afa2e6cb5705ad7b64ad538a4fa1`, renderer `fb93ce72aed3e133a237ecb28b8e62ddb5e7f0a3bf4b11b3ca64e713058c31f2`. Local inputs are in `game-data`, `out/qa-installation`, `engine/revc`, `vendors/emsdk` and `out/game-builds/wasm-release`. [Build log](../out/input-validation/build-final.log) · [Doctor](../out/input-validation/doctor-final.json) · [Earlier source and compiler details](continuation-through-2026-11-26-hierarchy-feedback.md).

**Original scope.** A/field/core.id, core.name, layout.x/y/width/height, game.language, text.mode/literal/key/formatted/fallback, appearance fields and shared/individual edit scopes. Associated IDs include PROP-UX-04/06/08, GXT-02/03 and SHARED-02. Finish line for these changes is a complete/invalid/cancelled draft through the normal setter, journal, restore and history, with no collateral changes. Controls and readouts have different acceptance cases. The whole original Phase 6 inventory and later gate assertions remain open.

**Implemented.** Bounded absolute arithmetic in geometry, whole-entry numeric/colour validation, name input-method handling, owner-scoped draft restore, native JSON guards, journal/migration integrity and PNG validation. Field validation adds no visible text below controls. Its reason is associated with the control. Searchable picker chevrons have field-specific accessible names. Preferences preserve an unreadable original byte for byte before replacement. Compiled resource and revision input are checked at the HTTP/WASM boundary. Inventory tools, source reconciliation, CI contract checks, individual domain tests and stopped surveys are linked from the [control reference](input-validation.md).

**Portable checks.** All 286 tests across 19 suites passed with zero unregistered tests. TypeScript and production build passed. Eleven original command/journal failures reproduced in 2.167 s, nine original PNG failures in 0.281 s and a negative-fraction channel failed on the original implementation. [Full results](../out/input-validation/services-frozen.json) · [Command repro](../out/input-validation/baseline-commands-journal.log) · [PNG repro](../out/input-validation/baseline-png.log) · [Colour repro](../out/input-validation/colour-baseline.log) · [Native/legacy comparisons](../out/input-validation/host-compatibility.json).

**First Windows batch.** [Report and receipts](../out/test-runs/editor-only/695594098ed24b08a11fb54c04fd8778/report.json). The survey observed 42 screens and 238 owners, preserving revision zero. The runner invalidated it after 352.188 s because development of offline inventory tools changed shared input identities. The numeric observation also passed its assertions on the first attempt but its receipt was invalidated after 79.313 s. The editor-names observation was also invalidated at 220.219 s. None of these count as passing feedback. Keep the raw observations and triage. [Inventory triage](../out/input-validation/triage-stock-first.json).

**Reproduced and repaired.** The first eight-area batch took 1,486.732 s of measured area time. Three areas passed, three were invalidated and two failed. The picker accepted a valid PNG but the 265-character destination failed atomic replacement on Windows in 47.752 s. Testing the read, publish and Outro assignment together confirmed the service needed extended-length paths at all three boundaries. An invalid hex Enter cleared the preceding green preview on Start Game in 41.894 s, violating the existing colour contract. The repair preserves the preview through invalid Enter, blur and oversize, then reverts on Escape. [Import triage](../out/input-validation/triage-import-first.json) · [Path matrix](../out/input-validation/import-length-verification.json) · [Colour triage](../out/input-validation/triage-appearance-first.json) · [Preview comparison](../out/input-validation/appearance-journey/preview-observations.json).

**Verification commands.** Use the shared desktop for one batch at a time. Run these in PowerShell from the working tree.

```powershell
python tools/studio.py doctor
python tools/studio.py check --list
python tools/studio.py check --json
python scripts/verify_editor_batch.py --changed
$areas = 'stock-control-inventory','number-format','main-menu-editor-names','shared-definition-names','main-menu-selection-caption-content','shared-caption-content','main-menu-imported-images','main-menu-appearance'
python scripts/verify_editor_batch.py --plan --areas $areas --feedback
python scripts/verify_editor_batch.py --areas $areas --feedback
python tools/control_inventory.py
python tools/studio.py status A/field/text.key
```

**Active verification.** Frozen feedback candidate `4b99f801e64436a8316eb6ed24e8f4774e1dd68e4e1cbf6b3ede45769d29fd93`. Finish number-format, main-menu-imported-images, main-menu-appearance, main-menu-font-family and stock-control-inventory, then the affected field, group and recovery regressions. Inspect any failed/invalidated receipt with `python tools/studio.py triage <run> <area> --json`, then rerun affected areas with frozen inputs. Retain zero gameplay and protected player digests. Candidate-bound editor acceptance, embedded loading/rendering/input/behavior on the same authored revision, and independent extracted Web ZIP hosting have separate finish lines. Web ZIP follows Gate A.
