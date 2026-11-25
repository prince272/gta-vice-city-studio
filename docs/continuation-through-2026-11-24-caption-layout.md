# Current handoff

## Main Menu editor · 24 November 2026

Workspace C:/Users/user/Desktop/gta-vice-city-studio, branch master at ca9e25f16a78b0ef94e67aa61275b50ee3ae9320. Changes are staged and unstaged. Delivery phase 6 (Prompt.md lines 53–57) uses the technical Phase 7 family catalogue. Finish Main Menu first, then all remaining editor owners, families and Studio surfaces through delivery phases 7–10. Gate A remains incomplete; Gate B is deferred.

## Retained inputs and receipts

Retail and isolated QA resources share SHA-256 ab9fdbe9adeefbe5dbd398f3057eee2cf0dff5977f1853c4d1305f9390bb4b2a (1,431 files, 1,723,725,559 bytes). Pinned reVC acde392e0ba582156fcf516dbaeb73b73adebb3e, patch 48f0c73e525950e40c969fee990e2693638b7fda24294bcd03b3cd0bfb9fe0d9, Design WASM 558ba0da08e8f76ed852e78def964a028ae0e6b648565cb175debc1c9ba42668. Prompt SHA-256 5655b648ed9a6165cbcd853625657b28e0e1cf219c8fa43b20253eea9925f7da. The source refs in docs/coverage.json and four catalogue tables now resolve all 24 original family IDs. The historical product-evidence specification and original candidate receipts are retained.

[Stopped Windows feedback](../out/test-runs/editor-only/ae7efeb2fbfe4ab592119675d1277674/report.json) took 376.905 s across areas. Renderer d590d1ee7a720c0dc0b207a6835f5a71ea5ed1d50f7859a3be286d492f08d194. All four recorded zero gameplay starts and matching before/after player fingerprints. No area input changed during its run. The editor-feedback index holds the exact original per-area observations; these are development receipts.

| Area | Outcome | Steps recorded | Seconds | Executed candidate |
|---|---|---:|---:|---|
| main-menu-containers | Failed | 75 | 106.316 | `9f0008e61f2ba8ead31d5bd6a7d4d1a20b7723b98e3958b53cfd592ab7744918` |
| main-menu-container-surface | Passed | 86 | 96.011 | `ac1aaae369a6ceb97e17e2d62bf9fe2170d920b39d11f1a66689ad5be560aa78` |
| container-flow | Passed | 89 | 113.861 | `ac1aaae369a6ceb97e17e2d62bf9fe2170d920b39d11f1a66689ad5be560aa78` |
| shared-caption-metrics | Passed | 41 | 60.717 | `f737a6d7d397513c583b1f03a00fe8464a8a4f3bfd0c74ab6e8f19bfc9c94fc4` |

The stock logo preserved exact pixels, geometry, picking and focus after nested rotated reparent, Undo and Redo. Its earlier ten-pixel change on one row came from rounding fractional transforms. The rotated pink child previously sampled under the stock logo; moving the fixture let both probes read #F22BA1. Container group opacity now composites the complete subtree once, including a stock child. The Windows surface journey verified the overlapping children, 0/50/100%, zero-opacity picking, sibling fidelity, reopen, Reset, Undo and Redo. A private headless native/double-resolution pixel check measured maximum channel midpoint error 0.5 in 2.113 s. Private report at out/test-runs/private-container-group-opacity/f592839aceedc014949a7ce30021d9236d7529b7a0843dc0faaa5c97717d7fc9/observation.json. Earlier candidates and failures are in [checkpoint history](continuation-through-2026-11-24-container-layout.md).

## Current work and open assertions

