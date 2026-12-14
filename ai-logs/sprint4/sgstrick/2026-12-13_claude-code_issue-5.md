Issue #5 — Ctrl/Cmd+Z undo not working after editing a transaction (Claude Code)

Created: 12/13/2026
Exported: 12/14/2026 17:22:48
Tool: Claude Code (VS Code extension), model Claude Opus 5.5
Note: tool calls are listed by name and description; tool outputs are omitted. Per-message timestamps weren't available for this export, so only the date is shown. The session ran over two days (12/13 and 12/14). The work was done on the `feat/issue-29-backgrounds` checkout and was later moved by me to the `feat/bug-5-undo` branch.

User:

## Summary

Actual Budget has an existing undo mechanism. If a user accidentally deletes a transaction or clears a field while editing, they can press Ctrl/Cmd + Z to undo the transaction. However, this undo logic is very finnicky. If the user edits a transaction, presses enter, and then tries to undo using the keyboard shortcut, nothing happens. This occurs because the user is moved into the next transaction box and keyboard shortcuts are blocked, which feels unnatural and as if the undo logic does not work. The user should be allowed to undo edits to a transaction directly after pressing enter.

## User Story

As a user who just accidentally edited a transaction to something I didn't want it to be, I want to be able to press Ctrl+Z to restore it without having to click of the transaction table for keyboard shortcuts to work.

## Acceptance Criteria

1. The user can now edit any transaction in the budget view, and press Ctrl+Z to undo their action without friction.
2. The fix to the hotkey logic is clean and consistent with other hotkey inputs and does not break or block other hotkeys.
3. The transaction logic remains unchanged.

## Out of Scope

- A redo feature/hotkey
- Fixing undoing bugs to anything else besides transaction edits
- Undo button UI
- Changing transaction logic

## Open Questions

1. Why does this bug occur in the first place?
2. Is there a reason hotkeys are blocked when focused on editing a transaction?
3. Will editing this hotkey logic break functionality elsewhere?

## Rough Scope

Small — Hotkey logic exists, but this is a simple bug blocking execution of them. If investigation into the bug proves to be difficult, could be moved to a medium.

## Source

Issue found myself while trying to use hotkeys.

Implement a solution to this issue.

Assistant:

I'll start by finding where the undo shortcut is handled.

> Tool: Grep — Search desktop-client for undo/redo calls and Ctrl+Z handlers

> Tool: Read — packages/desktop-client/src/index.tsx (global keydown handler)

> Tool: Grep — Find the `inputFocused` helper

> Tool: Read — packages/desktop-client/src/index.tsx (imports)

> Tool: Read — packages/desktop-client/src/undo/index.ts

> Tool: Bash — List undo dir and search for focus helpers

Before writing the fix, I'm checking whether the table's own key handling stops Ctrl+Z from reaching the document.

> Tool: Bash — Look for keydown propagation stops in table code

> Tool: Bash — Inspect stopPropagation contexts

That `onKeyDown` at table.tsx:353 stops every key except Enter/Tab. Since React's synthetic `stopPropagation` also stops the native event, Ctrl+Z may never reach the `document` listener. Let me look at it.

> Tool: Bash — Read InputValue component in table.tsx

> Tool: Bash — Check Overview hotkey and autocomplete key handling

Root cause is clear now. Two things stop Ctrl+Z from reaching the app undo after Enter:

