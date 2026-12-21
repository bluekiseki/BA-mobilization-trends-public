import { useEffect, useId, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineArrowUturnLeft, HiOutlineArrowUturnRight, HiOutlineChevronDown } from 'react-icons/hi2';
import { LuCommand } from 'react-icons/lu';
import { SettingsSection, settingsAction } from './settingsUi';
import { BsShift } from 'react-icons/bs';
import { openProfileHistory } from '~/features/account/components/ProfileHistory';
import { replayLocalHistory, selectLocalHistory } from '~/store/history/actions';
import { EditingSaveStatus } from './SyncStatusIndicator';
import { editHistory, type HistoryEntry } from '~/store/history/history';
import { persistenceRevision, subscribePersistence } from '~/store/history/localPersistence';
import { readLocalProfile } from '~/store/history/profileSnapshot';
import { sameProfileValue } from '~/utils/profileDataComparison';
import { useAuthStore } from '~/store/authStore';
import { LocalProfileImportDialog } from './LocalProfileImportDialog';
import { useHistoryNames } from '~/hooks/useHistoryNames';
import { describeHistoryEntry, type HistoryNames } from '~/utils/editHistoryDescription';
import type { TFunction } from 'i18next';
import { DEFAULT_LOCALE, SUPORTED_LOCALES, type Locale } from '~/utils/i18n/config';

// Entries never change once recorded, so their descriptions are worked out once per entry, names and language
const describedEntries = new WeakMap<HistoryEntry, { names: HistoryNames | null; locale: Locale; descriptions: string[] }>();
function describeEntryOnce(entry: HistoryEntry, names: HistoryNames | null, locale: Locale, t: TFunction): string[] {
  const cached = describedEntries.get(entry);
  if (cached && cached.names === names && cached.locale === locale) return cached.descriptions;
  const descriptions = describeHistoryEntry(entry, names, locale, t);
  describedEntries.set(entry, { names, locale, descriptions });
  return descriptions;
}

