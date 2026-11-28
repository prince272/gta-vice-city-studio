# Studio performance measurements

## Scope and method

These measurements cover the original Studio editor during the Main Menu stopped-editor stage (`MENUPAGE_START_MENU`). The host ran Windows 11 Pro build 26200 on an Intel Core i7-9750H with 16 GiB RAM. The isolated probes used Node 26.13.1 and Python 3.15.2. The baseline source was Git `d6c40ec7dcab2ea3f8fa7aafb577ecf51b5d5678` and the comparison source was the working tree. Small samples, filesystem caching, CPU scheduling and other local verification work can affect elapsed times.

- Use an Electron or Chromium trace to separate the main and renderer processes, identify long tasks and compare rendering, style and layout. Record the viewport, zoom and profile configuration with both journeys. [Electron performance](https://www.electronjs.org/docs/latest/tutorial/performance) · [Chrome DevTools runtime performance](https://developer.chrome.com/docs/devtools/performance)
- Capture React commits from a profiling build and compare the same subtree and interactions. React profiling adds work and timing comparisons need the same profiling settings. [React Profiler](https://react.dev/reference/react/Profiler)
- Track end-to-end, app, verifier and fixture timing independently. `scripts/profile_editor_run.py` reads the native run receipt and samples. The Node and Python commands below isolate workspace validation and authoring from Chromium, the IPC bridge and native screenshot work.

## Workspace draft validation

Each renderer workspace update sends its draft state through `documentWorkspace`. Before the change, Electron’s main process rebuilt property lookup tables for every instance, then checked all registered numeric and colour fields even when almost every owner had zero draft fields. The large Node CPU profile attributed substantial time to `restoreNumberDrafts`, `isChoice`, `restoreColourDrafts` and the instance catalogue builder.

Studio now derives each preset’s immutable field list once per process and checks fields only for owners that have drafts. Workspace selection and disclosure checks, the source-first recovery order, owner and state eligibility, choices, draft limits, colour channels and localized wording remain covered by the same validation. This change affects workspace preferences. Installation journal revisions, pending edits and edit history follow their existing transaction boundaries. [Workspace validation](../src/studio/main/workspace.cjs) · [Workspace suite](../tests/integration/workspace-inputs.test.cjs)

The nine workspace integration checks passed. A separate differential probe matched the previous restoration values and owner and field order across 96 deterministic synthetic navigation and draft states. The probe used all installed presets, the compiled screen catalogue and HUD, valid and invalid drafts, and mixed property kinds. [Differential probe](../out/studio-performance/compare-workspace.cjs) · [Probe result](../out/studio-performance/compare-workspace.log)

The benchmark uses the 41 compiled source screens with 0, 250 or 2,000 synthetic instances and each combination of no drafts or two drafts. Each case warms 120 calls and times 600 validations. The large sparse-draft comparison from the initial Node profile was 38.35 to 8.83 ms median, 73.23 to 13.08 ms p95, and 86.84 to 16.33 ms p99. CPU time over 600 calls fell from 27,281 to 6,688 ms. The median decrease was 29.52 ms (77.0%). These times measure the actual validation function in Node with synthetic inputs. [Initial baseline](../out/studio-performance/workspace-before.json) · [Initial comparison](../out/studio-performance/workspace-after.json)

The repeat with profiling outside the timing loop and native verification active gave a 72.3% median reduction for the large sparse-draft case (62.55 to 17.35 ms), and a 49.6% reduction for 250 instances (11.38 to 5.73 ms). The stock-only timings moved in opposite directions across runs, with the small fixture's CPU time highest during concurrent verification. [Repeat baseline](../out/studio-performance/drafts-before.json) · [Repeat comparison](../out/studio-performance/drafts-after.json)

## Authoring journal publication

The renderer sends discrete committed edits in order, and authoring runs in a separate Python process. A command validates the expected revision under the journal lock, preserves a pending record and previous copy, and atomically replaces the primary. The previous copy used to parse and serialize the complete old journal. The loaded Group and Panel migration also deep-copied the newly parsed project for every edit.

The previous copy now writes the exact checked bytes using the same rename retry as the primary. The JSON decoder still checks the supplied bytes, and the backup is flushed before replacement. The newly parsed record can be migrated in memory before exposing it to callers because the original bytes are retained separately for any migration archive. The pending record, resource publication, revision checks, primary commit point and durability rules remain part of every transaction. The added tests exercise exact prior bytes across Undo and Redo and a failed backup write followed by recovery. [Authoring](../src/services/authoring.py) · [Atomic replacement](../tools/storage.py) · [Journal suite](../tests/integration/test_authoring.py)

Both added checks passed. The exact-copy check failed before the change because the previous serialization normalized previously accepted whitespace. The injected failure check verified that the primary and previous files retain their original bytes until retry publishes the single prepared Undo revision. Run them with `python -m unittest discover -s tests/integration -p test_authoring.py -k previous_record`.

The fixture builds a validated journal by repeating an actual property-set history entry, then alternates the X coordinate across successive revisions. The scripts time 24 in-process transactions after two warmups and 12 subprocess transactions per fixture. In-process CPU time uses the operating system process timer. The subprocess sample includes spawn, imports, decoding, validation, publication and reply serialization. Publication through projection starts at the service’s writing notification and ends when the service returns its UI projection. It includes the three atomic writes and the projection. With these sample counts p99 is the maximum recorded sample. [Authoring baseline](../out/studio-performance/publication-before.json) · [Authoring comparison](../out/studio-performance/publication-after.json)

| Starting history entries | In-process median, before → after | Through-publication median, before → after | Subprocess median, before → after |
| ---: | ---: | ---: | ---: |
| 1 | 233.68 → 106.56 ms | 131.41 → 55.41 ms | 621.30 → 496.17 ms |
| 51 | 184.02 → 144.36 ms | 108.33 → 84.14 ms | 544.61 → 527.97 ms |
| 301 | 256.51 → 215.83 ms | 136.20 → 110.94 ms | 546.04 → 551.56 ms |

The 301-entry workload saved 40.68 ms per in-process edit (15.9%) and 25.26 ms from publication start through projection (18.5%). CPU median fell from 234.38 to 187.50 ms (20.0%). In-process p95 fell from 309.52 to 272.31 ms and p99 from 311.94 to 288.00 ms. The subprocess median increased 5.52 ms (1.0%), so the measured improvement is in service work. The 38 transactions ended at the same revisions with the same history and payload sizes on both candidates. The large fixture’s final primary was 352,294 bytes and its reply was 340,683 bytes.

The eight profiled long-history edits made 24 streamed JSON writes before the change and 16 after. Each edit still made three atomic writes, including one byte copy for the previous record. Cumulative `prepare_publication` time went from 5.132 to 3.687 s. Cumulative Group and Panel migration-check time went from 0.599 to 0.254 s. Use these profiled samples to attribute work and the timed samples to compare elapsed time. [Baseline call profile](../out/studio-performance/publication-before.prof.txt) · [Comparison call profile](../out/studio-performance/publication-after.prof.txt)

## Dense marquee selection

The stopped Design marquee checks visible paths and clips at pointer release. The earlier implementation rasterized each candidate separately and read its covered pixels back. An unclipped axis-aligned rectangle can be included directly when its overlap with the marquee and viewport covers a whole pixel. The same mask check handles clipped paths, rotated or skewed paths, and partial-pixel intersections. The callers still build the same paths and pass them in the same order. [Selection coverage](../src/designer/canvas-selection.ts) · [Design regions](../src/studio/renderer/design-canvas.tsx)

The isolated Chrome `158.0.8127.37` probe on this Windows host alternated baseline `907fe36` and working-tree samples after six paired warmups per fixture. It used an 800 × 600 backing area and 30 timed pairs across three marquee extents. The mixed scene uses 75% axis-aligned rectangles, 15% polygons and 10% clipped rectangles before count rounding. It retained exact selected owner IDs and order in each scene and 301 edge cases, including clipping, tiny slivers, viewport edges and empty intersections. The 250-element mixed scene selected 250, 182 and 111 owners. The 2,000-element mixed scene selected 2,000, 1,442 and 867. [Raw comparison](../out/layout-audit/marquee-current.json) · [Reproduction script](../scripts/benchmark_marquee.mjs)

| Visible elements and shapes | Median elapsed, before → after | p95 elapsed, before → after | Readbacks for full frame, before → after |
| --- | ---: | ---: | ---: |
| 250 rectangles | 6.6 → below timer resolution | 12.1 → 0.1 ms | 250 → 0 |
| 250 mixed | 6.6 → 1.7 ms | 12.2 → 3.0 ms | 250 → 60 |
| 2,000 rectangles | 47.8 → 0.2 ms | 79.5 → 2.8 ms | 2,000 → 0 |
| 2,000 mixed | 43.5 → 12.7 ms | 82.1 → 25.8 ms | 2,000 → 500 |

The 250-element native target remains two refresh intervals for the whole input-to-paint operation. These timings cover the region coverage calculation with prebuilt paths. They exclude scene preparation, selection publication and painting. The 2,000-element case is the isolated scaling probe. To repeat the comparison, use Git, installed Chrome, the locked Playwright package and Node 22.13 or newer.

```powershell
node scripts/benchmark_marquee.mjs 907fe3606234bf979d8fc866dc486ffa49334700 out/layout-audit/marquee-current.json
```

On Windows candidate `f1663a8d`, the normal stopped Canvas Selection journey passed 11 observations in 70.430 s, with zero gameplay starts. It covered multi-selection, marquee membership, transformed clipped artwork, and keyboard and tree selection state. This is native correctness evidence at that candidate. [Canvas Selection feedback](../out/test-runs/editor-only/3a29bbd81ca34af2a21bdd5efd64dad2/canvas-selection/canvas-selection.json)

The Shared Design constraint transaction also reuses each affected screen's hierarchy projection across linked uses. A separate synthetic helper comparison retained exact computed placement records in seven samples. Median preparation at 20 and 80 uses fell from 58.256 to 2.730 ms and from 556.272 to 8.557 ms. This measures helper execution without publication, rendering or user input. [Helper comparison](../out/layout-audit/shared-constraint-preparation.json)

## Native gesture evidence

Both stopped-editor runs used isolated Main Menu leases, 125% Windows scale and 75% canvas zoom. Each passed move, rotate, resize, nudge, cancellation, queued Undo, rejected-save recovery and exact Undo restoration with zero gameplay starts. The original area took 115.938 s (104.360 s journey) and the comparison took 133.336 s (120.666 s journey). The observations are focused feedback at their recorded candidates. [Original run](../out/test-runs/editor-only/8cb86a597b0d48778ba5a69f17d9d20a/report.json) · [Comparison run](../out/test-runs/editor-only/41aa7ca306234ae986706f2f4076fcc5/report.json) · [Original frames](../out/test-runs/editor-only/8cb86a597b0d48778ba5a69f17d9d20a/main-menu-gesture-settlement/main-menu-gesture-settlement.json) · [Comparison frames](../out/test-runs/editor-only/41aa7ca306234ae986706f2f4076fcc5/main-menu-gesture-settlement/main-menu-gesture-settlement.json)

| Gesture | Release to first saved frame, before → after | Sample gap median, before → after | Gap p95, before → after | Gap p99, before → after |
| --- | ---: | ---: | ---: | ---: |
| Move | 747.6 → 1069.9 ms | 6.9 → 6.9 ms | 16.2 → 8.0 ms | 122.5 → 91.9 ms |
| Rotate | 627.6 → 809.8 ms | 6.9 → 6.9 ms | 7.7 → 7.5 ms | 122.1 → 111.2 ms |
| Resize | 704.6 → 830.5 ms | 6.9 → 7.0 ms | 44.8 → 8.4 ms | 101.1 → 128.5 ms |
| Nudge | 780.7 → 773.4 ms | 7.0 → 7.0 ms | 11.9 → 12.4 ms | 93.1 → 102.2 ms |

Move and resize had shorter p95 gaps (50.6% and 81.3%), while three gestures took longer to reach the first saved revision. The candidate combined persistence, inspector and geometry work while portable tests were active. These single-run native observations support the gesture-settlement assertions. An application-wide speedup remains unverified.

The sampler reads pixels and inspects the selection per animation-frame callback. Its gaps include instrumentation and host scheduling. The release interval ends when the saved revision first appears in the canvas. The number of callbacks with gaps above 16.7 ms appears in the profiling command output. Exact dropped-frame counts and uninstrumented pointer-to-paint timings require a Chromium trace.

The paired scope-change paint traces used an 800 × 600 backing canvas. Both recorded cumulative full clears of 20 before the held gesture, 48 while held, 60 at release, 64 after switching scope before acknowledgement and 68 at publication. The restore checkpoint recorded 80 and 84 respectively. These counts describe the recorded checkpoints. The animation sampler observed 12 gaps above 16.7 ms in each run, across 294 and 358 intervals respectively. [Original gesture trace](../out/test-runs/editor-only/8cb86a597b0d48778ba5a69f17d9d20a/main-menu-gesture-settlement/main-menu-gesture-settlement.json) · [Cutover gesture trace](../out/test-runs/editor-only/41aa7ca306234ae986706f2f4076fcc5/main-menu-gesture-settlement/main-menu-gesture-settlement.json)

The follow-up gesture run at `8aa97e28` passed all nine observations in 131.029 s (118.455 s journey), with zero gameplay starts. The four release-to-saved-frame measurements were 911.0, 1,026.2, 879.0 and 1,313.8 ms, in table order. The median sample gaps remained 6.9–7.0 ms, with 15 gaps above 16.7 ms across 415 intervals. [Follow-up gesture trace](../out/test-runs/editor-only/b8669972c4fc42b986b5412d7bb535f8/main-menu-gesture-settlement/main-menu-gesture-settlement.json)

The `e437d601` run also passed all nine observations in 118.512 s (108.013 s journey). Release-to-saved-frame measurements were 652.0, 654.4, 726.9 and 686.1 ms, with 6.9–7.0 ms median sample gaps. Move and nudge were faster than the baseline values and rotate and resize were slower. The change across cutover runs shows why a single release measurement cannot attribute speed to the service changes. [Latest gesture trace](../out/test-runs/editor-only/4d0fca8263d34caea4b426b250bb386e/main-menu-gesture-settlement/main-menu-gesture-settlement.json)

The application-wide review still needs native long-task and React commit traces, event-to-paint measurements during held gestures, startup and resource memory profiles, IPC timing, and sustained large-hierarchy editing. A separate measurement of process startup and service work is needed to evaluate a persistent process and its interplay with asset validation and recovery. Each committed edit uses its own process, publishes in queue order and retains its history step.

Relevant stopped journeys are `main-menu-gesture-settlement` for MENU-07, KBD-07/09, THMB-10 and SHARED-02, `persistence-recovery` for THMB-05 and automatic persistence, and `document-transition` for TAB-03 and KBD-12/13/14. Consult the current handoff for candidate verification status and scope. [Editor registrations](../tools/editor_areas.py) · [Current handoff](continuation.md)

The recovery journey reached retry, reopen and discard, then exposed a Windows path-length failure while archiving unreadable pending bytes. The temporary filename was 279 characters. The same isolated archive reproduced the failure on HEAD and the cutover candidate. Passing the archive destination through the existing Windows long-path helper preserved the primary bytes, archived the exact pending bytes and cleared the marker at the original revision. [Windows receipt](../out/test-runs/editor-only/485fa44f0eda4fe2a49e992efa627650/persistence-recovery/persistence-recovery.json) · [Isolated baseline](../out/studio-performance/recovery-archive-head-red.log) · [Isolated correction](../out/studio-performance/recovery-archive-extended-green.log)

The subsequent Windows journey passed retry, interruption after primary replacement, discard, exact-byte archiving and reopening a saved checkpoint rollback. The fixture opens History and waits for Redo's published revision and Design frame before closing. An earlier attempt closed the test app immediately after clicking Redo and reopened the preceding revision. The accepted-revision result leaves immediate application teardown with queued work as a separate verification case. [Passing run](../out/test-runs/editor-only/576c54d8637a4e27baec79c55a61d7c4/persistence-recovery/persistence-recovery.json) · [Earlier teardown](../out/test-runs/editor-only/5ed14ce91a81499289704ab11b6f5fcf/persistence-recovery/persistence-recovery.json)

The Main Menu stock survey recorded the same 17 owner inspection calls in an earlier Windows run and the cutover run. The inspection subtotal fell from 48.8 to 29.4 s, a 19.4 s decrease. The complete journey fell from 86.528 to 55.102 s. The two runs used different inspector controls and concurrent workloads, so these are recorded journey observations with mixed causes. [Earlier stock survey](../out/test-runs/editor-only/599ec747bc9f41c5ab2f75eadd66e9c2/report.json) · [Current stock survey](../out/test-runs/editor-only/99d83f91a2e746d2bc79346103dec2a8/report.json)

## Reproduce

Run these commands from the checkout under test. Use the same scripts against the archived baseline and working tree, with the output arguments pointing to distinct files. The scripts take their source from the current directory. Use absolute script and output paths when running them from a second checkout.

```powershell
python tools/storage.py
New-Item -ItemType Directory -Force out/studio-performance | Out-Null
node scripts/profile_studio_workspace.cjs out/studio-performance/workspace.cpuprofile
python scripts/profile_studio_authoring.py out/studio-performance/authoring.prof
python tools/studio.py check --suite authoring-journal --suite workspace-inputs --json
python scripts/profile_editor_run.py out/test-runs/editor-only/8cb86a597b0d48778ba5a69f17d9d20a
python scripts/profile_editor_run.py out/test-runs/editor-only/41aa7ca306234ae986706f2f4076fcc5
```

Redirect benchmark JSON output into the appropriate file in `out/studio-performance`. Run each pair back to back on the same host without other benchmarks to investigate close or conflicting samples.