1. `InputValue.onKeyDown` in table.tsx:353 calls `stopPropagation()` on every key except Enter/Tab, so the `document` keydown listener never sees Ctrl+Z from a table cell (React's synthetic stop also stops the native event at the root).
2. Even when the event does arrive, index.tsx:129 skips app undo whenever *any* input is focused. After Enter, focus has moved into the next row's (untouched) input, so the shortcut gets handed to native browser undo, and that has nothing to undo.

The fix: make the global shortcut a capture-phase listener so component handlers can't swallow it. It should only defer to native undo when the focused input actually has edits the user typed since focusing it. Checking the test setup:

> Tool: Bash — Inspect desktop-client vitest config

> Tool: Bash — Find test configuration

> Tool: Bash — Show vitest section of vite config

jsdom is available, so the shortcut logic can live in its own testable module.

> Tool: Write — packages/desktop-client/src/undo/keyboardShortcut.ts

> Tool: Edit — packages/desktop-client/src/undo/keyboardShortcut.ts (drop the extra Alt-key check to keep the old behavior)

> Tool: Edit — packages/desktop-client/src/index.tsx (replace the inline Ctrl+Z handling with `installUndoShortcut`)

> Tool: Bash — Check remaining inputFocused usages

> Tool: Edit — packages/desktop-client/src/index.tsx (remove the unused `inputFocused` helper)

> Tool: Edit — packages/desktop-client/src/index.tsx (import `installUndoShortcut`)

Now Electron: if its menu binds Ctrl+Z as an accelerator, that path behaves differently. Checking:

> Tool: Bash — Read electron edit menu

The Electron menu items start disabled and are only enabled in some states, so the renderer handler is still the main path there too. Nothing to change in Electron. Now the tests:

> Tool: Write — packages/desktop-client/src/undo/keyboardShortcut.test.ts

> Tool: PowerShell — Run new unit tests

All 10 tests pass. Now typecheck and lint the changed files:

> Tool: PowerShell — Typecheck, lint, and format-check changes

Typecheck passes and the files are formatted correctly. But the oxlint output was hidden behind the npm notice, so I'm re-running it on its own:

> Tool: Bash — Lint changed files with oxlint

> Tool: Bash — Lint changed files and show exit code

Lint is clean. Upstream CI requires a release note for user-facing changes, so I'll add one in the repo's format.

> Tool: Skill — writing-release-notes

> Tool: Bash — Find user's GitHub username in prior release notes

> Tool: Bash — Show author field from user's prior note

> Tool: Bash — Count category values used

> Tool: Write — upcoming-release-notes/fix-undo-after-editing-transaction.md

I've fixed it: Ctrl/Cmd+Z now undoes a transaction edit right after you press Enter. The new unit tests, typecheck, lint and format checks all pass. I haven't tried it in the running app yet, and nothing is committed.

**Why the bug happens (your open question 1).** Two things were blocking the undo shortcut:
1. **Table cells swallow the key press.** The input used in table cells stops every key except Enter and Tab from reaching the rest of the page (table.tsx:353). So the page-wide Ctrl+Z handler never saw the key press from a cell.
2. **The undo handler ignored text boxes.** In index.tsx, the handler did nothing whenever any text input was focused, leaving it to the browser's own undo. After Enter, focus moves into the next row's input, which you haven't typed in, so the browser had nothing to undo either.

**Why it skipped text boxes (question 2).** So that Ctrl+Z inside a field you're typing in undoes your typing, not a saved change. That's a good reason, but the check was too broad: it applied even to fields you hadn't touched.

**The fix.** The shortcut logic now lives in a new file, undo/keyboardShortcut.ts:
- It remembers whether you've typed, pasted or cut in the focused field since it got focus.
- If you have, Ctrl+Z is left to the browser and undoes your typing, as before.
- If you haven't, which is the case after pressing Enter, Ctrl+Z runs the app's undo.
- It now catches the key press before the table cells can block it. It doesn't stop the event, so other handlers that listen for Ctrl+Z (like the dashboard's) still get it.

index.tsx now uses this module, and the Ctrl+O handler is unchanged. Redo (Ctrl+Shift+Z) goes through the same path, so it benefits too. No transaction code was touched.

**Could this break anything (question 3).** One behaviour changes: pressing Ctrl+Z in a focused text box you haven't typed in (such as a search box) now runs the app's undo. Before, nothing happened. I think that's the right behaviour, but a reviewer may want to know.

**Tests.** I added 10 unit tests in keyboardShortcut.test.ts. They cover:
- focus moving into an untouched input after Enter
- deferring to the browser when the field has been edited
- a component blocking the key press
- the Cmd key and redo
- other handlers still receiving the key press

I also added a release note at upcoming-release-notes/fix-undo-after-editing-transaction.md.

To check it by hand: open an account, edit a payee or amount, press Enter, then press Ctrl+Z. The edit should be reverted.

User:

```
FAIL  src/server/aql/schema/executors.test.ts > transaction executors > queries the correct transactions with a filter
Error: Test timed out in 20000ms.
If this is a long-running test, pass a timeout value as the last argument or configure it globally with "testTimeout".
 ❯ src/server/aql/schema/executors.test.ts:367:3

    365|   }, 20_000);
    366|
    367|   it(`queries the correct transactions with a filter`, async () => {
       |   ^
    368|     return runTest(arr => {
    369|       const expectedIds = new Set();
```

