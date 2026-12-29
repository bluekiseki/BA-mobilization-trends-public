import { dateEra, eraAnchors, type Era } from '../logic/eras';
import { ClearableInput } from '~/components/ui/ClearableInput';
import { mergeByDay } from '../logic/fes';
import { timelineExtras } from '../logic/timelineExtras';
import { STORY_SCHEDULES } from '../data/schedules';
import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { IconButton } from '~/components/ui/IconButton';
import { SheetIcon } from '~/components/common/SheetIcon';
import { HiOutlineBarsArrowDown, HiOutlineBarsArrowUp } from 'react-icons/hi2';
import { LuFilterX, LuSlidersHorizontal, LuX } from 'react-icons/lu';
import { useSearchParams } from 'react-router';
import { useSearchMatcher } from '~/hooks/useSearchMatcher';
import { readStoryFilters, STORY_CATEGORIES, storyQuery } from '../logic/navigation';
import type { SeriesReleases } from '../logic/releaseDates';
import { useStorySettings } from './useStorySettings';
import { noticeImages } from '../logic/noticeImages';
import { seriesSlug } from '../logic/slugs';
import { categoryLabel, characterLabel, eraLabel, episodeRange, episodeTotal, filterSeries, TIMELINE_CATEGORIES, type SeriesGroup } from '../logic/storyIndex';
import type { StoryIndex, StoryLang } from '../logic/types';
import { storyCopy } from '../logic/uiText';
import { FesRow } from './FesRow';
import { PvRow } from './PvRow';
import {
  CategoryPill,
  ReleaseLine,
  seriesPath,
  SeriesTitle,
  SpoilerText,
  StoryLink,
  storyPath,
  storyButtonClass,
  storyInputClass,
  storyChipClass,
  storyRowGridClass,
  storyRowIndentClass,
  StoryThumb,
} from './StorySections';
import { Select } from '~/components/ui/Select';

interface StoryListProps {
  index: StoryIndex;
  lang: StoryLang;
  langQuery: string;
  releases: SeriesReleases;
  character: string | null;
}

function PartHeading({ era, lang, dated }: { era: Era | null; lang: StoryLang; dated: boolean }) {
  return (
    <li
      id={`part-${era ?? 'undated'}`}
      data-part={era ?? 'undated'}
      className="scroll-mt-28 border-b border-neutral-200 px-1 pb-2 pt-8 text-base font-bold text-neutral-900 first:pt-4 dark:border-neutral-700 dark:text-neutral-100"
    >
      {eraLabel(era, lang, dated)}
    </li>
  );
}

