import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { FaXmark } from 'react-icons/fa6';
import { IconButton } from '~/components/ui/IconButton';

/**
 * A modal for a table: title and optional one-line subtitle over a scrolling body, closed by its button, Escape or a click outside.
 * `children` gets the dialog element's getter, for tooltips that must render inside the dialog's top layer.
 */
export function TableDialog({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: (container: () => HTMLElement) => ReactNode }) {
  const { t: t_ui } = useTranslation('ui');
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-auto flex max-h-[85dvh] w-[calc(100%-2rem)] flex-col rounded border border-neutral-300 bg-white p-0 text-neutral-900 backdrop:bg-black/40 sm:w-140 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100"
    >
      <div className="flex items-center gap-2 border-b border-neutral-200 px-4 py-2 dark:border-neutral-700">
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="truncate text-sm font-semibold" title={title}>
            {title}
          </h2>
          {subtitle && <p className="text-[11px] text-neutral-500 dark:text-neutral-400">{subtitle}</p>}
        </div>
        <IconButton onClick={onClose} label={t_ui('close')}>
          <FaXmark aria-hidden />
        </IconButton>
      </div>
      <div className="min-h-0 overflow-auto">{children(() => ref.current ?? document.body)}</div>
    </dialog>
  );
}
