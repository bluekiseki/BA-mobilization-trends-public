import { useEffect, useRef } from 'react';

interface DialogKeys {
  onClose: () => void;
  onEnter?: () => void;
}

// Open dialogs in opening order. Only the last one reacts, so Escape closes one layer at a time.
const openDialogs: { current: DialogKeys }[] = [];

/** Whether Enter should press the dialog's main button: not on a control or text field that has its own use for the key. */
export function isDialogEnter(event: KeyboardEvent): boolean {
  if (event.key !== 'Enter' || event.repeat || event.isComposing || event.defaultPrevented) return false;
  return !(event.target instanceof Element && event.target.closest('button, a, select, textarea, summary, [contenteditable], input:not([type="checkbox"]):not([type="radio"])'));
}

const handleKeyDown = (event: KeyboardEvent) => {
  const top = openDialogs.at(-1);
  // A native modal <dialog> covers these and handles its own keys. A key already used inside, e.g. to close a dropdown, is done.
  if (!top || event.defaultPrevented || event.isComposing || document.querySelector('dialog:modal')) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    top.current.onClose();
  } else if (top.current.onEnter && event.key === 'Enter') {
    // Holding the Enter that opened the dialog must not also confirm it.
    if (event.repeat) event.preventDefault();
    else if (isDialogEnter(event)) {
      event.preventDefault();
      top.current.onEnter();
    }
  }
};

/** Keyboard use of a popup while `open`: Escape runs `onClose`, Enter runs `onEnter`. Native modal <dialog>s do not need it. */
export function useDialogKeys(open: boolean, onClose: () => void, onEnter?: () => void) {
  const keys = useRef<DialogKeys>({ onClose, onEnter });
  useEffect(() => {
    keys.current = { onClose, onEnter };
  });
  useEffect(() => {
    if (!open) return;
    if (openDialogs.length === 0) window.addEventListener('keydown', handleKeyDown);
    openDialogs.push(keys);
    return () => {
      openDialogs.splice(openDialogs.indexOf(keys), 1);
      if (openDialogs.length === 0) window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);
}
