Review of Issue #165: Flaky budget responsive layout e2e test (Claude Code)

Created: 12/13/2026
Updated: 12/14/2026 17:24:23
Exported: 12/14/2026 17:24:23
Tool: Claude Code (VS Code extension), model Claude Opus 5.5
Note: tool calls are listed by name and description; tool outputs are omitted. Exact message times were not recorded, so only the date is given. The review was done on the `fix/issue-165-flaky-budget-responsive-e2e` branch (commit `d0536a335`).

User:

12/13/2026

## Description

Fixes #165 the flaky E2E test `Budget responsive layout › switches to the mobile layout below the small breakpoint` (`packages/desktop-client/e2e/budget.test.ts`).

The test narrows the viewport from 512px to 511px, then asserts `getByTestId('budget-table')` has count 0. But the desktop and mobile budget tables carry the **same** test id — desktop at `src/components/budget/BudgetTable.tsx:261`, mobile at `src/components/mobile/budget/BudgetTable.tsx:380`. So `toHaveCount(0)` can only pass during the brief gap after the desktop table unmounts and before the mobile one mounts. If the mobile page renders before Playwright's first poll, there is never a zero-match moment and the test fails on the 10s timeout — while the app itself behaved correctly.

The assertion is wrong in both directions: it fails when the app works, and when it passes it only proves the desktop table was briefly absent, not that the mobile layout actually appeared.

**Changes:**

- **Assert on layout-exclusive test ids** (`e2e/budget.test.ts`): after the resize, assert desktop-only `budget-totals` has count 0 and mobile-only `budget-table-header` is visible. The pre-resize assertion also moves off the shared `budget-table` id, so nobody reading the test has to work out which table matched.
- **Page model no longer depends on the shared id** (`e2e/page-models/budget-page.ts`): `budgetTableTotals` was chained under `budgetTable` (`this.budgetTable.getByTestId('budget-totals')`), which made it resolve differently depending on which layout was mounted. It is now page-level: `page.getByTestId('budget-totals')`.
- **No app code changes**, no new test ids, no fixed sleeps (`waitForTimeout`), no raised timeouts, no retries.

**Root-cause evidence:** the trace from the original CI run (`fe41fcec5`, run `42713797001`) has expired — the run was created 2026-11-09 and `.github/workflows/e2e-test.yml:102` sets `retention-days: 30`, so the artifacts API now returns `total_count: 0`. The failure was therefore reproduced locally against the production build with a fresh trace: the page snapshot at the moment of failure is entirely mobile (`Budget page menu` button, mobile month heading, `Expense category groups` grid, bottom `navigation`), and the error signature matches CI exactly (`Expected: 0 / Received: 1 / Timeout: 10000ms`). That confirms the locator matched the **mobile** table.

**Release note:** `upcoming-release-notes/fix-budget-responsive-e2e-flake.md`

**AI disclosure:** the code, the release note, and all of the verification runs below were done with Claude Code (Claude Opus 5).

## Related issue(s)

Fixes #165

Two discrepancies with the issue body, worth correcting there:

- **Scope** says "Only `packages/desktop-client/e2e/budget.test.ts` changes." This PR also changes `e2e/page-models/budget-page.ts` — two files, still within the "1–2 files" the spec review accepted.
- **AC 4**'s parenthetical, "A fast machine may pass every time", is backwards and contradicts S2R, which says "a fast local machine may fail more often than CI." Failure requires the mobile page to mount *before* the first poll, so a faster machine fails *more*. This run failed 25 of 30 times locally, confirming S2R is right and AC 4's parenthetical should be struck.

## Testing

All runs use the production build CI uses (`REACT_APP_NETLIFY=true yarn build:browser --skip-translations`) and the Playwright version CI pins (1.61.1).

