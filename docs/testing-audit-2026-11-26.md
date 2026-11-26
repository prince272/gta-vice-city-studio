# Testing and diagnostics engineering report

## Scope and architecture

The audit began on clean `master` at `d63bd52`, private package version `0.1.0`. The active work concerns verifier reliability and connected texture validation. The broader product goal was stopped during Phase 6. The repository has no tracked GitHub Actions workflow, release tags or separate changelog. This report records the local engineering changes.

Electron main owns the Windows desktop, native pickers, IPC and game-view lifecycle. The sandboxed preload connects the React Design renderer to main. Python validates the selected installation, parses resources and applies revision-checked transactions in the per-installation authoring journal. The compiled Design presenter can run with gameplay stopped. Play Game uses a separate guest, a session-scoped loopback resource host and the patched reVC WebAssembly build. The host integration test reads real GXT bytes. The presenter tests load the compiled Design WASM. Journal and fault-injection tests use temporary stores. Archive and TXD support serves the editor’s asset readers. This audit did not establish a general map editor, archive author or mod installer.

| Existing tool | What it establishes | Boundary |
| --- | --- | --- |
| `tools/studio.py status`, `main_menu_inventory.py` | Original requirements, staged mappings, binding inventory and retained evidence | Implementation and formal verification are separate fields. |
| `installation.py`, `storage.py`, `candidate.py`, `engine_evidence.py` | Resource hashes, disk preflight, build inputs and outputs, pinned source and evidence files | Storage preflight writes a ledger. Environment presence alone cannot establish integrity. |
| `verify_editor_batch.py`, `editor_evidence.py` | Single-desktop scheduling, dependency-aware receipt reuse, per-area observations, PNGs and player fingerprints | A formal run requires an exact candidate and formal receipts. |
| `studio.py diagnose`, `profile_editor_run.py` | Reproduce a supported stopped interaction or inspect retained durations | A historical duration or stack frame alone cannot establish a product cause. |
| `studio.py verify`, `product_gate.py` | Match requirements and evidence to the editor, embedded game and eventual Web ZIP gates | Editor prerequisites precede gameplay. Gameplay and independent export require their own host evidence. |

The existing guest logs a session identifier, redacts the loopback token and signals the shell on renderer loss. The new diagnostics cover test process exits, evidence and supported prerequisites. Whole-application crash dumps, game crash reproduction, leak profiling and cross-version compatibility remain unmeasured.

## Findings and repairs

Frequency below refers to the observed trigger or fixture population. User-session incidence is unknown.

| Priority / severity | Trigger and impact | Confirmed cause and repair |
| --- | --- | --- |
| P1 / high | 8 of 10 corrupt TXD fixtures passed validation. Two malformed structures raised an internal iterator exception. One isolated assignment saved revision 1 with missing pixels. | `textures()` stopped after the native header. The reader now validates palette bounds, mip sizes, nonzero dimensions and available data before permitting a save, and identifies the failing byte offset. The installation inventory attaches the TXD filename to a format error. All ten cases now give the expected validation error. Four valid controls decode. A corrected assignment succeeds after a rejected write with identical journal bytes. |
| P1 / high | Four dependency patterns let an affected stopped area or an installed host package escape its previous fingerprint. | The literal-prefix import expression and three other host/helper forms fell outside reference detection. The area selector and receipt keys now share the same dependency graph. Computed imports conservatively widen the dependency set. Git selection accounts for stage, working copy, additions, deletions and both sides of renames. |
| P1 / high | Eight different explicit failure fields could coexist with a recorded pass. A valid JSON array crashed receipt validation. | Readers trusted the outcome string and assumed an object. Live collection and reuse now check the object, strict integer zero starts and explicit failure fields. Retained passes also require matching archived receipts and capture contents. None of 119 examined historical passing observations carried one of those failure fields. |
| P1 / high | A malformed child observation or missing child executable left an ordinary failure marked Running. A standalone diagnostic could accept JSON false as zero. | The runner now checkpoints recognized launch, observation and artifact failures. Interruption still records the start checkpoint. Malformed input and absent observations never prove zero starts. |
| P1 / high | The standard suite omitted 3 of 11 existing test files. An all-skipped Python suite returned 0. Node reported a synthetic file test as a pass for an empty module. | The new registry covers product and verifier suites and checks for unregistered tests. The runner evaluates framework counts, skips and incomplete summaries as well as the exit code. A child launch failure is recorded alongside independent results. Product gate service witnesses require a passing verdict. |
| P2 / medium | Investigating a real 84.714-second layout failure required opening a 13,929-byte observation with DOM state and local paths. | Historical triage binds the original receipt and observation and extracts known error categories, reviewed frames and mapped fields. The first recorded wait expired at `tests/e2e/main-menu-layout.mjs:278:54` after 54 observations. The log establishes the timeout. The earlier repair and its UI proof are in the [inspector handoff](continuation-through-2026-11-26-inspector-switch.md). |
| P2 / medium | No single read-only command distinguished missing prerequisites, lock drift and a stale renderer before a host run. | `doctor` checks the Windows build, Python and Node versions, build-tool availability, direct npm resolutions, Git pins, required retail/QA/output paths and the renderer build identity. It reports the method used for each conclusion. |

