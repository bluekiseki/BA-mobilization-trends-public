import { useRef, useState, type ReactNode } from 'react';
import { HiOutlineArrowUpTray, HiPlus } from 'react-icons/hi2';
import { FaCloudUploadAlt } from 'react-icons/fa';
import { useTranslation } from 'react-i18next';
import { acceptMatchesFile } from './acceptMatch';

interface Props {
  disabled: boolean;
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  // Called when the user drops/selects file(s) but none matched `accept` — without this, a
  // rejected file fails completely silently (no callback fires at all).
  onRejected?: (files: File[]) => void;
  translationKeyPrefix?: 'itemScanner' | 'studentScanner';
  // Background media shown behind the drop target while empty (e.g. an example recording) —
  // caller only passes this when it should currently be visible (no file selected yet).
  exampleSrc?: string;
  // `disabled` can be true for several reasons; the default message only fits "models not loaded", so override for other cases.
  disabledLabel?: string;
  compact?: { label: string; hint: string; rejected: string; title?: string; caption?: string; secondaryAction?: ReactNode; thumbnails?: ReactNode };
}

export function DropZone({ disabled, accept, multiple, onFiles, onRejected, translationKeyPrefix = 'itemScanner', exampleSrc, disabledLabel, compact }: Props) {
  const { t } = useTranslation('planner', { keyPrefix: translationKeyPrefix });
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [rejected, setRejected] = useState(false);
  const showExample = !!exampleSrc && !disabled;
  const backdrop = compact && showExample;

  function handleFiles(files: FileList | null) {
    if (!files || disabled) return;
    const all = Array.from(files);
    // `accept` may be a comma-separated list ("image/*,video/*"). Some containers (e.g. .mkv)
    // report an empty file.type — those are let through rather than rejected outright.
    const matched = all.filter((f) => acceptMatchesFile(accept, f.type));
    if (matched.length > 0) {
      setRejected(false);
      onFiles(matched);
    } else {
      setRejected(true);
      onRejected?.(all);
    }
  }

  return (
    <div
      onClick={() => !disabled && inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
      className={[
        backdrop
          ? 'relative isolate flex flex-col items-start justify-center gap-3 overflow-hidden rounded-md border bg-neutral-900 px-4 py-5 text-white sm:min-h-44 sm:px-7'
          : compact
            ? 'flex items-center gap-2 rounded'
            : 'relative overflow-hidden flex flex-col items-center justify-center gap-2 sm:gap-3 border-2 border-dashed py-6 px-4 sm:py-10 sm:px-6 transition-colors bg-neutral-50 dark:bg-neutral-800/50',
        backdrop
          ? dragging
            ? 'border-ba-btn-blue ring-2 ring-ba-btn-blue'
            : 'cursor-pointer border-neutral-700 hover:border-ba-btn-blue-dark'
          : disabled
            ? 'border-neutral-300 dark:border-neutral-700 cursor-not-allowed opacity-50'
            : dragging
              ? 'border-blue-400 bg-blue-50 dark:bg-blue-950/30 cursor-copy'
              : compact
                ? 'cursor-pointer'
                : 'border-neutral-400 dark:border-neutral-600 hover:border-neutral-600 dark:hover:border-neutral-400 cursor-pointer',
      ].join(' ')}
    >
      {backdrop ? (
        <>
          <video
            aria-hidden="true"
            src={exampleSrc}
            autoPlay={typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches}
            muted
            loop
            playsInline
            preload="auto"
            className="pointer-events-none absolute inset-0 -z-20 size-full object-cover object-[center_45%]"
          />
          <div className="pointer-events-none absolute inset-0 -z-10 bg-black/70 sm:bg-linear-to-r sm:from-black/90 sm:via-black/65 sm:to-black/35 sm:bg-transparent" />
        </>
      ) : (
        showExample && <video src={exampleSrc} autoPlay muted loop playsInline className="absolute inset-0 w-full h-full object-cover opacity-25 dark:opacity-20" />
      )}
      {compact?.thumbnails ? (
        <>
          <div className="min-w-0 overflow-x-auto" onClick={(event) => event.stopPropagation()}>
            {compact.thumbnails}
          </div>
          <button
            type="button"
            disabled={disabled}
            title={compact.label}
            aria-label={compact.label}
            className="grid size-10 shrink-0 place-items-center rounded border border-dashed border-neutral-400 hover:border-ba-btn-blue-dark dark:border-neutral-600"
          >
            <HiPlus className="size-5" aria-hidden />
          </button>
          {compact.secondaryAction && <div onClick={(event) => event.stopPropagation()}>{compact.secondaryAction}</div>}
          {rejected && (
            <span role="alert" className="text-xs text-amber-700 dark:text-amber-400">
              {compact.rejected}
            </span>
          )}
        </>
      ) : compact ? (
        <>
          {compact.title && (
            <div className="space-y-1">
              <p className="text-lg font-bold">{compact.title}</p>
              <p className="text-sm break-keep text-neutral-200">{compact.hint}</p>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={disabled}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded bg-ba-btn-blue px-3 text-sm font-semibold text-neutral-950 hover:bg-ba-btn-blue-dark"
            >
              <HiOutlineArrowUpTray className="size-4" aria-hidden />
              {compact.label}
            </button>
            {compact.secondaryAction && <div onClick={(event) => event.stopPropagation()}>{compact.secondaryAction}</div>}
          </div>
          {compact.caption && <span className="break-keep text-xs text-neutral-200">{compact.caption}</span>}
          {rejected && (
            <span role="alert" className="text-xs text-amber-700 dark:text-amber-400">
              {compact.rejected}
            </span>
          )}
        </>
      ) : (
        <div className="relative z-10 flex flex-col items-center gap-2 sm:gap-3">
          <FaCloudUploadAlt className="text-4xl text-neutral-500" />
          <div className="text-center">
            <p className="font-medium text-neutral-700 dark:text-neutral-300">{disabled ? (disabledLabel ?? t('dropZoneDisabled')) : t('dropZoneInstructions')}</p>
            {!disabled && <p className="text-sm text-neutral-500 mt-1">{t('dropZoneBrowse')}</p>}
            {rejected && !disabled && <p className="text-sm text-amber-600 dark:text-amber-400 mt-1">{t('unsupportedFile')}</p>}
            {showExample && <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-2">{t('exampleCaption')}</p>}
          </div>
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
        disabled={disabled}
      />
    </div>
  );
}
