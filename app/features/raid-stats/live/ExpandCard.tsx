import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { FiMaximize2, FiX } from 'react-icons/fi';

interface ExpandCardProps {
  title: ReactNode;
  /** Renders the body; `expanded` is true inside the full-size dialog. */
  children: (expanded: boolean) => ReactNode;
  className?: string;
  /** Extra controls in the card header, left of the expand button (small view only). */
  actions?: ReactNode;
  /** `sm` is a nested chart cell: no vertical padding and a small header label. */
  size?: 'md' | 'sm';
}

/** Flat dashboard section (no border or padding of its own; the parent supplies dividers) whose body can open full-size in a dialog. */
export function ExpandCard({ title, children, className = '', actions, size = 'md' }: ExpandCardProps) {
  const { t } = useTranslation('ui');
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const expandRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    closeRef.current?.focus();
    const opener = expandRef.current;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      opener?.focus();
    };
  }, [open]);

  return (
    <section className={`min-w-0 ${size === 'sm' ? '' : 'py-4'} ${className}`}>
      <div className={`flex items-center justify-between gap-2 ${size === 'sm' ? 'mb-1' : 'mb-2'}`}>
        <h2 className={size === 'sm' ? 'text-xs font-semibold text-neutral-600 dark:text-neutral-300' : 'text-base font-bold'}>{title}</h2>
        <div className="ml-auto flex items-center gap-1">
          {actions}
          <button
            ref={expandRef}
            type="button"
            onClick={() => setOpen(true)}
            aria-label={t('expand')}
            title={t('expand')}
            className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            <FiMaximize2 size={14} />
          </button>
        </div>
      </div>
      {children(false)}
      {open &&
        createPortal(
          <div className="fixed inset-0 z-9999 flex items-center justify-center bg-black/50 p-2 sm:p-6" onClick={() => setOpen(false)}>
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              className="flex max-h-full w-full max-w-7xl flex-col rounded-lg border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 border-b border-neutral-200 px-4 py-2 dark:border-neutral-700">
                <h2 id={titleId} className="text-lg font-bold">
                  {title}
                </h2>
                <button
                  ref={closeRef}
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={t('close')}
                  className="rounded p-1 text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
                >
                  <FiX size={18} />
                </button>
              </div>
              <div className="overflow-y-auto p-4">{children(true)}</div>
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
}
