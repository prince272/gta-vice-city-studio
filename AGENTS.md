# Vice City Studio

The user controls Git staging, commits and pushes. Leave changes in the working tree for review. Project goals, verification runs, checkpoints and handoffs grant no permission to stage, commit or push.

On a new machine, follow the [Windows setup](README.md#run-the-development-build) and [developer guide](docs/development.md). Maintain setup steps, dependencies, requirement mappings, document links and the current handoff alongside each change. Verify a fresh setup after changing bootstrap or release inputs. Keep machine-generated state and protected inputs local. Record reproducible commands, decisions and evidence identities in the project documentation.

Resume from [the current handoff](docs/continuation.md). Inspect the working tree, the active batch’s original IDs in Prompt.md and the relevant source, installation, patch, build and observation identities. Use the requirement and area commands in README.md for current evidence. Read historical records only to resolve a specific question. The twelve delivery phases in Prompt.md govern order and acceptance.

For a verifier or environment failure, use the [failure investigation guide](README.md#investigate-a-failure). Start with `python tools/studio.py doctor` and `python tools/studio.py check --list`. Use `scripts/verify_editor_batch.py --changed` to identify affected stopped areas, then the receipt-aware plan for the selected batch. Inspect a failed run with `tools/studio.py triage` before repeating the host journey. Record the evidence for a suspected cause and what the next test would distinguish. Keep failed attempts and their fixes together in the handoff.

Continue implementation, tests, receipts and handoff updates autonomously. Record the workspace paths, relevant changes, results and exact next action.

## Implementation batches across all twelve phases

Before changing an input, trace its owner, states, scopes, draft, setter and saved representation using the [control reference](docs/input-validation.md). Record domain and dependency decisions at the authoritative layer. Run the affected service tests, test alternate entry points and reconcile the regenerated control inventory with the actual stopped UI. Record the controls, states, negative cases and hosts reached in the handoff. Keep unresolved instances open through the existing feedback and acceptance loop.

Group dependency-ready requirements that share controls, setters, rendering, persistence and recovery. Carry them across eligible screens, elements, owned parts, states and edit scopes within the current delivery phase. Name the affected areas, original IDs, finish line, exceptions and acceptance checks in the current handoff. Continue independent implementation while a localized defect is under investigation.

## Feedback and acceptance loop

Separate implementation feedback from formal candidate evidence so likely-to-change code does not trigger repeated long desktop batches.

1. Implement a dependency-ready group in the current phase. Before host use, run applicable programmatic checks and isolated validation/storage checks. For a host defect, prepare a supported fixture and reproduce through the normal product entry point.
2. During iteration, run only focused checks for the affected areas and current host. For stopped Studio areas, use `python scripts/verify_editor_batch.py --plan --areas <affected-area>... --feedback` and `python scripts/verify_editor_batch.py --areas <affected-area>... --feedback`. The generic `--areas` parameter accepts registered test area names; screen-scoped names also accept a unique screen-neutral alias. Internal receipt keys remain stable. Feedback is stored in `editor-feedback.json` and never overwrites formal receipts in `editor-acceptance.json`. Use equivalent focused runners for game integration or export when available. The renderer is shared, so source changes there invalidate all stopped-area input identities. Keep unrelated implementation moving only when it does not change an active run's inputs.
3. When a check fails, use its receipt and observations to identify whether product behavior, fixture, assertion, or runner caused it. Make the smallest confirmed fix in the working tree, then rerun the affected batch with `--feedback`; failed and invalidated results are not accepted as passing, while unchanged matching areas can be reused. At each implementation-stable phase or gate boundary, run the affected regressions together on one candidate, build and host. Use `--acceptance` where supported for candidate-bound formal evidence. Earlier-candidate receipts remain historical and do not count for the new candidate.
4. Before Gate A, complete the stopped editor inventory on the stable editor candidate and retain its exact receipts and zero-gameplay observation. Then complete embedded game integration with the same authored revision through loading, rendering, input and behavior. Only after Gate A passes, implement Web ZIP and verify the extracted package from independent HTTP hosting for Gate B. Follow the twelve phase order in Prompt.md throughout.

One owner uses the shared desktop; Studio areas run sequentially. While a check is active, continue only implementation that does not change its inputs. Credit only observed steps. Retain every required start-to-finish journey at its milestone. During game integration carry the authored revision through loading, rendering, input and game behavior. After Gate A, carry export through extraction and independent HTTP hosting.

Use the shared Windows virtual desktop named **Vice City Studio**. Studio creates or reuses it. Leave desktop switching to the user. Run games only through Connect Game and Play Game in ordinary Studio. Preserve retail inputs, the player folder, existing edits, evidence and references. Use isolated QA for authoring and run `python tools/storage.py` before large allocations.

Run native verification from the working tree. One owner uses the shared desktop. Continue editing during checks and rerun areas whose inputs changed.

Replace the current handoff after meaningful changes or failure. Keep the active handoff within 8 KiB by moving superseded detail to history. Include remaining assertions, commands, retained evidence, builds, elapsed batch time and time to reproduce a failure. Record unavailable measurements as unavailable. Keep older execution detail in linked history. With an active product goal, proceed from each checkpoint to the next eligible batch. Respect explicit stops. Only `python tools/studio.py verify --gate final` with Gate A and Gate B verified closes the product goal.
