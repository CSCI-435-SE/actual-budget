// Global Cmd/Ctrl+Z (undo) and Cmd/Ctrl+Shift+Z (redo) handling.
//
// Text fields have their own native undo history, so the app-level undo must
// not hijack the shortcut while the user is in the middle of typing. However,
// simply skipping app undo whenever *any* input is focused makes the shortcut
// feel broken: in the transaction table, pressing Enter saves the edit and
// moves focus into the next row's input, so the user is always "in an input"
// and can never undo the change they just made.
//
// To resolve this, we only defer to native undo when the focused field has
// actually been edited by the user since it received focus. A freshly focused,
// untouched field has nothing to undo natively, so the app-level undo runs.

type UndoShortcutActions = {
  undo: () => void;
  redo: () => void;
};

// Elements the user has typed into (or pasted/cut/dropped into) since they
// were last focused. A WeakSet so unmounted inputs can be garbage collected.
const editedSinceFocus = new WeakSet<EventTarget>();

function isTextEntryElement(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.isContentEditable
  );
}

export function hasEditsSinceFocus(target: EventTarget | null) {
  return isTextEntryElement(target) && editedSinceFocus.has(target);
}

function onFocusIn(e: FocusEvent) {
  if (e.target) {
    editedSinceFocus.delete(e.target);
  }
}

function onInput(e: Event) {
  if (isTextEntryElement(e.target)) {
    editedSinceFocus.add(e.target);
  }
}

function isUndoShortcut(e: KeyboardEvent) {
  return (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z';
}

export function installUndoShortcut(
  actions: UndoShortcutActions,
  target: Document = document,
) {
  function onKeyDown(e: KeyboardEvent) {
    if (!isUndoShortcut(e)) {
      return;
    }

    // Let the browser undo/redo the user's typing in the focused field.
    if (hasEditsSinceFocus(e.target)) {
      return;
    }

    e.preventDefault();
    if (e.shiftKey) {
      actions.redo();
    } else {
      actions.undo();
    }
  }

  // Use the capture phase so that components which stop propagation of key
  // events (e.g. table input cells) can't swallow the global shortcut. We do
  // not stop propagation ourselves, so other listeners still see the event.
  target.addEventListener('focusin', onFocusIn, true);
  target.addEventListener('input', onInput, true);
  target.addEventListener('keydown', onKeyDown, true);

  return () => {
    target.removeEventListener('focusin', onFocusIn, true);
    target.removeEventListener('input', onInput, true);
    target.removeEventListener('keydown', onKeyDown, true);
  };
}
