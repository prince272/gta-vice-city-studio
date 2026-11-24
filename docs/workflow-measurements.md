# Workflow measurements · 24 November 2026

The integration checkout began at `f0ae079` with existing uncommitted sibling-order work. The measured starting candidate was `2d2f8582`. Both 1,431-file installations matched `ab9fdbe9`. The live engine patch matched `7fa88cb4`, together with the pinned nested sources and compiler flags. The saved completion report still named `f584d2b1` and an older patch. Its early-return path had left the previous embedded execution in the current report.

| Measurement | Observed baseline | Revised workflow |
|---|---|---|
| Current handoff | 550,921 bytes, mixed with execution history | 3,092 bytes. The byte-preserved historical handoff is available separately. |
| Resume input processing | Median 26.0 ms to read the four formerly required files and parse the JSON, 4,531,353 bytes | Median 0.11 ms to read the current handoff alone, across 11 warm reads. Requirement lookups and live evidence checks are additional. Human time to resume was unavailable. |
| Interrupted native batch | 16 outputs from 30 scheduled areas, 15 passes and one failure, zero completed group receipts | The latest attempted area is recorded before launch and each completed area receives its own retained receipt. An interruption regression finished the remaining area and preserved the first receipt. |
| Rechecking three areas after an unrelated change | The original validator matched all three on the executed candidate and zero after the unrelated change. Running the complete three-area control took 223.489 s, including 204.015 s inside the native journeys. | Adding the independently developed discovery regression changed the candidate from `a84f5651` to `bbb12723`. All three real receipts validated on their original candidate. Resume took 8.950 s, zero builds and zero native reruns. |
| Placement failure path | The interrupted group reached the stale X control after 104.3 s. Time in earlier passing steps alone was unavailable. | The private diagnostic reached and completed the interaction in 26.6 s before the correction and 17.1 s after it. The timing-sensitive failure did not recur in either diagnostic. The corrected full journey passed in 140.779 s in the control group. |
| Independent work during verification | The old launcher locked batches in one checkout and polled processes. A direct verifier could race acquisition. | A separate worktree ran all 18 private authoring tests and added the historical timing summary during the three-area run. A second native verifier in that worktree exited before launching Studio. |
| Functional requirements per batch | The previous handoff recorded 1,255 working paths against 1,980 Main Menu bindings. Binding paths and completed original requirements have different denominators. | Zero new product features in this workflow task. Three distinct real editor journeys were exercised together. A change in product requirements delivered per session remains unmeasured. |

The control group, corrected Placement diagnostic and historical interrupted group retain their individual observations. [Original validator comparison](../out/reports/workflow-legacy-comparison.json) · [Control group](../out/test-runs/editor-only/3f6b422bae0f4b619353fbdd781299a2/report.json) · [Corrected diagnostic](../out/test-runs/editor-only/diagnostic-42cdad1a544c4fd3ae7a78b9dedb243f/placement-publication.json) · [Historical failure](../out/test-runs/editor-only/73fde6e3924f4c43b82e7b8ebb96e9be/main-menu-placement.json)

## Stable-candidate verification

Two renderer builds covered the build-identity changes. Three stable groups exercised the same three journeys as the verifier changed. The control took 223.489 s, the next took 222.695 s and the final group took 265.360 s. That totals nine native executions, including six repeats at verifier-change boundaries. The last group ran Source in 22.521 s, Game Language in 44.148 s and Placement in 173.471 s. All three passed with zero gameplay starts. From the first migration write to that group’s acceptance was 43 min 11 s, including development, testing and concurrent work. Developer-only time and comparable historical implementation-to-acceptance time were unavailable. [Second group](../out/test-runs/editor-only/0702d7fdbcdc47b7ada433fb3214de8a/report.json) · [Final stable group](../out/test-runs/editor-only/24ee56c4448342cca6115701d6d006e1/report.json)

