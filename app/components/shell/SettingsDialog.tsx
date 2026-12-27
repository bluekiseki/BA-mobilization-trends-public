import { useEffect, useRef, type ReactNode } from 'react';
import type { IconType } from 'react-icons';
import { LuHistory } from 'react-icons/lu';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineAdjustmentsHorizontal, HiOutlineComputerDesktop, HiOutlineFlag, HiOutlineMoon, HiOutlineSun, HiOutlineUserCircle, HiOutlineXMark } from 'react-icons/hi2';
import { HiCode, HiOutlineMail } from 'react-icons/hi';
import { useAuthStore } from '~/store/authStore';
import { SettingsSection, settingsAction, settingsRow } from './settingsUi';
import { issuesURL } from '~/data/livedataServer.json';
import { Switch } from '~/components/ui/Switch';
import { SegmentedToggle } from '~/components/ui/SegmentedToggle';
import { useTheme } from './ThemeToggleButton';
import { languageNames, LOCALES, useSelectLocale } from './LocaleSwitcher';
import { CheckboxSelect } from '~/components/ui/CheckboxSelect';
import { CLEAR_HTTP_CACHE_PATH, defaultGameLocale, GAME_LOCALES, GAME_LOCALE_COOKIE, isGameLocale, readGameLocale, type Locale } from '~/utils/i18n/config';
import { useAppPreferencesStore } from '~/store/useAppPreferencesStore';
import ContactButton from './ContactButton';
import { EditHistoryPanel } from './EditHistoryPanel';
import { useDialogKeys } from '~/hooks/useDialogKeys';
import { IconButton } from '~/components/ui/IconButton';

export type SettingsTab = 'general' | 'history' | 'account';

const TAB_ICONS: Record<SettingsTab, IconType> = { general: HiOutlineAdjustmentsHorizontal, history: LuHistory, account: HiOutlineUserCircle };

/** On narrow screens only the picked theme shows its name; the others keep it for screen readers. */
function ThemeLabel({ icon: Icon, text, active }: { icon: IconType; text: string; active: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      <span className={active ? '' : 'sr-only sm:not-sr-only'}>{text}</span>
    </span>
  );
}

function GeneralPanel({ onOpenBugModal, onClose }: { onOpenBugModal: () => void; onClose: () => void }) {
  // The popup opens on any page, so it asks for the namespaces it needs instead of relying on what that page loaded
  const { t, i18n } = useTranslation(['ui', 'resources'], { useSuspense: false });
  const locale = i18n.language as Locale;
  const selectLocale = useSelectLocale(locale);
  const { theme, setTheme } = useTheme();
  const { t: t_nav } = useTranslation('common', { keyPrefix: 'navigation' });
  const greyOut = useAppPreferencesStore((s) => s.dimUnrecruitedStudents);
  const setGreyOut = useAppPreferencesStore((s) => s.setDimUnrecruitedStudents);
  const forceGmt9 = useAppPreferencesStore((s) => s.forceGmt9);
  const setForceGmt9 = useAppPreferencesStore((s) => s.setForceGmt9);
  return (
    <>
      <SettingsSection title={t('ui:display')}>
        <div className={settingsRow}>
          <span className="text-sm text-neutral-800 dark:text-neutral-100">{t_nav('theme')}</span>
          <SegmentedToggle
            options={[
              { value: 'light', label: <ThemeLabel icon={HiOutlineSun} text={t_nav('lightMode')} active={theme === 'light'} /> },
              { value: 'dark', label: <ThemeLabel icon={HiOutlineMoon} text={t_nav('darkMode')} active={theme === 'dark'} /> },
              { value: 'system', label: <ThemeLabel icon={HiOutlineComputerDesktop} text={t_nav('systemTheme')} active={theme === 'system'} /> },
            ]}
            value={theme}
            onChange={setTheme}
          />
        </div>
        <div className={settingsRow}>
          <span className="text-sm text-neutral-800 dark:text-neutral-100">{t('ui:language')}</span>
          <SegmentedToggle options={LOCALES} value={locale} onChange={selectLocale} />
        </div>
        <div className={settingsRow}>
          <span className="text-sm text-neutral-800 dark:text-neutral-100">{t('ui:gameDataLanguage')}</span>
          <CheckboxSelect<string>
            single
            menuAlign="right"
            ariaLabel={t('ui:gameDataLanguage')}
            options={[
              { value: '', label: t('ui:automaticGameLanguage', { language: languageNames[defaultGameLocale(locale)] }) },
              ...GAME_LOCALES.map((value) => ({ value, label: languageNames[value] })),
            ]}
            selectedValues={new Set([readGameLocale(document.cookie) ?? ''])}
            onChange={([value]) => {
              if (value === undefined || (value && !isGameLocale(value))) return;
              document.cookie = `${GAME_LOCALE_COOKIE}=${value}; Path=/; Max-Age=${value ? 31536000 : 0}; SameSite=Lax`;
              // Cached pages and data were rendered in the previous game language.
              void fetch(CLEAR_HTTP_CACHE_PATH, { method: 'POST' })
                .catch(console.error)
                .finally(() => window.location.reload());
            }}
          />
        </div>
        <div className={settingsRow}>
          <Switch
            checked={greyOut}
            onChange={setGreyOut}
            label={t('resources:trackedItems.greyOutUnplannedStudents')}
            className="w-full justify-between text-sm text-neutral-800 dark:text-neutral-100"
          />
        </div>
        <div className={settingsRow}>
          <Switch checked={forceGmt9} onChange={setForceGmt9} label={t('ui:forceGmt9')} className="w-full justify-between text-sm text-neutral-800 dark:text-neutral-100" />
        </div>
      </SettingsSection>
      <SettingsSection title={t_nav('help')}>
        <div className="-mx-2">
          <button
            type="button"
            className={settingsAction + ' w-full'}
            onClick={() => {
              onClose();
              onOpenBugModal();
            }}
          >
            <HiOutlineFlag aria-hidden="true" className="text-lg" />
            {t_nav('reportBug')}
          </button>
          <ContactButton>
            <span className={settingsAction}>
              <HiOutlineMail aria-hidden="true" className="text-lg" />
              {t('ui:email')}
            </span>
          </ContactButton>
          <a href={issuesURL.replace('/issues', '')} target="_blank" rel="noreferrer" className={settingsAction}>
            <HiCode aria-hidden="true" className="text-lg" />
            {t_nav('viewCode')}
          </a>
        </div>
      </SettingsSection>
    </>
  );
}

