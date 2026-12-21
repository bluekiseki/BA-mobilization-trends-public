import { useParams } from 'react-router';
import { noticeImages } from '../logic/noticeImages';
import { ownRelease, SERVERS } from '../logic/releaseDates';
import { seriesIdBySlug } from '../logic/slugs';
import { episodeRange, episodeSlot, episodeTotal, neighbours, pickText, seriesLabel, storyTitle } from '../logic/storyIndex';
import { BgmList, CategoryPill, NoticeImages, Section, SpoilerText, StoryLink, CharacterChips, ReleaseDates, seriesPath, storyBackLinkClass, storyPath } from './StorySections';
import { StoryShell } from './StoryShell';
import { useStoryIndex, useStoryLang } from './useStoryIndex';
import { storyListPath } from '../logic/navigation';
import { useStorySettings } from './useStorySettings';
import { storyCopy } from '../logic/uiText';
import { RelationGraphSection } from './RelationGraph';

export function EpisodePage() {
  const { series: slug = '', story: storyId = '' } = useParams();
  const { index, releases, error } = useStoryIndex();
  const { lang, setLang, query } = useStoryLang();
  const t = storyCopy(lang);
  const { settings } = useStorySettings();
  const spoilers = settings?.spoilers ?? 'hide';
  const episodeTotals = settings?.episodeTotals ?? false;
  const seriesId = index ? seriesIdBySlug(index, decodeURIComponent(slug)) : null;
  const story = index?.stories[storyId];
  const series = index && seriesId ? index.series[seriesId] : undefined;
  const position = series ? series.stories.indexOf(storyId) : -1;
  const slot = index && series ? episodeSlot(index, series, storyId, lang) : null;
  const found = index && seriesId && series && story && story.s === seriesId;

  return (
    <StoryShell lang={lang} onLang={setLang} langQuery={query} error={error} loading={!index} detail>
      {found ? (
        <div className="flex flex-col gap-6">
          <header className="flex flex-col gap-3 lg:pr-10">
            <nav aria-label={t.back} className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-neutral-400 dark:text-neutral-500">
              <StoryLink to={storyListPath(query)} className={storyBackLinkClass}>
                {t.back}
              </StoryLink>
              <span aria-hidden="true">/</span>
              <StoryLink to={seriesPath(index, seriesId, query)} className={`${storyBackLinkClass} min-w-0`}>
                {seriesLabel(seriesId, series, lang)}
              </StoryLink>
            </nav>
            <span className="flex items-center gap-2">
              <CategoryPill category={series.c} lang={lang} />
              <span className="text-xs font-semibold tabular-nums text-neutral-600 dark:text-neutral-300">
                {slot !== null && episodeRange(slot, slot, lang)}
                {slot !== null && episodeTotals && <span className="font-normal text-neutral-500 dark:text-neutral-400"> / {episodeTotal(index, series, lang)}</span>}
              </span>
            </span>
            <h1 className="text-xl font-bold leading-tight sm:text-2xl">{storyTitle(storyId, story, lang)}</h1>
          </header>

          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="flex min-w-0 flex-col gap-6">
              {!story.p && pickText(story.m, lang) && (
                <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  <SpoilerText text={pickText(story.m, lang)} seed={storyId} mode={spoilers} lang={lang} className="whitespace-pre-line" />
                </p>
              )}

              {story.p && (
                <ol className="flex flex-col divide-y divide-neutral-100 border-y border-neutral-100 dark:divide-neutral-800 dark:border-neutral-800">
                  {story.p.map((part, i) => (
                    <li key={i} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-2 py-3">
                      <span className="text-xs font-semibold tabular-nums text-neutral-400 dark:text-neutral-500">{i + 1}</span>
                      <span className="flex min-w-0 flex-col gap-1">
                        <span className="text-sm font-semibold">{pickText(part.t, lang)}</span>
                        {part.m && (
                          <span className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
                            <SpoilerText text={pickText(part.m, lang)} seed={`${storyId}-${i}`} mode={spoilers} lang={lang} className="whitespace-pre-line" />
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ol>
              )}

              <CharacterChips keys={story.c ?? []} index={index} lang={lang} langQuery={query} />
              <nav aria-label={t.backSeries} className="flex flex-col gap-2">
                <div className="grid gap-2 sm:grid-cols-2">
                  {(['prev', 'next'] as const).map((direction) => {
                    const target = neighbours(index, storyId)[direction];
                    const label = direction === 'prev' ? t.previousEpisode : t.nextEpisode;
                    const targetSlot = target ? episodeSlot(index, series, target, lang) : null;
                    return target ? (
                      <StoryLink
                        key={direction}
                        to={storyPath(index, target, query)}
                        className={`flex min-w-0 flex-col gap-0.5 group rounded border border-neutral-200 px-3 py-2.5 transition-colors hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-500 ${direction === 'next' ? 'items-end text-right sm:col-start-2' : ''}`}
                      >
                        <span className="text-xs text-neutral-500 dark:text-neutral-400">
                          {direction === 'prev' ? '← ' : ''}
                          {label}
                          {targetSlot !== null && ` · ${episodeRange(targetSlot, targetSlot, lang)}`}
                          {direction === 'next' ? ' →' : ''}
                        </span>
                        <span className="max-w-full truncate text-sm font-semibold group-hover:underline" title={storyTitle(target, index.stories[target], lang)}>
                          {storyTitle(target, index.stories[target], lang)}
                        </span>
                      </StoryLink>
                    ) : null;
                  })}
                </div>
                <StoryLink to={seriesPath(index, seriesId, query)} className={`${storyBackLinkClass} py-1`}>
                  {t.backSeries}
                </StoryLink>
              </nav>
              {!neighbours(index, storyId).next && <RelationGraphSection index={index} seriesId={seriesId} lang={lang} langQuery={query} />}
              <BgmList keys={story.b ?? []} index={index} />
            </div>

            <aside className="flex flex-col gap-6 lg:sticky lg:top-20 lg:self-start">
              <NoticeImages urls={noticeImages(series.r, ownRelease(releases[seriesId]?.jp ?? [], position)?.date ?? releases[seriesId]?.jp?.[0]?.date)} mode={spoilers} />
              <Section title={t.release}>
                <ReleaseDates lang={lang} releases={releases[seriesId]} own={Object.fromEntries(SERVERS.map((server) => [server, ownRelease(releases[seriesId]?.[server] ?? [], position)]))} />
              </Section>
            </aside>
          </div>
        </div>
      ) : (
        <p className="py-16 text-center text-sm text-neutral-500">{t.notFound}</p>
      )}
    </StoryShell>
  );
}