export function EditHistoryPanel({ pressedShortcut, externalError, onClose }: { pressedShortcut: 'undo' | 'redo' | null; externalError: string; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [historyRevision, refresh] = useReducer((value) => value + 1, 0);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const locale = SUPORTED_LOCALES.includes(i18n.language as Locale) ? (i18n.language as Locale) : DEFAULT_LOCALE;
  const names = useHistoryNames(locale, expanded && editHistory.entries.length > 0);
  const userId = useAuthStore((state) => state.user?.id);
  const profileId = useAuthStore((state) => state.activeProfileId);
  const [importValues, setImportValues] = useState<Map<string, unknown> | null>(null);
  const [importCurrent, setImportCurrent] = useState(new Map<string, unknown>());
  const [fileBusy, setFileBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const fileOperation = useRef(0);
  const historyId = useId();
  const [mac, setMac] = useState(false);
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (!expanded) return;
    const list = listRef.current;
    const selected = list?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!list || !selected) return;
    const top = selected.offsetTop;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + selected.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + selected.offsetHeight - list.clientHeight;
  }, [expanded, historyRevision]);
  useSyncExternalStore(subscribePersistence, persistenceRevision, () => 0);
  useEffect(() => editHistory.subscribe(refresh), []);
  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform));
  }, []);
  useEffect(() => {
    fileOperation.current++;
    setImportValues(null);
    setFileBusy(false);
  }, [userId, profileId]);
  const loadFile = async (file: File) => {
    const operation = ++fileOperation.current;
    setFileBusy(true);
    setError('');
    try {
      const tools = await import('~/store/localProfileFile.client');
      if (file.size > tools.MAX_IMPORT_BYTES) throw new Error('Invalid file size');
      const values = tools.parseLocalProfileFile(await file.text());
      if (operation !== fileOperation.current) return;
      setImportCurrent(readLocalProfile());
      setImportValues(values);
    } catch {
      if (operation === fileOperation.current) {
        setError(t('ui:history.fileError'));
      }
    } finally {
      if (operation === fileOperation.current) setFileBusy(false);
    }
  };
  const importFile = async () => {
    if (!importValues) return;
    const current = readLocalProfile();
    if ([...importValues.keys()].some((key) => !sameProfileValue(current.get(key), importCurrent.get(key)))) {
      setImportCurrent(current);
      return;
    }
    const operation = fileOperation.current;
    try {
      const tools = await import('~/store/localProfileFile.client');
      if (operation !== fileOperation.current) return;
      tools.importLocalProfile(importValues);
      setImportValues(null);
      setError('');
    } catch {
      setImportValues(null);
      setError(t('ui:history.fileError'));
    }
  };
  const replay = (direction: 'undo' | 'redo') => {
    try {
      replayLocalHistory(direction);
      setError('');
    } catch {
      setError(t('ui:history.operationError'));
    }
  };
  // Every entry is compared against the whole saved data, so the list is only described while it is shown
  const states = !expanded
    ? []
    : [
        { text: t('ui:history.recordStart'), summary: '', full: t('ui:history.recordStart') },
        ...editHistory.entries.map((entry) => {
          const descriptions = describeEntryOnce(entry, names, locale, t);
          const parts = descriptions[0]?.split(' · ').slice(0, -1) ?? [];
          while (parts.length && !descriptions.every((text) => text.startsWith(`${parts.join(' · ')} · `))) parts.pop();
          const prefix = parts.join(' · ');
          const shared = prefix.length > 0;
          const details = shared ? descriptions.map((text) => text.slice(prefix.length + 3)) : descriptions.slice(1);
          const visible = details.slice(0, 2).join(' · ');
          return {
            text: shared ? prefix : descriptions[0],
            summary: details.length > 2 ? t('ui:history.moreChanges', { text: visible, count: details.length - 2 }) : visible,
            full: descriptions.join('\n'),
          };
        }),
      ];
  const shortcut = (redo: boolean) => (
    <kbd
      aria-label={`${mac ? 'Command' : 'Ctrl'}+${redo ? 'Shift+' : ''}Z`}
      className="hidden items-center gap-1 whitespace-nowrap text-xs font-normal text-neutral-500 sm:inline-flex dark:text-neutral-400"
    >
      {mac ? <LuCommand aria-hidden="true" className="h-3.5 w-3.5" /> : <span>Ctrl</span>}
      {redo &&
        (mac ? (
          <BsShift aria-hidden="true" className="h-3.5 w-3.5" />
        ) : (
          <>
            <span>+</span>
            <span>Shift</span>
          </>
        ))}
      {!mac && <span>+</span>}
      <span>Z</span>
    </kbd>
  );
  const shownError = error || externalError;
  return (
    <>
      <SettingsSection title={t('ui:history.records')}>
        <div className="-mx-2">
          <button className={settingsAction + ' w-full'} data-pressed={pressedShortcut === 'undo' || undefined} disabled={!editHistory.cursor} onClick={() => replay('undo')}>
            <HiOutlineArrowUturnLeft aria-hidden="true" className="shrink-0 text-lg" strokeWidth={1.5} />
            <span className="flex-1">{t('ui:history.undo')}</span>
            {shortcut(false)}
          </button>
          <button
            className={settingsAction + ' w-full'}
            data-pressed={pressedShortcut === 'redo' || undefined}
            disabled={editHistory.cursor === editHistory.entries.length}
            onClick={() => replay('redo')}
          >
            <HiOutlineArrowUturnRight aria-hidden="true" className="shrink-0 text-lg" strokeWidth={1.5} />
            <span className="flex-1">{t('ui:history.redo')}</span>
            {shortcut(true)}
          </button>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={historyId}
            onClick={() => {
              editHistory.endGroup();
              setExpanded((value) => !value);
            }}
            className={settingsAction + ' w-full'}
          >
            <span className="flex-1 tabular-nums">{t('ui:history.recordCount', { count: editHistory.entries.length })}</span>
            <HiOutlineChevronDown aria-hidden="true" className={`h-4 w-4 text-neutral-500 dark:text-neutral-400 ${expanded ? 'rotate-180' : ''}`} />
          </button>
          {expanded && (
            <section id={historyId} aria-label={t('ui:history.records')}>
              <ol ref={listRef} className="relative max-h-[min(11rem,26dvh)] overflow-y-auto overscroll-contain">
                {states.map(({ text, summary, full }, index) => (
                  <li key={index}>
                    <button
                      type="button"
                      title={full}
                      aria-current={editHistory.cursor === index ? 'step' : undefined}
                      onClick={() => {
                        try {
                          selectLocalHistory(index);
                          setError('');
                        } catch {
                          setError(t('ui:history.operationError'));
                        }
                      }}
                      className={`flex min-h-10 w-full items-center gap-3 border-l-2 px-2 py-1.5 text-left text-sm hover:bg-neutral-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ba-btn-blue dark:hover:bg-neutral-800 ${index === editHistory.cursor ? 'border-ba-btn-blue bg-neutral-100 font-medium dark:bg-neutral-800' : 'border-transparent'} ${index > editHistory.cursor ? 'text-neutral-600 dark:text-neutral-300' : 'text-neutral-800 dark:text-neutral-100'}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span title={text} className="block truncate">
                          {text}
                        </span>
                        {summary && (
                          <span title={full} className="block truncate text-xs font-normal text-neutral-600 dark:text-neutral-300">
                            {summary}
                          </span>
                        )}
                      </span>
                      {index === editHistory.cursor && <span className="shrink-0 text-xs text-neutral-600 dark:text-neutral-300">{t('ui:history.currentStep')}</span>}
                      {index > editHistory.cursor && <span className="shrink-0 text-xs text-neutral-500 dark:text-neutral-400">{t('ui:history.redoAvailable')}</span>}
                    </button>
                  </li>
                ))}
              </ol>
              <p className="px-2 py-2 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">{t('ui:history.reloadHint')}</p>
            </section>
          )}
        </div>
      </SettingsSection>
      <SettingsSection title={t('ui:save')}>
        <div className="-mx-2">
          <button
            type="button"
            className={settingsAction + ' w-full'}
            disabled={!userId}
            onClick={() => {
              onClose();
              openProfileHistory();
            }}
          >
            <span className="flex-1">{t('ui:history.browseVersions')}</span>
            {!userId && <span className="text-xs text-neutral-500 dark:text-neutral-400">{t('ui:history.loginToUse')}</span>}
          </button>
          <button
            type="button"
            className={settingsAction + ' w-full'}
            disabled={fileBusy}
            onClick={() => {
              void import('~/store/localProfileFile.client')
                .then((tools) => {
                  tools.exportLocalProfile();
                  setError('');
                })
                .catch(() => setError(t('ui:history.fileError')));
            }}
          >
            {t('ui:history.exportLocal')}
          </button>
          <button type="button" className={settingsAction + ' w-full'} disabled={fileBusy} onClick={() => fileInput.current?.click()}>
            {t('ui:history.importLocal')}
          </button>
        </div>
        <EditingSaveStatus localOnly className="mt-2" />
      </SettingsSection>
      {(editHistory.warning || shownError) && (
        <SettingsSection>
          {editHistory.warning && (
            <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400" role="status">
              {t(`ui:history.${editHistory.warning}`)}
            </p>
          )}
          {shownError && (
            <p className="text-xs text-red-600 dark:text-red-400" role="alert">
              {shownError}
            </p>
          )}
        </SettingsSection>
      )}
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void loadFile(file);
        }}
      />
      <LocalProfileImportDialog values={importValues} current={importCurrent} signedIn={!!userId} onConfirm={() => void importFile()} onClose={() => setImportValues(null)} />
    </>
  );
}
