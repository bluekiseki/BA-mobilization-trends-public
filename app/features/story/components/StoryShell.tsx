import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { LuSettings } from 'react-icons/lu';
import { useLocation, useParams } from 'react-router';
import { PageHeader } from '~/components/common/PageHeader';
import { StoryLink } from './StorySections';
import type { StoryLang } from '../logic/types';
import { useStorySettings } from './useStorySettings';
import { storyCopy } from '../logic/uiText';
import { StorySettingsPanel } from './StorySettingsPanel';
import { storyListPath, storyQuery } from '../logic/navigation';

interface StoryShellProps {
  lang: StoryLang;
  onLang: (lang: StoryLang) => void;
  langQuery: string;
  error: string | null;
  loading: boolean;
  detail?: boolean; // a series or episode page: its own title is the heading, so the section header is left out
  children: ReactNode;
}

// The settings open by themselves until they have been saved once, on whichever story page is reached first, so the spoiler choice
// is made before anything is read. Closing the prompt without saving keeps it shut for the rest of the visit.
let dismissedThisVisit = false;
const noSubscription = () => () => {};

export function StoryShell({ lang, onLang, langQuery, error, loading, detail = false, children }: StoryShellProps) {
  const t = storyCopy(lang);
  const { settings, save } = useStorySettings();
  const [editing, setEditing] = useState(false);
  const [dismissed, setDismissed] = useState(dismissedThisVisit);
  // Saved settings are only known in the browser, so the prompt waits for hydration instead of flashing for returning readers
  const hydrated = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const prompting = hydrated && settings === null && !dismissed;
  const close = () => {
    dismissedThisVisit = true;
    setDismissed(true);
    setEditing(false);
  };
  const flow = useLocation().pathname.endsWith('/story/map');
  const { series } = useParams();
  const params = new URLSearchParams(langQuery);
  const flowQuery = storyQuery(langQuery, { selected: series ?? params.get('selected') ?? params.get('focus') });
  const settingsButton = (
    <button
      type="button"
      onClick={() => setEditing(true)}
      aria-label={t.settings}
      title={t.settings}
      className="inline-flex size-8 items-center justify-center rounded text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
    >
      <LuSettings size={16} />
    </button>
  );
  return (
    <div className="relative px-4 py-6">
      {detail && <div className="absolute right-4 top-6">{settingsButton}</div>}
      {!detail && <PageHeader title={t.title} description={t.description} className="mb-4" />}
      {!detail && (
        <nav aria-label={t.title} className="mb-4 flex items-center border-b border-neutral-200 dark:border-neutral-800">
          {[
            { active: flow, to: `/utils/story/map${flowQuery}`, label: t.flow },
            { active: !flow, to: storyListPath(langQuery), label: t.list },
          ].map((tab) => (
            <StoryLink
              key={tab.label}
              to={tab.to}
              aria-current={tab.active ? 'page' : undefined}
              className={`-mb-px border-b-2 px-3 py-1.5 text-xs font-bold transition-all ${
                tab.active
                  ? 'border-neutral-900 text-neutral-900 dark:border-neutral-100 dark:text-neutral-100'
                  : 'border-transparent text-neutral-400 hover:text-neutral-600 dark:text-neutral-500 dark:hover:text-neutral-300'
              }`}
            >
              {tab.label}
            </StoryLink>
          ))}
          <span className="ml-auto pb-0.5">{settingsButton}</span>
        </nav>
      )}
      {(editing || prompting) && (
        <StorySettingsPanel
          lang={lang}
          onLang={onLang}
          initial={settings ?? { server: lang === 'ko' ? 'gl' : 'jp', spoilers: 'hide', episodeTotals: false }}
          onSave={(next) => {
            save(next);
            close();
          }}
          onCancel={close}
        />
      )}
      {error ? (
        <p role="alert" className="py-16 text-center text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : loading ? (
        <p role="status" className="py-16 text-center text-sm text-neutral-500">
          {t.loading}
        </p>
      ) : (
        children
      )}
    </div>
  );
}
