# Current handoff

## Phase 6 · Main Menu and its Elements hierarchy

Work in `C:/Users/user/Documents/GitHub/gta-vice-city-studio`. The integration owner resumed clean master at `a645c01bba6c4d47430f258e4bd8d49c5d5e2e54`. The full product goal is active. Use the shared **Vice City Studio** desktop with one owner and leave desktop switching to the user. Follow [AGENTS.md](../AGENTS.md), the [Windows commands](../README.md#verification) and the [developer guide](development.md). Both product gates are open.

### Candidate and source

Prompt SHA-256 `10daf6f2a46627ac5fcb81d5a8d56d5ea522ccbd028348d5dae66eb128a0a5ed`. Main Menu has three source-backed navigation Buttons at lines 4812–4826. Lines 1651–1661 and cases ELTREE-04/05/06 and THMB-11 govern the measured tree journey. Use the [coverage index](coverage.json), [area registry](../tools/editor_areas.py) and `python tools/studio.py status A/section/start-menu`. That status reported stale editor evidence and unverified Design, embedded game and parity at takeover. The inventory counts 2,220 bindings across 17 owners.

Candidate `fb3db4eba89c4ea74bf725b97b9c1cac899c978008f02a1b30348a80a10f77c1`. Studio `c83dd35efcdee80dd8f6f3192b33b03d3f984bf4ed07f96dc026738a217bc680`, renderer `a2b9d10af4e6f193cf91a9be99dbdc8ada6a849e660092a7ab432770c84342b7`. Engine `acde392e0ba582156fcf516dbaeb73b73adebb3e`, SDK `c0bb220cb6e6f4e0fabb6f6db9efd53390ef5e56`, patch `48f0c73e525950e40c969fee990e2693638b7fda24294bcd03b3cd0bfb9fe0d9`. QA parent `out/qa-installation` uses base `ab9fdbe9adeefbe5dbd398f3057eee2cf0dff5977f1853c4d1305f9390bb4b2a`. The [previous checkpoint](continuation-through-2026-11-26-deep-tree-implementation.md) retains the original private fixture, source and build manifests, 245 service checks, recovery run, clean setup and earlier failures. Doctor passed all 11 checks on takeover. The receipt-aware plan reproduced the candidate and scheduled all ten areas.

### Stopped Windows feedback and recovery

The [ten-area report](../out/test-runs/editor-only/44f7d2e7ec5e4447a7194b9622f66825/report.json) validated nine areas on this candidate. The report directory spans 840.721 s. Individual receipts total 838.251 s. Every observation matched its retained hash, every area recorded zero gameplay starts and every protected-player fingerprint matched. Element-tree-insertion failed in 52.565 s. It measured matched insertion lines at 280, 375 and 235 px, with 29 of 259 rows mounted under search. The first sibling move, Undo/Redo, reopen and contextual Reset reached revision 23. The next drop below the last sibling timed out.

```powershell
python tools/studio.py triage out/test-runs/editor-only/44f7d2e7ec5e4447a7194b9622f66825 element-tree-insertion --json
```

[Triage](../out/reports/main-menu-resume-20261126/takeover-insertion-triage.json) returned EDITOR.JOURNEY_ERROR in the revision wait. The [failed observation](../out/test-runs/editor-only/44f7d2e7ec5e4447a7194b9622f66825/element-tree-insertion/element-tree-insertion.json) records pointer-down on the upper sibling at Y 730.2 and pointer-up on the lower sibling at Y 481.2. In the private replica, reproduce from `out/phase6-main-menu-conditional-next` with a fresh copy of `tree-deep-named` as the installation named by `COMPOSITION_SLOT`, `COMPOSITION_RENDERER` set to the integration renderer from this candidate, and `node tests/e2e/takeover-edge.mjs out/tree-fixture/<new-report>.json`. At the viewport edge, the [pointer trace](../out/phase6-main-menu-conditional-next/out/tree-fixture/takeover-edge.json) recorded scrollTop 527 → 819 after pointer-down and no dragstart. [Centering the siblings](../out/phase6-main-menu-conditional-next/out/tree-fixture/takeover-center.json) kept scrollTop 819 through dragstart and drop for both genuine pointer gestures. Separate private wall time was unavailable.

The [235 px reopen](../out/phase6-main-menu-conditional-next/out/tree-fixture/takeover-before.json) also distinguished guide ownership. The displayed indent was 54 px. The former 27 px target selected the Main Menu root. The visible third guide at 45 px targets the first Container. The repaired journey asserts that exact saved parent and Undo. Only the journey changed in the working tree. The change-impact analysis selected `element-tree-insertion` alone. The [recovery run](../out/test-runs/editor-only/8d26ed3e5db04bd4a76281935e0474e0/report.json) validated all ten areas. Insertion passed in 41.345 s on candidate `9ede391af74f29b041f7319d2c3ce14fd0e12c8c132e483b452cb0efd6405288` with observation SHA-256 `ae30563688ede96d456636aff452163e23c4b28b5a65340d6403a3a2ae1314e9`. Its report spans 41.781 s. Both drops and exact parent/order Undo passed with zero gameplay starts and unchanged player data. The other nine receipts retain candidate `fb3db4eb…`. An initial recovery plan lacked the execution environment’s `PYTHONUNBUFFERED=1` and scheduled every area. Execution used the original environment and launched only insertion. Include the same environment in plans and runs to reproduce these identities.

```powershell
$env:PYTHONUNBUFFERED = '1'
$areas = 'element-tree-insertion','element-search','main-menu-hierarchy','main-menu-containers','tree-commands','main-menu-screen-journey','main-menu-interaction','main-menu-logo-appearance','main-menu-cursor','main-menu-placement'
python scripts/verify_editor_batch.py --plan --areas $areas --feedback
python scripts/verify_editor_batch.py --areas $areas --feedback
```

### Next implementation

Integrate the private Elements row work from `out/phase6-main-menu-conditional-next`. ELTREE-01/02/03 and ELTREE-05 apply to Main Menu controls, owned parts, authored Containers and Buttons, structural Screen rows and tab-local browsing. The private [original geometry](../out/phase6-main-menu-conditional-next/out/tree-fixture/rows-original.json) measured 16 px icons in 18 px disclosure lanes and found an authored Button using a Text glyph. The [updated rows](../out/phase6-main-menu-conditional-next/out/tree-fixture/takeover-rows-final.json) and [deep fixture](../out/phase6-main-menu-conditional-next/out/tree-fixture/takeover-deep-rows.json) passed through the real renderer and private journal. Next integrate the rows, area assertions and mappings, build, run service checks and run stopped feedback for element-search, element-tree-insertion, assets-search, source-names and their affected journeys. Actual Windows DPI variants and full inventory remain open.

Finish Main Menu first, followed by the remaining stopped editor inventory, all 24 families and shared Studio surfaces. Verify each eligible control, option, owner, state and scope through validation, isolated Design, persistence, recovery and contextual Reset under its original ID. Complete formal stopped editor acceptance with zero gameplay starts on one stable candidate. Then carry that authored revision through ordinary Connect Game and Play Game, actual engine behavior and Design/Play parity for Gate A. After Gate A, implement Web ZIP and verify the extracted package over independent HTTP(S) for Gate B. Only `python tools/studio.py verify --gate final` closes the product goal.