* **Containers.** A/family/panel and A/family/container-group-presets govern optional surface and hierarchy on the single Container type. Original A/field/core.parent, core.order, layout.x, layout.y, layout.overflow, surface.opacity and transform/selection cases still require their applicable hosts. Earlier failure after 106.316 s at revision 72: create outer at (123.46,55), rotate 31 degrees, add inner at X 27 and rotate -15, reparent stock logo, Undo/Redo, drag outer (-18,+12). Saved XY and a top-left pivot held the bounds still during the gesture. The working-tree correction uses gesture XY and the painter's center pivot. [Rerun](../out/test-runs/editor-only/2c346ad509d44c0683df0f21c9806c40/main-menu-containers/main-menu-containers.json) passed all 141 checks in 169.653 s at candidate d967563aab632d103d8f5f2443d9518ada1144d8dbe9f0341ed64a311716b4ee, including later subtree, multi-selection and target restoration. Zero gameplay starts.
* **Caption metrics.** A/field/text.scaleX, scaleY, charSpace, lineHeight, lineSpace, slant, slantRefX, slantRefY, A/field/core.shared, A/case/SHARED-02. Implemented shared controls and numeric precision; seven new metrics exercised on two linked multiline Button owners. Service fixtures also exercise Heading, Text, all stock rows, Button and Menu Text, invalid line distance, inactive slant, incompatible HUD, per-owner baselines, concurrent/history validation and reconnect. Windows observed distinct ink samples, drafts, cancelled/rejected edits, one commit, local override and scoped restoration. Keep state-specific Font Size vs linked content hit bounds open.
* **Six caption layout properties.** A/field/text.align, text.wrapRule, text.wrapLeftPath, text.wrapCenter, text.wrapRightPath, text.proportional, A/field/core.shared and A/case/SHARED-02. Controls, setters, drafts, live per-owner rendering, overrides and contextual Reset are in the working tree for the Heading, Text, source rows and authored Buttons. Active wrap boundaries validate at each source-local anchor after reparenting. Service checks cover dormant/invalid values, atomic Reset and persistence. The Windows journey for two linked owners passed 46 recorded checks in 73.154 s on the current batch, with zero gameplay starts. The corresponding B fields await independent export.
* **Inventory and checks.** 1,417 of 1,980 stock Main Menu bindings implemented across 17 owners. Full working-tree check passed 52 authoring, six GXT, eight presenter, three engine evidence and one host checks. The 16 acceptance-ordering, eight batch CLI and four discovery tests passed. TypeScript and Vite builds passed. New renderer 8a511658fa14b581ddb3dce12f927063b164e6296e4b3f18c649b370a807d449. Studio c1d3c9206a915f094f91868a9b2cd6a8751ca3f6bcd9dfad32e2b2d95fc74bc1. Older development passes and interrupted or failed newer attempts now remain chronologically distinguishable across the separate feedback and formal indexes.
* **Parallel private work.** Shared Font Size and state-specific Button input bounds need a normal and state measurement for each affected Content user. The next caption effects batch covers the background, glyph shadow, outline and independent second Heading pass. Private preparation is outside the active desktop inputs.

## Exact next action

Inspect the five-area [working-tree batch](../out/test-runs/editor-only/2c346ad509d44c0683df0f21c9806c40/) and docs/local-state/editor-feedback.json as each area finishes. Its starting candidate is d967563aab632d103d8f5f2443d9518ada1144d8dbe9f0341ed64a311716b4ee. Elapsed time and latest failure reproduction time remain unavailable until observed. The inventory and pre-host checks above are complete. Commands to reproduce the current batch follow.

~~~powershell
python scripts/verify_editor_batch.py --plan --areas main-menu-containers shared-caption-layout main-menu-container-surface container-flow shared-caption-metrics --feedback
python scripts/verify_editor_batch.py --areas main-menu-containers shared-caption-layout main-menu-container-surface container-flow shared-caption-metrics --feedback
~~~

One desktop owner, ordinary Connect Game to the private leased fixture, gameplay stopped. On failure retain actual observations, identify fixture/product/runner cause, fix and re-plan. Continue eligible implementation with active inputs frozen. At stable milestones complete candidate-bound acceptance, then the entire stopped editor inventory before real Play Game, parity and Gate A. Begin Web ZIP only after Gate A. The product goal closes only upon python tools/studio.py verify --gate final verifying both gates.