interface SettingsDialogProps {
  tab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  onClose: () => void;
  onOpenBugModal: () => void;
  pressedShortcut: 'undo' | 'redo' | null;
  shortcutError: string;
  /** Account tab content; the root supplies it because shared components do not import features. */
  accountPanel: ReactNode;
}

/** Settings popup: a sidebar on wide screens and a tab strip on narrow ones, one tab per kind of setting. */
export function SettingsDialog({ tab, onTabChange, onClose, onOpenBugModal, pressedShortcut, shortcutError, accountPanel }: SettingsDialogProps) {
  const { t } = useTranslation(['ui', 'auth'], { useSuspense: false });
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => dialogRef.current?.focus(), []);
  useDialogKeys(true, onClose);

  const signedIn = useAuthStore((s) => !!s.user);
  const tabs: SettingsTab[] = signedIn ? ['general', 'history', 'account'] : ['general', 'history'];
  const activeTab = tabs.includes(tab) ? tab : 'general';
  const labels: Record<SettingsTab, string> = { general: t('ui:settingsGeneral'), history: t('ui:history.edit'), account: t('auth:settings.account.title') };
  const panels: Record<SettingsTab, ReactNode> = {
    general: <GeneralPanel onOpenBugModal={onOpenBugModal} onClose={onClose} />,
    history: <EditHistoryPanel pressedShortcut={pressedShortcut} externalError={shortcutError} onClose={onClose} />,
    account: accountPanel,
  };

  return createPortal(
    <div className="fixed inset-0 z-200 flex items-center justify-center bg-black/40 p-3 sm:p-6" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('ui:settings')}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        className="flex h-160 max-h-[calc(100dvh-1rem)] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white outline-none dark:border-neutral-700 dark:bg-neutral-900"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-neutral-200 py-1 pr-1.5 pl-3 dark:border-neutral-700">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">{t('ui:settings')}</h2>
          <IconButton onClick={onClose} label={t('ui:close')} size="md">
            <HiOutlineXMark className="text-xl" strokeWidth={1.5} />
          </IconButton>
        </div>
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <div role="tablist" aria-orientation="vertical" className="flex shrink-0 overflow-x-auto border-b border-neutral-200 md:w-44 md:flex-col md:border-r md:border-b-0 dark:border-neutral-700">
            {tabs.map((id) => {
              const Icon = TAB_ICONS[id];
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`settings-tab-${id}`}
                  aria-selected={activeTab === id}
                  aria-controls="settings-panel"
                  onClick={() => onTabChange(id)}
                  className={`flex shrink-0 items-center gap-2 whitespace-nowrap px-3 py-2 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ba-btn-blue ${
                    activeTab === id
                      ? 'bg-neutral-100 font-semibold text-neutral-900 dark:bg-neutral-800 dark:text-white'
                      : 'text-neutral-600 hover:bg-neutral-50 dark:text-neutral-300 dark:hover:bg-neutral-800/60'
                  }`}
                >
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  {labels[id]}
                </button>
              );
            })}
          </div>
          <div role="tabpanel" id="settings-panel" aria-labelledby={`settings-tab-${activeTab}`} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
            {panels[activeTab]}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
