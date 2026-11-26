# Current handoff

## Phase 6 · Main Menu

Work in `C:/Users/user/Documents/GitHub/gta-vice-city-studio` on master. One integration owner uses the **Vice City Studio** Windows virtual desktop. Leave switching to the user. The full product goal is active. Follow [AGENTS.md](../AGENTS.md), the [Windows verification commands](../README.md#verification) and the [developer guide](development.md). Both gates are open.

### Retained inputs and feedback

Prompt SHA-256 `10daf6f2a46627ac5fcb81d5a8d56d5ea522ccbd028348d5dae66eb128a0a5ed`. Main Menu source rows are at lines 4812–4826. Engine `acde392e0ba582156fcf516dbaeb73b73adebb3e`, SDK `c0bb220cb6e6f4e0fabb6f6db9efd53390ef5e56`, patch `48f0c73e525950e40c969fee990e2693638b7fda24294bcd03b3cd0bfb9fe0d9`, connected retail and QA base `ab9fdbe9adeefbe5dbd398f3057eee2cf0dff5977f1853c4d1305f9390bb4b2a`. Use [original requirement mappings](coverage.json), [area definitions](../tools/editor_areas.py), `python tools/studio.py status A/section/start-menu` and `python tools/studio.py bindings --help`. The Main Menu status still requires current formal evidence.

Commit `1405b14` retains the 10-area development check, its one insertion failure, pointer-event reproduction and fix. The [deep tree handoff](continuation-through-2026-11-26-deep-tree-feedback.md) includes exact identities, elapsed times and links back through setup and source records. The [recovery report](../out/test-runs/editor-only/8d26ed3e5db04bd4a76281935e0474e0/report.json) validated insertion on `9ede391af74f29b041f7319d2c3ce14fd0e12c8c132e483b452cb0efd6405288` in 41.345 s, reusing nine validated area receipts from `fb3db4eba89c4ea74bf725b97b9c1cac899c978008f02a1b30348a80a10f77c1`. Zero gameplay starts.

### Elements and Assets

ELTREE-01/02/03/05 at lines 1651–1661 and in the Gate A cases govern the browser tabs, searchable hierarchy, compact rows and multiple selection. Source Menu Text and authored Button now retain distinct glyphs in the picker and tree. Test the fixed 20 px slots, 16 px artwork, full accessible name and descriptor, name truncation, narrow-pane geometry, keyboard/pointer commands, structural selection and independent per-tab scrolling. Tests exercise source controls, inserted instances, Containers, nested children and the Screen. Device scale and enlarged text, other hosts, remaining families, and formal inventory coverage remain open.

The ignored private workspace is `out/phase6-main-menu-conditional-next`. The [original](../out/phase6-main-menu-conditional-next/out/tree-fixture/rows-original.json), [repaired rows](../out/phase6-main-menu-conditional-next/out/tree-fixture/takeover-rows-final.json), [deep fixture](../out/phase6-main-menu-conditional-next/out/tree-fixture/takeover-deep-rows.json) and [Assets](../out/phase6-main-menu-conditional-next/out/tree-fixture/takeover-assets.json) retain the isolated renderer checks. Integration TypeScript, build, 11 doctor checks, [245 programmatic checks](../out/reports/main-menu-resume-20261126/takeover-rows-services.json) and documentation checks passed. [Input identities](../out/reports/main-menu-resume-20261126/takeover-rows-manifest.json). Compiled Studio `c69c22f8fa0be6cb1312565e09b7e97ff3e1b0f84fff03c0294fc61b75482cdf`, renderer `7c165ec514839ace7949f4d0f0743b431b2712424efc1e9e81961461c8e9366c`.

[Eight-area plan](../out/reports/main-menu-resume-20261126/takeover-rows-plan.log) and [completed Windows report](../out/test-runs/editor-only/cc5a42710c024bad86e2ae42e7f79a1a/report.json) on `45beda22c9a16d1c170c8f062b5fc8f16e88236701ab3d2d542f44abe90d1eef`. Preserve the environment in both commands.

```powershell
$env:PYTHONUNBUFFERED='1'
$areas='element-search','element-tree-insertion','assets-search','source-names','tree-commands','main-menu-screen-journey','main-menu-hierarchy','reusable-insertion'
python scripts/verify_editor_batch.py --plan --areas $areas --feedback
python scripts/verify_editor_batch.py --areas $areas --feedback
```

All eight fresh Windows receipts passed. Their reported durations total 325.326 s and the report directory spans 327.370 s. Each observation matched its SHA-256, recorded zero starts and preserved the protected player fingerprint. The report retains the per-area hashes and build. Formal acceptance remains open.

### Next implementation

Integrate the precision fix after its private canvas check. Prompt line 1798 requires preserving source data, history and untouched axes during edits. `python takeover-precision-probe.py` from the private workspace reopened historical inherited Y 14.25467 and moving only X created a local 14.25 Y on the logo. The [private service regression](../out/phase6-main-menu-conditional-next/out/tree-fixture/precision-test-after.log) covers old saved geometry, no-op move/resize, source logo, inserted Image, backdrop and its image, horizontal movement, resize, Undo/Redo, later shared changes and contextual Reset. With only the journal fix applied, the [real pointer gesture](../out/phase6-main-menu-conditional-next/out/tree-fixture/precision-pointer-before.json) still created a local Y. Finish the corrected renderer check, then verify the affected Windows journeys.

Finish Main Menu first, then the remaining stopped editor inventory, all 24 families and shared Studio surfaces. Carry applicable controls, states, parts and scopes through validation, isolated Design, persistence, recovery and contextual Reset under the original IDs. Run formal stopped acceptance on one stable candidate with zero gameplay starts. Carry that authored revision through loading, rendering, input, actual behavior and Design/Play parity using ordinary Connect Game and Play Game. After Gate A, verify the independently hosted extracted Web ZIP for Gate B. Only `python tools/studio.py verify --gate final` closes the goal.
