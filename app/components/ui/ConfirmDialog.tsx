import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useDialogKeys } from '~/hooks/useDialogKeys';

interface ConfirmDialogProps {
  open: boolean;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Styles the confirm button as a destructive action. */
  danger?: boolean;
  /** Disables both actions and blocks dismissal while an async confirm action is running. */
  busy?: boolean;
  /** Disables only the confirm button, e.g. while nothing is selected. */
  confirmDisabled?: boolean;
  /** Wider panel for content such as an editor. */
  wide?: boolean;
  /** Extra content under the message, e.g. a selection the confirm acts on. */
  children?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Generic reusable confirm dialog — replaces ad hoc window.confirm() calls. Enter confirms, Escape cancels. */
export function ConfirmDialog({ open, message, confirmLabel, cancelLabel, danger, busy, confirmDisabled, wide, children, onConfirm, onCancel }: ConfirmDialogProps) {
  const { t } = useTranslation('ui');
  const panelRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  useDialogKeys(
    open,
    () => {
      if (!busy) onCancel();
    },
    () => {
      if (!busy && !confirmDisabled) onConfirm();
    },
  );
  // Focus moves in, so Enter does not press the button behind the dialog, and returns on close.
  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement;
    if (!panelRef.current?.contains(previousFocus)) {
      if (confirmRef.current?.disabled) panelRef.current?.focus();
      else confirmRef.current?.focus();
    }
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [open]);
  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-9999 flex overflow-y-auto bg-black/40 p-4" onClick={busy ? undefined : onCancel}>
      <div
        ref={panelRef}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        className={`m-auto w-full outline-none ${wide ? 'max-w-xl' : 'max-w-sm'} rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-4`}
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-sm text-neutral-800 dark:text-neutral-100">{message}</p>
        {children}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="px-3 py-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white transition disabled:opacity-50"
          >
            {cancelLabel ?? t('cancel')}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            disabled={busy || confirmDisabled}
            className={`px-3 py-1.5 text-xs font-medium rounded transition disabled:opacity-50 ${
              danger ? 'text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300' : 'text-blue-600 dark:text-blue-400 hover:text-blue-700'
            }`}
          >
            {confirmLabel ?? t('confirm')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
