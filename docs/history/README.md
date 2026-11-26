# Finding a past Studio run

Start with the [current handoff](../continuation.md) for the active batch, the [Windows setup and verification instructions](../../README.md) for commands, and the [product specification](../../Prompt.md) for requirement IDs and acceptance criteria. The tracked [coverage index](../coverage.json) maps those IDs to implementation and verification owners.

| Question | Record |
| --- | --- |
| Which Main Menu areas ran in the interrupted Phase 6 batch? | The [stopped editor handoff](../continuation-through-2026-11-25-stopped-phase6.md) names the candidate, completed areas, elapsed times and outstanding assertions. |
| Where did the later inspector and verifier changes come from? | The [inspector review](../studio-ui-review.md) records the UI candidates. The [engineering audit](../testing-audit-2026-11-26.md) records the verifier and texture-validation changes. |
| Which earlier observations support a particular editor change? | Search the dated `docs/continuation-through-*.md` files by original requirement ID, area or run ID. The [November 24 archive](../continuation-through-2026-11-24.md) and the `main-menu-through-*.md` records here cover earlier batches. |
| What did the older verification system report? | This directory retains the [earlier gate decision](completion-before-checkpoints.json), [editor acceptance snapshot](editor-acceptance-before-checkpoints.json), [service receipts](editor-service-receipts.json) and [legacy editor receipts](legacy-editor-receipts.json). Each belongs to the recorded candidate. |

A link into `out/` needs the working copy that retained that run. The JSON observations, screenshots, profiles, logs and private repair manifests under that directory stay on the originating machine. The Display Settings worktree link in the November 24 archive likewise belongs to that machine. Absolute checkout paths in historical prose identify where a measurement was made. Run current commands from your clone's root.

During a new run, `docs/local-state/` holds the local installation, build and verification summaries. To inspect a summary from before this directory became machine-local, read its recorded Git object, for example `git show 93bdce5:docs/local-state/options-font-comparison.json`. A receipt can be reused only when its original observations, captures, inputs and host satisfy the verifier. Use the documented receipt-aware plan for the named areas. If the artifacts are unavailable, fresh feedback supplies evidence on the new candidate. [Verification workflow](../../README.md#verification)

Run `python scripts/check_documentation.py` from the root to check repository file and Markdown section links, including new nonignored working-tree files. After staging documentation, `--tracked` checks paths in the Git index against the working tree. The report counts external URLs and machine-local evidence references separately. It makes no network requests.
