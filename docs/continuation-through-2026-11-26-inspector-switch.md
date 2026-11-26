# Current handoff

## Stopped Studio UI review · Phase 6 Main Menu

The active request is the Properties Inspector and surrounding Studio UI review. The original product goal was stopped. Its full handoff, outstanding raster failures, previous formal run and ordered private manifests remain in [the prior handoff](continuation-through-2026-11-25-stopped-phase6.md). Workspace C:/Users/user/Desktop/gta-vice-city-studio, master at 6cd6b47. Use the Vice City Studio desktop, an isolated QA lease and ordinary Connect Game. Keep gameplay stopped.

The requested finish line is compact readable property controls with correct value provenance, responsive geometry and accessible action placement supported by real stopped-editor observations. Original requirements include PROP-UX-01–06/09, CONN-02/09, CAPTION-05, FONT-01–06, SHARED-02, ASSET-UX-01, NAV-04/05, TAB-01/04/06 and the L01/8 field layout. See [review, sources and file map](studio-ui-review.md). Source acde392e0ba582156fcf516dbaeb73b73adebb3e, engine patch 48f0c73e525950e40c969fee990e2693638b7fda24294bcd03b3cd0bfb9fe0d9, Design WASM 558ba0da08e8f76ed852e78def964a028ae0e6b648565cb175debc1c9ba42668, retail and QA base ab9fdbe9adeefbe5dbd398f3057eee2cf0dff5977f1853c4d1305f9390bb4b2a. Protected QA journal revision 4224. Full original identities are in the linked prior handoff.

## Inspector switch alignment · Phase 6 follow-up

Main Menu Layout’s `A/field/menu.borderPolicy` (Prompt.md line 4152) used a fixed label column. [element-properties.tsx](../src/studio/renderer/element-properties.tsx) and [studio.css](../src/studio/renderer/styles/studio.css) now give the label the remaining width and place the boolean control and its optional reset at the right edge. The same layout handles `editor.lock`, `layout.overflow`, `runtime.visible`, Flip Horizontally/Vertically and other boolean fields in single, multiple and shared editing. The Stroke header retains its independent disclosure. Mixed or inherited status can wrap. Keyboard focus follows an indeterminate checkbox when it becomes a switch. The zero Text Margin fallback for `A/field/menu.xMargin` (line 4150) now appears as field help.

Candidate `47f5303c8ec76617440e58f7e1977197a7a92418f6bbd06ded6393aa2cd5901a`, Studio build `3bc4eb2af0a65844e0c40988dd1a3c677fe05d58fcb7362215b97132b714cccb`, renderer `9f8701478bbd688be8e7a56a53d93d5df9c4680fca4de75d979a55c70ae879ab`. Source digests begin `b55b503f4793` for element-properties.tsx, `bd30a2a57785` for studio.css and `5a3403c7877d` for [main-menu-layout.mjs](../tests/e2e/main-menu-layout.mjs). TypeScript, the five inspector-presentation tests, fixture syntax, whitespace, storage preflight and the production build passed. [Build log](../out/ui-review/switch-alignment/build.log)

At 320 CSS px, both the stock and modified border-policy label fit on one line. The original switch and the modified switch/reset pair each finish flush with the right edge (within 0.001px). Reset is 3px from the switch. [Original](../out/test-runs/editor-only/9f5cdc217848469fa038941ad110dfa0/main-menu-layout/main-menu-border-switch-original.png) · [Modified](../out/test-runs/editor-only/9f5cdc217848469fa038941ad110dfa0/main-menu-layout/main-menu-border-switch-modified.png). Light and Dark mounted inspections at 224, 320 and 520px covered label activation, mixed keyboard editing, inherited state, the compact Stroke header and adjacent full-width value editors. [Measurements and examples](../out/ui-review/switch-alignment/summary.md)

| Stopped Studio area | Passed observations | Seconds |
| --- | ---: | ---: |
| [Main Menu layout, single-owner lock and saved border switch](../out/test-runs/editor-only/9f5cdc217848469fa038941ad110dfa0/main-menu-layout/main-menu-layout.json) | 73 | 66.086 |
| [Containers, multiple selection and mixed visibility](../out/test-runs/editor-only/9f5cdc217848469fa038941ad110dfa0/main-menu-containers/main-menu-containers.json) | 141 | 148.541 |
| [Container surface, clipping and recovery](../out/test-runs/editor-only/9f5cdc217848469fa038941ad110dfa0/main-menu-container-surface/main-menu-container-surface.json) | 86 | 85.435 |

All three areas passed on the same candidate. The plan and run took 319.257s. The receipts retain four screenshots, zero gameplay starts and matching player fingerprints. The protected journal is still revision 4224 with SHA-256 `9a092ba60ea0369741fa60adf2a28513512e9b96cd3c97f73c179fa82b799639`. These are local development feedback results. [Final report](../out/test-runs/editor-only/9f5cdc217848469fa038941ad110dfa0/report.json)

The first layout attempt reproduced the missing Text Margin hint after 84.714s. Saving zero and rendering the effective 10px margin already passed, but the renderer had treated the explanation as provenance. Supplying it as help restored the visible hint and its accessible description. The first three-area plan and batch took 355.835s. [First report](../out/test-runs/editor-only/9dcf0ab8dc454dc4bdfad553b2c32241/report.json)

## Earlier stopped-editor evidence

The [UI review](studio-ui-review.md#mask-thumbnail-verification) retains the mask, Padding, Hit Insets and sizing observations, earlier builds and Windows checks. The previous mask build passed seven stopped-editor journeys, and the preceding spacing build passed 38. [Mask audit](../out/ui-review/mask-release-final/native-receipt-audit.json) · [Spacing history](studio-ui-review.md#spacing-candidate-verification-record)

## Next action

The alignment follow-up is complete. To see it in Studio, connect the QA installation, select Main Menu in Design and open Layout at a 320px Properties width. To reproduce the automated checks, run `python scripts/verify_editor_batch.py --plan --areas main-menu-layout main-menu-containers main-menu-container-surface --feedback`, then the same command without `--plan`. The broader product goal remains stopped at the linked handoff.
