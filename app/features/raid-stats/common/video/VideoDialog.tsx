import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineXMark } from 'react-icons/hi2';

/** Modal used by the video cards: locks page scroll, closes on Escape or a backdrop click and restores focus. */
export function VideoDialog({ open, onClose, title, headerExtra, children }: { open: boolean; onClose: () => void; title: ReactNode; headerExtra?: ReactNode; children: ReactNode }) {
  const { t: t_ui } = useTranslation('ui');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const backdropPointer = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    const previousRootOverflow = document.documentElement.style.overflow;
    dialog.showModal();
    titleRef.current?.focus({ preventScroll: true });
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      document.documentElement.style.overflow = previousRootOverflow;
      previousFocus?.focus({ preventScroll: true });
    };
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-2xl overflow-hidden rounded-lg border border-neutral-300 bg-white p-0 font-pretendard font-normal text-neutral-900 backdrop:bg-black/50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
      onPointerDown={(event) => {
        backdropPointer.current = event.target === event.currentTarget;
      }}
      onPointerUp={(event) => {
        if (backdropPointer.current && event.target === event.currentTarget) {
          const rect = event.currentTarget.getBoundingClientRect();
          if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
        }
        backdropPointer.current = false;
      }}
    >
      {open && (
        <div className="flex max-h-[85dvh] flex-col">
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-neutral-200 px-4 dark:border-neutral-700">
            <h2 ref={titleRef} id={titleId} tabIndex={-1} className="flex-1 text-sm font-semibold outline-none">
              {title}
            </h2>
            {headerExtra}
            <button
              type="button"
              onClick={onClose}
              aria-label={t_ui('close')}
              className="flex size-11 shrink-0 items-center justify-center rounded-sm hover:text-blue-600 focus-visible:outline-2 dark:hover:text-blue-400"
            >
              <HiOutlineXMark aria-hidden="true" className="size-5" />
            </button>
          </header>
          <div
            tabIndex={0}
            className="min-h-0 overflow-y-auto overscroll-contain p-4 text-sm leading-relaxed focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400"
          >
            {children}
          </div>
        </div>
      )}
    </dialog>
  );
}
