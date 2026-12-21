import { useEffect, useRef, useState } from 'react';
import { SegmentedToggle } from '~/components/common/SegmentedToggle';
import { SERVER_LABELS, SERVERS } from '../logic/releaseDates';
import type { SpoilerMode, StorySettings } from '../logic/storySettings';
import { LANG_LABELS } from '../logic/storyIndex';
import { STORY_LANGS, type StoryLang } from '../logic/types';
import { storyCopy } from '../logic/uiText';

interface StorySettingsPanelProps {
  lang: StoryLang;
  onLang: (lang: StoryLang) => void;
  initial: StorySettings;
  onSave: (settings: StorySettings) => void;
  onCancel: () => void;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">{label}</p>
      {children}
    </div>
  );
}

// Asked in a modal before the stories are used, because summaries and images give away the plot. Escape, a click outside or Cancel
// closes it and keeps the current choice (the defaults hide spoilers).
export function StorySettingsPanel({ lang, onLang, initial, onSave, onCancel }: StorySettingsPanelProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [language, setLanguage] = useState(lang);
  const [server, setServer] = useState(initial.server);
  const [spoilers, setSpoilers] = useState(initial.spoilers);
  const [episodeTotals, setEpisodeTotals] = useState(initial.episodeTotals);
  // Worded in the story language picked here, so the choice reads in the language being chosen
  const t = storyCopy(language);
  const showOptions = [
    { value: 'hide', label: t.hide },
    { value: 'show', label: t.show },
  ] as const;
  const spoilerOptions: { value: SpoilerMode; label: string }[] = [
    { value: 'hide', label: t.hide },
    { value: 'hover', label: t.showOnHover },
    { value: 'show', label: t.show },
  ];
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="story-settings-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      // A click on the backdrop lands on the dialog element itself
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-lg border border-neutral-200 bg-white p-0 text-neutral-900 backdrop:bg-black/40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
    >
      <form
        className="flex flex-col gap-4 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          onLang(language);
          onSave({ server, spoilers, episodeTotals });
        }}
      >
        <h2 id="story-settings-title" className="text-base font-bold">
          {t.settingsTitle}
        </h2>
        <Row label={t.settingLanguage}>
          <SegmentedToggle options={STORY_LANGS.map((value) => ({ value, label: LANG_LABELS[value] }))} value={language} onChange={setLanguage} />
        </Row>
        <Row label={t.settingServer}>
          <SegmentedToggle options={SERVERS.map((value) => ({ value, label: SERVER_LABELS[value] }))} value={server} onChange={setServer} />
        </Row>
        <Row label={t.settingSpoilers}>
          <SegmentedToggle options={spoilerOptions} value={spoilers} onChange={setSpoilers} />
        </Row>
        <Row label={t.settingEpisodeTotals}>
          <SegmentedToggle options={showOptions} value={episodeTotals ? 'show' : 'hide'} onChange={(value) => setEpisodeTotals(value === 'show')} />
        </Row>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="px-3 py-1.5 text-xs font-medium text-neutral-600 transition hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white">
            {t.cancel}
          </button>
          <button type="submit" className="rounded bg-ba-btn-blue px-3 py-1.5 text-xs font-semibold text-neutral-900 transition hover:bg-ba-btn-blue-dark">
            {t.start}
          </button>
        </div>
      </form>
    </dialog>
  );
}
