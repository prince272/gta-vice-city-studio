# Current handoff

## Stopped at the user's request · Phase 6 Main Menu

The user cleared the product goal on 2026-11-26. The Windows feedback batch, isolated setup verification and three private workers stopped. No verification process owns the shared desktop. No gameplay started. Both gates are open. Preserve the current working tree, the private checkouts and the receipts. Resume only on a new instruction.

Working tree `C:/Users/user/Documents/GitHub/gta-vice-city-studio`, master at `60af59a3314e6d9259fc06ed60726ab675b1bbb8`, uncommitted artwork, scoped wording Reset, numeric drafts, tests and requirement mappings. [Workspace instructions](../AGENTS.md) · [Windows verification commands](../README.md#verification) · [developer guide](development.md) · [protected inputs and source identities](continuation-through-2026-11-26-bootstrap.md). Preserve caption-local language-specific Text Mode, shared wording/font/colour and Original or Creation Defaults.

### Stopped Windows feedback

[Run report](../out/test-runs/editor-only/07342398c06a48a18f121f11c3008f8f/report.json), candidate `9402d2cbe9bff78a5d0693383f4e50c54e791fc80ab1d791ced025932252a74b`. Compiled Studio `5e80cf0cf59eb49175de32a91a2cbbc734552b891d4655f38150abb9ba3507f2`, renderer `bfe05a337216e988ea93042fd598216d7c3811a3ff730b18ab58835e9266affa`. Approximately 56 min from 11:48 UTC to interruption. Exact completed-batch time unavailable.

| Area | Finalized feedback |
| --- | --- |
| Artwork layout | Passed 91 checks in 375.426 s |
| Artwork UV | Failed after 153 checks in 525.447 s |
| Artwork sampling | Passed 63 checks in 456.010 s |
| Artwork composition | Failed after 43 checks in 355.919 s |
| Source Size | Failed after 12 checks in 493.852 s |
| Artwork mask | Passed 25 checks in 693.386 s |

All six finalized receipts record zero gameplay starts. The [Main Menu Button sidecar](../out/test-runs/editor-only/07342398c06a48a18f121f11c3008f8f/main-menu-button/main-menu-button.json) recorded 131 checks and zero starts. Its receipt was still Running when interrupted. Shared wording, local modes, shared padding, numeric presentation and appearance were not run in this batch. Matching candidate-bound formal acceptance is outstanding. The [prior caption run](continuation-through-2026-11-26-local-caption-modes.md) remains historical.

### Retained implementation and reproductions

The [artwork integration record](continuation-through-2026-11-26-artwork-integration.md) includes the original patch hashes, 33 mappings, 18 stock glyph and 30 state/arrangement comparisons, numeric recovery and private wording Reset. Its presentation comparison also retains the separate 370 ms appearance failure. [Last active handoff](continuation-through-2026-11-26-artwork-followups.md) · [earlier receipt investigations](continuation-through-2026-11-26-artwork-validation.md).

- **UV.** Twenty preview/cancel cycles reproduced the full-frame difference in 11.908 s with unchanged draw calls. Explicit canvas readback settings preserved the original stock raster. The strengthened private journey passed 165 checks, 75 revisions and zero starts in 237.139 s. Both saved and reopened PNGs match SHA-256 `af469e5d9b2a101a9efecc1b4d04ac4a55d38f0f93e7f445314e548b72c69578`. [Observation and linked-owner evidence](../out/reports/phase6-main-menu-artwork-integration/followups/uv-readback/receipt-full.json).
- **Composition and Source Size.** Explicit local/shared inspector scopes passed 15 private checks following the missing Edit Shared control (2.5 s wait). An unassigned third Button incorrectly kept the dimensions readout. Reproduced in 178.202 s and passed the same 12 checks after correction in 157.183 s. [Private replays](../out/reports/phase6-main-menu-artwork-integration/composition-replay).
- **Follow-up source.** The [isolated integration checkout](../out/phase6-main-menu-language-followup) contains the private fixes, including GXT identity and unique destination captions, source font scales, state-dependent hit/padding/sizing, hierarchy focus and invalid Rename, contextual Action cancellation, parser-based dependency scanning, document restoration and workflow labels. The latest scoped authoring suite passed 133 tests, GXT 20. Combined previous-screen provider observation passed 30 projections. Conditional Quit branch authoring and TanStack virtualization are still in separate private development copies. [Manifests](../out/reports/phase6-main-menu-artwork-integration/followups).
- **Hierarchy.** Grouped layout tooltips and accessible descriptions omitted their workflow. The four workflow headings, Start Game source row and unaffected tabs passed privately after using the presentation tree's parent. A subsequent Reveal observation had keyboard focus on the logo outside the visible scroll region. Two ordinary replays failed, whereas an instrumented replay scrolled to it. Cause unresolved. [Stopped renderer evidence](../out/reports/phase6-main-menu-artwork-integration/candidate-replay). Do not credit the full journey as passed.
- **Fresh setup.** `C:/Users/user/vcqa-su5sy97c` used independent retail, npm ci and the pinned parser. Engine build passed in 2,119.663 s. The catalogue generated 41 layouts and 152 static rows, the Studio build passed in 8.580 s, QA preparation in 74.245 s and doctor in 1.570 s. The service run was interrupted. [Steps and logs](../out/reports/phase6-main-menu-artwork-integration/fresh-setup/steps.json). A subsequent changed dependency lock requires clean setup verification.

### Next action if resumed

Inspect the two working trees and the retained private manifests. Run `python tools/studio.py doctor`, `python tools/studio.py check --list` and `python tools/studio.py triage out/test-runs/editor-only/07342398c06a48a18f121f11c3008f8f main-menu-button --json`. Integrate reviewed private changes into the working tree, replay the three repaired areas and investigate Reveal in isolation. Run applicable services, TypeScript, build, doctor and `python scripts/verify_editor_batch.py --changed` before the receipt-aware grouped feedback plan. Preserve the private candidates and original IDs. Complete Main Menu and all stopped areas on one formal candidate before connecting to embedded gameplay. Only after Gate A, implement and verify independently hosted Web ZIP for Gate B. The final product criterion remains `python tools/studio.py verify --gate final`.
