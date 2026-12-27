import { useMemo } from 'react';
import { useScheduleDay } from '~/hooks/useDisplayTime';
import { useParams } from 'react-router';
import { noticeImages, storyImages } from '../logic/noticeImages';
import { ownStep, SERVER_LABELS, SERVERS } from '../logic/releaseDates';
import { seriesIdBySlug } from '../logic/slugs';
import { ERA_CATEGORIES, eraAnchors, seriesEra } from '../logic/eras';
import { eraLabel, episodeRange, episodeSlot, episodeTotal, pickText, seriesLabel, storyTitle, summaryParts } from '../logic/storyIndex';
import { BgmList, CategoryPill, NoticeImages, StoryLink, CharacterChips, ReleaseDates, Section, SeriesTitle, SpoilerText, storyBackLinkClass, storyPath, StoryThumb } from './StorySections';
import { storyListPath } from '../logic/navigation';
import { useStorySettings } from './useStorySettings';
import { storyCopy } from '../logic/uiText';
import { RelationGraphSection } from './RelationGraph';
import { StoryShell } from './StoryShell';
import { useStoryIndex, useStoryLang } from './useStoryIndex';

// Most frequent first.
function countKeys(lists: (string[] | undefined)[]): string[] {
  const counts = new Map<string, number>();
  for (const list of lists) for (const key of list ?? []) counts.set(key, (counts.get(key) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([key]) => key);
}

export function SeriesPage() {
  const day = useScheduleDay();
  const { series: slug = '' } = useParams();
  const { index, releases, error } = useStoryIndex();
  const { lang, setLang, query } = useStoryLang();
  const t = storyCopy(lang);
  const { settings } = useStorySettings();
  const spoilers = settings?.spoilers ?? 'hide';
  const episodeTotals = settings?.episodeTotals ?? false;
  const seriesId = index ? seriesIdBySlug(index, decodeURIComponent(slug)) : null;
  const series = index && seriesId ? index.series[seriesId] : undefined;

  const characters = useMemo(() => (index && series ? countKeys(series.stories.map((id) => index.stories[id]?.c)) : []), [index, series]);
  const bgm = useMemo(() => (index && series ? countKeys(series.stories.map((id) => index.stories[id]?.b)) : []), [index, series]);

  return (
    <StoryShell lang={lang} onLang={setLang} langQuery={query} error={error} loading={!index} detail>
      {index && seriesId && series ? (
        <div className="flex flex-col gap-6">
          <header className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8 lg:pr-10">
            <div className="flex min-w-0 flex-col gap-3">
              <StoryLink to={storyListPath(query)} className={storyBackLinkClass}>
                {t.back}
              </StoryLink>
              <span className="flex flex-wrap items-center gap-2">
                <CategoryPill category={series.c} lang={lang} />
                {ERA_CATEGORIES.includes(series.c) && (
                  <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">{eraLabel(seriesEra(releases, seriesId, eraAnchors(index, releases)), lang)}</span>
                )}
                {episodeTotals && <span className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400">{episodeRange(1, episodeTotal(index, series, lang), lang)}</span>}
              </span>
              <h1>
                <SeriesTitle label={seriesLabel(seriesId, series, lang)} main={series.c === 'Main'} large />
              </h1>
              {pickText(series.m, lang) && (
                <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
                  <SpoilerText text={pickText(series.m, lang)} seed={seriesId} mode={spoilers} lang={lang} className="whitespace-pre-line" />
                </p>
              )}
            </div>
            <NoticeImages urls={storyImages(series.i, releases[seriesId]?.jp)?.slice(0, 1)} mode={spoilers} />
          </header>

          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="flex min-w-0 flex-col gap-6">
              <Section title={t.backSeries}>
                <ol className="flex flex-col divide-y divide-neutral-100 border-y border-neutral-100 dark:divide-neutral-800 dark:border-neutral-800">
                  {series.stories.map((id, position) => {
                    const story = index.stories[id];
                    const steps = SERVERS.map((server) => releases[seriesId]?.[server] ?? []);
                    const slot = episodeSlot(index, series, id, lang);
                    const step = ownStep(steps[0], position);
                    const starts = step !== null && step !== ownStep(steps[0], position - 1);
                    const first = step === null ? undefined : steps[0][step];
                    return (
                      <li key={id} className="flex flex-col">
                        {starts && step !== null && first && (
                          <div className="flex items-center gap-3 bg-neutral-100/70 px-3 py-2 dark:bg-neutral-800/50">
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <p className="text-xs font-bold">
                                {first.label}
                                {episodeTotals && first.episodes && <span className="font-normal"> · {episodeRange(first.episodes[0], first.episodes[1], lang)}</span>}
                              </p>
                              <p className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                                {SERVERS.flatMap((server, i) =>
                                  steps[i][step] ? [`${SERVER_LABELS[server]} ${day(steps[i][step].date)}${steps[i][step].estimated ? ` (${t.estimated})` : ''}`] : [],
                                ).join(' · ')}
                              </p>
                            </div>
                            {noticeImages(series.r, first.date)[0] && <StoryThumb url={noticeImages(series.r, first.date)[0]} mode={spoilers} className="w-24 shrink-0" />}
                          </div>
                        )}
                        <StoryLink to={storyPath(index, id, query)} className="group grid grid-cols-[3rem_minmax(0,1fr)] gap-2 px-3 py-3">
                          <span className="pt-0.5 text-xs font-semibold tabular-nums text-neutral-400 dark:text-neutral-500">{slot !== null ? episodeRange(slot, slot, lang) : ''}</span>
                          <span className="flex min-w-0 flex-col gap-1">
                            <span className="text-sm font-bold group-hover:underline">{storyTitle(id, story, lang)}</span>
                            {summaryParts(story, lang).length > 0 && (
                              <SpoilerText
                                text={summaryParts(story, lang)[0]}
                                seed={id}
                                mode={spoilers}
                                lang={lang}
                                className="flex flex-col gap-0.5 text-sm leading-relaxed text-neutral-500 dark:text-neutral-400"
                                maskClassName="line-clamp-2"
                                compactHidden
                              >
                                {summaryParts(story, lang).length === 1 ? (
                                  <span className="line-clamp-2">{summaryParts(story, lang)[0]}</span>
                                ) : (
                                  <>
                                    {summaryParts(story, lang)
                                      .slice(0, 2)
                                      .map((text, at) => (
                                        <span key={at} className="line-clamp-1">
                                          {text}
                                        </span>
                                      ))}
                                    {summaryParts(story, lang).length > 2 && <span aria-hidden="true">…</span>}
                                  </>
                                )}
                              </SpoilerText>
                            )}
                          </span>
                        </StoryLink>
                      </li>
                    );
                  })}
                </ol>
              </Section>
              <RelationGraphSection index={index} seriesId={seriesId} lang={lang} langQuery={query} />
            </div>

            <aside className="flex flex-col gap-6 lg:sticky lg:top-20 lg:self-start">
              <Section title={t.release}>
                <ReleaseDates releases={releases[seriesId]} lang={lang} compact />
              </Section>
              <CharacterChips keys={characters} index={index} lang={lang} langQuery={query} />
              <BgmList keys={bgm} index={index} />
            </aside>
          </div>
        </div>
      ) : (
        <p className="py-16 text-center text-sm text-neutral-500">{t.notFound}</p>
      )}
    </StoryShell>
  );
}
