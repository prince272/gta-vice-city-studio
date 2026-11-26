# Current handoff

## Phase 6 · Main Menu

Working checkout `C:/Users/user/Documents/GitHub/gta-vice-city-studio`, master at `a5e5311e205c2682fd0ce3c9c3353b9e27058373`. One owner uses the **Vice City Studio** Windows virtual desktop. The user controls desktop switching and Git staging, commits and pushes. Run native checks from this checkout with an isolated authoring lease. Follow [AGENTS.md](../AGENTS.md), the [Windows commands](../README.md#verification) and the [developer guide](development.md). Keep `PYTHONUNBUFFERED=1` for comparable host receipts.

### Retained evidence

The [previous handoff](continuation-through-2026-11-26-source-names.md) retains exact inputs, builds, elapsed times, fixture paths and the accessibility and selection investigations. Prompt SHA-256 `10daf6f2a46627ac5fcb81d5a8d56d5ea522ccbd028348d5dae66eb128a0a5ed`, engine `acde392e0ba582156fcf516dbaeb73b73adebb3e`, SDK `c0bb220cb6e6f4e0fabb6f6db9efd53390ef5e56`, patch `48f0c73e525950e40c969fee990e2693638b7fda24294bcd03b3cd0bfb9fe0d9`, retail/QA base `ab9fdbe9adeefbe5dbd398f3057eee2cf0dff5977f1853c4d1305f9390bb4b2a`.

- [Accessibility recovery](../out/test-runs/editor-only/4604d215722c4d6da21584750715bebc/report.json) validated seven development receipts. Six kept their earlier candidate. The enlarged icon retains its exact 20 px computed size.
- [Selection and discovery](../out/test-runs/editor-only/182e11c8a1e343c0b304da594ec62da3/report.json) passed eight Windows journeys on one candidate in 486.751 s. Pointer/keyboard promotion, filtered selection and 42 documents with 238 registered tree rows were observed. All eight recorded zero starts and matching player fingerprints.
- [Source names](../out/test-runs/editor-only/6b1b6dada9764fb6aa4a4a764ee9bd1d/report.json) ran eight Windows journeys in 428.604 s on `a0638958de195552d1aaf86b9bea6d98da6c60254fa235f23194ffb7087810ad`. Seven receipts validated, with zero gameplay starts and unchanged player fingerprints. They cover stable instance names, five-language GXT, discovery, search, previous-screen language, the main screen journey and tree selection. The [alias registry](../resources/catalogue/menu-entry-names.json) and [private language comparison](../out/phase6-source-entry-names/corrected-language-names.json) retain the source-key and instance evidence for ELTREE-07, core.name, GXT-02 and NAV-12. Compiled build `95948adecd8fcd82a8c878fa1aa58a1b038c6489398cfc9ee8318b9ee2a6007e`, renderer `39e785ef8e4040fb4022398851da012ce7220efa0afae98f89615e869b8154ee`.

### Navigation Map and owner identity

NAV-07, NAV-09, PROP-UX-01/06, A/section/start-menu and core.id/type/source/descriptor/role/screen/parent. The [eighth journey](../out/test-runs/editor-only/6b1b6dada9764fb6aa4a4a764ee9bd1d/navigation-map/navigation-map.json) failed after 35.724 s. Connect to the isolated stock profile, open Navigation Map, click Options and inspect the directed Main Menu route. The [private trace](../out/phase6-source-entry-names/private-navigation-frames.json) saw 129 paths, then zero while Options already reported selection, then 129 again about 32 ms later. React Flow clears its measured handles when the controlled nodes lose their measured dimensions. The [fixed trace](../out/phase6-source-entry-names/private-navigation-corrected.json) retains all 129 through selection, with the incoming path changing from 1.4 to 2.4 px. The host assertion now also checks that the original path elements stayed mounted.

Select the Main Menu Options instance and inspect its Screen field before and after renaming its document. The [original](../out/phase6-source-entry-names/private-screen-id-original.json) returned Main Menu throughout. The [correction](../out/phase6-source-entry-names/private-screen-id-corrected.json) retains the stable owning ID alongside the current authored alias, including after Reset. Time to first identity mismatch unavailable. The two stock Main Menu journeys compare all 17 source identities and roles. The inventory now links each readout to the actual stopped observation, candidate and digest, with each receipt’s individual owner list. Remaining identity obligations include created owners, other screens, hierarchy changes and runtime round-trips.

### Windows feedback

The [15-area run](../out/test-runs/editor-only/e0a438055631449ba12f5036087639f2/report.json) started on `97d6565b971ca95abc54db93fa2c0a352d2bcb2853c9a06c7b6b742a2e7fa359`. Compiled build `1a5d798aefe3656665046db0c702d67e18cedd76352a2b128d80610a0c7bc5c6`, renderer `e2738a372fb817bbc1fad66b3e1ace2e8afb8f86e9a062d1c8273192d93d1916`. All [247 programmatic tests in 16 suites](../out/reports/main-menu-resume-20261126/route-identity-services.json), TypeScript and 11 doctor checks passed. Use the commands below to resume after the desktop is released. Keep each matched receipt on its original candidate. Check the run report and player fingerprints before crediting the inventory.

```powershell
$env:PYTHONUNBUFFERED='1'
$areas='navigation-map','source-names','main-menu-source','game-language','screen-discovery','element-search','tree-selection','main-menu-screen-journey','main-menu-placement','main-menu-interaction','main-menu-logo-appearance','main-menu-backdrop-motion','main-menu-cursor','previous-screen-typography','previous-screen-language'
python scripts/verify_editor_batch.py --changed
python scripts/verify_editor_batch.py --plan --areas $areas --feedback
python scripts/verify_editor_batch.py --areas $areas --feedback
python tools/studio.py status A/section/start-menu
python tools/main_menu_inventory.py
```

Continue the Main Menu control inventory first. [Coverage](coverage.json) distinguishes complete stopped-journey mappings from actual acceptance. Continue the remaining editor inventory, 24 families and shared surfaces. At the stable editor milestone run full stopped Windows acceptance with zero starts. Carry the same authored revision through Connect Game and Play Game for Gate A. After Gate A, verify the extracted Web ZIP on independent HTTP for Gate B. Only `python tools/studio.py verify --gate final` closes the goal.

### Completed Windows run

All 15 areas passed on candidate `97d6565b971ca95abc54db93fa2c0a352d2bcb2853c9a06c7b6b742a2e7fa359` in 1,515.687 s wall time. The individual host journeys totalled 1,496.942 s. The [receipt audit](../out/reports/main-menu-resume-20261126/route-identity-retained.json) checked every archived observation, capture digest, candidate, zero-gameplay count and player fingerprint. Navigation Map took 56.142 s. Source Names took 61.174 s and Main Menu Source took 56.124 s. The historical receipts remain bound to that build.

The [post-run status](../out/reports/main-menu-resume-20261126/route-identity-status.json) and [inventory](../out/reports/main-menu-resume-20261126/route-identity-inventory.json) ran without the host run’s `PYTHONUNBUFFERED=1`. The area fingerprint includes `PYTHON*`. The resulting stale status and zero current observations grant no current or formal acceptance. The working renderer changed for the next batch. The archived native observations remain available under their original identities. Set the environment variable before each plan, batch, status and inventory command.