| Acceptance criterion (#165) | Test / run | Level | Source of expected value |
| --- | --- | --- | --- |
| AC 1 Desktop layout gone, shared `budget-table` id no longer used | `budget.test.ts` › "switches to the mobile layout…", asserting `budget-totals` has count 0 | e2e | AC; `budget-totals` verified desktop-only |
| AC 2 Mobile layout shown | Same test, asserting `budget-table-header` is visible | e2e | AC; id verified mobile-only |
| AC 3 The test fails when it should | Hand-checked (below) | manual | AC |
| AC 4 Before-fix first-attempt count | Single test, 30 runs, `--retries=0`: **5/30** first-attempt passes (25 failed) | e2e | measured |
| AC 5 30/30 after the fix | Same command: **30/30**, no failure artifacts | e2e | AC |
| AC 6 No sleeps, raised timeouts or retries | See diff; deliberately did not reuse this describe block's `waitForBudgetLayout()`, which contains `waitForTimeout(600)` (`budget.test.ts:406`) | code review | AC |
| Behaviour under runner load (spec review) | Full Functional shard 2/3: **1 failed / 71 passed** before, **72 passed** after | e2e | spec review |

**AC 3 hand-check, both new assertions verified separately:** with `setWidth(MOBILE_BELOW - 1)` removed so the page stays desktop, the first run only tripped the pre-existing sidebar assertion, so each new assertion was then isolated:

- the `budget-totals` assertion fails with `Expected: 0 / Received: 1`, 24 polls all resolving to 1 element;
- the `budget-table-header` assertion fails with `element(s) not found`.

Both are deterministic failures with no timing dependence. The test was restored afterwards — the restored diff is byte-identical to the patch saved beforehand (blob `ef4c697ab`).

**Regression checks:**

- The other consumer of `budgetTableTotals` is the `test.fail()` long-currency-symbol test at `budget.test.ts:543`, which runs at `setWidth(768)` (desktop width). It still fails as expected (`test.fail()` holds, exit code 0) — behaviour unchanged.
- Full Functional shard 2/3: 72 passed / 0 failed.
- `yarn typecheck`: all 10 packages pass. `yarn lint` (oxlint + oxfmt): pass.

**Reproduction commands:**

- Before the fix: `E2E_USE_BUILD=1 yarn workspace @actual-app/web run playwright test e2e/budget.test.ts -g "switches to the mobile layout" --trace on --retries=0 --repeat-each=30 --workers=4`
- Full shard: `E2E_USE_BUILD=1 E2E_WORKERS=4 yarn e2e --shard=2/3 --retries=0`

**Not covered:**

- VRT was not run. This test takes no screenshots and `toMatchThemeScreenshots` is a no-op without `VRT=true`, so no impact is expected.
- Not verified on CI; all numbers above are local, against the production build. The local failure rate (25/30) is much higher than CI's, consistent with "a faster machine fails more often".

## Tech Debt

**Introduced:**

- The test now depends on `budget-totals` staying desktop-only and `budget-table-header` staying mobile-only. If either component is reused in the other layout, this test will need new test ids.

**Encountered:**

- The underlying problem — desktop and mobile budget tables sharing the `budget-table` test id — is **not** fixed here. The issue's Design section rejected the rename (alternative A) because it reaches into product code (`src/components/tour/steps.tsx`) and the mobile page model. `e2e/command-bar.test.ts:23` still asserts that shared id with a raw locator; it carries the same latent ambiguity and is safe only because it runs at desktop width.
- `waitForBudgetLayout()` in this describe block still contains a 600ms fixed sleep (`budget.test.ts:406`). Pre-existing; untouched here.
- CI failure artifacts are kept for 30 days, so the original trace referenced in the issue is already gone. That window is short for diagnosing timing-dependent flakes.

## Checklist

- [x] Release notes added (see link above)
- [x] No obvious regressions in affected areas
- [x] Self-review has been performed - I have read every line of this diff and can explain what each change does and why it is needed

Does the current codebase fulfill this issue?

Assistant:

12/13/2026

> Tool: Bash — Show the latest commit and diff against master

> Tool: Bash — Verify test id usage, cited line numbers, and the issue text

> Tool: Bash — Check where BudgetTotals and budgetTableTotals are used

> Tool: Bash — Check page-model methods that use budgetTableTotals

Mostly yes. The code on `fix/issue-165-flaky-budget-responsive-e2e` (commit `d0536a335`) does what the description says, and I checked its claims against the source. I couldn't open issue #165 itself because `gh` isn't installed here, so I compared against the acceptance criteria as your description quotes them. I also didn't run the e2e tests, so the 5/30 and 30/30 figures are still only your local results.

**What the source confirms**
- **Both layouts use the same id.** The desktop table (`BudgetTable.tsx:261`) and the mobile table (`mobile/budget/BudgetTable.tsx:380`) both have `data-testid="budget-table"`. That explains the flake.
- **The new ids belong to one layout each.** `budget-totals` comes only from `BudgetTotals.tsx:64`, and only the desktop `BudgetTable` imports it. `budget-table-header` appears only in the mobile table (`mobile/budget/BudgetTable.tsx:442`).
- **AC 1/2:** the test now checks that `budget-totals` has count 0 and that `budget-table-header` is visible. Neither check uses the shared id.
- **AC 6:** the diff adds no `waitForTimeout`, no raised timeouts and no retries. The 600ms sleep at `budget.test.ts:406` was already there.
- **Other claims check out:** the page model no longer scopes `budgetTableTotals` to `budgetTable`. The release note exists. `command-bar.test.ts:23` still uses the shared id. `retention-days: 30` is at `e2e-test.yml:102`. The tour still targets `budget-table` in `tour/steps.tsx`.

**Fix these in the PR text before posting**
1. **"The other consumer of `budgetTableTotals` is the `test.fail()` test" is wrong.** The page model also uses it in `getTotalBudgeted`, `getTotalSpent`, `getTotalLeftover` and `getTotalBudgetedAmount` (`budget-page.ts:51-75, 285`), and other tests in `budget.test.ts` call those methods. The behaviour doesn't change, because those tests run at desktop width and there is only one `budget-totals`. Your shard 2/3 run (72 passed) likely covers them. Still, the sentence should name these methods rather than say there is only one consumer.
2. **Line reference:** the `test.fail()` test begins at `budget.test.ts:543`, but it uses `budgetTableTotals` at line 567. Line 543 is fine if you mean the test.
3. **Model name:** the commit trailer says "Claude Opus 5", but the current model is Opus 5.5. That only matters if you want the disclosure to be exact.

None of these block the fix. Two process notes: your repo rules say not to fill in the PR template unless a human asks for it, in which case it must be written in Chinese. Since you wrote this description yourself, that rule probably doesn't apply. The PR title also needs the `[AI]` prefix.

User:

12/13/2026

| Criterion | Score (1–10) | Notes |
|---|---|---|
| Correctness — does the change do what the issue asked? | | |
| Test coverage — are tests present and meaningful? | | |
| Code quality — consistent style, clear naming, no unnecessary duplication | | |
| Documentation — inline comments and PR description are clear | | |
| AI transparency — if AI was used, is there evidence of human verification? | | |
| Overall — would you merge this as-is? | | |

Fill out this template for PR review.

Assistant:

12/13/2026

Written for: the PR author and course reviewers reading this PR review.

| Criterion | Score (1–10) | Notes |
|---|---|---|
| Correctness — does the change do what the issue asked? | 9 | The root cause is right: the desktop table (`BudgetTable.tsx:261`) and the mobile table (`mobile/budget/BudgetTable.tsx:380`) both use the `budget-table` id. The new assertions use ids that each appear in only one layout. `budget-totals` comes only from `BudgetTotals.tsx`, which only the desktop table imports. `budget-table-header` appears only in the mobile table. The test now proves that the desktop layout is gone *and* that the mobile layout appeared. No app code changed. Not scored 10 because the shared id itself remains, as the PR says, and `command-bar.test.ts:23` still has the same hidden ambiguity. |
| Test coverage — are tests present and meaningful? | 9 | Strong evidence for a flake fix: 5/30 first-attempt passes before the fix and 30/30 after, both with `--retries=0` against the production build. Full shard 2/3 went from 1 failure to 0. The PR also checks that each new assertion fails when the page stays desktop (AC 3). The only gaps are no CI confirmation and no VRT run, and the PR states both. |
| Code quality — consistent style, clear naming, no unnecessary duplication | 9 | The diff is small and focused: 2 test files plus the release note. `mobileBudgetTableHeader()` follows the same pattern as the existing `sidebar()` helper. Moving `budgetTableTotals` to page level removes a locator that silently depended on which layout was mounted. No sleeps, raised timeouts or retries. Small nit: the mobile page model already has a `budgetTableHeader` locator, so reusing or noting it was an option. Defining it locally is still reasonable. |
| Documentation — inline comments and PR description are clear | 8 | The inline comments explain *why* the shared id is avoided, which future readers need. The description is thorough: it maps each acceptance criterion to evidence, includes the reproduction commands, and has an honest tech-debt section. Two corrections are needed. First, "the other consumer of `budgetTableTotals` is the `test.fail()` test" is incomplete: `getTotalBudgeted`, `getTotalSpent`, `getTotalLeftover` and `getTotalBudgetedAmount` in `budget-page.ts` also use it. Behaviour is unchanged because they run at desktop width. Second, that test's use of the locator is at line 567, while line 543 is where the test starts. |
| AI transparency — if AI was used, is there evidence of human verification? | 7 | AI use is disclosed clearly in the PR, the commit trailer and the `[AI]` title prefix. The self-review box is ticked. However, the disclosure says Claude Code did *all* the verification runs, so there is little direct evidence that a human checked the results independently, beyond the self-review checklist. One human re-run of the 30× command, or a CI link, would strengthen this. The trailer names "Claude Opus 5"; check that this matches the model actually used. |
| Overall — would you merge this as-is? | 8 | **Approve with minor changes.** The code is correct and ready to merge. Before merging, fix the `budgetTableTotals` consumer statement in the description, and preferably get one green CI run of the e2e job, since all numbers so far are local. Track the shared `budget-table` id as follow-up work in a separate PR. |

If you post this to GitHub yourself, nothing extra is required. If an agent posts it, the repo rules say it must begin with 🤖.

User:

12/14/2026 17:24

Export this conversation into an AI log in the C:\Users\sarag\actual-budget\ai-logs\sprint4\sgstrick folder. Make it similar in format and structure to those in the C:\Users\sarag\actual-budget\ai-logs\sprint3\sgstrick folder

Assistant:

12/14/2026 17:24

> Tool: Bash — List existing AI logs and preview sprint3 examples

> Tool: Bash — Preview a sprint4 log header and a review log ending

> Tool: Bash — Get current local date and time

> Tool: Write — ai-logs/sprint4/sgstrick/2026-12-14_claude-code_review-165.md

Exported this conversation to `ai-logs/sprint4/sgstrick/2026-12-14_claude-code_review-165.md`.
