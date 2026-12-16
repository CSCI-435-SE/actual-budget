# Sprint 4 Final Report

## Team

- **Team name:** The Budgeters
- **Project:** Actual Budget
- **Repository:** [github.com/CSCI-435-SE/actual-budget](https://github.com/CSCI-435-SE/actual-budget)

| Member              | GitHub username    |
| :------------------ | :----------------- |
| Liam McLemore       | TigerK9            |
| Isabella Sasso      | icsasso            |
| Bennett Matuszewski | bennettmatuszewski |
| Sara Strick         | sgstrick           |
| Reese Bryan         | RaccoonSwarm       |
| James Leonard       | jamesleonard3rd    |

## Deliverables Summary

| Deliverable                     | Where to find it                                                                                                                              |
| :------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| D1 – Sprint backlog             | [Sprint 4 milestone](https://github.com/CSCI-435-SE/actual-budget/milestone/4) and [Sprint Backlog](#sprint-backlog)                          |
| D2 – Requirements specification | Issue bodies, linked in the [Sprint Backlog](#sprint-backlog) table                                                                           |
| D3 – Design decisions           | Design section of each issue or PR; summarized in [Requirements & Design](#requirements--design)                                              |
| D4 – Pull requests              | [Completed Issues](#completed-issues)                                                                                                         |
| D5 – AI logs                    | [`ai-logs/sprint4/`](https://github.com/CSCI-435-SE/actual-budget/tree/master/ai-logs/sprint4); summarized in [AI Tool Usage](#ai-tool-usage) |
| D6 – Final report               | This file                                                                                                                                     |
| D7 – Final release              | [`v26.9.0-csci435-s4`](https://github.com/CSCI-435-SE/actual-budget/releases/tag/v26.9.0-csci435-s4)                                          |

## Project Summary

Our Sprint 0 release ([`v26.9.0-csci435-s0`](https://github.com/CSCI-435-SE/actual-budget/releases/tag/v26.9.0-csci435-s0)) was an unchanged copy of upstream Actual Budget. Across Sprints 1–4 we merged 108 pull requests, counting code, docs and AI-log PRs.

**New capabilities:**

- **Budget export:** a budget month can be exported as CSV ([#56](https://github.com/CSCI-435-SE/actual-budget/issues/56)) or as a formatted PDF from a new Export menu ([#60](https://github.com/CSCI-435-SE/actual-budget/issues/60), [#61](https://github.com/CSCI-435-SE/actual-budget/issues/61)). The PDF layout was cleaned up in Sprint 3 ([#97](https://github.com/CSCI-435-SE/actual-budget/issues/97)).
- **Subcategories:** the main budget page and reports show subcategories ([#54](https://github.com/CSCI-435-SE/actual-budget/issues/54), [#55](https://github.com/CSCI-435-SE/actual-budget/issues/55)). Custom report graphs draw them as stacked bar segments ([#151](https://github.com/CSCI-435-SE/actual-budget/issues/151)) and as an outer donut ring ([#152](https://github.com/CSCI-435-SE/actual-budget/issues/152)).
- **Savings goals:** a goal card widget pulls in real spending data and has its own settings screen ([#62](https://github.com/CSCI-435-SE/actual-budget/issues/62)–[#64](https://github.com/CSCI-435-SE/actual-budget/issues/64)).
- **Reports:**
  - the percentage change in net worth ([#11](https://github.com/CSCI-435-SE/actual-budget/issues/11))
  - a personal rate of inflation report ([#15](https://github.com/CSCI-435-SE/actual-budget/issues/15))
  - a "(modified)" label on all 13 report widgets when their settings differ from the saved widget ([#125](https://github.com/CSCI-435-SE/actual-budget/issues/125), [#126](https://github.com/CSCI-435-SE/actual-budget/issues/126))
  - Esc to return from a report's sub-view ([#12](https://github.com/CSCI-435-SE/actual-budget/issues/12))
- **Receipts (team feature):** images and PDFs can be attached to transactions on desktop and mobile ([#154](https://github.com/CSCI-435-SE/actual-budget/issues/154), [#155](https://github.com/CSCI-435-SE/actual-budget/issues/155)). Transactions with attachments can be filtered, and their attachments exported as a zip ([#156](https://github.com/CSCI-435-SE/actual-budget/issues/156)). In budgets that use a sync server, attachments are now stored on the server and sync across devices ([#180](https://github.com/CSCI-435-SE/actual-budget/issues/180)).
- **Rules, schedules, tags and payees:**
  - rules can be duplicated ([#159](https://github.com/CSCI-435-SE/actual-budget/issues/159))
  - schedules can be edited in bulk ([#65](https://github.com/CSCI-435-SE/actual-budget/issues/65))
  - the Tags page shows how many transactions use each tag ([#148](https://github.com/CSCI-435-SE/actual-budget/issues/148))
  - the Payees page has two new columns, Transactions and Last Used ([#149](https://github.com/CSCI-435-SE/actual-budget/issues/149))
- **Customization and accessibility:**
  - adjustable font size and icon size ([#52](https://github.com/CSCI-435-SE/actual-budget/issues/52), [#53](https://github.com/CSCI-435-SE/actual-budget/issues/53))
  - account colors ([#24](https://github.com/CSCI-435-SE/actual-budget/issues/24))
  - tag colors with a hex field and a color wheel ([#66](https://github.com/CSCI-435-SE/actual-budget/issues/66), [#67](https://github.com/CSCI-435-SE/actual-budget/issues/67))
  - decorative backgrounds that follow the theme ([#29](https://github.com/CSCI-435-SE/actual-budget/issues/29))
  - a sidebar whose content panel resizes when it opens or closes ([#68](https://github.com/CSCI-435-SE/actual-budget/issues/68), [#69](https://github.com/CSCI-435-SE/actual-budget/issues/69))
- **Undo:** Ctrl/Cmd+Z now works right after editing a transaction and pressing Enter ([#5](https://github.com/CSCI-435-SE/actual-budget/issues/5)).

**What works better:**

- **Bug fixes:**
  - Context menus no longer close early when the sidebar is pinned ([#118](https://github.com/CSCI-435-SE/actual-budget/issues/118)).
  - Report graphs show subcategories correctly ([#100](https://github.com/CSCI-435-SE/actual-budget/issues/100)).
  - Pressing Enter keeps a new tag's description ([#183](https://github.com/CSCI-435-SE/actual-budget/issues/183)).
- **CI:**
  - At Sprint 0, CI didn't run on our PRs at all. It now runs on GitHub's own runners ([#101](https://github.com/CSCI-435-SE/actual-budget/issues/101)).
  - Lint and stale-screenshot failures were fixed ([#119](https://github.com/CSCI-435-SE/actual-budget/issues/119), [#120](https://github.com/CSCI-435-SE/actual-budget/issues/120)), as were tests that failed on upstream and on Windows ([#94](https://github.com/CSCI-435-SE/actual-budget/issues/94), [#98](https://github.com/CSCI-435-SE/actual-budget/issues/98)).
  - Screenshots can be regenerated with one workflow ([#153](https://github.com/CSCI-435-SE/actual-budget/issues/153)).
- **Testing:**
  - A real sync server with two or more real clients runs in our tests for the first time ([#161](https://github.com/CSCI-435-SE/actual-budget/issues/161), [#162](https://github.com/CSCI-435-SE/actual-budget/issues/162)).
  - The Tags page has E2E and screenshot tests ([#157](https://github.com/CSCI-435-SE/actual-budget/issues/157)).
  - Each member ran mutation testing with Stryker in Sprint 3.
  - A flaky budget-layout test was fixed at its root cause ([#165](https://github.com/CSCI-435-SE/actual-budget/issues/165)).
  - In Sprint 3 alone, the unit and integration suites grew from 3,909 to 4,385 passing tests.

**What changed most:**

- The reports area (`desktop-client/src/components/reports/` and its screenshots), which took subcategories, the "(modified)" labels, new reports and the goal card.
- The end-to-end test suite (`desktop-client/e2e/`, about 18% of changed files).
- The budget, sidebar and modal components.
- In loot-core, the server code behind the new features. The biggest piece is the new attachments module, which runs from its database table through cleanup and export to, with #180, the sync server.

## Sprint Overview

Sprint 4 ran from Nov 24 to Dec 15. Our goals were to finish the receipts team feature ([#150](https://github.com/CSCI-435-SE/actual-budget/issues/150)), finish the subcategory graphs, and fix bugs and flaky tests from the Sprint 3 hardening list.

**What was delivered:** all 8 issues in the backlog were merged, and the receipts feature is complete apart from the gaps listed in [Team Feature Status](#team-feature-status).

- **Features:**
  - Subcategories as stacked segments in custom report bar graphs ([#151](https://github.com/CSCI-435-SE/actual-budget/issues/151), [PR #197](https://github.com/CSCI-435-SE/actual-budget/pull/197)) and as an outer ring on the donut graph ([#152](https://github.com/CSCI-435-SE/actual-budget/issues/152), [PR #201](https://github.com/CSCI-435-SE/actual-budget/pull/201)).
  - Finding and exporting transaction attachments ([#156](https://github.com/CSCI-435-SE/actual-budget/issues/156), [PR #199](https://github.com/CSCI-435-SE/actual-budget/pull/199)).
  - Background options in Settings ([#29](https://github.com/CSCI-435-SE/actual-budget/issues/29), [PR #207](https://github.com/CSCI-435-SE/actual-budget/pull/207)).
- **Bug fixes:** pressing Enter no longer drops a new tag's description ([#183](https://github.com/CSCI-435-SE/actual-budget/issues/183), [PR #206](https://github.com/CSCI-435-SE/actual-budget/pull/206)). Ctrl/Cmd+Z undoes a transaction edit right after pressing Enter ([#5](https://github.com/CSCI-435-SE/actual-budget/issues/5), [PR #208](https://github.com/CSCI-435-SE/actual-budget/pull/208)).
- **Hardening:** the flaky budget-layout E2E test is fixed ([#165](https://github.com/CSCI-435-SE/actual-budget/issues/165), [PR #203](https://github.com/CSCI-435-SE/actual-budget/pull/203)). It went from 5 of 30 passes to 30 of 30.
- **Team feature:** storing attachments on the sync server and syncing them across devices ([#180](https://github.com/CSCI-435-SE/actual-budget/issues/180), [PR #211](https://github.com/CSCI-435-SE/actual-budget/pull/211)). Merged Dec 15 after one round of requested changes.

**Scope changes:**

- The "export works only when the sync server is reachable" criterion moved from #156 to #180, because attachments were still stored on the device only when #156 was built.
- #5 and #29 weren't in the Sprint 3 plan. Sara took them as two small issues to meet the per-member minimum.

## Carryovers from Sprint 3 and What Changed

The [Sprint 3 plan](../sprint3/report.md#sprint-4-plan) carried eight items into Sprint 4, and we finished three of them:

- Find and export for receipt attachments ([#156](https://github.com/CSCI-435-SE/actual-budget/issues/156), [PR #199](https://github.com/CSCI-435-SE/actual-budget/pull/199)).
- The flaky budget-page layout test ([#165](https://github.com/CSCI-435-SE/actual-budget/issues/165), [PR #203](https://github.com/CSCI-435-SE/actual-budget/pull/203)).
- The bug where pressing Enter dropped a new tag's description ([#183](https://github.com/CSCI-435-SE/actual-budget/issues/183), [PR #206](https://github.com/CSCI-435-SE/actual-budget/pull/206)).

| Sprint 3 item | What happened in Sprint 4 |
| :------------ | :------------------------ |
| Find and export attachments ([#156](https://github.com/CSCI-435-SE/actual-budget/issues/156)) | **Done**, [PR #199](https://github.com/CSCI-435-SE/actual-budget/pull/199). Its sync-server criterion moved to #180. |
| Flaky budget-layout test ([#165](https://github.com/CSCI-435-SE/actual-budget/issues/165)) | **Done**, [PR #203](https://github.com/CSCI-435-SE/actual-budget/pull/203): 5 of 30 local passes before the fix, 30 of 30 after. |
| Enter drops a new tag's description ([#183](https://github.com/CSCI-435-SE/actual-budget/issues/183)) | **Done**, [PR #206](https://github.com/CSCI-435-SE/actual-budget/pull/206). The E2E workaround that pointed to this issue was removed. |
| Server storage and sync for attachments ([#180](https://github.com/CSCI-435-SE/actual-budget/issues/180)) | **Done**, [PR #211](https://github.com/CSCI-435-SE/actual-budget/pull/211), merged Dec 15. Receipts now sync across devices. Known gaps are listed in [Team Feature Status](#team-feature-status). |
| Flaky tags hue-slider test that we added ([#194](https://github.com/CSCI-435-SE/actual-budget/issues/194)) | **Not done.** It was meant to be our first priority. |
| Flaky Desktop onboarding screenshot test ([#195](https://github.com/CSCI-435-SE/actual-budget/issues/195)) | **Not done.** |
| Large offline uploads can't sync ([#186](https://github.com/CSCI-435-SE/actual-budget/issues/186)) | **Not done.** Its test is still skipped, with a link to the issue. |
| Narrow-viewport layout bug ([#139](https://github.com/CSCI-435-SE/actual-budget/issues/139)), from Sprint 2 | **Not done.** |

**What changed.** We spent our time on report features and small fixes that weren't in the Sprint 3 plan, instead of the harder hardening and sync work. We added subcategories to custom reports as stacked bar segments ([#151](https://github.com/CSCI-435-SE/actual-budget/issues/151), [PR #197](https://github.com/CSCI-435-SE/actual-budget/pull/197)) and as an outer donut ring ([#152](https://github.com/CSCI-435-SE/actual-budget/issues/152), [PR #201](https://github.com/CSCI-435-SE/actual-budget/pull/201)). We also fixed Ctrl/Cmd+Z undo for transactions ([#5](https://github.com/CSCI-435-SE/actual-budget/issues/5), [PR #208](https://github.com/CSCI-435-SE/actual-budget/pull/208)) and added background options ([#29](https://github.com/CSCI-435-SE/actual-budget/issues/29), [PR #207](https://github.com/CSCI-435-SE/actual-budget/pull/207)). The subcategory graphs finished a line of work we started in Sprint 1. They were easier to pick up than flaky tests whose cause wasn't known (#194, #195) or a change to how the sync server accepts uploads (#186).

Two process changes from Sprint 3:

- **Code reviews now state what was checked.** Approvals list what the reviewer checked, and a re-approval after "changes requested" says what was re-checked.
- **Mutation testing and the mid-sprint check-in were dropped** from the course requirements. That time went into the team feature.

## Sprint Backlog

**Milestone:** [Sprint 4 milestone](https://github.com/CSCI-435-SE/actual-budget/milestone/4)

**How we read the columns.** _Owner_ is the person who created the issue and wrote its spec. _Assigned to_ is the person who implemented it.

**Story points.** We use the same 1–10 scale as before: 1–2 is small, 3–7 is medium and 8–10 is large. We scored each issue by the size of its PR (lines added, not counting AI logs) and how hard the work was:

- **#180 (7):** the largest PR of the sprint, with about 2,150 lines of code and 2,540 lines of tests. It adds new server endpoints, a cleanup job and the first synced attachment rows.
- **#156 (6):** about 820 lines of code and 750 of tests. It covers search, desktop and mobile export, and building the ZIP file.
- **#151 and #152 (5 each):** about 610 and 350 lines of chart code, plus about 470 and 610 lines of tests. #152 rewrote most of the donut chart.
- **#29 and #5 (2 each):** a new setting across 9 small files (+137 lines), and an undo shortcut moved into its own module (+99 lines). Each has 130–190 lines of tests.
- **#165 (2):** only 12 changed lines, but finding the race took 30 test runs and a full shard run.
- **#183 (1):** a 5-line fix plus one E2E test.

**Backlog rationale.**

- **Team feature first.** The course asked teams to finish their feature first, so the two remaining receipts sub-issues went in first: #156 (find and export) and #180 (server storage and sync).
- **Hardening from Sprint 3.** #165 (flaky test) and #183 (a bug found by our own Sprint 3 E2E tests).
- **Scope minimum.** Each CSCI 435 member needed one medium issue, or the same points in smaller issues. Liam, Isabella, Bennett and Reese each took a medium issue. Sara and James each took two small issues, worth 4 and 3 points, which is at least the 3 points of a medium issue.
- **Left out:** #194, #195, #186 and #139 (see [Carryovers](#carryovers-from-sprint-3-and-what-changed)).

| Issue | Owner | Assigned to | Points | Scope | PR | Status |
| :---- | :---- | :---------- | :----- | :---- | :- | :----- |
| Store attachments on the sync server and sync them across devices ([#180](https://github.com/CSCI-435-SE/actual-budget/issues/180)) – _team feature, Sprint 3 carryover_ | jamesleonard3rd | icsasso | 7 | Medium | [#211](https://github.com/CSCI-435-SE/actual-budget/pull/211) | Merged |
| Find and export transaction attachments ([#156](https://github.com/CSCI-435-SE/actual-budget/issues/156)) – _team feature, Sprint 3 carryover_ | jamesleonard3rd | RaccoonSwarm | 6 | Medium | [#199](https://github.com/CSCI-435-SE/actual-budget/pull/199) | Merged |
| Show subcategories as stacked segments in custom report bar graphs ([#151](https://github.com/CSCI-435-SE/actual-budget/issues/151)) | jamesleonard3rd | bennettmatuszewski | 5 | Medium | [#197](https://github.com/CSCI-435-SE/actual-budget/pull/197) | Merged |
| Show subcategories as an outer ring in the custom report donut graph ([#152](https://github.com/CSCI-435-SE/actual-budget/issues/152)) | jamesleonard3rd | TigerK9 | 5 | Medium | [#201](https://github.com/CSCI-435-SE/actual-budget/pull/201) | Merged |
| Pressing Enter in a new tag's description field drops the description ([#183](https://github.com/CSCI-435-SE/actual-budget/issues/183)) – _hardening_ | RaccoonSwarm | jamesleonard3rd | 1 | Small | [#206](https://github.com/CSCI-435-SE/actual-budget/pull/206) | Merged |
| Flaky E2E: budget page sometimes stays in the desktop layout ([#165](https://github.com/CSCI-435-SE/actual-budget/issues/165)) – _hardening_ | TigerK9 | jamesleonard3rd | 2 | Small | [#203](https://github.com/CSCI-435-SE/actual-budget/pull/203) | Merged |
| Add the ability to change the background ([#29](https://github.com/CSCI-435-SE/actual-budget/issues/29)) | sgstrick | sgstrick | 2 | Small | [#207](https://github.com/CSCI-435-SE/actual-budget/pull/207) | Merged |
| Undo last transaction edit or deletion ([#5](https://github.com/CSCI-435-SE/actual-budget/issues/5)) | bennettmatuszewski | sgstrick | 2 | Small | [#208](https://github.com/CSCI-435-SE/actual-budget/pull/208) | Merged |

**Issues per member:**

| Member             | Issues implemented |
| :----------------- | :----------------- |
| TigerK9            | #152 (medium)      |
| icsasso            | #180 (medium)      |
| bennettmatuszewski | #151 (medium)      |
| sgstrick           | #29, #5 (small)    |
| RaccoonSwarm       | #156 (medium)      |
| jamesleonard3rd    | #183, #165 (small) |

## Requirements & Design

**Were specs complete before coding?** Every issue had a written spec before coding. Only four of the eight had a teammate's spec review posted on the issue before the PR opened:

| Issue | Spec review | PR opened |
| :---- | :---------- | :-------- |
| [#151](https://github.com/CSCI-435-SE/actual-budget/issues/151) | TigerK9, Dec 3 | Dec 5 |
| [#152](https://github.com/CSCI-435-SE/actual-budget/issues/152) | bennettmatuszewski, Dec 5 ("approved, with small fixes") | Dec 13 |
| [#165](https://github.com/CSCI-435-SE/actual-budget/issues/165) | bennettmatuszewski, Dec 3 ("changes requested") | Dec 13 |
| [#180](https://github.com/CSCI-435-SE/actual-budget/issues/180) | icsasso, Dec 12 | Dec 15 |
| [#156](https://github.com/CSCI-435-SE/actual-budget/issues/156), [#183](https://github.com/CSCI-435-SE/actual-budget/issues/183), [#29](https://github.com/CSCI-435-SE/actual-budget/issues/29), [#5](https://github.com/CSCI-435-SE/actual-budget/issues/5) | None on the issue | Dec 12–14 |

The reviews changed the specs. For example, Bennett's review of #165 said about 10 runs was too few to prove a fix, and asked for 30 or more clean runs plus a full shard run. That became PR #203's evidence. The #180 review settled its open questions in a Resolved Decisions section before coding started.

**Surprises:**

- #156's server-reachability criterion couldn't be done until #180 existed, so it moved there.
- The #165 spec had the flake backwards. It said a fast machine might pass every time, but the failure needs the mobile page to mount before Playwright's first check, so a fast machine fails more often. Locally, the test passed only 5 of 30 times before the fix.
- #183 wasn't a timing race. Enter submitted the new tag in the capture phase, before the description cell had committed its text, so it failed every time.

**Key design decisions.** A sample of this sprint's decisions. Full details, including consequences, are in each linked issue or PR.

| Issue / PR | Decision | Alternatives considered | Why |
| :--------- | :------- | :---------------------- | :-- |
| [#152](https://github.com/CSCI-435-SE/actual-budget/issues/152) / [PR 201](https://github.com/CSCI-435-SE/actual-budget/pull/201) (TigerK9) | A pure, type-strict function builds the inner and outer rings from #151's rows and colors, and one renderer draws any two-ring donut. | Copy the existing Category+Group two-ring branch; compute subcategory amounts inside `DonutGraph.tsx`; draw a nested `<Pie>` per category. | A copy duplicates the hover and click code, and recomputing repeats #151's split. Nested pies need hand-computed angles. A pure builder can be unit tested without drawing anything. |
| [#165](https://github.com/CSCI-435-SE/actual-budget/issues/165) / [PR 203](https://github.com/CSCI-435-SE/actual-budget/pull/203) (jamesleonard3rd) | Fix the test, not the app: check that a desktop-only element is gone and a mobile-only element is shown. | Rename one of the two `budget-table` test ids; scope the count to a desktop container; raise the timeout or add retries. | Uses ids that already exist and changes only the test. The failing run waited 10 s with the right page on screen, so more time wouldn't help. |
| [#29](https://github.com/CSCI-435-SE/actual-budget/issues/29) / [PR 207](https://github.com/CSCI-435-SE/actual-budget/pull/207) (sgstrick) | Preset CSS backgrounds built from the theme's color variables. | Let users upload an image; a solid-color picker. | No file storage is needed, and presets recolor with the theme, so they stay readable in dark mode. |
| [#5](https://github.com/CSCI-435-SE/actual-budget/issues/5) / [PR 208](https://github.com/CSCI-435-SE/actual-budget/pull/208) (sgstrick) | One capture-phase listener for Ctrl+Z, which uses the browser's undo only when the focused field has unsaved typing. | Remove `stopPropagation()` in the table's `InputValue`; compare the field's value with its value on focus; always run the app's undo. | Fixes the cause everywhere, not just in the table, and keeps the browser's undo where it is useful. |

## Completed Issues

| Issue | Owner | PR | Author | Reviewer(s) | Status | Description |
| :---- | :---- | :- | :----- | :---------- | :----- | :---------- |
| Show subcategories as stacked segments in custom report bar graphs ([#151](https://github.com/CSCI-435-SE/actual-budget/issues/151)) | jamesleonard3rd | [#197](https://github.com/CSCI-435-SE/actual-budget/pull/197) | bennettmatuszewski | icsasso | Closed and Merged | In the Bar and Stacked Bar graphs, a parent category with checked subcategories is now split into stacked segments: its own amount, then one shaded segment per subcategory. Bar heights, totals and the Table are unchanged. |
| Show subcategories as an outer ring in the custom report donut graph ([#152](https://github.com/CSCI-435-SE/actual-budget/issues/152)) | jamesleonard3rd | [#201](https://github.com/CSCI-435-SE/actual-budget/pull/201) | TigerK9 | bennettmatuszewski | Closed and Merged | In the donut graph, the inner ring shows categories and a new outer ring breaks each one into its subcategories, using the colors from #151. The legend lists the subcategories too. |
| Find and export transaction attachments ([#156](https://github.com/CSCI-435-SE/actual-budget/issues/156)) | jamesleonard3rd | [#199](https://github.com/CSCI-435-SE/actual-budget/pull/199) | RaccoonSwarm | TigerK9 | Closed and Merged | Adds a "has attachment" / "has no attachment" filter, and an "Export attachments" menu item that downloads the filtered transactions' attachments as one zip with a CSV index. The transaction CSV export gains an Attachments column. |
| Pressing Enter in a new tag's description field drops the description ([#183](https://github.com/CSCI-435-SE/actual-budget/issues/183)) | RaccoonSwarm | [#206](https://github.com/CSCI-435-SE/actual-budget/pull/206) | jamesleonard3rd | sgstrick | Closed and Merged | Pressing Enter in the "Add New" row on the Tags page now keeps the typed description, the same as the Add button. The E2E page model now presses Enter instead of working around the bug. |
| Flaky budget-layout E2E test ([#165](https://github.com/CSCI-435-SE/actual-budget/issues/165)) | TigerK9 | [#203](https://github.com/CSCI-435-SE/actual-budget/pull/203) | jamesleonard3rd | sgstrick | Closed and Merged | The test checked a test id that both the desktop and mobile tables use, so it only passed during a brief gap between them. It now checks a desktop-only and a mobile-only element: 5 of 30 local runs passed before the fix, and 30 of 30 after. |
| Add the ability to change the background ([#29](https://github.com/CSCI-435-SE/actual-budget/issues/29)) | sgstrick | [#207](https://github.com/CSCI-435-SE/actual-budget/pull/207) | sgstrick | RaccoonSwarm | Closed and Merged | Adds a Background setting with None, Aurora, Horizon, Dots and Grid. The backgrounds are built from the active theme's colors, so they work in every theme, and the choice is saved per device. |
| Undo last transaction edit or deletion ([#5](https://github.com/CSCI-435-SE/actual-budget/issues/5)) | bennettmatuszewski | [#208](https://github.com/CSCI-435-SE/actual-budget/pull/208) | sgstrick | jamesleonard3rd | Closed and Merged | Ctrl/Cmd+Z now undoes a transaction edit right after pressing Enter. One capture-phase listener handles undo and redo, and leaves the shortcut to the browser only when the focused field has unsaved typing. |
| Store attachments on the sync server and sync them across devices ([#180](https://github.com/CSCI-435-SE/actual-budget/issues/180)) | jamesleonard3rd | [#211](https://github.com/CSCI-435-SE/actual-budget/pull/211) | icsasso | TigerK9 | Closed and Merged | Attachments upload to the sync server before they're added, are stored per budget behind the server's session and budget-access checks, and their rows sync to other devices, which download the file when it's opened. Existing local attachments upload on the next sync, and the server removes unused files after 30 days. |

## Team Feature Status

Feature: **Attach receipts and documents to transactions** ([#150](https://github.com/CSCI-435-SE/actual-budget/issues/150)). Sub-issues: [#154](https://github.com/CSCI-435-SE/actual-budget/issues/154) (desktop) and [#155](https://github.com/CSCI-435-SE/actual-budget/issues/155) (mobile, delete and cleanup) in Sprint 3; [#156](https://github.com/CSCI-435-SE/actual-budget/issues/156) (find and export) and [#180](https://github.com/CSCI-435-SE/actual-budget/issues/180) (server storage and sync) in Sprint 4.


| Acceptance criterion | Status | Evidence |
| :------------------- | :----- | :------- |
| **#150 (parent)** | | |
| In a budget that uses a sync server, a user can attach an image or a PDF to a transaction | Works end to end | [PR #175](https://github.com/CSCI-435-SE/actual-budget/pull/175): e2e "attaches files, keeps them after a reload, opens and removes them"; [PR #211](https://github.com/CSCI-435-SE/actual-budget/pull/211) uploads it to the server |
| The user can open an attachment from the transaction | Works end to end | PR #175: `AttachmentViewerModal.test.tsx` and the e2e test |
| Transactions with attachments show an indicator in the transaction list | Works end to end | PR #175: `TransactionsTable.test.tsx` › "shows a paperclip…"; [PR #182](https://github.com/CSCI-435-SE/actual-budget/pull/182): mobile `TransactionList.test.tsx` |
| A file over the size limit or of an unsupported type is rejected, and the user sees why | Works end to end | PR #175: `shared/attachments.test.ts`, e2e "refuses a file type that is not allowed" |
| **#154 Desktop** | | |
| Attach from the transaction's menu on desktop, with or without a sync server | Works end to end | PR #175: e2e and `TransactionAttachmentsModal.test.tsx` |
| Open an attachment: images in a preview, PDFs in a new tab | Works end to end | PR #175: `AttachmentViewerModal.test.tsx`; the e2e test checks the image and compares the PDF bytes |
| Indicator in the transaction list | Works end to end | PR #175: `TransactionsTable.test.tsx` |
| More than one attachment per transaction, each with name and size | Works end to end | PR #175: e2e (shows "2 attachments") |
| Remove an attachment after confirming | Works end to end | PR #175: "asks first, then removes the file"; e2e |
| Attachments are still there after a reload | Works end to end | PR #175: e2e (reload) |
| Browser users are told files are kept in this browser only | Works end to end | PR #175: component test and e2e |
| Files over 10 MB are rejected, and the user sees the limit | Works end to end | PR #175: `shared/attachments.test.ts`, `app.test.ts` |
| Unsupported types are rejected, and the user sees the allowed types | Works end to end | PR #175: component test and e2e |
| The backend checks size and type again by reading the file's content | Works end to end | PR #175: `app.test.ts` (validation errors) |
| Empty files are rejected | Works end to end | PR #175: "rejects an empty file…" |
| A failed save adds nothing, shows an error and allows a retry | Works end to end | PR #175: "offers to try again when saving fails" |
| An interrupted save leaves no partial file or row | Works end to end | PR #175: `app.test.ts` › "saves no row when writing the file fails", "removes the file when saving the row fails". The server-side version is #180 AC17. |
| A missing or unreadable file shows an error and can be removed | Works end to end | PR #175: "reports a file that is no longer on this device as missing", "explains a missing file and offers to remove the attachment" |
| Attachments belong to the split parent and survive splitting and unsplitting | Works end to end | PR #175: "puts a split child's attachment on its parent" |
| Exporting a budget includes its attachments, and importing restores them | Works end to end | PR #175: `archive.test.ts` |
| Attachment rows and files are never sent to the sync server | Not done | Replaced on purpose. This was true for the device-only design (PR #175), but #180 now sends rows and files to the server, so this criterion no longer applies. |
| A migration adds the table; existing budgets open with no changes | Works end to end | PR #175: migration `1794608098000_add_transaction_attachments.sql`. Existing budgets were opened in manual testing and in every E2E run since. No test compares a budget's data before and after. |
| **#155 Mobile, delete and cleanup** | | |
| Mobile list shows an indicator | Works end to end | PR #182: `TransactionList.test.tsx`, mobile e2e |
| Mobile: view attachments with name and size, and open one | Works end to end | PR #182: `AttachmentViewerModal.test.tsx`, mobile e2e |
| Mobile: add from the camera or from files | Partial | PR #182: "offers to take a photo with the back camera", "attaches a photo" (component), mobile e2e from files. A real phone camera can't run in CI. |
| Mobile has the same checks and messages | Works end to end | PR #182: "checks a photo the same way as a picked file" |
| Mobile: remove after confirming | Works end to end | PR #182: mobile e2e |
| Mobile browser warning mentions phones clearing site data | Works end to end | PR #182: "warns that phones may clear the files" |
| Attaching from a split child attaches to the parent | Works end to end | PR #182: the field only shows on the parent; PR #175 unit test |
| Deleting a transaction hides its attachments | Works end to end | PR #182: "hides a deleted transaction's attachment until the delete is undone" |
| Undoing the delete restores the attachments | Works end to end | PR #182: the same tests; desktop e2e "keeps attachments when deleting a transaction is undone" |
| Removing one attachment can be undone from the notification | Works end to end | PR #182: `attachment-restore`, "offers Undo, which brings the file back" |
| Merging keeps both transactions' attachments | Works end to end | PR #182: `merge.test.ts` |
| Deleting an account handles its attachments like its transactions | Works end to end | PR #182: `cleanup.test.ts` |
| Deleting a budget removes its attachment files | Works end to end | PR #182: `budgetfiles/app.test.ts` |
| Cleanup runs after the budget opens, without holding it up | Works end to end | PR #182 starts cleanup after the budget opens, without waiting for it (its design decision). No test measures that opening isn't delayed. |
| Files and rows are removed 30 days after deletion | Works end to end | PR #182: "are stamped, then removed after the grace period and not before" |
| Files with no row are removed after 30 days, including imported ones | Works end to end | PR #182: `cleanup.test.ts` |
| Cleanup never removes a live attachment's file | Works end to end | PR #182: "never touches a live attachment's row or file" |
| Cleanup can run again safely; a failed run breaks nothing | Works end to end | PR #182: "changes nothing when run twice in a row", "leaves no row pointing at a missing file when removing files fails" |
| **#156 Find and export** | | |
| Filter has a "Has attachment" / "Has no attachment" condition | Works end to end | [PR #199](https://github.com/CSCI-435-SE/actual-budget/pull/199): `transaction-rules.test.ts` › "filtered by whether they have an attachment"; manual |
| The condition combines with the other filters | Works end to end | PR #199: the same test, with a category filter; manual |
| Saved filters with this condition work after a reload | Works end to end | PR #199: `filters/app.test.ts` › "keeps a has_attachment filter working after it is saved and loaded" |
| Export the attachments of the visible transactions | Partial | PR #199: `attachments-export-list` tests, `ExportAttachmentsModal.test.tsx`. The desktop export ignores the search box, and mobile exports the whole account (PR #199's Tech Debt). |
| One zip with every attachment and a CSV index with the required columns | Works end to end | PR #199: `buildAttachmentExportIndex` |
| File names in the zip can't collide | Works end to end | PR #199: `makeAttachmentExportName` (4 tests) |
| No empty zip; the user sees a message instead | Works end to end | PR #199: "shows a message instead of an empty zip" |
| Files that can't be read are marked missing and counted | Works end to end | PR #199: "finishes when a file cannot be read, and marks it missing" |
| Large exports show progress, warn above 500 files / 500 MB, and can be cancelled | Works end to end | PR #199: "asks before a large export and can be cancelled", "stops reading files when cancelled…" |
| Export uses the same access checks as viewing one attachment | Works end to end | PR #199: every file is read through `attachment-read`; server-side checks are in #180 |
| **#180 Server storage and sync** (paths: S = sync-server `app-sync/tests/`, L = loot-core `server/attachments/`, D = desktop-client `components/attachments/`) | | |
| 1. Attaching uploads to the server; the row is added only after the upload succeeds | Works end to end | PR #211: L `app-server.test.ts` › "uploads the file, then adds a row that syncs…", "removes the uploaded file when the row cannot be saved" |
| 2. The server re-checks size and type by content | Works end to end | PR #211: S `attachments.test.ts` › "judges the type by content…", S `attachment-validation.test.ts` |
| 3. Files are stored per budget and never served from a public or guessable URL | Works end to end | PR #211: S `attachment-storage.test.ts` › "keeps files of different budget files apart", "rejects an unsafe file id" |
| 4. Budgets with no sync server keep storing on the device | Works end to end | PR #211: L `server-client.test.ts` › "stores on the device without a sync server" |
| 5. Upload, download and delete need a valid session token | Works end to end | PR #211: S `attachments.test.ts` › "%s needs a session token". These tests pass through the sync app's global session check, not a check in the attachment routes. |
| 6. Users can only reach attachments of budgets they can access | Works end to end | PR #211: S › "does not reach another budget file's attachment…", "allows a user the budget file is shared with" |
| 7. Existing local attachments upload on the next sync, with no prompt | Works end to end | PR #211: L `app-server.test.ts` › "uploading attachments stored on this device" (9 tests) |
| 8. A failed upload keeps the file usable locally and retries on the next sync | Works end to end | PR #211: the same tests |
| 9. After three failed syncs, retries stop and the user can retry by hand | Partial | PR #211: the same tests, and D › "marks a file that stopped uploading and retries it". A local attachment whose file is missing shows "Uploading on next sync" forever and never offers Retry (found in review). |
| 10. Rows that arrive before their files show name, size and type, and don't crash | Works end to end | PR #211: D `AttachmentViewerModal.test.tsx` › "says a server file may not have finished uploading…" |
| 11. Attachment rows sync between devices | Works end to end | PR #211: L › "opens an attachment added on another device". "Another device" is simulated by writing rows locally, not tested with two real clients. |
| 12. Device 2 downloads the file when opened, not during sync | Works end to end | PR #211: L › "downloads the file every time it is opened" |
| 13. Removing on one device removes on the others | Works end to end | PR #211: L › "removing and restoring" (3 tests), with the other device simulated |
| 14. Delete and undo keep working across devices | Works end to end | PR #211: the same tests, with the other device simulated |
| 15. Downloading the budget again keeps its attachments | Works end to end | PR #211: L `archive.test.ts` › "keeps rows of files stored on the server, so a re-download keeps them" |
| 16. A failed upload adds nothing, shows an error, and can be tried again | Works end to end | PR #211: L `server-client.test.ts` › "reports offline…", "reports a server crash…"; D › "offers to try again when the server cannot be reached". No test clicks "Try again". |
| 17. A cancelled or interrupted upload leaves nothing behind | Works end to end | PR #211: S › "removes the temporary file…when a write fails", "removes old files with no row and old temporary files" |
| 18. Server unreachable: attachments are still listed; opening one says it can't be loaded | Works end to end | PR #211: D › "offers to try again when the server cannot be reached"; L › "reports offline when the connection drops mid-download" |
| 19. Attaching while offline is blocked with a message | Works end to end | PR #211: the same tests as AC16 |
| 20. A file viewed earlier can't be viewed offline, and says so | Works end to end | PR #211: the same tests as AC18 (no local copy is kept) |
| 21. A synced row whose file is missing on the server shows an error, not a crash | Works end to end | PR #211: S › "returns 404 when the row exists but the file is gone"; D viewer test |
| 22. Two devices adding at the same time keep both attachments | Partial | PR #211: L › "keeps an attachment from another device alongside one added here". The rows are added one after the other, so this shows unique ids keep both, not two adds at the same moment. The test was renamed after review to say so. |
| 23. Removing on one device while another opens it shows "removed" | Works end to end | PR #211: L › "reports an attachment removed on another device as removed"; D viewer test |
| 24. Server cleanup removes unreferenced files after 30 days | Works end to end | PR #211: S `attachment-cleanup.test.ts` › "unreferenced files" (6 tests), `attachment-refs.test.ts` (12 tests) |
| 25. Cleanup never removes a file a received row points to | Works end to end | PR #211: the same tests |
| 26. Cleanup removes files no row ever pointed to, after 30 days | Works end to end | PR #211: the same tests |
| 27. Server cleanup can run again safely | Works end to end | PR #211: S › "can run again safely", "uploads during a run"; `attachment-locks.test.ts` |
| 28. Deleting a budget on the server removes its attachments | Works end to end | PR #211: S › "deleted budget files" (3 tests). There is no grace period, so files are lost if a budget is deleted and then uploaded again. |
| 29. Export works only when the server is reachable, with a clear message otherwise | Works end to end | PR #211: D `ExportAttachmentsModal.test.tsx` › "says when attachments on the sync server cannot be reached" |
| 30. Export includes files on the server but not on this device | Works end to end | PR #211: L › "exporting attachments" (3 tests) |
| 31. Server unreachable: export says which files couldn't be included | Partial | PR #211: "finishes when a file cannot be read, and marks it missing". The user is told how many files failed, not which ones. |
| 32. Export uses the same access checks as viewing one attachment | Works end to end | PR #211: L › "exporting attachments" |
| 33. Encrypted budgets keep files on the device, and the UI explains it | Partial | PR #211: L › "stores on the device for an end-to-end encrypted budget"; S › "rejects uploads to an end-to-end encrypted budget"; D › "explains that an encrypted budget keeps files on this device". Files uploaded before a budget turned on encryption stay on the server unencrypted and are never cleaned up. |
| 34. Encrypted budgets: a device without the file shows "not available", no crash | Not done | Rows in an encrypted budget are stored on the device and don't sync, so this case can't occur as built. No code or test handles it (PR #211's "not tested automatically"). |
| 35. An older client syncing attachment rows doesn't crash | Partial | Older clients already ignore unknown `transaction_attachments` columns (PR #211), but no test checks it, because that needs an older client build against a live server. |
| 36. Existing servers start with no errors after upgrading | Works end to end | PR #211: S `attachment-storage.test.ts` › "attachments migration" (2 tests) |

**What's left and why.** Everything in #154, #155 and #156 works, except two export limits recorded as tech debt in PR #199: the desktop export ignores the search box, and mobile exports the whole account. #180 is also done: [PR #211](https://github.com/CSCI-435-SE/actual-budget/pull/211) merged on Dec 15. It was the largest and hardest part of the feature, adding new upload, download and delete endpoints, a cleanup job, and the first synced attachment rows. Liam's review on Dec 15 requested changes. Isabella marked AC22 and AC31 as partial and AC34 as not tested in the PR's Test Evidence, renamed the AC22 test, and recorded the encryption gap as a known limitation in the PR and on [#180](https://github.com/CSCI-435-SE/actual-budget/issues/180#issuecomment-7752761223). These gaps remain as follow-ups:

- Files uploaded before a budget turned on encryption stay on the server unencrypted (AC33).
- The export reports how many files failed, not which ones (AC31).
- AC22's test shows that unique ids keep both rows, not two devices adding at the same moment. The test was renamed to say so.
- A missing local file never reaches the Retry state (AC9).
- No test runs two real clients against the server (AC11–14), and nothing tests an older client (AC35). The Sprint 3 sync test setup (#161) could be used for both.
- AC34 can't happen as built, because encrypted budgets don't sync attachment rows. It would only matter if a later change syncs them.

## Test Strategy

Every PR's **Test Evidence** section maps each acceptance criterion to the test or manual check that covers it. Expected values come from the ACs, not from what the code printed. Several authors also reverted their fix to confirm a new test fails without it (PR #199, PR #206).

**Kinds of tests written:**

- **Unit and component tests (Vitest).**
  - [PR #197](https://github.com/CSCI-435-SE/actual-budget/pull/197) tests `splitSubcategoryRows()` and the segment colors, including that the segments add up exactly to the old bar.
  - [PR #201](https://github.com/CSCI-435-SE/actual-budget/pull/201) adds unit tests for the pure `donutRings` builder. In review, Bennett found donut tests that couldn't fail, and they were replaced (commit `16c607f1a`).
  - [PR #199](https://github.com/CSCI-435-SE/actual-budget/pull/199) tests the has-attachment filter against the real database and query layer, plus the zip names, the CSV index, and every failure path in the export dialog.
  - [PR #206](https://github.com/CSCI-435-SE/actual-budget/pull/206) adds `ManageTags.test.tsx` cases for Enter, Tab and the Add button.
  - [PR #207](https://github.com/CSCI-435-SE/actual-budget/pull/207) adds `BackgroundSettings.test.tsx` and tests that the preference is saved and loaded.
  - [PR #208](https://github.com/CSCI-435-SE/actual-budget/pull/208) moves the undo shortcut into its own module, `undo/keyboardShortcut.ts`, so it can be tested apart from the app.
- **Integration tests.** [PR #211](https://github.com/CSCI-435-SE/actual-budget/pull/211) adds sync-server tests for validation, storage, access checks, references, cleanup and locks, and loot-core tests for upload, auto-upload, retries and export with server files.
- **End-to-end tests (Playwright).**
  - PR #197 adds E2E tests for clicking a bar segment and for the tooltip.
  - PR #201 adds subcategory donut E2E tests.
  - PR #206 changes the Tags page model to press Enter, so the existing E2E test now shows the fix.
  - [PR #203](https://github.com/CSCI-435-SE/actual-budget/pull/203) rewrites the flaky budget-layout test. With `--repeat-each=30 --retries=0`, it passed 5 of 30 times before the fix and 30 of 30 after. A full Functional shard went from 1 failed / 71 passed to 72 passed ([CI run](https://github.com/CSCI-435-SE/actual-budget/actions/runs/49169796182)).
- **Visual regression (VRT).** PR #197 adds screenshots of the segmented bars in light, dark and midnight themes. PR #207's Settings screenshots include the new Background row. UI PRs regenerated screenshots with the Sprint 3 workflow.

**What we couldn't test automatically, and why:**

- **How the backgrounds look** ([PR #207](https://github.com/CSCI-435-SE/actual-budget/pull/207)): checked by eye in light, dark and midnight themes.
- **Two real devices syncing attachments** ([PR #211](https://github.com/CSCI-435-SE/actual-budget/pull/211)): another device is simulated in loot-core tests. An older client syncing attachment rows needs a previous build, so that isn't tested either.
- **Real phones and cameras:** not available in CI.
- **The #165 flake rate on CI:** CI runs the test once per shard, so the 5-of-30 and 30-of-30 results are from local runs only.

**Test suite.** We introduced no new test failures. CI passed on the final Sprint 4 commit ([`37effeb74`](https://github.com/CSCI-435-SE/actual-budget/commit/37effeb743b54826d0d83151e771ccf51424f436), 17 checks passed and 13 skipped by their workflow conditions). We skipped no tests this sprint. The only skip our team added in an earlier sprint is #186's large-upload test, which has a linked issue and a reason in a code comment. The other skipped tests on `master` come from upstream.

**Reviews.** Reviewers requested changes on [#197](https://github.com/CSCI-435-SE/actual-budget/pull/197), [#199](https://github.com/CSCI-435-SE/actual-budget/pull/199), [#203](https://github.com/CSCI-435-SE/actual-budget/pull/203), [#207](https://github.com/CSCI-435-SE/actual-budget/pull/207) and [#211](https://github.com/CSCI-435-SE/actual-budget/pull/211), and dismissed a review on [#201](https://github.com/CSCI-435-SE/actual-budget/pull/201) before approving. Every merged PR was approved on its latest commit.

## AI Tool Usage

AI log folder: [`ai-logs/sprint4/`](https://github.com/CSCI-435-SE/actual-budget/tree/master/ai-logs/sprint4)

- **Liam:** This sprint, just as the last sprints, the only AI tool I used was the Claude Code extension through Visual Studio code. I had one session for doing a spec review of issue #151 before Bennett coded anything. I had another session for reviewing Reese's PR. Then another session for creating my own PR. Then another session for reviewing Isabella's PR, and finally another session for creating a final report. All in, I had 5 sessions over the entire sprint. My AI usage hasn't changed much over the last couple sprints, I'll prompt Claude then skim through the output code, and check the feature on the application after the session is over to make sure the feature works as intended. I also have Claude run the tests and check all the code it changed on its own, and have an agent file with course requirements to ensure my PR has all the course requirements met. When reviewing PRs I test the features manually if possible while Claude runs the tests, then when we're both done with our parts, Claude will walk me through the code changes and check for any errors. Sessions logged: 5. [AI Logs](https://github.com/CSCI-435-SE/actual-budget/tree/master/ai-logs/sprint4/tigerk9)
- **Isabella:** I used AI very similarly to the past sprint, this sprint. I used only Claude Code this sprint inside of VSCode. I had three sessions this sprint, one for helping to review PR #197, another to help me do a spec review of issue 180, and then my last session to implement the code for issue 180. For my session for issue 180's implementation, I prompted Claude Code for an implementation plan, and with each subsequent step of the plan, I asked it to run any questions by me so that important decisions within the code were my own. I reviewed all changes made by Claude, condensing output wherever necessary (mostly for the output for my first two sessions.) Sessions logged: 3. [AI Logs](https://github.com/CSCI-435-SE/actual-budget/tree/master/ai-logs/sprint4/icsasso)
- **Bennett:** In this sprint I continued to use AI like I have in previous sprints. I used Claude Code to help me scope out my issue that I implemented, implement the actual issue, and understand what changed. I also used AI to help with spec reviews and code review which proved extremely useful and helped find things I wouldn't have found otherwise. Quite frankly my AI usage has not changed much over the past few sprints because I think  I found a workflow that works for me and is very useful. Although I still believe it is important to keep a human and the loop and make sure to understand what AI outputs, and how to verify it, which I have been making sure my best to do. Sessions logged: 4. [AI Logs](https://github.com/CSCI-435-SE/actual-budget/tree/master/ai-logs/sprint4/bennettmatuszewski)
- **Reese:** In this sprint, I continued to use AI as I have in previous sprints. I used Claude Code to help address my issues and to create tests once the changes were implemented. I reviewed each step as I went and looked over the generated tests to make sure they covered everything I wanted them to. What I found most useful was using claude to review teammate's PRs. I first did a manual review and noted issues I noticed, but I also had Claude review them. Claude noticed issues I had not found which helped ensure I was not approving a merge that would cause issues. Sessions logged: 3. [AI Logs](https://github.com/CSCI-435-SE/actual-budget/tree/master/ai-logs/sprint4/RaccoonSwarm)
- **James:** I used AI similarly in this sprint as I had in past sprints, but I mostly handled my issues in single AI sessions, as my 2 easy issues were of much smaller scope than the previous sprints' mediums. I also used AI to help review PRs, and used the same workflow for it as I had in previous sprints. For the most part, my AI usage has not changed during the last few sprints except for how I use it based on issue size or the number of steps a plan requires. I still test features manually if possible, and skim the diffs to ensure only things that need to be getting edited are touched. Sessions logged: 3. [AI Logs](https://github.com/CSCI-435-SE/actual-budget/tree/master/ai-logs/sprint4/jamesleonard3rd)
- **Sara:** This sprint, I used AI much like I did in the previous sprint. I used the Claude extension in VSCode to change the code within the issue, as well as asking it how to test the issue. I made sure that the requirements were filled before submitting issues manually. Then, when requested to make changes, I used a similar thought process. I also used the same extension to review PRs, and make sure I understood what the requirements were before checking the changes manually. Sessions logged: 4. [AI Logs](https://github.com/CSCI-435-SE/actual-budget/tree/master/ai-logs/sprint4/sgstrick)

## Release

**Tag:** `v26.9.0-csci435-s4` – [Sprint 4 release](https://github.com/CSCI-435-SE/actual-budget/releases/tag/v26.9.0-csci435-s4)

We kept the same base version as Sprints 0–3 (`v26.9.0`). The release was created after the last Sprint 4 merge ([PR #213](https://github.com/CSCI-435-SE/actual-budget/pull/213), commit `cc138fb22`), so it matches the final `master`. The last code merge was [PR #211](https://github.com/CSCI-435-SE/actual-budget/pull/211). Its description summarizes the sprint's features, fixes and hardening work, and states the status of the receipts feature.

## Risks & Retrospective (Sprint 4)

### What went well

- **All 8 issues merged**, and every member had a PR. The receipts feature, planned since Sprint 2, now works across devices.
- **Reviews caught real problems before merge.** Changes were requested on 5 PRs. On #201, the reviewer found tests that couldn't fail.
- **A flaky test was fixed with evidence.** #165 went from 5 of 30 passes to 30 of 30, with a root cause rather than a longer timeout.
- **A bug our own tests found was fixed.** #183 was found by the Sprint 3 Tags E2E tests. The test now presses Enter instead of working around it.

### What slowed us down

- **Another last-minute rush.** All 8 code PRs merged between Dec 12 and Dec 15. The team feature's last PR (#211) opened and merged on the last day, a few hours before the deadline.
- **The hardest work was left for last.** #180 was the largest part of the team feature, and the Sprint 3 hardening items we planned first (#194, #186) weren't started.
- **The final presentations** (Dec 1 and Dec 3) fell in the middle of the sprint.

### Risks going forward

- **#211 merged with known gaps.** Server files from before encryption was turned on, exports that don't name missing files, and no two-client test are left as follow-ups (see [Team Feature Status](#team-feature-status)).
- **Open flaky tests** (#194, which we added, and #195) and the large-upload sync bug (#186), whose test is still skipped.
- **Drift from upstream.** We last synced at v26.10.0, and course-only files (Stryker configs, `knip.json` entries) would conflict with an upstream contribution.

## Project Retrospective (Sprints 0–4)

### What worked well in our process, and what we would do differently

**What worked:**

- **Reviews.** Everyone was expected to review two PRs that weren't their own every sprint. That made the expectations clear, and it felt like an even trade: you review someone's PR so they review yours.
- **Reviews caught real problems.** From Sprint 2 on, reviewers tested the change in the running app and ran the tests, not just read the diff. Reviewers requested changes on 7 PRs in Sprint 3 and 5 in Sprint 4 before approving. In Sprint 4, a review found tests that couldn't fail (#201), and another found gaps in the team feature's server work (#211).
- **Fixing CI early.** At Sprint 0, CI didn't run on our PRs at all. Fixing it in Sprint 2 (#101, #119) and adding a screenshot workflow in Sprint 3 (#153) meant every later PR could be checked automatically.
- **Specs before code.** Writing acceptance criteria into each issue, then mapping each one to a test in the PR's Test Evidence table, made it clear when a PR was done.

**What we would do differently:**

- **Plan the group deliverables.** We would set clearer expectations for the team parts of each sprint, like the sprint report. Organizing them often fell to one person, and planning them earlier would have put less stress on that person.
- **Merge earlier.** Every sprint, most PRs merged in the last two or three days. In Sprint 4, all 8 code PRs merged between Dec 12 and Dec 15. We would set a team deadline for opening PRs well before the sprint ends.
- **Split big features before the sprint starts.** The receipts feature (#150) was rescoped partway through Sprint 3, and its hardest part (#180) was left for the last days of the semester.

### How our use of AI tools changed over the semester

Some members were already confident with AI tools when the semester began, and some weren't. By the end, everyone used them to write issues, fix them and review them faster. How we used them changed too:

- **Sprint 0:** mostly to understand an unfamiliar codebase and answer questions about it.
- **Sprint 1:** most of us moved to an agent (Claude Code) writing code while we watched each step.
- **Sprint 2 on:** we also used it to review teammates' PRs, after testing the change ourselves.
- **Logging:** we logged every session with SpecStory and linked the logs from each issue, so anyone could see how a change was made.

**What we learned about using AI well:**

- **Check AI-written tests against the spec, not the code.** Mutation testing in Sprint 3, and a review in Sprint 4 (#201), found AI-written tests that could never fail.
- **Keep the important decisions human.** Asking the agent to bring each design decision back to us, instead of making it on its own, kept us able to explain every line we submitted.
- **Test the feature yourself first.** An AI review works best as a second check after our own manual testing, not as a replacement for it.
- **Keep sessions small and focused.** That worked better than one long session.

### What was hardest about understanding and changing a large, existing open-source project

The hardest part of changing a large, existing open-source project is the obvious one: at the start, you don't know anything about it. It already had hundreds of features and thousands of lines of code, written in a language some of our team hadn't used before. Making large changes early on was intimidating, because we didn't know how the parts affected each other.

At first we worked mostly on the front end, because those changes were visible and easy to understand. Once we understood how the parts of the interface worked together, we could change them safely. We didn't start on the back end until Sprints 2 and 3, when we understood the codebase better.

By the end, we understood the architecture well enough to change all of its layers:

- The React UI (`desktop-client`) sends messages to the core logic (`loot-core`), which runs in a separate background worker.
- The core logic keeps the budget in a SQLite database and reads it through its own query language.
- Every change becomes a CRDT message that the sync server passes between devices.

The receipts feature needed all of these layers: a new table, filter fields in the query schema (#156), sync messages and server endpoints (#180). Without the Sprint 3 sync tests (#161, #162), we wouldn't have understood the sync layer. Upstream's CI was another hidden layer. It assumed paid runners and bots that don't exist in a fork, so we had to rebuild parts of it ourselves.

### Advice for a team starting this project next year

1. **Meet in person to plan your sprints, as early as you can.** It is easy to get caught up in other classes and activities, so find a meeting time that works for everyone. We used When2Meet to find everyone's availability, and we'd recommend it, along with checking in with each other in class.
2. **Get CI running in your fork in the first sprint, before writing features.** Every later PR depends on it, and an upstream project's CI often doesn't work in a fork as-is.

## Next Steps

There is no Sprint 5. If work continued, these would come first:

- Fix the gaps found in the #180 review: server files uploaded before encryption was turned on, listing which files an export missed, and a real two-client sync test using the Sprint 3 setup (#161).
- Fix the flaky tests (#194, #195) and the large-upload sync bug (#186), unskipping its test.
- Remove the course-only files (Stryker configs and their `knip.json` entries) before offering any feature upstream.
