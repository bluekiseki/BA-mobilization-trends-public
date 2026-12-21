import Tooltip from 'rc-tooltip';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineLockClosed, HiOutlineLockOpen } from 'react-icons/hi2';
import { useCurrentLockStore } from '~/store/planner/useCurrentLockStore';

// Icon toggle of the device-wide lock on the current state of every growth plan. A plain icon like the header buttons:
// the closed padlock tells the state, and only the icon darkens when it is on.
export function CurrentLockToggle({ withLabel = false }: { withLabel?: boolean }) {
  const { t } = useTranslation('students');
  const locked = useCurrentLockStore((state) => state.locked);
  const setLocked = useCurrentLockStore((state) => state.setLocked);
  const label = t(locked ? 'currentLock.unlock' : 'currentLock.lock');
  return (
    <button
      type="button"
      aria-pressed={locked}
      onClick={() => setLocked(!locked)}
      aria-label={withLabel ? undefined : label}
      title={label}
      className={`flex h-7 shrink-0 items-center justify-center gap-1 rounded text-xs transition-colors hover:bg-neutral-200 dark:hover:bg-neutral-700 ${withLabel ? 'px-1.5' : 'w-7'} ${locked ? 'text-neutral-900 dark:text-neutral-100' : 'text-neutral-400 hover:text-neutral-700 dark:text-neutral-500 dark:hover:text-neutral-200'}`}
    >
      {locked ? <HiOutlineLockClosed className="h-3.5 w-3.5" aria-hidden /> : <HiOutlineLockOpen className="h-3.5 w-3.5" aria-hidden />}
      {withLabel && <span>{label}</span>}
    </button>
  );
}

/**
 * A value of the locked current state: plain text with a not-allowed cursor, and a hint that says why it cannot change.
 * The hint opens on hover and on tap, since a native title never shows on touch screens.
 */
export function LockedValue({ className = '', children }: { className?: string; children: ReactNode }) {
  const { t } = useTranslation('students');
  return (
    <Tooltip
      placement="top"
      trigger={['hover', 'click']}
      mouseEnterDelay={0.05}
      styles={{ body: { boxShadow: 'none', minHeight: 'auto' } }}
      overlay={<span className="block max-w-60 text-xs">{t('currentLock.notice')}</span>}
    >
      <span className={`cursor-not-allowed ${className}`}>{children}</span>
    </Tooltip>
  );
}

/** A level value shown read-only because the current state is locked, as the level displays of the growth tabs render it. */
export function LockedLevelValue({ value, prefix = '', icon, className = '' }: { value: number; prefix?: string; icon?: ReactNode; className?: string }) {
  return (
    <LockedValue className={`flex items-center gap-1 px-1 py-0.5 select-none ${className}`}>
      {icon && <span className="mr-0.5">{icon}</span>}
      <span className="font-bold">
        {prefix}
        {value}
      </span>
    </LockedValue>
  );
}

/** The lock notice for a control that is fixed only because of the lock (undefined when it is not, or fixed for another reason). */
export function useCurrentLockHint(lockedOnly: boolean): string | undefined {
  const { t } = useTranslation('students');
  return lockedOnly ? t('currentLock.notice') : undefined;
}