Assistant:

This failure is in `loot-core`, and my change only touched `desktop-client`. Let me check whether it's related or just slow.

> Tool: Bash — Inspect failing test and git status

This test runs 300 randomized cases against a real SQLite database, so it's slow by design. None of my files are in `loot-core`. I'll run it on its own to see whether it's just timing out under load:

> Tool: PowerShell — Run the failing executors test in isolation

That failure isn't from the undo fix. It's a slow test running out of time, and it passes when run on its own:

```
✓ queries the correct transactions with a filter 15708ms
Tests  5 passed (5)
```

- **Not related to the change:** everything I changed is in `desktop-client`, and this test is in `loot-core`. That package doesn't use the new code.
- **Why it timed out:** the test runs 300 randomized cases against a real database. Run alone, it took about 16 seconds, close to its 20-second limit. `yarn test` runs every package's tests at the same time, so on this machine it can easily run past 20 seconds.

You can ignore it for this fix. If it keeps happening during full runs, you can:
- re-run that package's tests on their own with `yarn workspace @actual-app/core run test`, or
- raise the limit on that test from `20_000` to something like `60_000`. That would be a separate change, and I've left the test alone.

User:

(Pasted the course PR template.)

```markdown
## Description
[clearly explains what changed, why, and how it was tested]
[AI section]

## Related issue(s)
[closes #<number>, related to] 

## Testing
[new or updated tests for every behavioral change; test strategy explained in the PR]

## Design Decisions
[one sentence stating what you decided, alternatives considered (at least two concrete options you evaluated), rationale (why you chose this option over the others), and consequences]

## Tech Debt
**Introduced:** [Describe any shortcuts, workarounds, or design compromises
made in this implementation, and why. If none, write "None."]
**Encountered:** [Describe any pre-existing tech debt you ran into while
working on this issue, and how you handled it. If none, write "None."]

## Checklist
- [X] Release notes added (see link above)
- [X] No obvious regressions in affected areas
- [X] Self-review has been performed - I have read every line of this diff and can explain what each change does and why it is needed
```

Assistant:

> Tool: Bash — Show repo PR template and remotes

Written for: the course reviewers reading this PR on CSCI-435-SE/actual-budget.

This is the course's PR template, not the repo's `.github/PULL_REQUEST_TEMPLATE.md`, so I've filled it in. A few spots need you: the issue number, the manual test, and the self-review box.

