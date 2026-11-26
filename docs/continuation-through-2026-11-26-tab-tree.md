# Current handoff

**Studio taskbar icon.** Explorer held the old white tile for the development ICO. A per-artwork relaunch path now resolves the dark mark from the Windows image list (1,600/1,600 pixels). The native PowerShell test initially missed its inbox cmdlets under the inherited module path. See the [diagnosis and native recheck command](studio-brand.md#windows-taskbar-cache).

## Phase 6 · Main Menu

Work in `C:/Users/user/Documents/GitHub/gta-vice-city-studio` on master at `a5e5311e205c2682fd0ce3c9c3353b9e27058373`. The sole integration owner uses the **Vice City Studio** virtual desktop and isolated authoring. The user controls desktop switching and all Git staging, commits and pushes. Use [AGENTS.md](../AGENTS.md), [Windows verification](../README.md#verification), [developer guide](development.md) and the original IDs in [Prompt.md](../Prompt.md).

The [previous checkpoint](continuation-through-2026-11-26-linked-headings.md) retains the seven passed names/locks areas, build/retail/QA/engine/SDK/patch identities and private visibility, lock and linked-heading diagnoses. The earlier 15 journeys and the seven names/locks areas keep their own candidates. [15-area validation](../out/reports/main-menu-resume-20261126/route-identity-retained.json) · [7-area validation](../out/reports/main-menu-resume-20261126/metadata-retained.json).

### Windows feedback for visibility, inherited locks and shared captions

Candidate `018a2b4e7e5bf50cbaf2a6f96d781d0020da6474742b745e29d4ba568f4b9ce9`, build `c6639ff4d89044d6e551cc1d43d5df73a6e3f40486c81f9e4c8ebc375d1c0925`, renderer `2acb93cb3024f79a8b2845adbec769a8f6a9dd4f83bbc5a2d529ece55cc15286`, Prompt `10daf6f2a46627ac5fcb81d5a8d56d5ea522ccbd028348d5dae66eb128a0a5ed`. TypeScript, build, 11 doctor checks and all 248 programmatic tests passed. [Service checks](../out/phase6-owner-visibility/services.json) · [doctor](../out/phase6-owner-visibility/doctor-caption.json).

The [seven-area run](../out/test-runs/editor-only/bdb38898918d4e12a2cfff9aba6834c7/report.json) took 791.814 s of measured area time. Six journeys passed with zero gameplay starts. [Archive validation](../out/phase6-owner-visibility/visibility-retained.json) confirms the six retained passes and the original failure. Formal editor acceptance remains open.

- `editor.visible`, ELTREE-03, PROP-UX-06. All 16 placed stock owners and ten inserted owners had individual shown/hidden Design images, one editor-only transaction, contextual reset, Undo/Redo and reopen. Elapsed 259.018 s.
- `editor.lock`, THMB-10, ELTREE-03. Three source composites and one nested Container protected 14 descendants. Their eyes remained editable and a bound Button could open Options in Design. An independently locked Text stayed locked after its ancestor was unlocked. Elapsed 122.825 s.
- `core.shared`, SHARED-01/03, ASSET-UX-01. Find Uses distinguished Main Menu and Pause Menu headings with the same name, including the unmounted, closed Pause Menu use. Detaching preserved the materialized 32.5 font size and the raster through history and reopen. Elapsed 65.796 s. Unused definition names, tree commands and image-eye recovery also passed.
- Shared-caption typography failed at 142.092 s, including a 30 s pointer wait. At revisions 36 and 37 both Focused colour edits had already been applied and reset. The Focused Preview State radio item was selected and then detached before the pointer click. [Triage](../out/phase6-owner-visibility/caption-triage.json). The driver now opens and activates the submenu with the keyboard. The [full rerun](../out/test-runs/editor-only/7bf7efe362554192ba458fce63831135/report.json) passed in 176.682 s with zero gameplay starts, including the Focused and later states. Its validated candidate is `695832e9c672f27d803c9cc30e6d6a05974cb86d72c6f9188e4fafde81f8e2e9`. The [plan](../out/phase6-owner-visibility/caption-repair-plan.log) reused the six original passes. The inventory then had 16 verified editor bindings, 15 partial and zero runtime verifications.

```powershell
$env:PYTHONUNBUFFERED='1'
$areas='main-menu-editor-visibility','main-menu-inherited-locks','shared-definition-uses','shared-definition-names','tree-commands','image-visibility-recovery','shared-caption-typography'
python tools/studio.py triage out/test-runs/editor-only/bdb38898918d4e12a2cfff9aba6834c7 shared-caption-typography
python scripts/verify_editor_batch.py --plan --areas $areas --feedback
python scripts/verify_editor_batch.py --areas $areas --feedback
python tools/main_menu_inventory.py
python tools/studio.py status A/field/editor.visible
```

### Parent and Visual Order

Active original IDs are `core.parent`, `core.order`, ELTREE-04, THMB-10 and PROP-UX-06. An [isolated installation fixture](../out/phase6-owner-visibility/hierarchy-service-guards.log) passed five stock reparentable owners, ten inserted owners and all sixteen reorderable cases with two transformed Container branches. It reopened the saved model after each transaction, verified Undo/Redo and both contextual resets, and rejected seven invalid operations with identical journal bytes. It took 69.956 s for 210 revisions. The service rejects Reset Parent when the creation Container is locked or is now a descendant.

The [stopped reproduction](../out/test-runs/editor-only/private-nested-parent-original-20261126/main-menu-parent-options.json) took 33.606 s. Each of two sibling Containers had a nested Container. The logo's Parent chooser showed the same path for both nested destinations. Properties correctly guarded Reset Parent, while the tree menu offered it with a locked creation parent and again with a creation parent beneath its former child. Both were rejected without writing the journal. After the tab/tree batch, qualify duplicate ancestor names and use the existing destination eligibility rule for contextual Reset. Recheck the source and inserted Parent and Visual Order controls through Design, persistence, history and contextual reset. Use a new attempt suffix for each private rerun.

```powershell
$env:PYTHONUNBUFFERED='1'
python out/phase6-owner-visibility/private-journey.py main-menu-parent-options nested-parent-original-20261126
```

### User-directed Elements and tab appearance

All four Studio tab strips use the selected panel surface and keyboard focus. Elements rows show the disclosure slot, family glyph and name with separate action controls. Search, accessible type/path and Inspector metadata still use the canonical registry. Updated Prompt and coverage preserve all 1,626 original IDs and source lines. New Prompt `d5064bf577d4b4b564ecdfd7fd7665ac86844ca12110af6417d92fe6c7f3f384`. Build, TypeScript, all five requirement discovery tests and [doctor](../out/phase6-owner-visibility/chrome-doctor.json) passed. The [focused Windows plan](../out/phase6-owner-visibility/chrome-plan.log) uses candidate `4db8659ad865342bf8d25863c02a17ca0b813c5ac7034bce881c9d2a513ccc6b`, compiled build `03112cc074f5c9a96a2441fc6e6db3afada04a90bb4ee4183dd9c4e54124192f`, renderer `d56edd28c796683a687db8409cfbbc6d9140c5ea18a5976d39582b766cabd027`. Obtain the four stopped results against the revised ELTREE-01/02/03/05 and THMB-02/10/12 assertions.

```powershell
$env:PYTHONUNBUFFERED='1'
$areas='studio-tabs','element-search','element-accessibility','element-tree-insertion'
python scripts/verify_editor_batch.py --plan --areas $areas --feedback
python scripts/verify_editor_batch.py --areas $areas --feedback
```

Continue through the remaining Main Menu bindings, all stopped inventories, 24 families and shared surfaces. Complete Windows editor acceptance with zero gameplay before Connect Game and Play Game verification in embedded reVC for Gate A. After Gate A, implement Web ZIP and verify extraction and independent HTTP hosting for Gate B. Only `python tools/studio.py verify --gate final` closes the goal.
