import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { FaTimes } from 'react-icons/fa';
import { useDialogKeys } from '~/hooks/useDialogKeys';

interface DialogProps {
  title: string;
  /** Size of the panel: its height and its `sm:max-w-*`. */
  className: string;
  onClose: () => void;
  /** The body, which scrolls by itself. */
  children: ReactNode;
}

/** General modal: a bottom sheet on phones, centered above. For a yes/no question use ConfirmDialog, for filters FilterDialog. Closed by its button, Escape or a click outside. */
export function Dialog({ title, className, onClose, children }: DialogProps) {
  const { t } = useTranslation('ui');
  useDialogKeys(true, onClose);

  return (
    <div className="fixed inset-0 z-[260] flex items-end justify-center bg-black/30 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        className={`flex w-full flex-col overflow-hidden rounded-t-xl border-t border-neutral-200 bg-white sm:rounded-lg sm:border dark:border-neutral-700 dark:bg-neutral-900 ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-neutral-200 p-4 pb-3 dark:border-neutral-800">
          <h2 className="truncate text-sm font-semibold text-neutral-800 dark:text-neutral-100" title={title}>
            {title}
          </h2>
          {/* The negative margin keeps the larger touch area from making the header taller. */}
          <button
            type="button"
            onClick={onClose}
            className="-my-2 -mr-2 flex size-9 shrink-0 items-center justify-center rounded text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
            aria-label={t('close')}
          >
            <FaTimes size={14} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