On the intermediate checkout after the independent embedded test-entry change, direct Python and the npm engine entry both deferred gameplay. That checkout had three reusable editor receipts and zero exact-candidate receipts. The subsequent final group established three exact matches on `87493f32`. The refreshed Main Menu inventory retained all 1,255 working paths and found valid stopped observations for 145 bindings. Broader original requirements remain open.

The impact probe made byte-identical disposable copies of the real candidate inputs, held the measured Windows environment fixed, changed one file at a time and validated the real retained observations. Every changed candidate had zero formal matches.

| Changed input | Stopped area identities changed, out of 45 | Reusable among three measured receipts |
|---|---:|---:|
| Gameplay guest stylesheet | 0 | 3 |
| Product-only verifier | 0 | 3 |
| Placement assertion | 1 | 2 |
| Geometry journey helper | 2, Placement and Sizing | 2 |
| Shared stopped-editor fixture | 45 | 0 |

The guest-only change left the stopped renderer build current and made the whole-product build stale. Reproduce with `python tests/integration/measure_editor_impact.py` after the named three-area batch. The host check fingerprints the actual installations, installed runtime and display. Validation incurs this cost even for a batch with no scheduled native tests. [Measured impact results](../out/reports/workflow-impact.json)

The final workflow checks ran 34 Python integration tests, the focused dependency regression and the Node resource-host test. They include interrupted resumption, failed reruns, missing and modified evidence, missing captures, candidate drift, unknown stage changes and unchanged implementation counts. All passed. Product acceptance remains open.

## Cost of the existing suites

The baseline had 382 historical grouped reports with 718 area executions, 531 passing and 187 failing. Thirty executions repeated the same area and candidate. The reports do not establish which repeats were intentional. The editor registry contains 45 areas backed by 42 entry scripts. Three alternate areas use the output basename to select different assertions, so combining them by script name would discard coverage. Each native area now owns its profile and captures within the group.

Frames had a historical median of 425.5 s across 12 timed passes. Its instrumented run spent 265.6 s on 752 edits through the painted revision. Sizing used 70.0 s for 14 launches with Connect Game. Reconnect, recovery, raster and lifecycle assertions justify keeping those journeys. Mid-batch checks can exercise the corresponding service state or prepare the specific host interaction. Use `python scripts/profile_editor_run.py --history out/test-runs/editor-only` for updated costs. Historical elapsed estimates depend on original file timestamps. [Frames and Sizing comparison](../out/reports/frames-sizing-profile-20261124.json)

The 50 ms stopped-editor and 220 ms embedded polling intervals already end on observed conditions. The tab scrollbar test holds the pointer across its visibility interval, and the embedded paused-state check compares state over time. Removing those waits would change the assertions. The Placement correction waits for its saved revision to reach the painted canvas and targets the editable X input.

The four service suites exercise isolated journals, dictionary data, engine evidence and a read-only loopback host. They run concurrently in separate processes. The shell, named desktop, QA installation and embedded suite share one native verifier owner. Compiled renderer bytes, imported catalogue inputs, services, resources and unknown helpers have conservative shared scope. A changed shared renderer can therefore schedule every stopped journey. The initial migration requires new receipts with measured dependency and environment identities.

## Progress and acceptance

The requirement discovery test checks all 12 phases after moving the source table beyond line 100. All 1,626 original discovered IDs remain addressable. Reviewed runtime-only and Web-only obligations retain their original IDs and final targets. Changed reviewed source reopens the stage decision. The two duplicate historical A-prefixed Web cases reference their identical B obligation. Formal aggregation checks the retained file digests and carries implementation locations forward separately. It checks editor readiness against the original discovery set so adding embedded witnesses cannot reopen the earlier milestone. Unknown Gate A mappings stay open. The 25 earlier incremental witnesses remain separately addressable in coverage.

Use `python tools/studio.py status A/field/core.parent` for implementation counts, mapped areas and evidence state. Use `python tools/studio.py verify --gate final` for the product decision. The runner preserves the prior report and writes an incomplete decision before reading or executing the new candidate. Gate A still requires the entire stopped inventory and embedded evidence. Gate B still requires the independently served deliverable.