// The part of the story the reader is in: the last heading that has scrolled past the sticky bar.
function useCurrentPart(parts: readonly { era: Era | null }[]): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  const key = parts.map((part) => part.era ?? 'undated').join(',');
  useEffect(() => {
    const update = () => {
      const headings = [...document.querySelectorAll<HTMLElement>('[data-part]')];
      const passed = headings.filter((heading) => heading.getBoundingClientRect().top <= 140);
      setCurrent((passed[passed.length - 1] ?? headings[0])?.dataset.part ?? null);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [key]);
  return current;
}

// Episodes of a row that matched the search: the first few right away, the rest behind a toggle.
// The matching episodes under a search result, each saying why it matched when it was not by its title: the characters whose names
// matched. When the series name itself matched, that is said once and only the episodes that also matched on their own are listed.
function MatchedEpisodes({ group, index, to, lang }: { group: SeriesGroup; index: StoryIndex; to: (id: string) => string; lang: StoryLang }) {
  const [open, setOpen] = useState(false);
  const t = storyCopy(lang);
  const stories = group.titleHit ? group.stories.filter((story) => story.hit && (story.hit.title || story.hit.characters.length > 0)) : group.stories;
  const shown = open ? stories : stories.slice(0, 3);
  return (
    <div className={`${storyRowIndentClass} -mt-1 flex flex-col gap-1 pb-3`}>
      {group.titleHit && <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{t.nameMatch}</p>}
      {stories.length > 0 && (
        <ul className="flex flex-col border-l-2 border-ba-btn-blue-dark/60 pl-3">
          {shown.map((story) => (
            <li key={story.id} className="flex flex-wrap items-baseline gap-x-2 py-1">
              <StoryLink to={to(story.id)} className="text-sm leading-relaxed text-neutral-700 hover:underline dark:text-neutral-300">
                {story.title}
              </StoryLink>
              {story.hit && !story.hit.title && story.hit.characters.length > 0 && (
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  {t.characters}: <span className="font-semibold text-neutral-700 dark:text-neutral-200">{story.hit.characters.map((key) => characterLabel(index, key, lang)).join(', ')}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {stories.length > 3 && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="self-start pl-3.5 text-xs font-medium text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
        >
          {open ? t.hideCharacters : t.showMore.replace('{n}', String(stories.length - 3))}
        </button>
      )}
    </div>
  );
}

export function StoryList({ index, lang, langQuery, releases, character }: StoryListProps) {
  const [params, setParams] = useSearchParams();
  const { settings } = useStorySettings();
  const spoilers = settings?.spoilers ?? 'hide';
  const episodeTotals = settings?.episodeTotals ?? false;
  const { query: urlQuery, categories, sort, descending, year } = readStoryFilters(params, settings?.server);
  // Typing is kept in local state and written to the URL after a pause, so each keystroke does not navigate or rebuild the list.
  const [draft, setDraft] = useState(urlQuery);
  const query = useDeferredValue(draft);
  const t = storyCopy(lang);
  // The same matcher as the other searches of the site (Korean initial consonants and partial syllables, Japanese kana from romaji)
  const match = useSearchMatcher(lang);
  const update = (changes: Record<string, string | null>) =>
    setParams((previous) => new URLSearchParams(storyQuery(previous.toString(), { ...changes, focus: null })), { replace: true, preventScrollReset: true });
  const pushed = useRef(urlQuery);
  const composing = useRef(false);
  // Only a URL change that did not come from this input (reset, back button) may overwrite the draft; overwriting during IME composition breaks it.
  useEffect(() => {
    if (urlQuery === pushed.current) return;
    pushed.current = urlQuery;
    setDraft(urlQuery);
  }, [urlQuery]);
  useEffect(() => {
    if (draft === pushed.current) return;
    const timer = setTimeout(() => {
      if (composing.current) return;
      pushed.current = draft;
      update({ q: draft, year: null });
    }, 400);
    return () => clearTimeout(timer);
  }, [draft]);
  const reset = () => update({ q: null, category: null, year: null, character: null });
  const matches = useMemo(
    () => filterSeries(index, { category: categories, query, lang, character, sort, descending, splitParts: true, releases, match }),
    [index, categories, query, lang, character, sort, descending, releases, match],
  );
  const filtering = query.trim() !== '' || character !== null;
  // On the timeline the Fes recruitments sit between the stories, which gives the dates a sense of time.
  const extras = useMemo(() => (categories.length === 0 && !filtering ? timelineExtras(STORY_SCHEDULES, sort) : []), [categories, filtering, sort]);
  const years = [...new Set([...matches.flatMap((group) => (group.date ? [group.date.slice(0, 4)] : [])), ...extras.map((extra) => extra.date.slice(0, 4))])].sort();
  const groups = year ? matches.filter((group) => group.date?.startsWith(year)) : matches;
  const anchors = useMemo(() => eraAnchors(index, releases, sort), [index, releases, sort]);
  const items = useMemo(() => {
    const shown = (year ? extras.filter((extra) => extra.date.startsWith(year)) : extras).map((extra) => ({ date: extra.date, value: extra }));
    if (descending) shown.reverse();
    return mergeByDay(
      groups.map((group) => ({ date: group.date, value: group })),
      shown,
      descending,
    ).map((item) => (item.kind === 'first' ? { era: item.value.era, group: item.value, extra: null } : { era: dateEra(item.value.date, anchors), group: null, extra: item.value }));
  }, [groups, extras, year, descending, anchors]);
  const parts = items.reduce<{ era: Era | null; count: number }[]>((list, item) => {
    const last = list[list.length - 1];
    if (!last || last.era !== item.era) list.push({ era: item.era, count: 0 });
    if (item.group) list[list.length - 1].count += 1;
    return list;
  }, []);
  const totalEpisodes = groups.reduce((sum, group) => sum + group.stories.length, 0);

  const currentPart = useCurrentPart(parts);
  // Series of each type in the whole index (the timeline is the main, event, group and mini stories together)
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { timeline: 0 };
    for (const series of Object.values(index.series)) {
      counts[series.c] = (counts[series.c] ?? 0) + 1;
      if (TIMELINE_CATEGORIES.includes(series.c)) counts.timeline += 1;
    }
    return counts;
  }, [index]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtered = filtering || year !== null || categories.length > 0;

  const filters = (
    <div className="flex flex-col gap-4">
      <FilterGroup label={t.category}>
        <div role="group" aria-label={t.category} className="flex flex-wrap gap-1 lg:flex-col lg:gap-0.5">
          <button
            type="button"
            aria-pressed={categories.length === 0}
            onClick={() => update({ category: null, year: null })}
            className={`${storyChipClass(categories.length === 0)} lg:w-full lg:justify-between`}
          >
            {t.timeline}
            <span className="font-medium opacity-50">{categoryCounts.timeline}</span>
          </button>
          {STORY_CATEGORIES.map((value) => {
            const active = categories.includes(value);
            const next = STORY_CATEGORIES.filter((item) => (item === value ? !active : categories.includes(item)));
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => update({ category: next.join(',') || null, year: null })}
                className={`${storyChipClass(active)} lg:w-full lg:justify-between`}
              >
                {categoryLabel(value, lang)}
                <span className="font-medium opacity-50">{categoryCounts[value] ?? 0}</span>
              </button>
            );
          })}
        </div>
      </FilterGroup>
      <FilterGroup label={t.year}>
        <Select value={year ?? ''} onChange={(event) => update({ year: event.target.value })} aria-label={t.year} size="md" className="w-full">
          <option value="">{t.allYears}</option>
          {year && !years.includes(year) && <option value={year}>{year}</option>}
          {years.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </Select>
      </FilterGroup>
      {character && (
        <FilterGroup label={t.characters}>
          <button
            type="button"
            onClick={() => update({ character: null })}
            className={`${storyButtonClass} w-fit`}
            aria-label={`${characterLabel(index, character, lang)} · ${t.clearCharacter}`}
            title={t.clearCharacter}
          >
            {index.cs[character] && <SheetIcon sheet="student" id={index.cs[character]} alt="" className="size-4 rounded-full" />}
            {characterLabel(index, character, lang)}
            <LuX size={14} />
          </button>
        </FilterGroup>
      )}
      {filtered && (
        <button type="button" onClick={reset} className={`${storyButtonClass} w-fit`}>
          <LuFilterX size={14} />
          {t.reset}
        </button>
      )}
    </div>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <aside className="flex flex-col gap-3 lg:sticky lg:top-20 lg:self-start">
        <div className="flex items-center gap-2">
          <ClearableInput
            wrapperClassName="relative min-w-0 flex-1"
            type="search"
            value={draft}
            onValueChange={setDraft}
            onCompositionStart={() => (composing.current = true)}
            onCompositionEnd={(event) => {
              composing.current = false;
              setDraft(event.currentTarget.value);
            }}
            aria-label={t.search}
            placeholder={t.search}
            className={`w-full ${storyInputClass} pr-8`}
          />
          <IconButton label={`${t.order}: ${descending ? t.newest : t.oldest}`} variant="outline" size="md" onClick={() => update({ order: descending ? null : 'desc' })}>
            {descending ? <HiOutlineBarsArrowDown aria-hidden size={16} /> : <HiOutlineBarsArrowUp aria-hidden size={16} />}
          </IconButton>
          <button type="button" onClick={() => setFiltersOpen(!filtersOpen)} aria-expanded={filtersOpen} className={`${storyButtonClass} lg:hidden`}>
            <LuSlidersHorizontal size={14} />
            {t.filters}
            {filtered && <span className="size-1.5 rounded-full bg-ba-btn-blue-dark" aria-hidden="true" />}
          </button>
        </div>
        <div className={filtersOpen ? 'block' : 'hidden lg:block'}>{filters}</div>
      </aside>

      <section className="min-w-0">
        <div className="sticky top-14 z-10 -mx-1 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-neutral-200 bg-neutral-50/95 px-1 py-2 backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-900/95">
          {parts.length > 1 && (
            <nav aria-label={t.parts} className="flex flex-wrap gap-0.5">
              {parts.map(({ era, count }) => {
                const key = era ?? 'undated';
                return (
                  <button
                    key={key}
                    type="button"
                    aria-current={currentPart === key ? 'location' : undefined}
                    onClick={() => document.getElementById(`part-${key}`)?.scrollIntoView({ block: 'start' })}
                    className={storyChipClass(currentPart === key)}
                  >
                    {eraLabel(era, lang)} <span className="font-medium opacity-60">{count}</span>
                  </button>
                );
              })}
            </nav>
          )}
          <p role="status" className="ml-auto text-xs text-neutral-500 dark:text-neutral-400">
            {groups.length} {t.results} · {filtering ? `${t.matches} ` : ''}
            {totalEpisodes} {t.episodes}
          </p>
        </div>
        {groups.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-24 text-center">
            <p className="text-sm text-neutral-400 dark:text-neutral-500">{t.noResults}</p>
            <button type="button" onClick={reset} className={storyButtonClass}>
              {t.reset}
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-neutral-100 border-b border-neutral-100 dark:divide-neutral-800 dark:border-neutral-800">
            {items.map(({ group, extra }, at) => {
              if (!group) {
                if (!extra) return null;
                return (
                  <Fragment key={extra.kind === 'fes' ? `fes-${extra.date}` : `pv-${extra.pv.id}`}>
                    {at === 0 || items[at - 1].era !== items[at].era ? <PartHeading era={items[at].era} lang={lang} dated /> : null}
                    {extra.kind === 'fes' ? <FesRow event={extra.fes} lang={lang} /> : <PvRow pv={extra.pv} lang={lang} server={sort} mode={spoilers} />}
                  </Fragment>
                );
              }
              const slug = seriesSlug(group.id, index.series[group.id]);
              const selected = params.get('focus') === slug;
              const destinationQuery = storyQuery(langQuery, { focus: slug });
              // A row of one release step shows that step's image; a whole series (also one released in steps, while searching) its first.
              const thumbnail = group.part ? noticeImages(index.series[group.id].r, group.part.releases.jp?.[0]?.date)[0] : index.series[group.id].i?.[0];
              const newPart = at === 0 || items[at - 1].era !== group.era;
              return (
                <Fragment key={group.key}>
                  {newPart && <PartHeading era={group.era} lang={lang} dated={group.date !== null} />}
                  <li id={group.part ? undefined : `series-${slug}`} className={`scroll-mt-28 ${selected ? 'bg-ba-btn-blue/10' : ''}`}>
                    <StoryLink to={seriesPath(index, group.id, destinationQuery)} className={`group ${storyRowGridClass} px-1 py-4`}>
                      <StoryThumb url={thumbnail} mode={spoilers} label={categoryLabel(group.category, lang)} />
                      <span className="flex min-w-0 flex-col gap-1">
                        <SeriesTitle label={group.label} main={group.category === 'Main'} suffix={group.part?.label} pill={<CategoryPill category={group.category} lang={lang} />} />
                        <span className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                          {group.category !== 'Content' && <ReleaseLine releases={group.part?.releases ?? releases[group.id]} lang={lang} />}
                          {episodeTotals && (
                            <span className="text-xs tabular-nums text-neutral-600 dark:text-neutral-300">
                              {group.part ? episodeRange(group.part.episodes[0], group.part.episodes[1], lang) : episodeRange(1, episodeTotal(index, index.series[group.id], lang), lang)}
                            </span>
                          )}
                        </span>
                        <SpoilerText
                          text={group.summary}
                          seed={group.key}
                          mode={spoilers}
                          lang={lang}
                          compactHidden
                          className={`${spoilers === 'hide' ? 'line-clamp-1' : 'line-clamp-2'} text-sm leading-relaxed text-neutral-500 dark:text-neutral-400`}
                        />
                      </span>
                    </StoryLink>
                    {filtering && <MatchedEpisodes group={group} index={index} to={(id) => storyPath(index, id, destinationQuery)} lang={lang} />}
                  </li>
                </Fragment>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-bold text-neutral-500 dark:text-neutral-400">{label}</p>
      {children}
    </div>
  );
}
