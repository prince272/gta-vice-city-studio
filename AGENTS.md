# Vice City Studio

Read `Prompt.md`, `docs/continuation.md`, `docs/coverage.json` and `docs/local-state/completion.json` when starting or resuming work. Inspect the actual installation, engine patch, build identities and recent observations before accepting a previous result. The twelve-phase master specification defines the delivery order.

When starting or resuming implementation, define or resume a complete screen-wide or shared feature batch in the Current handoff in `docs/continuation.md`. Record the related changes, the observable behaviors required to finish, and the affected acceptance checks. Complete the related controls, validation, Design rendering, persistence and scoped resets across applicable screens, elements, owned parts, states and edit scopes before running Windows acceptance. Use quick code and integration checks for feedback while implementing. Once the batch is ready, build a stable candidate and run its affected acceptance checks together on that build.

Use the Windows development commands in `README.md`. All game runs take place through Connect Game and Play Game inside the ordinary Electron Studio window. Use the isolated QA installation for authoring tests. Preserve retail inputs, player settings, user edits, verified references and existing evidence. Run `python tools/storage.py` before large allocations.

Update the continuation record after substantive progress or a failure. Run `python tools/studio.py verify --gate final` to determine completion. Implement Web ZIP only after Gate A passes. Keep the goal open until the independently hosted export also passes Gate B.
