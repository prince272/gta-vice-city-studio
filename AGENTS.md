# Vice City Studio

Read `Prompt.md`, `docs/continuation.md`, `docs/coverage.json` and `docs/local-state/completion.json` when starting or resuming work. Inspect the actual installation, engine patch, build identities and recent observations before accepting a previous result. The twelve-phase master specification defines the delivery order.

## Implementation batches across all twelve phases

Run development and test windows on the shared Windows virtual desktop named `Vice City Studio`. The Electron development entry point creates or reuses it. Keep the same target when the user visits it and leave desktop switching to the user.

Use large, end-to-end implementation batches for every new or resumed workstream in Vice City Studio. Within the current phase, group dependency-ready changes that deliver one observable workflow. Record its finish line, affected requirement IDs and acceptance checks in the Current handoff in `docs/continuation.md`. Carry that scope across sessions and handoffs until the workflow is complete.

Implement the related changes together. Within the batch, use the smallest check that can expose each risk. Exercise validation, commands, persistence and recovery directly with the real implementation and isolated inputs. When the question depends on the host, reproduce the specific interaction in the host permitted for the current phase. For long journeys, start diagnostics from a reproducible fixture just before the interaction. Prepare it through supported setup paths and exercise the operation under investigation through its normal entry point.

Once the workflow is ready, build a stable candidate and run all affected acceptance checks together using the verifier for that phase. Retain full start-to-finish journeys wherever the specification requires them. A fixture that starts after creation can establish behavior from that point forward. Credit creation, transitions and earlier steps only when observed on the required path. If acceptance fails, capture the failure, reproduce it with the shortest faithful check, and verify the correction before repeating grouped acceptance.

For editor batches, carry controls, validation, Design rendering, persistence and scoped resets through the applicable screens, elements, owned parts, states and edit scopes. During game integration, carry an authored revision through loading, rendering, input and the resulting game behavior. After Gate A passes, carry Web ZIP work through export, extraction and independently hosted browser verification.

Use the Windows development commands in `README.md`. All game runs take place through Connect Game and Play Game inside the ordinary Electron Studio window. Use the isolated QA installation for authoring tests. Preserve retail inputs, player settings, user edits, verified references and existing evidence. Run `python tools/storage.py` before large allocations.

For each shared feature or screen, list the affected editor areas and original requirement IDs in the current handoff. Identify the shared controls, setters, Design rendering and existing test journeys it can use, and record any screen-specific behavior. Batch related work that changes the same controls, renderer or persistence paths through its full user-visible behavior. Use a focused Windows diagnostic mid-batch when its result is needed to continue implementation. Once the batch is ready, pass all affected areas together to `scripts/verify_editor_batch.py` as described in the README. Use one verification owner on the Windows desktop. While it runs, prepare the next screen's inventory outside the candidate inputs. At handoff record the requirements proved, remaining assertions, elapsed batch time and builds needed to reach acceptance. Use the retained run timings to choose which long journeys to profile.

Update the continuation record after substantive progress or a failure. Run `python tools/studio.py verify --gate final` to determine completion. Implement Web ZIP only after Gate A passes. Keep the goal open until the independently hosted export also passes Gate B.

For each batch, record elapsed time from implementation start to acceptance and, when a failure is replayed, the time spent reaching it through previously passing steps. Use observed timings or mark them unavailable. Include the reusable fixture or reproduction command in the handoff so the next session can go straight to the failing interaction.
