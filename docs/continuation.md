# Current handoff

## Phase 6 · Main Menu and its Elements hierarchy

The full product goal is active. Work in `C:/Users/user/Documents/GitHub/gta-vice-city-studio` on master. Use [AGENTS.md](../AGENTS.md), the [Windows commands](../README.md#verification) and [developer guide](development.md). One integration owner uses the Vice City Studio virtual desktop. Leave desktop switching to the user. Both gates remain open. The next host action is a stopped Windows Electron feedback run. No gameplay has started in these batches.

Original Main Menu source and actions are in Prompt.md lines 4812–4826. For this batch also inspect ELTREE-04/05/06, THMB-11, the nesting contract at line 1661, the [source requirement mappings](coverage.json) and [registered areas](../tools/editor_areas.py). Prompt SHA-256 `10daf6f2a46627ac5fcb81d5a8d56d5ea522ccbd028348d5dae66eb128a0a5ed`, engine `acde392e0ba582156fcf516dbaeb73b73adebb3e`, SDK `c0bb220cb6e6f4e0fabb6f6db9efd53390ef5e56`, patch `48f0c73e525950e40c969fee990e2693638b7fda24294bcd03b3cd0bfb9fe0d9`. QA parent `out/qa-installation` matches retail inventory `ab9fdbe9adeefbe5dbd398f3057eee2cf0dff5977f1853c4d1305f9390bb4b2a`. Keep protected inputs and raw observations local.

### Prior candidates and observations

| Commit | Stopped desktop evidence |
| --- | --- |
| `b48d2dea8d9f6edbb97dc6d14c947700ec65a004` | [Nine-area checkpoint](continuation-through-2026-11-26-main-menu-nine-areas.md). Candidate `fa059103…`; all nine artwork, numeric and caption areas validated in 1,256.798 s. |
| `02a1974751a379d4e098edfcd7c888d9d6eeeb12` | [Conditional wording and virtual rows](continuation-through-2026-11-26-conditional-and-tree.md). Candidate `a1d25bef…`; nine of eleven areas validated in 1,048.444 s. Backdrop reopen and source-name draft recovery failed; their respective reproductions and fixes are linked below. |
| `460c9c34ecfd9cfe6a8b264208d2107e2575376f` | [Reopen recovery checkpoint](continuation-through-2026-11-26-reopen-recovery.md). Candidate `46a2da13…` passed both repaired areas and document transition. The added conditional test used an ASCII fixture within the 4,096-byte limit. [Triage](../out/reports/main-menu-resume-20261126/recovery-previous-triage.json). Replacing it with two-byte characters verified branch-specific draft recovery. The [four-area report](../out/test-runs/editor-only/639f615816a84a2f8183a188f9d88f83/report.json) retained three receipts on their original candidate and validated the 130.948 s typography rerun on `cc8173bc…`. |

Each retained checkpoint gives full IDs, test counts, elapsed time and the scope actually observed. These are development receipts. Main Menu inventory currently contains 2,220 bindings across 17 owners. Registration alone does not close a binding. The [clean setup](setup-verification.md) at `C:/Users/user/vcqa-fofsujd8` passed all 17 commands on lockfile `82c392c5dfcf7e6f8b7ccde9c71d02c1aef8358998e0d80a55c7e0af112374ef`, including engine compilation, effective catalogue reproduction, QA, doctor and 245 service tests.

### Current implementation and private evidence

Candidate `fb3db4eba89c4ea74bf725b97b9c1cac899c978008f02a1b30348a80a10f77c1`. Compiled Studio `c83dd35efcdee80dd8f6f3192b33b03d3f984bf4ed07f96dc026738a217bc680`. Compiled renderer `a2b9d10af4e6f193cf91a9be99dbdc8ada6a849e660092a7ab432770c84342b7`. The [eight-file integration manifest](../out/reports/main-menu-resume-20261126/deep-integrated.json) records exact inputs. The real fixture creates fifteen Main Menu Containers and two Button siblings through the authoring service. The [independent QA lease](../out/phase6-main-menu-conditional-next/out/tree-fixture/parent-qa-lease.json) generated revision 19 in 6.508 s and released all aliases with the original parent journal digest intact.

At logical level 17 the [old insertion line](../out/phase6-main-menu-conditional-next/out/tree-fixture/deep-drag-before.json) was offset by 8 px when the row displayed 108 px of indentation. The [old pointer drop](../out/phase6-main-menu-conditional-next/out/tree-fixture/deep-pointer-before.json) moved a Button from ancestor 15 to ancestor 6 when dropped below its final sibling's label. Reproduce in `out/phase6-main-menu-conditional-next` with the original renderer and a retained deep fixture, using `tree-deep-drag.mjs` for the line or `tree-deep-pointer.mjs` for the drop. Wall time for these first failures was unavailable.

Headless Tree now receives the same 18 px nominal step used by the rows. The indicator takes its Y and row span from Headless Tree and uses the displayed width budget for X. Compressed-label drops translate pointer X to the true logical level; visible ancestor guides remain direct targets. The [combined private renderer journey](../out/phase6-main-menu-conditional-next/out/tree-fixture/deep-insertion-visible.json) passed at pane widths 280, 375 and 235 px, with 29 mounted of 259 filtered rows. It verified both pointer targets, actual sibling order and parentage, preserved journal on Cancel, Undo/Redo, reopen and Reset to Creation Defaults. An early combined replay produced no drag events because the siblings were outside the viewport after reopen. Scroll the target fully into view before the measured pointer drop. True Windows DPI, additional devices/themes and Assets remain open under their original IDs.

### Next Windows batch

TypeScript, npm build, [11 doctor checks](../out/reports/main-menu-resume-20261126/deep-doctor.json) and the documentation check passed. The [change analysis](../out/reports/main-menu-resume-20261126/deep-changed.json) selected all 126 registered areas. All [245 service tests across 16 suites](../out/reports/main-menu-resume-20261126/deep-services.json) passed. The [ten-area plan](../out/reports/main-menu-resume-20261126/deep-plan.log) found no matching receipts. Formal editor acceptance and elapsed host batch time remain unavailable.

```powershell
$areas = 'element-tree-insertion','element-search','main-menu-hierarchy','main-menu-containers','tree-commands','main-menu-screen-journey','main-menu-interaction','main-menu-logo-appearance','main-menu-cursor','main-menu-placement'
python scripts/verify_editor_batch.py --plan --areas $areas --feedback
python scripts/verify_editor_batch.py --areas $areas --feedback
```

Triage any failure with `python tools/studio.py triage out/test-runs/editor-only/<run> <area> --json` before repeating the host journey. Keep independent changes in private copies during the run, then integrate at stable boundaries. Complete Main Menu first, the remaining stopped editor inventory, all 24 families and shared Studio surfaces. Carry each control, option, owner, state and scope through validation, Design, save/reopen, recovery and contextual Reset under its original ID. Finish formal stopped acceptance on one candidate with zero starts. Then carry the same authored revision through ordinary Connect Game and Play Game for embedded behavior and parity. Only after Gate A implement Web ZIP and independently verify the extracted package over HTTP(S) for Gate B. Only `python tools/studio.py verify --gate final` closes the goal.