Implementation is in `tools/service_checks.py`, `project_health.py`, `editor_triage.py`, `editor_evidence.py`, `installation.py`, `studio.py`, `product_gate.py` and `scripts/verify_editor_batch.py`. Regression files are discoverable with `python tools/studio.py check --list`. No dependency install, new external service or automatic repair executor is required. The [investigation guide](../README.md#investigate-a-failure) explains test selection, escalation and how to record failed attempts.

## Measurements

Windows build 26200, Python 3.15.2 and Node 26.13.1. Comparisons below use the same workstation. Different fixtures measure different parts of the system.

| Workload | Before | After |
| --- | --- | --- |
| Four dependency faults, five paired runs | 0/4 detected, median 35.5 ms | 4/4 detected, median 35.2 ms. Both identified the same 807 installed dependency files on this host. |
| Computed-import false reuse, two-area fixture | Reproduced in 55.61 ms | Changing the imported entry invalidates both the entry and its caller. |
| Same loopback resource-host test, five alternating pairs | 267 bytes, 11 lines, median 391.6 ms | 40 bytes, one line, median 400.7 ms. [Paired timings](../out/reports/engineering-audit-bhb9w3mn/paired-host.json) |
| Installed textures, 21 dictionaries, 94 rasters, 5,792,968 bytes | 0.331 ms median per corpus | 0.426 ms median. Nine alternating rounds, 200 iterations each, data preloaded. Metadata matched for every raster. The additional bounds checks cost 0.095 ms per corpus. The installed empty SPLASH3 dictionary still reports its existing error. |
| Retained layout failure, seven fresh processes | Profile 115 bytes / 131.382 ms for the three-area timing summary. Reading the raw observation took 50.446 ms. | Triage 1,075 bytes / 210.060 ms. It checks evidence integrity and identifies the source frame. Output is 92.28% smaller than the raw observation. |
| Three changed paths, 122 registered areas | Manual area selection | A read-only plan recommended layout, placement and sizing. Three timed scans took 154.3, 151.6 and 160.2 ms. |
| Host preflight | Separate commands | 11 checks including 25 direct npm packages. Five new processes produced 1,631 bytes each in a median 490.522 ms. |

The original eight-suite command ran 154 tests in 133.895 s and printed 3,100 bytes. Real Connect service validation read 1,431 installed files in 2.025 s and retained the installation identity and protected journal. The corrupt assignment previously reproduced in 34.175 ms. The audit provides no population estimate for flakiness, general false-positive rate, coverage percentage, total debugging time saved, token usage, peak memory or CPU usage.

## Reproduce the diagnostic checks

```powershell
python tools/studio.py doctor --json
python tools/studio.py check --list
python tools/studio.py check --suite service-checks --suite focused-acceptance --suite editor-triage --json
python tools/studio.py check --suite editor-change-impact --suite editor-batch --suite project-health --json
python tools/studio.py check --suite texture-validation --suite splash-asset-index --json
python scripts/verify_editor_batch.py --changed --paths tests/e2e/geometry-field-journeys.mjs tests/e2e/main-menu-layout.mjs src/studio/runtime-host/guest/boot.ts
python tools/studio.py triage out/test-runs/editor-only/9dcf0ab8dc454dc4bdfad553b2c32241 layout --json
python tools/studio.py triage out/test-runs/editor-only/9f5cdc217848469fa038941ad110dfa0 layout --json
```

On this checkout the two historical triage commands should exit 1 and 0, respectively. Their original observations must be present. For a portable simulation of those paths, run the editor-triage suite. Test suites with live source, build or installation dependencies require this checkout’s local inputs. The service checker only executes registered commands. It reports unregistered test files for review during a full check.

The release sequence starts with service regressions, type checking, a production build and stopped host feedback. At the editor milestone, run the full candidate-bound stopped inventory before embedded verification. Gate B requires the accepted revision in an extracted Web ZIP on an independent HTTP host. [Gate procedure](../README.md#feedback-loop-and-acceptance-evidence-across-all-phases)

## Final service test results

All 214 tests passed across 16 suites in 128.421 s with zero unregistered test files. The original run covered 154 tests in eight suites. The workloads differ, so these totals establish additional coverage and elapsed time for each run. They do not quantify a speed improvement. [Final service results](../out/reports/engineering-audit-bhb9w3mn/verified-services.json) · [Elapsed time](../out/reports/engineering-audit-bhb9w3mn/verified-services-timing.json) · [Original output](../out/reports/engineering-audit-bhb9w3mn/check.log)

| Suite | Status | Tests | Child elapsed |
| --- | --- | ---: | ---: |
| inspector-presentation | PASS | 5 | 1.683 s |
| engine-evidence | PASS | 3 | 20.820 s |
| splash-asset-index | PASS | 1 | 0.665 s |
| navigation-graph | PASS | 5 | 0.799 s |
| container-presentation | PASS | 8 | 0.616 s |
| authoring-journal | PASS | 125 | 128.097 s |
| gxt | PASS | 6 | 6.995 s |
| host-resources | PASS | 1 | 0.798 s |
| menu-sizing | PASS | 1 | 1.875 s |
| texture-validation | PASS | 3 | 1.018 s |
| focused-acceptance | PASS | 18 | 6.215 s |
| editor-batch | PASS | 8 | 1.677 s |
| editor-change-impact | PASS | 7 | 3.112 s |
| editor-triage | PASS | 12 | 1.752 s |
| service-checks | PASS | 7 | 5.144 s |
| project-health | PASS | 4 | 1.620 s |

All 11 read-only environment checks passed. Python compilation, TypeScript type checking, whitespace checks and retained-evidence integrity checks also passed. The fault regressions cover malformed observation types, lost captures, redirected paths, dependency drift, journal preservation and non-disclosure of arbitrary child errors. These checks apply to this Windows host and the named inputs. [Environment report](../out/reports/engineering-audit-bhb9w3mn/health.json)

## Native verification and release

The named Vice City Studio desktop ran two sequential feedback journeys through Connect Game on candidate `edea532dc4dd64326b6148e892e817824221fed9d59b45fb725de3daf5fbdbcc`. The plan took 16.644 s and the batch took 135.510 s. Both receipts recorded zero gameplay starts, matching player fingerprints and unchanged area dependencies. The QA journal remained at revision 4224 with SHA-256 `9a092ba60ea0369741fa60adf2a28513512e9b96cd3c97f73c179fa82b799639`. The formal editor receipt retained SHA-256 `96c13e53308f71a768cd10a4e2c2428351c4abc8d9d79e2e2a04a7e1bcaf279b`. [Run report](../out/test-runs/editor-only/f68b214794e8443fbb14c19c30566f8d/report.json)

| Check | Status | Evidence |
| --- | --- | --- |
| Outro Image | PASS | 48.972 s, two grouped observations, one capture. Selected a stock texture, compared pixels, reopened, reset, used Undo and Redo, then imported a PNG and verified its pixel value through reconnect. |
| Main Menu Layout | PASS | 72.733 s, 73 observations, two captures. Includes saved border policy, original and modified switch layout and the zero Text Margin hint. |
| Tool fault injection | SIMULATED | Disposable journals, invalid TXDs, skipped/empty suites, missing child executable, interrupted/contradictory receipts, changed dependencies, package drift and redirected paths. Their test verdicts are in the service report. |
| Historical layout incident | FAIL | Original run `9dcf0ab8dc454dc4bdfad553b2c32241` recorded the timeout. The later historical run `9f5cdc217848469fa038941ad110dfa0` returned PASS under the same triage command. |
| TypeScript, Python compilation and production build | PASS | TypeScript emitted no errors. Vite produced renderer and guest in 5.844 s. Build output contains chunk-size guidance and 447 module-directive warnings. [Build log](../out/reports/engineering-audit-bhb9w3mn/build.log) |
| Remaining 120 stopped areas, embedded gameplay, extracted Web ZIP | NOT RUN | The two journeys are focused development feedback. The original product stop and ordered host prerequisites still apply. |
| Product release | BLOCKED | Gate A remains incomplete and Gate B deferred. The formal decision was not reissued for this tooling audit. |

The package remains private at `0.1.0`. Existing local production artifacts are under `out/studio-build/renderer` and `out/studio-build/guest`. Nothing was tagged, packaged for distribution, pushed, published or deployed. The gate now checks for unregistered tests before service or shell execution once its editor prerequisites are met. Ordinary service checks report executed assertions. A formal service witness also needs the script and declared implementation hashes.

**Final status — PARTIALLY VERIFIED.** The changed diagnostic commands, suite runner, texture reader and stopped host feedback have measured test results. The gate-side registration and missing-input decisions have isolated regression evidence. End-to-end execution of the formal release path awaits editor acceptance. On the final tooling candidate, status counted 2 reusable feedback areas, 0 exact formal areas and 1,044 outstanding editor requirements, including earlier failed or stale observations. The offline gate correction left both native feedback receipts reusable on their original candidate. The resume command validated them in 22.882 s. [Requirement status](../out/reports/engineering-audit-bhb9w3mn/requirements.json) · [Receipt reuse](../out/reports/engineering-audit-bhb9w3mn/reuse.log)

Remaining work includes the full stopped-editor inventory when the product goal resumes, embedded-game behavior on that authored revision, and independent Web ZIP verification after Gate A. The project has no hosted CI run for these changes. A Windows CI job could run the isolated verifier tests while the single-user desktop remains dedicated to native acceptance. Parser compatibility was checked against generated failure cases and the installed classic PC dictionaries. Other editions and interrupted native process trees require their own evidence.
