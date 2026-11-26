# Developing Vice City Studio

Start a new Windows checkout with the [setup commands](../README.md#run-the-development-build). The [fresh-setup verification record](setup-verification.md) includes two checkout tests and the failures they exposed. To resume development, read the [current handoff](continuation.md), inspect `git status --short --branch`, and look up the batch's original IDs in [Prompt.md](../Prompt.md). The handoff records which host actually observed each result. The [history index](history/README.md) explains how to find earlier decisions.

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

### Caption modes and shared wording

A caption stores its default interpretation in `text.mode` and language-specific choices in `text.languageModes`. An absent language uses the caption’s default, which falls back to its recorded source or creation value. The instance inspector shows the field for that mode. Reset restores the selected language’s Original or Creation Defaults. If a translation is missing, the English or original wording retains its recorded formatting.

A caption Shared Design can supply the GXT key and fallback and can store both literal and formatted translations. Edit Shared exposes each wording field. Each linked caption uses its own mode to select among them. A shared font or colour change still reaches inheriting captions across modes. The one-time schema-1 migration converts historic shared choices and their undo history into local caption values. [Saved-project upgrade](../README.md#upgrade-an-older-saved-project)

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
