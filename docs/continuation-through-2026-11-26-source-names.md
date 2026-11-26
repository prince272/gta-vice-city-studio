# Current handoff

## Phase 6 · Main Menu

The product goal resumed on 2026-11-26 in `C:/Users/user/Documents/GitHub/gta-vice-city-studio` on master at `a5e5311e205c2682fd0ce3c9c3353b9e27058373`. One owner uses the **Vice City Studio** virtual desktop. The user controls desktop switching and Git staging, commits and pushes. Follow [AGENTS.md](../AGENTS.md), the [Windows commands](../README.md#verification) and the [developer guide](development.md).

The [previous handoff](continuation-through-2026-11-26-accessibility-attempt.md) retains the original IDs, private fixtures, seven-area attempt, earlier fifteen-area group and branding checks. Verified inputs at resume were Prompt SHA-256 `10daf6f2a46627ac5fcb81d5a8d56d5ea522ccbd028348d5dae66eb128a0a5ed`, engine `acde392e0ba582156fcf516dbaeb73b73adebb3e`, SDK `c0bb220cb6e6f4e0fabb6f6db9efd53390ef5e56`, patch `48f0c73e525950e40c969fee990e2693638b7fda24294bcd03b3cd0bfb9fe0d9`, and retail/QA base `ab9fdbe9adeefbe5dbd398f3057eee2cf0dff5977f1853c4d1305f9390bb4b2a`. Doctor passed 11 checks. Keep the environment in the commands below for comparable host receipts.

### Accessibility recovery

ELTREE-03, ELTREE-05 and THMB-12. The [failed run](../out/test-runs/editor-only/78d79214af9b4de4943aa5c8656981c2/element-accessibility/element-accessibility.json) took 78.749 s to report 20.000001907348633 CSS px on an enlarged 20 px slot. Triage pointed to line 46 of the assertion. The [corrected journey](../tests/e2e/element-accessibility.mjs) requires exact 20 px computed styles and allows under 0.001 CSS px conversion error on both measured rectangles. Both focused verifier suites passed (18 tests).

The [resumed group](../out/test-runs/editor-only/4604d215722c4d6da21584750715bebc/report.json) validated all seven development receipts. Accessibility took 109.860 s on `bb0ceba04a175cb1487adc318f9245faf12d864a9f652811c0f15d3e1145f2aa`, with 33 recorded checks, zero gameplay starts and matching player fingerprints. Observation SHA-256 `01e11a01fc2f05c64754ecf67378e4d97435c1b4a32b565d2c97ef617c056fe0`. Total wall time unavailable. The other six retained their original candidate `f5061d45ce368921dac0397e4f94318e2c63367c292bf5baa7714772205408f8`. Compiled build `f687204533cb45d9f94807c45f9fab8fc591ec580f35f7c76af80f56aa0acd09`, renderer `f63e456128aa86712524b09607de7a3cd9aca461f6757b7715c063595a00a6c4`.

### Selection and discovery checkpoint

ELTREE-06, THMB-01/02/03/12 and core.name. Click Start Game, Ctrl-click Options, then press Ctrl+Space on Start Game. The [original owner probe](../out/phase6-main-menu-conditional-next/keyboard-selection-resume/original-owners.json) shows the tree selected Options while the inspector and canvas still referenced Start Game. The first short reproduction took 6.48 s including fixture setup. The [corrected probe](../out/phase6-main-menu-conditional-next/keyboard-selection-resume/corrected-owners.json) and [filtered full journey](../out/phase6-main-menu-conditional-next/keyboard-selection-resume/filtered-journey.json) verify pointer and keyboard promotion, filtered peer selection, validation, Undo, Redo, reopen and original-name recovery.

The [eight-area Windows run](../out/test-runs/editor-only/182e11c8a1e343c0b304da594ec62da3/report.json) validated all eight receipts on `ac89cb5e6a181b810dc9fabc29f8597f9101e1a82f317810ace91d2404871de4` in 486.751 s wall time (470.150 s summed). Compiled build `1f6509aff10017cb7627c22c67ff865d3ec504927f74fa33bc5d4668646b27b7`; renderer `6888ac515359becfedfb0f3f7063f772d83826b26d4825a7d1125c51b0dddb6b`. Selection, discovery, search, insertion, accessibility, tree commands, document transition and hierarchy recorded zero starts and unchanged player fingerprints. Discovery compared 42 documents and 238 rows with registered entries and owned parts. Further specialized source parts remain open. [246 service tests](../out/reports/main-menu-resume-20261126/selection-services.json). The desktop was released.

### Active source-name batch

ELTREE-07, core.name, GXT-02, NAV-12 and THMB-01. Switching from English to French previously renamed Main Menu's Start Game instance to Commencer partie. The [private source probe](../out/phase6-source-entry-names/original-language-names.json) also records Pause Menu's uppercase source captions appearing as aliases. Time to first mismatch unavailable. The [corrected probe](../out/phase6-source-entry-names/corrected-language-names.json) shows the same Title Case instance names in both languages and the correct language-specific caption. Compare Prompt.md lines 1449, 3074 and 6521–6537. The [entry aliases](../resources/catalogue/menu-entry-names.json) cover 90 reviewed key bindings. Slot and conditional message owners retain stable names. Search includes raw keys, action enums and IDs. Navigation details expose differing source wording, and History resolves registered owner names.

Run the source-name, language, discovery, navigation and Main Menu regressions on the rebuilt Windows candidate. Check each original requirement's remaining host assertions with [the mappings](coverage.json). Keep the original candidate on every retained receipt.

```powershell
$env:PYTHONUNBUFFERED='1'
$areas='source-names','game-language','screen-discovery','element-search','navigation-map','previous-screen-language','main-menu-screen-journey','tree-selection'
python scripts/verify_editor_batch.py --plan --areas $areas --feedback
python scripts/verify_editor_batch.py --areas $areas --feedback
python tools/studio.py status A/section/start-menu
python tools/main_menu_inventory.py
```

The current [requirement index](coverage.json) records implementation and host obligations separately. Continue Main Menu, remaining stopped inventory, the 24 families and shared surfaces through validation, isolated Design, persistence, recovery and contextual Reset. At the stable editor milestone run full stopped Windows acceptance with zero gameplay starts. Carry the same authored revision through Connect Game and Play Game for Gate A. After Gate A, verify the extracted Web ZIP on independent HTTP for Gate B. Final completion requires `python tools/studio.py verify --gate final`.
