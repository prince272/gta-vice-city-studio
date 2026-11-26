# Current handoff

## Testing and diagnostics audit · 26 November 2026

Workspace `C:/Users/user/Desktop/gta-vice-city-studio`, based on `master` at `d63bd52`. This tooling request follows the [completed inspector alignment handoff](continuation-through-2026-11-26-inspector-switch.md). The [original product goal](continuation-through-2026-11-25-stopped-phase6.md) stays stopped in Phase 6. Its editor inventory, prior formal attempt and raster defects are recorded there. No later delivery phase was opened.

The audit covers suite discovery and verdicts, live and retained editor failures, affected-area selection, host prerequisites and TXD validation before an authoring transaction. Original requirements touched by the focused host checks are `A/field/sp.loading.outroImage` (Prompt.md 5589), `A/case/ASSET-01` and `ASSET-04` (3712/3715), and the earlier `A/field/menu.borderPolicy` and `menu.xMargin` (4152/4150). These checks witness specific interactions. Formal acceptance of the full original requirements remains open.

[Engineering report, fault cases and measurements](testing-audit-2026-11-26.md) · [Debugging commands](../README.md#investigate-a-failure) · [Local test artifacts](../out/reports/engineering-audit-bhb9w3mn). Use `python tools/studio.py doctor --json` for prerequisites, `python tools/studio.py check --list` for the registry, `python scripts/verify_editor_batch.py --changed` for static impact and `python tools/studio.py triage <run-directory> <area> --json` for an original receipt. Keep failure hypotheses separate from the recorded error and location.

Pinned engine source `acde392e0ba582156fcf516dbaeb73b73adebb3e`, patch `48f0c73e525950e40c969fee990e2693638b7fda24294bcd03b3cd0bfb9fe0d9`, Design WASM `558ba0da08e8f76ed852e78def964a028ae0e6b648565cb175debc1c9ba42668`, retail and QA base `ab9fdbe9adeefbe5dbd398f3057eee2cf0dff5977f1853c4d1305f9390bb4b2a`. The production renderer and guest build took 5.844 s. Combined output `3bc4eb2af0a65844e0c40988dd1a3c677fe05d58fcb7362215b97132b714cccb`, renderer `9f8701478bbd688be8e7a56a53d93d5df9c4680fca4de75d979a55c70ae879ab`. [Build log](../out/reports/engineering-audit-bhb9w3mn/build.log)

The corrupt texture assignment previously saved revision 1 in 34.175 ms. It now rejects the absent pixels at byte 1152, preserves the original journal and accepts a corrected retry. The two-area false cache hit reproduced in 55.61 ms. Historical layout failure took 84.714 s in Studio. Its diagnostic takes a median 210.060 ms and identifies a wait at main-menu-layout.mjs:278:54. General time-to-repair, CPU, memory and token counts are unavailable.

[Final service suite](../out/reports/engineering-audit-bhb9w3mn/verified-services.json) passed all 214 tests across 16 suites in 128.421 s. All 11 host prerequisites, TypeScript, Python compilation and the production build passed. See the engineering report for simulated faults and release limits.

## Verified desktop feedback

[Outro Image and Main Menu Layout](../out/test-runs/editor-only/f68b214794e8443fbb14c19c30566f8d/report.json) passed on `edea532dc4dd64326b6148e892e817824221fed9d59b45fb725de3daf5fbdbcc`. Plan 16.644 s, batch 135.510 s, individual areas 48.972 / 72.733 s. There were 2 / 73 grouped observations, three captures in total, zero gameplay starts and matching player fingerprints. The QA journal still has revision 4224 and digest `9a092ba60ea0369741fa60adf2a28513512e9b96cd3c97f73c179fa82b799639`.

After the offline gate correction, `650752ff42a15bc29970bea2e5c9fb8c414128111d8d0d6bc66699e59f301ea8` retained both matching feedback receipts on their original candidate. The repeat plan took 18.013 s and resume verified both in 22.882 s with zero desktop reruns. Status found 1,626 requirements, 122 registered areas, 2 reusable areas, 0 exact formal areas and 1,044 outstanding editor requirements. [Current status](../out/reports/engineering-audit-bhb9w3mn/requirements.json)

## Next action

To reproduce this tooling checkpoint, run `python tools/studio.py doctor --json` and `python tools/studio.py check --json`. To verify or resume the same host checks, use `python scripts/verify_editor_batch.py --plan --areas outro-image main-menu-layout --feedback`, then the same command without `--plan`. For the original product work, the linked stopped handoff retains the outstanding raster assertions. Gate A and Gate B remain open. Package version is `0.1.0`.
