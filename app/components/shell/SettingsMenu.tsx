import { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { HiOutlineCog6Tooth } from 'react-icons/hi2';
import { ProfileHistoryDialog } from '~/components/account/ProfileHistory';
import { replayLocalHistory } from '~/store/history/actions';
import { editHistory } from '~/store/history/history';
import { hasPersistenceFailures, persistenceRevision, subscribePersistence } from '~/store/history/localPersistence';
import { SUPORTED_LOCALES } from '~/utils/i18n/config';
import { SettingsDialog, type SettingsTab } from './SettingsDialog';

/** Header settings button. It stays mounted so the undo/redo shortcuts work while the popup is closed. */
export function SettingsMenu({ onOpenBugModal, accountPanel }: { onOpenBugModal: () => void; accountPanel: ReactNode }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [, refresh] = useReducer((value) => value + 1, 0);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<SettingsTab>('general');
  const [pressedShortcut, setPressedShortcut] = useState<'undo' | 'redo' | null>(null);
  const [shortcutError, setShortcutError] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  useSyncExternalStore(subscribePersistence, persistenceRevision, () => 0);
  useEffect(() => editHistory.subscribe(refresh), []);
  // Switching language only changes the locale prefix, so the popup stays open for it
  const pagePath = pathname.replace(new RegExp(`^/(${SUPORTED_LOCALES.join('|')})(?=/|$)`), '') || '/';
  useEffect(() => {
    editHistory.endGroup();
    setOpen(false);
  }, [pagePath]);

  const close = useCallback(() => {
    setOpen(false);
    setShortcutError('');
    trigger.current?.focus();
  }, []);

  const replay = useCallback(
    (direction: 'undo' | 'redo') => {
      try {
        replayLocalHistory(direction);
        setShortcutError('');
      } catch {
        setShortcutError(t('ui:history.operationError'));
        setTab('history');
        setOpen(true);
      }
    },
    [t],
  );

  useEffect(() => {
    let releaseTimer: ReturnType<typeof setTimeout> | undefined;
    const release = () => {
      clearTimeout(releaseTimer);
      setPressedShortcut(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return;
      const target = event.target;
      // Native text undo and modal-specific shortcuts belong to their focused editor.
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [role="textbox"], [role="dialog"], dialog'))) return;
      const key = event.key?.toLowerCase();
      const direction = key === 'z' ? (event.shiftKey ? 'redo' : 'undo') : key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey ? 'redo' : null;
      if (!direction) return;
      editHistory.commit();
      if (direction === 'undo' ? editHistory.cursor === 0 : editHistory.cursor === editHistory.entries.length) return;
      event.preventDefault();
      if (!event.repeat) {
        clearTimeout(releaseTimer);
        setPressedShortcut(direction);
        // Bound visual feedback even when a shortcut's keyup event is not delivered.
        releaseTimer = setTimeout(release, 180);
        replay(direction);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'KeyZ' || event.code === 'KeyY' || ['z', 'y', 'control', 'meta', 'shift'].includes(event.key?.toLowerCase() ?? '')) release();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', release);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', release);
      clearTimeout(releaseTimer);
    };
  }, [replay]);

  const notice = hasPersistenceFailures() || !!shortcutError || !!editHistory.warning;
  return (
    <>
      <button
        ref={trigger}
        type="button"
        title={t('ui:settings')}
        aria-label={t('ui:settings')}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="relative flex items-center text-neutral-600 transition-colors hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white"
      >
        <HiOutlineCog6Tooth aria-hidden="true" className="text-xl" strokeWidth={1.5} />
        {notice && <span className="absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full bg-amber-500" />}
      </button>
      {open && (
        <SettingsDialog tab={tab} onTabChange={setTab} onClose={close} onOpenBugModal={onOpenBugModal} pressedShortcut={pressedShortcut} shortcutError={shortcutError} accountPanel={accountPanel} />
      )}
      <ProfileHistoryDialog />
    </>
  );
}
