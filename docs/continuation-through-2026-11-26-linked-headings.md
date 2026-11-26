# Current handoff

**Studio taskbar icon.** Explorer held the old white tile for the development ICO. A per-artwork relaunch path now resolves the dark mark from the Windows image list (1,600/1,600 pixels). The native PowerShell test initially missed its inbox cmdlets under the inherited module path. See the [diagnosis and native recheck command](studio-brand.md#windows-taskbar-cache).

## Phase 6 · Main Menu

The integration checkout is `C:/Users/user/Documents/GitHub/gta-vice-city-studio` on master at `a5e5311e205c2682fd0ce3c9c3353b9e27058373`. Use the one **Vice City Studio** desktop and isolated authoring. The user controls desktop switching and Git staging, commits and pushes. Follow [AGENTS.md](../AGENTS.md), the [Windows verification commands](../README.md#verification), the [developer guide](development.md) and [Prompt.md](../Prompt.md). The [previous handoff](continuation-through-2026-11-26-owner-metadata.md) retains earlier candidates, the three private name/lock journeys and their fixture and Unicode diagnoses.

### Names and direct locks on Windows

The [seven-area development run](../out/test-runs/editor-only/b873a8f1903e44e6abbb6ca1634a5bdc/report.json) passed all seven in 532.767 s of measured area time. [Archive validation](../out/reports/main-menu-resume-20261126/metadata-retained.json) checked every original receipt, observation digest, capture, zero gameplay count and unchanged player fingerprint. Candidate `9ff65763f81baf08fc1a499b8ece4bd24350f140dc873f61f45c90b71a30b58a`, build `92a903049b881603e5d4ce34ba9e6fb5e95308ff97845eb9d8ae116b7f25f68c`, renderer `2bc2120bc9c25f0444469980406fec0457538b7684655df9ee0118bb17d36ed2`. Prompt `10daf6f2a46627ac5fcb81d5a8d56d5ea522ccbd028348d5dae66eb128a0a5ed`, engine `acde392e0ba582156fcf516dbaeb73b73adebb3e`, SDK `c0bb220cb6e6f4e0fabb6f6db9efd53390ef5e56`, patch `48f0c73e525950e40c969fee990e2693638b7fda24294bcd03b3cd0bfb9fe0d9`, retail/QA resource inventory `ab9fdbe9adeefbe5dbd398f3057eee2cf0dff5977f1853c4d1305f9390bb4b2a`.

- `core.name`, ELTREE-03/07. Names passed on all 17 stock owners and the five public presets inserted on both the Screen and a Container. The observed journey includes validation, Undo/Redo, reconnect and contextual reset recovery.
- `editor.lock`, THMB-10, ELTREE-03. Direct lock and unlock passed on the 16 lockable stock owners and ten inserted owners. Geometry, inherited protection and safe navigation have separate assertions.
- SHARED-01/03, ASSET-UX-01. Windows confirmed unused-definition names, all 128 Unicode scalars, invalid draft recovery, duplicate, reconnect and empty Find Uses.
- Source names, Main Menu source readouts, tree selection and tree commands also passed. The inventory reports 2,220 implemented bindings, 137 passed editor bindings, 16 partially verified, 120 proven readouts and zero runtime verifications. The section-level status is Stale. Its eight mapped journeys retain their earlier candidates. The previous 15-area archive was independently revalidated on its original candidate.

Reproduce the plan or resume matching feedback with the same environment.

```powershell
$env:PYTHONUNBUFFERED='1'
$areas='main-menu-editor-names','main-menu-editor-locks','shared-definition-names','source-names','main-menu-source','tree-selection','tree-commands'
python scripts/verify_editor_batch.py --plan --areas $areas --feedback
python scripts/verify_editor_batch.py --areas $areas --feedback
python tools/main_menu_inventory.py
python tools/studio.py status A/section/start-menu
```

### Main Menu editor eye, inherited locks and linked Shared Designs

- `editor.visible`, ELTREE-03 and PROP-UX-06. The [private owner-eye journey](../out/test-runs/editor-only/private-owner-visibility-original-20261126/main-menu-editor-visibility.json) passed in 213.394 s on the preceding renderer. It compared actual shown and hidden paint, isolated journal, contextual reset, Undo/Redo and reopen for all 16 placed stock owners and five presets under each supported parent. The stock highlight shadow was enabled, the cursor used Fixed Pointer, and transparent inserted Containers and Images received visible fills. The Screen itself has no eye or lock switch.
- `editor.lock`, `editor.visible`, ELTREE-03 and THMB-10. The [nested lock journey](../out/test-runs/editor-only/private-inherited-locks-original-20261126/main-menu-inherited-locks.json) passed in 115.567 s on the new build. It protected source parts and nested presets while allowing inspection, eye changes and safe navigation. An independently locked Text remained protected after its enclosing Container was unlocked. Four [service checks](../out/phase6-owner-visibility/private-services.log) passed in 6.894 s.
- SHARED-01/03, ASSET-UX-01 and `core.shared`. Give the Main Menu and Pause Menu headings the same name, link a caption definition, close the Pause Menu tab, filter it out of Elements and choose Find Uses. The [initial driver](../out/test-runs/editor-only/private-linked-headings-original-20261126/shared-definition-uses.json) spent 51.102 s including a 30 s wait for a closed chooser. The selected definition and Delete command were already present. Opening a selected value with ArrowDown exposed the actual [product defect](../out/test-runs/editor-only/private-linked-headings-chooser-20261126/shared-definition-uses.json) in 23.045 s. Both results read “Chapter heading”. The renderer now qualifies duplicate names with their owner paths and uses the stable ID when the paths also match. The [corrected Windows journey](../out/test-runs/editor-only/private-linked-headings-qualified-20261126/shared-definition-uses.json) passed in 46.517 s. It opened the filtered use, restored the original scope, verified guarded deletion, detached both headings without a raster change and reopened both at 32.5. [Independent service fixture](../out/phase6-owner-visibility/heading-service.log)
- A regression in the offline inventory used editor metadata to look up an archived embedded observation ID. A synthetic `embedded-logo` record reproduced the missing historical ID in 0.358 s. Tracking engine check IDs independently restored the witness while its runtime verdict stayed Pending. Reproduce with `python scripts/test_verify_editor_batch.py DependencyTests.test_owner_metadata_uses_only_matching_native_observations`.

The [seven-area feedback plan](../out/phase6-owner-visibility/plan.log) uses candidate `018a2b4e7e5bf50cbaf2a6f96d781d0020da6474742b745e29d4ba568f4b9ce9`, build `c6639ff4d89044d6e551cc1d43d5df73a6e3f40486c81f9e4c8ebc375d1c0925`, renderer `2acb93cb3024f79a8b2845adbec769a8f6a9dd4f83bbc5a2d529ece55cc15286`. TypeScript, the build and [doctor](../out/phase6-owner-visibility/doctor-current.json) passed. The renderer change affects every stopped area. Retain all earlier receipts on their own candidates. The focused batch covers the three new areas and their neighboring shared-definition, tree-command, image-eye and caption regressions.

```powershell
$env:PYTHONUNBUFFERED='1'
$areas='main-menu-editor-visibility','main-menu-inherited-locks','shared-definition-uses','shared-definition-names','tree-commands','image-visibility-recovery','shared-caption-typography'
python scripts/verify_editor_batch.py --plan --areas $areas --feedback
python scripts/verify_editor_batch.py --areas $areas --feedback
python tools/main_menu_inventory.py
python tools/studio.py status A/field/editor.visible
```

Next investigate Main Menu Parent and Visual Order under multiple eligible Containers, including duplicate parent aliases, transformed parents, source-fixed parts, inserted presets and both contextual resets. Keep geometry and ordering, editor metadata and model identities distinct. Continue through all remaining Main Menu properties, states and scopes, the stopped editor inventory, all 24 families and shared surfaces. Obtain complete candidate-bound Windows editor acceptance with zero gameplay starts before embedded Design/Play parity and Gate A. Implement Web ZIP after Gate A and test the extracted package independently over HTTP(S) for Gate B. Only `python tools/studio.py verify --gate final` closes the goal.
