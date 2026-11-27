# Developing Vice City Studio

Controller Setup, Keyboard Controls and Mouse Settings share a stopped Control Method sample. In Controller Setup, enable **View Options → Interaction Preview**, focus the method row and press Left or Right. Redefine Controls opens the selected keyboard layout. The [Controller Setup fields and restore behavior](input-validation.md#keyboard-controls) refer to the same source setting. The registered `controller-setup` journey is reserved for the completed editor candidate.

Mouse Settings uses the connected source menu, bundled faces and localized value labels. Open **View Options → Mouse Settings Sample** to change sensitivity, controller method and the three switches in isolation. **Interaction Preview** routes canvas pointer and keyboard input into the sample. In Elements, expand Mouse Sensitivity and select **Segments** to edit the saved meter geometry and colours. [Input domains and reset rules](input-validation.md#mouse-settings-and-segmented-meters)

Display and Audio sliders use the same Segments inspector. Select **Continuous** under Slider Appearance for a solid track. In Image Resource, choose the track, fill or thumb artwork. A linked Slider design can supply the same geometry, colours and artwork across screens. [Shared meter properties](../resources/catalogue/setting-bars.json)

The [accepted icon set](../branding/README.md) includes the platform exports and their checksum list. The [application icon guide](studio-brand.md) covers the SVG master, reproducible Windows resource, palette extraction and shell verification.

Start a new Windows checkout with the [setup commands](../README.md#run-the-development-build). The [fresh-setup verification record](setup-verification.md) includes two checkout tests and the failures they exposed. To resume development, read the [current handoff](continuation.md), inspect `git status --short --branch`, and look up the batch's original IDs in [Prompt.md](../Prompt.md). The handoff records which host actually observed each result. The [history index](history/README.md) explains how to find earlier decisions.

A read-only Studio journey can still migrate an older installation journal during Connect. The tab, source-readout and Design text-density runners use independent stock QA fixtures for both first connect and relaunch. They verify the fixture and parent journals independently.

Use the stopped `linked-image-precision` area for existing full-precision Main Menu geometry. Its independent fixture links the Background Image to a saved Image definition. The settled Y control shows 14.25 px for a stored 14.25467. The journey follows a horizontal drag, nudge and right-edge resize through the saved journal, preview, Undo/Redo, reopen, a subsequent shared Y edit and Reset to Shared. `background-position` covers original coordinates and rotated or reflected parents. The authoring suite also exercises single and grouped edits on the source logo, inserted Image and Menu Backdrop.

The selected tab joins its panel through the background colour and rounded shoulders. `studio-tabs` checks all four strips in Light and Dark, including keyboard focus. `element-search` switches between Elements and Assets and checks that the header and search stay stationary as virtual rows scroll.

### Add Element

The Elements header and the Main Menu canvas context menu open the same anchored picker. Keyboard users can focus the plus and press Enter. Search Element Types matches eligible preset names, technical types, groups and reusable definitions. Up and Down highlight a result, Enter inserts it and Escape returns to the editor. Each reusable definition offers linked and independent insertion.

The implementation uses the repository's shadcn 4.23.0 Base Nova registry source for `command` and the locked `cmdk` 1.1.1 dependency. Ordinary setup installs it with `npm.cmd ci`. The renderer bundles the component and its MIT notice. [Base Command documentation](https://ui.shadcn.com/docs/components/base/command) · [Generated component](../src/studio/renderer/components/ui/command.tsx) · [cmdk notice](../src/studio/renderer/public/licenses/cmdk.txt)

THMB-10 and ELCLASS-02 require one insertion per activation or completed drop. The stopped `element-search` journey covers focus, filtering, highlighting, cancellation and the context-menu route. The `reusable-insertion` journey covers activation and drag placement against the private journal. Candidate-bound Windows observations and a fresh setup with the updated lock are pending. [Windows setup](../README.md#run-the-development-build) · [Current handoff](continuation.md)

The stopped `element-search` journey checks keyboard focus after revealing a filtered Main Menu selection. Down and Up follow the selected row’s visible neighbors while its inspector and open documents stay in place. The `document-transition` journey inspects a Screen explicitly, reopens Studio with that Screen still inspected, then switches tabs and checks that the prior element returns.

Closing the active Screen waits for a valid property edit that started on blur. If that write fails, the Screen stays open for recovery. Invalid draft text stays in the document workspace and returns when the Screen reopens. The tab strip saves its horizontal position with the installation’s document preferences. Selecting or focusing a tab scrolls its label, Close button and shoulders into view. The [document transition journey](../tests/e2e/document-transition.mjs) includes a failed private journal write and retry for TAB-03/04. The [tab strip journey](../tests/e2e/studio-tabs.mjs) covers overflow, gutter geometry, order and reconnect under TAB-05/06.

In the Elements tree, Space selects the focused instance in the active document. Ctrl+Space toggles membership in a Main Menu selection. Removing the primary instance promotes a remaining member to the inspector and canvas. The `tree-selection` journey edits that remaining instance and follows its original name through Undo, Redo, reconnect and Restore Original Name. The `screen-discovery` journey expands the stock connected catalogue and compares the visible IDs, source entry order and owned-part paths for each registered document.

Grouped layout names retain their owning workflow in the tree tooltip and accessible description. For example, the Save Game workflow owns Alternate Save Failure even though its source title key is `FET_LG`. The `element-search` journey checks all four workflow headings against the compiled source catalogue and opens two distinct Save Game layouts. The `source-names` journey checks mixed-case authoring, saved document names and the original game wording.

Default entry names come from the [reviewed Studio aliases](../resources/catalogue/menu-entry-names.json) and the compiled save-slot or message role. For example, Pause Menu displays Start New Game in Elements while Resolved Caption preserves the installed wording and casing for the active language. To find an occurrence by its technical identity, enter its ID, GXT key or Action enum in Search Elements. When adding a registered menu row, review its default name and run `screen-discovery`, `source-names` and `game-language`.

Elements uses the locked TanStack Virtual dependency for lists over 64 visible hierarchy entries. Headless Tree supplies the logical order, ARIA positions and keyboard focus. The scroll viewport measures the rows and keeps focused, renamed and drag-target rows mounted. The `element-search` check scrolls a filtered hierarchy and uses End, Up and Home across the mounted range. The `element-tree-insertion` journey measures a level-17 insertion line at three pane widths and checks that a drop on a sibling label preserves its parent. Dropping on a visible ancestor guide reparents the element. The journal, reopened order and Reset to Creation Defaults are checked on the same fixture. Studio includes the [MIT notice for both TanStack Virtual packages](../src/studio/renderer/public/licenses/TanStack-Virtual.txt) in the compiled renderer. The development receipt scanner uses the locked Babel parser and its supplied MIT licence.

## Where changes belong

| Location | Responsibility |
| --- | --- |
| `Prompt.md`, `docs/coverage.json`, `Goal.txt` | Ordered phases, original requirements, their implementation and test mappings, and the resumable product goal. |
| `resources/catalogue`, `resources/fonts` | Source-backed field defaults, owners, presets and menus, plus bundled game typefaces. The menu catalogue generator uses the engine's effective compiler flags. Keep its portable outputs in Git. |
| `src/core`, `src/designer` | Shared document model, property semantics, field formatting, presentation and Design adapters. |
| `src/studio/renderer`, `src/studio/preload`, `src/studio/main` | React inspector and canvases, the typed bridge exposed to the window, and the Electron process that owns native windows, installation selection, resources and service calls. |
| `src/services` | Installation validation, authored revisions, history, dictionary publication, imported assets and recovery. |
| `tools/build.py`, `tools/patches`, `src/studio/runtime-host` | Pinned upstream sources and SDK, tracked engine adaptations, the loopback resource server and embedded guest. |
| `tools/studio.py`, `tools/editor_areas.py`, `scripts`, `tests` | Requirement discovery, host boundaries, area registry, candidate-aware feedback and acceptance, service fixtures and Windows journeys. |

Connect Game validates the folder and inventories the connected resources. An edit goes through the Electron bridge to the authoring service with the expected revision. The service validates the owner, field and scope, persists the installation journal, and returns a revision for the renderer to display. Undo, Redo and contextual Reset use the same transaction history. Language resources and font IDs resolve against the connected dictionaries and bundled fonts. A private Design lease has its own writable journal and protected source assets. Play Game passes the authored revision to the embedded guest through the resource host. The stopped-editor milestone precedes embedded verification. Gate A precedes Web ZIP development and independent hosting for Gate B. [Verification workflow](../README.md#verification)

In Actions, choosing Change Menu starts a draft. Escape closes an open Target Screen list. Press Escape in the Actions inspector to abandon the draft and return focus to Action. The journal receives one transaction when a destination is chosen.

### Caption modes and shared wording

Start Game, Options and Quit Game expose independent Horizontal and Vertical Font Scale on their original GXT captions. Both factors accept 0.01 through 16 in 0.01 steps. Their original values are 0.6 and 1. The stock font, caption, shadow and source Action continue through either edit. Content sizing includes the caption and assigned Button Image when checking hit insets in each affected font state. Run `python scripts/verify_editor_batch.py --plan --areas main-menu-stock-font-scale --feedback` for the stopped Windows journey.

Source Size reads the active state's assigned Button Image. Selecting several Buttons shows their common dimensions or Mixed when their images differ in size. Adding a Button without an image hides the dimension readout. The stopped `button-artwork-size` journey checks all three selections.

Before reducing Content padding or returning a Fixed button to Content, Studio checks the caption size and face in each appearance state against the hit insets and rounded corners. The stopped `main-menu-padding` and `shared-caption-padding` journeys exercise rejection, recovery, history and reopen.

The three pages reached from Main Menu expose independent caption wording for each heading and static Menu Text choice. The source catalogue provides their original GXT keys. Each authored caption gets its own publication key, including New Game’s heading and the Main Menu Start Game row, which both begin at `FEP_STG`. Opening the page in Design or sampling it as the previous screen in the Main Menu transition resolves the same caption. Quit Game’s conditional question follows its Before a Game / Game Loaded source key. Each Quit Game sample selects a separate editable caption on the same source prompt. The Before a Game resource starts at `FEQ_SRW` and Game Loaded at `FEQ_SRE`. Each retains its own authored GXT key and language-specific Text Mode. The Message Text Source and the Yes/No Actions keep their source bindings. Creating a Shared Design captures wording from the sampled resource. Applying the design links both resources in one Undo step. A previously applied visual style keeps its original behavior until the author reapplies it. Field Reset operates on the sampled resource and language. Reset to Original on the whole prompt also restores both resources. The previous-screen pass uses that screen’s isolated sample and active dictionary. On Options, the Audio Setup row dims for the unavailable-audio sample. Its helper appears when the sampled focus occupies the audio Action’s slot and that screen’s opacity reaches 255. These provider samples live in the open Studio session. When an older linked style contains a GXT key or fallback that the destination previously ignored, Connect and the saved-project upgrade preserve the original value and its history. The journal retains an exact recovery copy. Reset to Shared applies the definition’s value.

A caption stores its default interpretation in `text.mode` and language-specific choices in `text.languageModes`. An absent language uses the caption’s default, which falls back to its recorded source or creation value. The instance inspector shows the field for that mode. Reset restores the selected language’s Original or Creation Defaults. If a translation is missing, the English or original wording retains its recorded formatting.

A caption Shared Design can supply the GXT key and fallback and can store both literal and formatted translations. Edit Shared exposes each wording field. Each linked caption uses its own mode to select among them. A shared font or colour change still reaches inheriting captions across modes. The one-time schema-1 migration converts historic shared choices and their undo history into local caption values. [Saved-project upgrade](../README.md#upgrade-an-older-saved-project)

**Save Game / Save Message** uses the failed file operation to choose its source text. In View Options → Preview State, Save Failed uses `FET_SG` and `FES_CMP`. Delete Failed uses `FES_DEL` and `FES_DEE`. Each heading and message has a separate wording owner with its own translations, Undo history and contextual Reset. Typography belongs to the visible heading or message. The OK row keeps `FEM_OK` and the source target Choose Save Slot. The stopped preview reads these two key pairs from the standard menu catalogue built from `ProcessFileActions`. [Source extraction](../tools/menu_catalogue.py) · [Windows confirmation journey](../tests/e2e/confirmation-design.mjs) · [GXT publication fixture](../tests/integration/test_gxt.py).

On Load Game / Confirm Load, Before a Game selects `FES_LCG` and Game Loaded selects `FESZ_QL`. On Save Game / Confirm Overwrite, Occupied Slot selects `FESZ_QO`. Empty Slot and Corrupt Slot share the original `FESZ_QZ` resource and its wording. Other standard confirmation, Pause and file operation screens expose their static headings, menu choices and message text in Content. A file status panel measures and paints the active-language caption from its text child. Source-only style links from older projects keep their original wording until a shared wording change or a deliberate reapplication. [File status Windows journey](../tests/e2e/file-progress.mjs) · [GXT journal coverage](../tests/integration/test_gxt.py).

Before committing a wording Reset, Studio measures the chosen Original, Creation Defaults or Shared value in the active language. When a translation falls back to English or its original wording, Design uses that translation’s formatting. Button hit insets must leave a positive width and height after the Reset, including when an unassigned GXT key displays its fallback.

GXT discovery supplies the case-folded language ID and the exact filename. The project keeps its saved language spelling. Design and Find Uses match the discovered ID, and publication writes the discovered filename. If a dictionary changes between opening the Language picker and selecting it, the authoring service checks the current inventory before saving.

Main Menu source rows and inserted Menu Text Buttons start without a Button Image. Assigning an image in any state enables the applicable image layout and sampling controls. The content box reserves enough room for each assigned state image. When typography differs by state, an artwork change also checks the hit insets and corner radii against that state's measured caption.

Unfinished Document Name and Instance Name edits belong to the selected source owner. A conditional Quit Game caption also keeps its draft under the branch's source key and active language. The Electron workspace restores these drafts after reconnect. Escape clears the displayed draft and returns to the saved revision. The installation journal changes only when a valid edit commits.

The common numeric input keeps an incomplete or malformed draft available for correction. Escape restores the settled or mixed value. Valid decimal input, including a paste at the caret, is rounded to at most two decimal places for preview and storage. Source measurements retain their precision.

## Windows editor verification

Studio runs an Electron main process with a sandboxed React renderer built by Vite. The Windows journeys launch the installed Electron executable through Playwright, select the first Studio window, and connect an isolated QA installation through Connect Game. The native file-picker helper identifies the Windows dialog by its owning Studio process. Version pins live in [package.json](../package.json). The [stopped-editor harness](../tests/e2e/stopped-editor.mjs) owns window lifecycle, renderer diagnostics and the zero-gameplay observation.

1. On start or resume, read the [handoff](continuation.md) for open host assertions, original IDs and interrupted areas. Run `python scripts/verify_editor_batch.py --changed` to identify additional affected paths. A clean Git report can coexist with an interrupted or missing receipt. Select the registered areas that exercise the current behavior and saved state. Use the linked [failure investigation steps](../README.md#investigate-a-failure) if the verifier or environment fails.
2. Run the relevant service or renderer checks, then plan the selected native areas. A failed plan exits nonzero. Correct a stale build with `npm.cmd run build` and recheck `python tools/studio.py doctor`. Keep the tested sources, fixtures and build fixed until the batch finishes. The verifier acquires exclusive ownership of the **Vice City Studio** desktop during execution.
3. Run the same area list in feedback mode. The command checks the current inputs and retained receipts, prints the matching and scheduled areas, and runs the necessary journeys. Inspect the exit code and report. Record any reused receipt under its original candidate. Use the same command after an interruption. For formal acceptance at a stable phase boundary, use `--acceptance` with the same area list. Full editor acceptance, embedded gameplay and export have their own milestones.

The planning shortcut applies when every selected receipt can already be ruled out from its recorded outcome or identity. It schedules those areas and prints that host checks are deferred. Execution still samples the live host before the journey and checks the inputs again afterward. If even one pass could match, the planner checks its host dependencies and retained evidence before reporting it as reusable.

For example, when a change affects stock control discovery, run these commands from the repository root. Replace the example areas with the areas identified for the change.

```powershell
$areas = 'screen-discovery', 'stock-control-inventory'
python scripts/verify_editor_batch.py --plan --areas $areas --feedback
python scripts/verify_editor_batch.py --areas $areas --feedback
```

For a timing comparison, run `python tools/studio.py verify --editor-only --editor-area stock-control-inventory` before and after the change. This entry point executes the complete selected journey even when a passing receipt exists. Use the same app build, host, QA resources and desktop policy. Record elapsed command time, both run directories, and the area times from `python scripts/profile_editor_run.py <run-directory>`. Check the observations, saved revision, player digests, zero gameplay and cleanup on both runs. Repeat close timings before attributing a difference to the change. When a run fails, use `python tools/studio.py triage <run-directory> <area> --json` and preserve the original attempt.

Read the new receipt's `journeySeconds` for the Electron child process, fixture, cleanup and observation read. Its `evidenceSeconds` covers the subsequent player check, artifact hashes and input resampling. The existing `seconds` measures the two together. Command wall time also includes the initial plan, desktop ownership and final report handling. Historical receipts can supply only their recorded total. The profiler displays instrumented operation counts when the journey supplies them.

### Upstream Electron testing sources

| Source reviewed | Use in Studio |
|---|---|
| [Electron's automated testing guide](https://github.com/electron/electron/blob/b5e057bafe526dea89ee79d024da6bce638dbe18/docs/tutorial/automated-testing.md#using-playwright) and [Playwright's Electron driver](https://github.com/microsoft/playwright/blob/c2ebabaf153d7191c8ce959a20d622b9faa57025/packages/playwright-core/src/server/electron/electron.ts) | Keep the installed Playwright driver for real shell and renderer input. The native picker journey still uses its process-scoped Windows helper. |
| [Playwright's locator implementation](https://github.com/microsoft/playwright/blob/c2ebabaf153d7191c8ce959a20d622b9faa57025/packages/playwright-core/src/client/locator.ts) and [actionability implementation](https://github.com/microsoft/playwright/blob/c2ebabaf153d7191c8ce959a20d622b9faa57025/packages/playwright-core/src/server/dom.ts) | Collect independent observations of a stable panel together with public locator APIs. Await the reads before issuing the next input. Preserve role, visibility, enabled state, keyboard and pointer assertions where the journey requires them. |
| [VS Code's Electron smoke driver](https://github.com/microsoft/vscode/blob/9ea595c95696b3f798a8927a7911bc1518509136/test/automation/src/playwrightDriver.ts) and [timing helper](https://github.com/microsoft/vscode/blob/9ea595c95696b3f798a8927a7911bc1518509136/test/automation/src/logger.ts) | Measure the real app operation and its surrounding verifier work separately. This makes a slow evidence check distinguishable from a slow interaction. |
| [Hyperfine's benchmark methodology](https://github.com/sharkdp/hyperfine#warmup-runs-and-preparation-commands) | Control cache policy and repeat comparable command executions. Studio already records its own receipts and timings, so the PowerShell measurements need no additional installation. |
| [pywinauto's Win32 and UI Automation backends](https://github.com/pywinauto/pywinauto) and [Playwright's native dialog notes](https://github.com/microsoft/playwright/blob/c2ebabaf153d7191c8ce959a20d622b9faa57025/docs/src/electron-api/class-electron.md#mocking-native-dialogs) | These cover a different boundary. Keep [the native picker helper](../tests/e2e/folder_picker.py) for observations of the real Windows dialog. The inventory bottleneck was in the renderer and evidence sampler, so this change adds no Windows automation dependency. |

### Windows benchmark on 26 November 2026

Windows build 26200 ran Electron 45.4.1 and Playwright 1.65.1 with the same compiled renderer `fb93ce72`, stock QA resources and normal desktop policy. Every timed discovery command launched a fresh Studio process. Disk caches remained under normal Windows management. The stock inventory was repeated on the final verifier. These are local measurements from one host.

| Operation | Original | Revised | Evidence |
|---|---:|---:|---|
| Plan a previously failed Main Menu text check | 21.26 s | 0.86 s | Same area scheduled and zero matches. An intermediate revision took 0.55 s. [Original comparison](../out/editor-verification-performance/plan/comparison.json) · [Final plan](../out/windows-verifier-timing/failed-plan-final.log) |
| Sample the live host and installations | 15.48 s | 9.85 s | Mean of two samples each in original, revised, revised, original order. Both environment digests matched across all four samples. [Host measurements](../out/windows-verifier-timing/host-comparison.json) |
| Screen discovery, complete command | 49.25 s | 41.75 s | The 42-screen observation matched. [Before](../out/test-runs/editor-only/ba3364a589ac4250a5a369c69608cb13/report.json) · [After](../out/test-runs/editor-only/dc73a1c292f4468dab69e103c518de87/report.json) |
| Stock control inventory, complete command | 227.51 s | 188.30 s and 183.74 s | Both runs matched the complete baseline observation. [Before](../out/test-runs/editor-only/07209b5550ae4d2a89e46998dfa2e69e/report.json) · [After](../out/test-runs/editor-only/d6d20c3818c543329537e348805e5af1/report.json) · [Repeat](../out/test-runs/editor-only/2ff36e6582cf4f10bd522e2012f08cfd/report.json) |
| Shared caption content, recorded area time | 504.46 s historical | 429.16 s | Same compiled bytes and 209 checks. Source input digests differ between these builds. Both runs used independently generated fixture IDs. [Historical pass](../out/test-runs/editor-only/d85a0d2138cd4b80b34e9e720e892431/report.json) · [Current pass](../out/test-runs/editor-only/4c0d5e92ff904314bc9243b50d0dee4d/report.json) |

The stock survey carries the visible inspector tab into the next selection, waits for that specific owner, and reads each panel while visible. It captured 238 owners, 476 panels, 3,887 property field occurrences and 202 searchable-picker buttons. The comparison checked the entire observation, including ARIA snapshots and focus, revision zero, protected player state and zero gameplay. Screen discovery retained its pointer interactions. [Observation comparison](../out/windows-verifier-timing/comparison.json) · [Comparison script](../out/windows-verifier-timing/compare.py)

The caption comparison preserved every recorded check, revision and raster after matching the three generated fixture IDs and verifying the derived caption key. Its historical timing includes other host load and only supports a directional comparison. On the final candidate, planning all three areas took 9.55 s and resuming took 16.89 s. The runner verified all three retained receipts, scheduled zero journeys, and preserved both receipt indexes. These runs exercised focused feedback. Full inventory and gate wall times remain unmeasured. [Resume result](../out/windows-verifier-timing/resume.json)

## Faster debugging from a failed check

For a caption defect, first identify which value went wrong. The Python service test below checks the saved wording and language modes for both Quit states. The Node test checks how the source catalogue assigns those captions to the renderer. Run the matching test from the repository root and check that the runner reports one executed test. After a change, the third command runs both registered suites.

```powershell
python tests/integration/test_gxt.py -v -k test_conditional_quit_wording_keeps_both_provider_keys_and_language_modes --durations 1
node --test --test-name-pattern='Every standard menu text owner' tests/integration/navigation-graph.test.mjs
python tools/studio.py check --suite gxt --suite navigation-graph --json
```

On 26 November 2026, the frameworks reported 0.789 s for the Python test and 0.288 s for the Node run. The registered suites passed 22 and 7 tests respectively. Use the same filename-and-name technique when investigating another assertion. A question about hit testing, focus or pixels still needs a renderer observation. [Python unittest options](https://docs.python.org/3/library/unittest.html#command-line-options) · [Node test name filtering](https://nodejs.org/api/test.html#filtering-tests-by-name)

For a desktop failure, start with the original receipt. This example also profiles the read-only scheduling decision.

```powershell
python tools/studio.py triage out/test-runs/editor-only/248a945a9dfb4147bf6dd8730a498052 main-menu-backdrop-motion --json
python -m cProfile -s cumulative scripts/verify_editor_batch.py --plan --areas main-menu-backdrop-motion --feedback
```

The backdrop receipt recorded a failure in 96.350 s. Triage returned `EDITOR.JOURNEY_ERROR` and line 341. The observation's last recorded transaction was `text.mode` at revision 30. Its stack points to the call at line 368, after Studio reopened. A private replay tried the old locator and a locator from the new page against the same saved heading. The old one raised the closed-page error at 12.255 s. The new one measured the expected 280.653 px by 12.292 s. This isolates a test-harness fault. The full stopped-area run is still required to verify the fix. [Journey source](../tests/e2e/main-menu-backdrop-motion.mjs) · [Original observation](../out/test-runs/editor-only/248a945a9dfb4147bf6dd8730a498052/main-menu-backdrop-motion/main-menu-backdrop-motion.json) · [Private replay result](../out/phase6-main-menu-conditional-next/out-conditional-replay/backdrop-reopen-locator.json)

### Proposed tooling changes

1. **Give triage enough context to choose the next test.** Recognize the closed-target exception. Include the first two reviewed project frames and the last completed check's mapped field and integer revision. The backdrop writer records one `field`, while triage currently looks for `fields`. Keep a closed-target finding open to either an expected reopen or a renderer crash until a replay distinguishes them. Register the short reopen diagnostic alongside the existing `diagnose` commands so another checkout can run it. [Triage reader](../tools/editor_triage.py) · [Diagnostic registry](../tools/studio.py)
2. **Capture more detail on demand for ambiguous UI failures.** For a focus or label mismatch, capture the relevant inspector or tree region with `locator.ariaSnapshot()`. For an action sequence, start `page.context().tracing` on the diagnostic launch and save a local trace before closing each context. Keep the assertion result, saved revision and raster check in the existing observation. The library trace records browser operations, and these journeys make their assertions with Node. Measure the overhead on one diagnostic before enabling it more widely. [Stopped-editor harness](../tests/e2e/stopped-editor.mjs) · [Playwright ARIA snapshots](https://playwright.dev/docs/api/class-locator#locator-aria-snapshot) · [Playwright tracing](https://playwright.dev/docs/api/class-tracing)

## Moving to another machine

| Keep in Git | Supply or rebuild locally |
| --- | --- |
| Source, engine patch and pins, npm lockfile, TypeScript/Vite configuration, Python tools, catalogues, available font notices, portable test fixtures and assertions. | A user-owned classic game installation, downloaded SDKs and repositories, `node_modules`, compiled WASM and Studio bundles. |
| Original IDs, requirement mappings, current handoff, decisions, failure reproductions and historical candidate identifiers. | Installation journals, imported assets, actual game and player files, local receipt indexes under `docs/local-state`, and raw captures/logs under `out`. |

To carry authored work, close Studio and copy the installation's entire hidden `.vice-city-studio` directory to a private backup. Restore it to the matching installation before reconnecting. This preserves resources, history and recovery files alongside the journal. Rebuild QA from the same resource inventory before restoring a saved QA authoring folder. A newly initialized QA parent starts at revision 0. Its first revision and file digest can differ from those in a historical handoff.

To preserve a verification run, retain its entire run directory, receipt indexes, captures and the matching identities in private storage. Copy the files back to their recorded relative paths for triage. The planner checks them against the current machine, inputs and candidate before reuse. A Git checkout supplies the tests and recorded decisions. New hosts can run fresh feedback whenever the underlying observations are unavailable.

The last version that tracked the old local indexes was `93bdce5`. **Before updating an older checkout**, copy `docs/local-state` to a private directory outside the repository alongside any run directories you want to retain. Git can remove previously tracked files when applying this change. Restore those local files after updating if you need historical triage on the original host. The originals committed at that revision remain available through `git show 93bdce5:docs/local-state/<filename>`.

## Maintaining changes

For a new or modified control, run `python tools/control_inventory.py` and identify the affected entries in the [control reference](input-validation.md). Define the owner-specific domain and default, draft and commit gestures, failure feedback, storage type and recovery behavior. Follow each alternative setter into the service, including selection, clipboard, Shared Design and history. Keep scalar checks at the property boundary and validate related owners together before publication. Add a failing isolated case for a confirmed defect, exercise the relevant UI on a private installation, then regenerate the inventory on the final inputs. The inspector-presentation suite checks documented native and journal command coverage. Record which owners, fields, scopes and hosts were tested, with any remaining assertions, before release.

For each changed behavior, keep the implementation and its original requirement and host assertion together. Update the setup instructions in the same change when a prerequisite, pin, configuration, data format or build step changes. Document the source of new inputs and how a clean checkout obtains them. Record user-owned or restricted inputs with a description and a verification method.

Run the affected service checks and private fixtures, then the receipt-aware desktop batch when its inputs stabilize. Record the observed result, candidate, elapsed time and next command in the handoff. Preserve a superseded checkpoint in history when it explains a decision or failure. Review any tracked PDF against its Markdown source when either changes.

Before a release or a setup change, exercise the README commands in a fresh checkout without old dependencies, builds, journals or receipts. Check that the expected configuration, test fixtures, sources, notices and docs appear in Git's file list. Review the staged diff for machine paths, credentials, player data and raw evidence. Run `python scripts/check_documentation.py` to check local document references. The [GitHub documentation check](../.github/workflows/documentation.yml) runs the tracked-file check on pushes and pull requests. Run the formal product gates in the order required by the specification.

The Elements tree and Add Element picker use each visual descriptor for its Lucide glyph. Menu Text keeps its text glyph and original Button behavior. An authored Button uses the Button glyph. Structural Screens, Containers and source parts use the same 20 px glyph slot. Each tree row displays its name in the space between the glyph and the available actions. Its accessible description provides the type and ancestor path. The stopped `element-search`, `element-tree-insertion` and `assets-search` areas exercise the header, row geometry, keyboard context menu, compressed hierarchy and tab-local browsing state.

The Elements tree and document workspace persistence subscribe to disclosure changes. Opening a branch leaves the active Design canvas and its resources idle. The stopped `element-search` journey checks the usable Screen row up to the scrollbar, independent keyboard focus, drawing and capture calls, and expansion restored after reconnect.

The `element-tree-insertion` journey compares all 34 rows of its seeded Main Menu branch with the canonical child and part records. It rejects invalid moves, then uses Enter and keyboard drag on the same tree. The `element-accessibility` journey measures scrollbar clearance, selection and focus at the current Windows scale and process scales of 1, 1.25 and 1.5. It records UI Automation, forced colors, reduced motion and content zoom separately. The `previous-screen-language` journey uses the connected English and French GXT files to compare both Quit Game prompt keys and glyph positions in ordinary Design and the Main Menu transition.

Elements and Properties share each owner’s `core.name` draft. An invalid inline Rename survives filtering and reconnect. Enter or blur commits a valid name, and Escape discards the draft. The `source-names` journey checks the tree, inspector and saved journal together.

In Properties, the Screen readout shows the document’s current name and stable ID. Either value is searchable. The `main-menu-source` and `main-menu-screen-journey` areas inspect the identities, owning screens and interaction roles of all 17 stock owners. `python tools/main_menu_inventory.py` records the path, digest, original candidate and observed owners for each matching readout receipt.

Navigation Map passes the fixed ELK box measurements to React Flow when selecting a screen. The `navigation-map` journey verifies that the existing route elements stay mounted while the incident paths change emphasis.

Content-sized Main Menu Buttons validate Hit Area and Hit Insets against the bounds of each distinct state font. In the stopped `main-menu-hit-area` area, a narrower Disabled row constrains edits from Normal and from a multi-selection. The preview displays the active state.

The Main Menu `main-menu-editor-names` and `main-menu-editor-locks` areas use separate authoring leases. They cover the stock owners and the five public presets inserted both on the Screen and inside a Container. The inventory associates each observed field with its receipt, candidate and digest. Source owners use Restore Original Name and inserted owners use Reset Name to Creation Defaults. An explicit unlock keeps the current name and drawing intact.

The Main Menu Parent picker shows the path from the Screen to each eligible Container. Same-named siblings have stable ID suffixes, including when they appear as ancestors in a longer path. Reset Parent in Properties, the tree and Design requires an eligible original or creation parent. If that Container is locked or has moved beneath the selected owner, unlocking it or restoring a valid hierarchy makes the reset available again.

When several Main Menu owners are selected, Parent shows their common Container or Mixed. Choosing a destination moves the selected roots and preserves the order of siblings already there. Reset Parent restores each selected owner's source or creation parent together. A filtered Elements tree reveals matching children added to a previously empty branch and remembers manual disclosure choices while the search remains active.

Visual Order uses whole numbers. For a selection, the number is the first position of the selected block in each parent. The valid range must accommodate the entire block in every affected parent. Descendants of a selected Container travel with it. Reset Visual Order restores each selected owner's baseline within its current parent. The two selection journeys check the journal, drawn order or bounds, focus order, reconnect and Undo/Redo.

```powershell
$areas='main-menu-parent-options','main-menu-visual-order-options','main-menu-selection-parent','main-menu-selection-order'
python tests/integration/test_authoring.py -v -k test_selection_parent_reset
python tests/integration/test_authoring.py -v -k test_selection_sibling_index
python scripts/verify_editor_batch.py --plan --areas $areas --feedback
python scripts/verify_editor_batch.py --areas $areas --feedback
```

For selected Main Menu navigation owners, Focus Order moves a block in eligible traversal order. It preserves the paint order and each peer's relative focus order. A directional picker offers Automatic and the eligible targets outside the selection. Setting a common target or restoring distinct copied targets uses one journal revision. Hiding an outer Container at runtime removes its descendants from traversal and makes saved focus targets unavailable until they become visible again. The Elements eye can hide a branch during Design while its saved references remain eligible for runtime.

```powershell
python tests/integration/test_authoring.py -v -k test_selection_focus_order_and_directions
python tests/integration/test_authoring.py -v -k test_selection_direction_reset
python tests/integration/test_authoring.py -v -k test_hidden_visual_ancestor
python scripts/verify_editor_batch.py --plan --areas main-menu-selection-navigation main-menu-interaction --feedback
```

Main Menu Buttons share Button Style and Transition when selected together. Flat and Filled treatments expose the common Fill Style, Background Colour and Background Image for the chosen appearance state. Image fill requires a background in every affected state. Colour Fade and Small Scale Change expose integer Duration in milliseconds and Easing. Small Scale Change also shows the fixed 97% pressed scale. View Options previews an appearance state on the compatible selected Buttons. An Image or Container selected with a styled Button can share its normal fill. The selection keeps each owner's source, creation or linked baseline for Reset.

```powershell
python tests/integration/test_authoring.py -v -k group_button_style
python tests/integration/test_authoring.py -v -k shared_background_change
python tests/integration/test_authoring.py -v -k mixed_button_image_container_fill
python scripts/verify_editor_batch.py --plan --areas main-menu-selection-button-style main-menu-button --feedback
```

Manage Shared Designs and Shared Design Properties accept up to 128 Unicode scalar values for a name. An invalid draft stays in the control. Mark it invalid and associate an accessible explanation without adding a visible message below it. Escape cancels the draft. The `shared-definition-names` journey creates, renames and duplicates an unused Main Menu caption definition, then checks the journal, Design image, Undo, Redo and reconnect.

Find Uses lists owners from the connected installation, including elements on closed documents. When two names match, Studio shows their paths. Matching paths also show the stable element ID. The `shared-definition-uses` journey links headings with the same authored name on Main Menu and Pause Menu. It opens the filtered use, returns to the original scope, and checks the font size and raster through detach, Undo, Redo and reconnect.

The `main-menu-editor-visibility` journey gives transparent inserted images and containers a visible fill and enables the highlight shadow and fixed cursor before comparing paint. Each of the 16 placed stock owners and ten inserted owners has its own shown and hidden raster. The `main-menu-inherited-locks` journey exercises the three composite source owners and a nested Container. It checks that a child remains inspectable, its eye works, a bound Button still opens Options in Design, and an independently locked child keeps its lock when the parent is unlocked.

Selected Main Menu captions share the Content controls supported by every selected owner. Text Mode is local to each caption and language. Saving a group edit writes one revision. Reset to Each Baseline restores each source or creation value. Reset to Shared restores linked wording for the active language. The Game Text Resource picker includes installed keys and independently authored Studio keys. A referenced Studio key keeps the wording's saved literal or formatted interpretation, including when Design displays English or original wording as a fallback.

```powershell
python tests/integration/test_authoring.py -v -k selected_caption
python tests/integration/test_authoring.py -v -k stock_captions_can_reference
python scripts/verify_editor_batch.py --plan --areas main-menu-selection-caption-content main-menu-text caption-translations game-language shared-caption-content linked-caption-modes authored-caption-typography --feedback
```

### History and Briefs in stopped Design

The Main Menu journal uses the compiled navigation binding for a stock Menu Text Button with no behavior override. Changing its destination or command saves the typed binding. An explicit unassignment on a stock row stores a null `behavior.action`. An inserted Button starts unassigned unless its creation record captured a binding. The graph, inspector, Elements and canvas resolve the same effective destination. [Actions control contract](input-validation.md#names-captions-and-pickers)

History shows installation and design identities under Revision details. Named checkpoints capture an installation revision, compare sparse values by scope and owner, and restore through the same journal as ordinary edits. [Checkpoint controls](input-validation.md#named-checkpoints-in-history)

In Briefs, View Options → Preview State selects Empty History or Mission Message Sample. The latter uses installed airport mission, flight-time and phone messages. In Elements, Previous Messages exposes its text origin, cutoff, starting height, line height, gap and wrap inset. The compiled heading and Back row use the standard caption inspector. The provider owns the messages. [Briefs requirements](../Prompt.md#briefs) · [Provider layout](../resources/catalogue/briefs-layout.json)

Statistics uses a separate isolated sample of the initial CStats::ConstructStatLine rows. Select Statistics List for layout and fade bounds, or an owned text template for typography. The History layout journal and checkpoint commands also cover these fields. Briefs has five stable slot Text children. Its sample includes numeric and localized control-name substitutions. [Provider contracts](input-validation.md#statistics-provider-layout)

In Choose Load Slot, Choose Save Slot or Choose Delete Slot, select a row to choose its isolated Empty, Occupied or Corrupt sample in View Options. Select its date child to edit date typography. Select the panel to change its fill or expand a corner and edit X and Y. The four corners must retain their source winding and enclose a convex area. Each selector keeps its own panel edits. [Slot panel controls](../resources/catalogue/file-slot-layout.json)
