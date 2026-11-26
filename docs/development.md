# Developing Vice City Studio

Start a new Windows checkout with the [setup commands](../README.md#run-the-development-build). The [fresh-setup verification record](setup-verification.md) includes two checkout tests and the failures they exposed. To resume development, read the [current handoff](continuation.md), inspect `git status --short --branch`, and look up the batch's original IDs in [Prompt.md](../Prompt.md). The handoff records which host actually observed each result. The [history index](history/README.md) explains how to find earlier decisions.

The stopped `element-search` journey checks keyboard focus after revealing a filtered Main Menu selection. Down and Up follow the selected row’s visible neighbors while its inspector and open documents stay in place. The `document-transition` journey inspects a Screen explicitly, reopens Studio with that Screen still inspected, then switches tabs and checks that the prior element returns.

Grouped layout names retain their owning workflow in the tree tooltip and accessible description. For example, the Save Game workflow owns Alternate Save Failure even though its source title key is `FET_LG`. The `element-search` journey checks all four workflow headings against the compiled source catalogue and opens two distinct Save Game layouts. The `source-names` journey checks mixed-case authoring, saved document names and the original game wording.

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

The three pages reached from Main Menu expose independent caption wording for each heading and static Menu Text choice. The source catalogue provides their original GXT keys. Each authored caption gets its own publication key, including New Game’s heading and the Main Menu Start Game row, which both begin at `FEP_STG`. Opening the page in Design or sampling it as the previous screen in the Main Menu transition resolves the same caption. Quit Game’s conditional question follows its Before a Game / Game Loaded source key. The previous-screen pass uses that screen’s isolated sample and active dictionary. On Options, the Audio Setup row dims for the unavailable-audio sample. Its helper appears when the sampled focus occupies the audio Action’s slot and that screen’s opacity reaches 255. These provider samples live in the open Studio session. When an older linked style contains a GXT key or fallback that the destination previously ignored, Connect and the saved-project upgrade preserve the original value and its history. The journal retains an exact recovery copy. Reset to Shared applies the definition’s value.

A caption stores its default interpretation in `text.mode` and language-specific choices in `text.languageModes`. An absent language uses the caption’s default, which falls back to its recorded source or creation value. The instance inspector shows the field for that mode. Reset restores the selected language’s Original or Creation Defaults. If a translation is missing, the English or original wording retains its recorded formatting.

A caption Shared Design can supply the GXT key and fallback and can store both literal and formatted translations. Edit Shared exposes each wording field. Each linked caption uses its own mode to select among them. A shared font or colour change still reaches inheriting captions across modes. The one-time schema-1 migration converts historic shared choices and their undo history into local caption values. [Saved-project upgrade](../README.md#upgrade-an-older-saved-project)

Before committing a wording Reset, Studio measures the chosen Original, Creation Defaults or Shared value in the active language. When a translation falls back to English or its original wording, Design uses that translation’s formatting. Button hit insets must leave a positive width and height after the Reset, including when an unassigned GXT key displays its fallback.

GXT discovery supplies the case-folded language ID and the exact filename. The project keeps its saved language spelling. Design and Find Uses match the discovered ID, and publication writes the discovered filename. If a dictionary changes between opening the Language picker and selecting it, the authoring service checks the current inventory before saving.

Main Menu source rows and inserted Menu Text Buttons start without a Button Image. Assigning an image in any state enables the applicable image layout and sampling controls. The content box reserves enough room for each assigned state image. When typography differs by state, an artwork change also checks the hit insets and corner radii against that state's measured caption.

The common numeric input keeps an incomplete or malformed draft available for correction. Escape restores the settled or mixed value. Valid decimal input, including a paste at the caret, is rounded to at most two decimal places for preview and storage. Source measurements retain their precision.

## Moving to another machine

| Keep in Git | Supply or rebuild locally |
| --- | --- |
| Source, engine patch and pins, npm lockfile, TypeScript/Vite configuration, Python tools, catalogues, available font notices, portable test fixtures and assertions. | A user-owned classic game installation, downloaded SDKs and repositories, `node_modules`, compiled WASM and Studio bundles. |
| Original IDs, requirement mappings, current handoff, decisions, failure reproductions and historical candidate identifiers. | Installation journals, imported assets, actual game and player files, local receipt indexes under `docs/local-state`, and raw captures/logs under `out`. |

To carry authored work, close Studio and copy the installation's entire hidden `.vice-city-studio` directory to a private backup. Restore it to the matching installation before reconnecting. This preserves resources, history and recovery files alongside the journal. Rebuild QA from the same resource inventory before restoring a saved QA authoring folder. A newly initialized QA parent starts at revision 0. Its first revision and file digest can differ from those in a historical handoff.

To preserve a verification run, retain its entire run directory, receipt indexes, captures and the matching identities in private storage. Copy the files back to their recorded relative paths for triage. The planner checks them against the current machine, inputs and candidate before reuse. A Git checkout supplies the tests and recorded decisions. New hosts can run fresh feedback whenever the underlying observations are unavailable.

The last version that tracked the old local indexes was `93bdce5`. **Before updating an older checkout**, copy `docs/local-state` to a private directory outside the repository alongside any run directories you want to retain. Git can remove previously tracked files when applying this change. Restore those local files after updating if you need historical triage on the original host. The originals committed at that revision remain available through `git show 93bdce5:docs/local-state/<filename>`.

## Maintaining changes

For each changed behavior, keep the implementation and its original requirement and host assertion together. Update the setup instructions in the same change when a prerequisite, pin, configuration, data format or build step changes. Document the source of new inputs and how a clean checkout obtains them. Record user-owned or restricted inputs with a description and a verification method.

Run the affected service checks and private fixtures, then the receipt-aware desktop batch when its inputs stabilize. Record the observed result, candidate, elapsed time and next command in the handoff. Preserve a superseded checkpoint in history when it explains a decision or failure. Review any tracked PDF against its Markdown source when either changes.

Before a release or a setup change, exercise the README commands in a fresh checkout without old dependencies, builds, journals or receipts. Check that the expected configuration, test fixtures, sources, notices and docs appear in Git's file list. Review the staged diff for machine paths, credentials, player data and raw evidence. Run `python scripts/check_documentation.py` to check local document references. The [GitHub documentation check](../.github/workflows/documentation.yml) runs the tracked-file check on pushes and pull requests. Run the formal product gates in the order required by the specification.

Elements and Properties share each owner’s `core.name` draft. An invalid inline Rename survives filtering and reconnect. Enter or blur commits a valid name, and Escape discards the draft. The `source-names` journey checks the tree, inspector and saved journal together.

Content-sized Main Menu Buttons validate Hit Area and Hit Insets against the bounds of each distinct state font. In the stopped `main-menu-hit-area` area, a narrower Disabled row constrains edits from Normal and from a multi-selection. The preview displays the active state.