```markdown
## Description
Fixes Ctrl/Cmd+Z (undo) not working right after editing a transaction and pressing Enter.

**Why:** After pressing Enter in the transaction table, focus moves into the next row's input. The global undo shortcut never ran there, for two reasons:
1. The table's cell input stops every key except Enter and Tab from reaching the page-wide listener (`table.tsx`, `InputValue.onKeyDown`).
2. The global handler in `index.tsx` skipped app undo whenever *any* input was focused, to protect the browser's own undo for text fields. A field you just moved into has nothing to undo natively, so Ctrl+Z did nothing and undo felt broken.

**What changed:**
- New module `desktop-client/src/undo/keyboardShortcut.ts` handles Ctrl/Cmd+Z (undo) and Ctrl/Cmd+Shift+Z (redo). It listens in the capture phase, so components that stop key events can't swallow the shortcut. It never stops the event itself, so other listeners (e.g. the dashboard's Ctrl+Z handler) still receive it.
- The module tracks whether the focused field has been edited (typed, pasted, cut) since it got focus. If it has, the shortcut is left to the browser and undoes the typing. If not, the app-level undo runs.
- `index.tsx` now calls `installUndoShortcut(...)`. The old `inputFocused` helper and the inline undo logic are removed. Ctrl/Cmd+O is unchanged.
- No transaction logic was changed.

**How it was tested:** see Testing below.

**AI usage:** This change was written with Claude Code (Claude Opus 5.5): root-cause investigation, implementation, unit tests and release note. I reviewed the diff.

## Related issue(s)
Closes #<number>

## Testing
- **New unit tests** (`src/undo/keyboardShortcut.test.ts`, 10 tests, jsdom). They cover:
  - undo/redo with nothing focused
  - Cmd (meta) key support
  - no action without a modifier key
  - **app undo runs when focus has just moved into an untouched input** (the Enter-in-table case)
  - browser undo is kept when the focused input has been edited
  - edit tracking resets when a field is focused again
  - the shortcut still fires when a component calls `stopPropagation()` on the key event (as the table cells do)
  - other `keydown` listeners still receive the event
  - the listeners are removed cleanly by the uninstall function
- `yarn typecheck`, oxlint and oxfmt pass.
- **Manual:** <!-- fill in: Open an account, edit a payee/amount, press Enter, press Ctrl+Z → the edit is reverted. Also check that typing in a field and pressing Ctrl+Z still undoes only the typing. -->
- Note: `loot-core`'s `executors.test.ts` can time out during a full `yarn test` run. It is unrelated: it's a 300-run randomized DB test near its 20s limit, and it passes on its own (~16s).

## Design Decisions
I decided to handle the undo shortcut in one capture-phase listener that defers to the browser's undo only when the focused field has unsaved typing. Alternatives I evaluated:
- **(a)** Remove the `stopPropagation()` for Ctrl+Z in the table's `InputValue` and keep the bubble-phase listener. This only fixes the table, and any other component that stops key events would break the shortcut again.
- **(b)** Compare the input's current value with its value at focus time. Typing and then deleting back to the original value would hijack the browser's undo history.
- **(c)** Always run app undo, even in edited fields. This would discard the user's in-progress typing.

I chose this approach because it fixes the cause globally, behaves consistently with the other hotkeys, and keeps the browser's undo where it is useful. The consequence is that Ctrl+Z in a focused but untouched field (e.g. an empty search box) now triggers app undo instead of doing nothing.

## Tech Debt
**Introduced:** The edited-since-focus tracking is a module-level `WeakSet` updated by document-level `focusin`/`input` listeners. This is global state, but it's small and lets unmounted inputs be garbage collected. Also, if the user undoes their typing back to the original value with the browser's undo, the field still counts as "edited" until it is focused again, so a further Ctrl+Z goes to the browser (doing nothing) instead of the app. I accepted this to keep the logic simple.
**Encountered:** `InputValue` in `components/table.tsx` stops propagation of every key except Enter and Tab. This is why global shortcuts can't use bubble-phase listeners on table cells. I worked around it with the capture phase instead of changing table behavior. Separately, `loot-core/src/server/aql/schema/executors.test.ts` is close to its 20s timeout and can fail under parallel test runs. I left it unchanged as out of scope.

## Checklist
- [X] Release notes added (see link above)
- [X] No obvious regressions in affected areas
- [X] Self-review has been performed - I have read every line of this diff and can explain what each change does and why it is needed
```

Before you open the PR:
- **Branch:** these changes are uncommitted on `feat/issue-29-backgrounds`, the backgrounds branch. Move them to their own branch first, or this fix will land in the backgrounds PR.
- **Checkboxes:** the "No obvious regressions" and "Self-review" boxes say you checked things yourself, so only tick them once you've run the manual test and read the diff.
- **PR title:** this repo requires it to start with `[AI]`.

User:

Export this conversation into an AI log in the C:\Users\sarag\actual-budget\ai-logs\sprint4\sgstrick folder. Make it similar in format and structure to those in the C:\Users\sarag\actual-budget\ai-logs\sprint3\sgstrick folder

Assistant:

> Tool: Bash — List AI log folders, README, and git state

My code changes are missing from `git status`. Checking where they went before I write the log:

> Tool: Bash — Locate undo fix files in stash or branches

The fix is safe: you've committed it to `feat/bug-5-undo` as issue #5. Now the format of the existing logs:

> Tool: Bash — Read existing AI log examples

> Tool: Bash — Inspect log structure and endings

Each log has a title line, a header block, then alternating `User:`/`Assistant:` turns, with tool calls written as `> Tool: Name — description` and outputs left out. Your commit message calls this issue #5, so I'll name the file after that. Getting the current time for the Exported line:

> Tool: Bash — Get the current local time

> Tool: Write — ai-logs/sprint4/sgstrick/2026-12-13_claude-code_issue-5.md (this file)
