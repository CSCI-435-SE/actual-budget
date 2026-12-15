import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { hasEditsSinceFocus, installUndoShortcut } from './keyboardShortcut';

function pressUndo(
  target: EventTarget,
  { shiftKey = false, ctrlKey = true, metaKey = false, key = 'z' } = {},
) {
  const event = new KeyboardEvent('keydown', {
    key,
    ctrlKey,
    metaKey,
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

function typeInto(input: HTMLInputElement, text: string) {
  input.value += text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('installUndoShortcut', () => {
  const undo = vi.fn();
  const redo = vi.fn();
  let uninstall: () => void;

  beforeEach(() => {
    undo.mockClear();
    redo.mockClear();
    uninstall = installUndoShortcut({ undo, redo });
  });

  afterEach(() => {
    uninstall();
    document.body.innerHTML = '';
  });

  it('runs app undo when nothing is focused', () => {
    const event = pressUndo(document.body);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(redo).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
  });

  it('runs app redo with shift held', () => {
    pressUndo(document.body, { shiftKey: true, key: 'Z' });
    expect(redo).toHaveBeenCalledTimes(1);
    expect(undo).not.toHaveBeenCalled();
  });

  it('supports the meta (Cmd) key', () => {
    pressUndo(document.body, { ctrlKey: false, metaKey: true });
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('ignores z without a modifier', () => {
    pressUndo(document.body, { ctrlKey: false });
    expect(undo).not.toHaveBeenCalled();
  });

  it('runs app undo when focus has just moved into an untouched input', () => {
    // Simulates pressing Enter in the transaction table: the edit is saved
    // and focus lands in the next row's input.
    const input = document.createElement('input');
    input.value = 'Next transaction';
    document.body.appendChild(input);
    input.focus();

    const event = pressUndo(input);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('defers to native undo when the focused input has been edited', () => {
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    typeInto(input, 'abc');

    const event = pressUndo(input);
    expect(undo).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('resets edit tracking when an input is focused again', () => {
    const input = document.createElement('input');
    const other = document.createElement('input');
    document.body.append(input, other);

    input.focus();
    typeInto(input, 'abc');
    expect(hasEditsSinceFocus(input)).toBe(true);

    other.focus();
    input.focus();
    expect(hasEditsSinceFocus(input)).toBe(false);

    pressUndo(input);
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('still fires when a component stops propagation of the key event', () => {
    // Table input cells stop propagation of every key except Enter/Tab.
    const input = document.createElement('input');
    input.addEventListener('keydown', e => e.stopPropagation());
    document.body.appendChild(input);
    input.focus();

    pressUndo(input);
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('does not stop other listeners from seeing the shortcut', () => {
    const other = vi.fn();
    document.addEventListener('keydown', other);

    pressUndo(document.body);
    expect(other).toHaveBeenCalledTimes(1);

    document.removeEventListener('keydown', other);
  });

  it('stops handling the shortcut once uninstalled', () => {
    uninstall();
    pressUndo(document.body);
    expect(undo).not.toHaveBeenCalled();
    // Re-install so afterEach's uninstall is harmless
    uninstall = installUndoShortcut({ undo, redo });
  });
});
