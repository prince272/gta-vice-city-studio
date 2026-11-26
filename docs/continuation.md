# Current handoff

## Phase 6 Main Menu · Optional Button Image and caption wording Reset

Working checkout `C:/Users/user/Documents/GitHub/gta-vice-city-studio`. Read [AGENTS.md](../AGENTS.md), [Windows setup and verification](../README.md#verification), [developer guide](development.md) and [the completed Text Mode cutover](continuation-through-2026-11-26-local-caption-modes.md). The expanded product goal remains active. Finish Main Menu before the remaining stopped editor surfaces, 24 families and embedded milestones. [Earlier inventory and private patches](continuation-through-2026-11-26-resumed-feedback.md) · [engine, SDK, installation and patch identities](continuation-through-2026-11-26-bootstrap.md).

### Verified caption checkpoint

`text.mode` belongs to the caption, including its language-specific values, original/creation reset and recovered history. Wording and styling still share independently. Retain the one-time schema-1 migration and exact archives. The retired setter, shared lookup and Reset to Shared for this field must stay absent from later merges. Prompt SHA-256 `10daf6f2a46627ac5fcb81d5a8d56d5ea522ccbd028348d5dae66eb128a0a5ed`. Frozen development candidate `60557015d42efb09ab0c7ca44b1a19cf70bdf28746836aa22db6075da6ffdc28`, Studio `d2453b758a55e5a44f25203d51b779222eff0073d828e2bfbff4c5141dd58565`, renderer `27491832895522889543b86100d8f7e5b25d6c3a672269b0008b8488577a9f23`.

[Two stopped Windows receipts](../out/test-runs/editor-only/0da9dac5ce85422bbb7947fedf0a4ff7/report.json) cover 38 linked-caption checks and 170 shared-wording checks. They include local English/French modes, protected keys, shared face/colour, history, reconnect and Original/Creation Defaults. Both recorded zero gameplay starts and matching player fingerprints. The four Main Menu caption bindings for `text.mode` are instance-only. The [checkpoint](continuation-through-2026-11-26-local-caption-modes.md) retains run duration, observation hashes, the initial 81.181 s screenshot failure and the repaired selection-highlight probe. This is development feedback. The stopped editor milestone, Gate A and Gate B are open.

The completed Windows batch took 914.463 s. The linked caption journey took 292.483 s and shared wording took 620.551 s. Report SHA-256 `a7e39cc34d83e2b1db031e9a9063533d4523cd7ff2f630ea68d579367e21ac23`.

### Next eligible group

The [combined private patch](../out/phase6-after-local-mode/out/composed-evidence/artwork-wording.patch) adds optional artwork on stock and authored Menu Text buttons, and corrects scoped Reset measurement for shared GXT keys, fallback, literal and formatted wording. Patch SHA-256 `6912ca8c1c9499a0de6af00978855d67b7339c518680787a831504b5416ce0b7`. Frozen private checkout `out/phase6-after-local-mode`, base `36849625a3559740872eda6f16a0c1dcb251914e`, combined commit `0a658680b3b8a18e6ccdf4caf81bf491ea6b348a`. The [manifest](../out/phase6-after-local-mode/out/composed-evidence/manifest.json) records 16 files and 33 original requirement mappings. Start with Prompt 2269, 2718, 4005, 4211, 4252–4254, `A/field/button.{art,arrange,gap}`, applicable image/state fields, `A/field/text.{key,literal,formatted,fallback}`, `A/case/GXT-03` and `A/case/SHARED-02`. The localized wording measurements exercise stock, linked and creation targets. Source Actions are protected.

Private results include 126 authoring tests (185.474 s), 16 GXT tests (22.109 s), five requirement checks (1.114 s) and TypeScript. All 16 wording/geometry/raster recovery cases, 18 stock glyph/hit comparisons and 30 artwork state/arrangement allocations passed. A French row with only Pressed artwork measured 331.964 px, versus 315.964 px bare. Its Reset passed at a 320 px inset and removing its image preserved revision 14 on rejection. [Real wording reproduction](../out/phase6-after-local-wording/out/wording-evidence/README.md) · [prepared editor fixtures](../out/phase6-after-local-wording/out/wording-native-replay/README.md). No official Windows artwork receipt exists for this candidate. Historical attempts, private runtimes and elapsed time refer to their original hosts.

### Action from the integration checkout

Inspect the live checkout and verify the patch digest. Apply the reviewed combined patch once, then finish the fixture assertions for populated stock Menu Text image layout, UV coordinates and sampling on applicable owners, states and scopes. Preserve unmodified stock frames with no assigned image and check all original-ID mappings. Check the normal picker, five arrangements, gap, states, masks, insets, shared operations, Undo/Redo and reopen. Run private regressions and rebuild before starting ordinary Studio.

```powershell
git status --short --branch
Get-FileHash out/phase6-after-local-mode/out/composed-evidence/artwork-wording.patch
git apply --check out/phase6-after-local-mode/out/composed-evidence/artwork-wording.patch
git apply out/phase6-after-local-mode/out/composed-evidence/artwork-wording.patch
python tools/studio.py check --list
python tools/studio.py check --suite gxt --suite authoring-journal --suite inspector-presentation
node_modules/.bin/tsc.cmd --noEmit
npm.cmd run build
python tools/studio.py doctor
python scripts/verify_editor_batch.py --changed
python scripts/verify_editor_batch.py --plan --areas linked-caption-modes shared-caption-content main-menu-button button-artwork-composition button-artwork-size button-artwork-mask shared-caption-padding --feedback
```

Use the registry to include the affected image-layout, UV and sampling journeys in the same affected-area feedback batch. Run the planned areas without `--plan` on the one Vice City Studio virtual desktop. Keep input identities frozen and credit only observed steps. If a host assertion fails, inspect its receipt with `python tools/studio.py triage out/test-runs/editor-only/<run-id> <area> --json`. The earlier independent appearance failure and its 370 ms reproduction remain in the [cutover record](continuation-through-2026-11-26-local-caption-modes.md).

Continue eligible Main Menu typography, number precision, game language, navigation and remaining property journeys. Separate old private patches for numeric drafts, Unicode language identity, stock font axes, action cancellation and verifier sampling need review against the current schema before promotion. Complete all stopped Windows inventory with zero gameplay starts. Then trace the same authored revision through Connect Game and Play Game in embedded reVC. Pass Gate A before implementing Web ZIP, and verify the extracted export independently over HTTP(S) for Gate B. Only `python tools/studio.py verify --gate final` verifying both gates completes the product goal.
