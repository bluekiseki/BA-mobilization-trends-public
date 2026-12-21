import { useEffect, useState, type ComponentProps, type MouseEvent, type ReactNode } from 'react';
import { useScheduleDay } from '~/utils/displayTime';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { localeLink } from '~/utils/localeLink';
import { SheetIcon } from '~/components/common/SheetIcon';
import { collapseSameDate, SERVER_LABELS, SERVERS, type Release, type SeriesReleases } from '../logic/releaseDates';
import { archiveImageUrl } from '~/utils/archiveImage';
import { seriesSlug } from '../logic/slugs';
import { categoryLabel, characterLabel, searchableCharacters } from '../logic/storyIndex';
import type { StoryIndex, StoryLang } from '../logic/types';
import { splitSeriesTitle, storyQuery } from '../logic/navigation';
import { hashPattern, PATTERN_COLUMNS, PATTERN_ROWS, redactedText } from '../logic/spoilerMask';
import type { SpoilerMode } from '../logic/storySettings';
import { storyCopy } from '../logic/uiText';

export const storyControlClass =
  'min-h-11 min-w-0 rounded border border-neutral-300 bg-white px-3 text-sm text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ba-btn-blue-dark dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100';
// Compact controls of the list and detail pages, worded like the other list pages of the site (notices archive).
export const storyInputClass =
  'h-8 min-w-0 rounded border border-neutral-300 bg-white px-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-500';
export const storyChipClass = (active: boolean) =>
  `inline-flex h-7 items-center gap-1 rounded px-2.5 text-xs font-bold transition-colors ${active ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900' : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-200'}`;
const buttonBase =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded border border-neutral-300 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800';
export const storyButtonClass = `${buttonBase} px-2.5`;
export const storyBackLinkClass = 'inline-flex w-fit items-center text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100';
// List rows: a 16:9 thumbnail column, then the text. `storyRowIndentClass` lines content up with the text column.
export const storyRowGridClass = 'grid grid-cols-[7rem_minmax(0,1fr)] gap-3 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4';
export const storyRowIndentClass = 'pl-[calc(7rem+0.75rem)] sm:pl-[calc(9rem+1rem)]';

// Link inside the site that keeps the language prefix of the current page.
export function StoryLink({ to, className = '', ...props }: Omit<ComponentProps<typeof Link>, 'to'> & { to: string }) {
  const { i18n } = useTranslation();
  return <Link {...props} className={`focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ba-btn-blue-dark ${className}`} to={localeLink(i18n.language, to)} />;
}

// Pill in front of a series name (semantic colors only).
export const CATEGORY_TINTS: Record<string, string> = {
  Main: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  Event: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  Group: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  Fes: 'bg-ba-btn-blue text-neutral-900', // the in-game blue, like the Fes badge of the calendar
  PV: 'bg-neutral-800 text-white dark:bg-neutral-200 dark:text-neutral-900', // inverted, so it stands apart from the colored story types
};
const DEFAULT_TINT = 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300';

export function CategoryPill({ category, lang = 'en' }: { category: string; lang?: StoryLang }) {
  return <span className={`inline-flex shrink-0 self-start rounded px-2 py-1 text-xs font-medium leading-none ${CATEGORY_TINTS[category] ?? DEFAULT_TINT}`}>{categoryLabel(category, lang)}</span>;
}

// Official announcement images. All are shown at one 16:9 size: a small one in lists, a larger one on detail pages.
const IMAGE_SIZES = { thumb: 'w-32 sm:w-44', detail: 'w-full max-w-sm' };

// Shows the archived copy of an image and falls back to the original address when the archive does not have it.
function ArchivedImage({ url, className }: { url: string; className: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    setFailed(false);
    archiveImageUrl(url).then(
      (archived) => current && setSrc(archived),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [url]);
  if (!src && !failed) return <div className={className} />;
  return <img src={failed || !src ? url : src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={className} />;
}

const PATTERN_FILLS = ['', 'fill-neutral-200 dark:fill-neutral-700', 'fill-neutral-300 dark:fill-neutral-600', 'fill-ba-btn-blue/60 dark:fill-ba-btn-blue-dark/50'];

// Stands in for a spoiler image: a pattern made from the hash of the seed, so each story keeps its own look without showing anything.
export function HashThumb({ seed, className = '' }: { seed: string; className?: string }) {
  const cell = { width: 160 / PATTERN_COLUMNS, height: 90 / PATTERN_ROWS };
  return (
    <svg viewBox="0 0 160 90" aria-hidden="true" className={`aspect-video bg-neutral-100 dark:bg-neutral-800 ${className}`}>
      {hashPattern(seed).flatMap((row, y) =>
        row.map((shade, x) => (shade === 0 ? null : <rect key={`${x}-${y}`} x={x * cell.width} y={y * cell.height} width={cell.width} height={cell.height} className={PATTERN_FILLS[shade]} />)),
      )}
    </svg>
  );
}

// Hover mode on a device without hover (phones, tablets): a tap stands in for resting the pointer. The first tap reveals the spoiler and
// does not follow a link around it; after that, taps act as usual. Devices with hover keep the hover behavior only.
function useTapReveal() {
  const [revealed, setRevealed] = useState(false);
  const onClick = (event: MouseEvent) => {
    if (revealed || window.matchMedia('(hover: hover)').matches) return;
    event.preventDefault();
    event.stopPropagation();
    setRevealed(true);
  };
  return { revealed, onClick };
}

function HoverSpoilerImage({ seed, className, children }: { seed: string; className: string; children: ReactNode }) {
  const { revealed, onClick } = useTapReveal();
  return (
    <span onClick={onClick} className={`group/spoiler relative block ${className}`}>
      <HashThumb seed={seed} className="block w-full" />
      <span className={`absolute inset-0 transition-opacity ${revealed ? 'opacity-100' : 'opacity-0 group-hover/spoiler:opacity-100'}`}>{children}</span>
    </span>
  );
}

// An image behind the spoiler setting: the pattern of the seed when hidden; in hover mode the image fades in over the pattern while
// the pointer rests on it, or once it is tapped (same box, so nothing moves).
export function SpoilerImage({ mode, seed, className = '', children }: { mode: SpoilerMode; seed: string; className?: string; children: ReactNode }) {
  if (mode === 'show') return <span className={`block ${className}`}>{children}</span>;
  if (mode === 'hover')
    return (
      <HoverSpoilerImage seed={seed} className={className}>
        {children}
      </HoverSpoilerImage>
    );
  return (
    <span className={`relative block ${className}`}>
      <HashThumb seed={seed} className="block w-full" />
    </span>
  );
}

// The 16:9 thumbnail at the start of a list row. A row without an image keeps an empty box of the same size, so the titles line up.
// Without an image the box shows `label` (the story type) faintly, so the column reads as a quiet tile rather than a missing picture.
export function StoryThumb({ url, mode, label, className = '' }: { url: string | undefined; mode: SpoilerMode; label?: string; className?: string }) {
  if (!url)
    return (
      <span
        aria-hidden="true"
        className={`flex aspect-video items-center justify-center rounded-sm bg-neutral-100/70 text-xs font-bold tracking-wide text-neutral-300 dark:bg-neutral-800/50 dark:text-neutral-600 ${className}`}
      >
        {label}
      </span>
    );
  return (
    <SpoilerImage mode={mode} seed={url} className={`overflow-hidden rounded-sm ${className}`}>
      <ArchivedImage url={url} className="block aspect-video w-full bg-neutral-100 object-cover dark:bg-neutral-800" />
    </SpoilerImage>
  );
}

export function NoticeImages({ urls, size = 'detail', mode = 'show' }: { urls: string[] | undefined; size?: keyof typeof IMAGE_SIZES; mode?: SpoilerMode }) {
  if (!urls?.length) return null;
  return (
    <div className="flex flex-wrap justify-end gap-3">
      {urls.map((url) => (
        <SpoilerImage key={url} mode={mode} seed={url} className={IMAGE_SIZES[size]}>
          <ArchivedImage url={url} className="block aspect-video w-full bg-neutral-100 object-cover dark:bg-neutral-800" />
        </SpoilerImage>
      ))}
    </div>
  );
}

function HoverSpoilerText({ masked, shown, className }: { masked: ReactNode; shown: ReactNode; className: string }) {
  const { revealed, onClick } = useTapReveal();
  if (revealed) return <span className={className}>{shown}</span>;
  return (
    <span onClick={onClick} className={`group/spoiler ${className}`}>
      <span className="contents group-hover/spoiler:hidden">{masked}</span>
      <span className="hidden group-hover/spoiler:contents">{shown}</span>
    </span>
  );
}

// A summary behind the spoiler setting. Hidden, it is a fake masked sentence whose length has nothing to do with the summary; in hover
// mode the summary replaces it while the pointer rests on it, or once it is tapped. `children` is shown instead of `text` when the summary needs its own layout.
export function SpoilerText({
  text,
  seed,
  mode,
  lang,
  className = '',
  maskClassName = '',
  compactHidden = false,
  children,
}: {
  text: string;
  seed: string;
  mode: SpoilerMode;
  lang: StoryLang;
  className?: string;
  maskClassName?: string; // for the masked sentence when `className` lays out `children` (a flex column cannot clamp lines)
  compactHidden?: boolean; // leave the masked sentence out on phones, where it only clutters a list
  children?: ReactNode;
}) {
  if (!text) return null;
  if (compactHidden && mode !== 'show')
    return (
      <span className="hidden sm:block">
        <SpoilerText text={text} seed={seed} mode={mode} lang={lang} className={className} maskClassName={maskClassName}>
          {children}
        </SpoilerText>
      </span>
    );
  const shown = children ?? text;
  if (mode === 'show') return <span className={className}>{shown}</span>;
  const label = storyCopy(lang).hiddenSummary;
  const masked = (
    <>
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" className={`select-none break-all tracking-tight text-neutral-300 dark:text-neutral-600 ${maskClassName}`}>
        {redactedText(seed)}
      </span>
    </>
  );
  if (mode === 'hide')
    return (
      <span className={className} title={label}>
        {masked}
      </span>
    );
  return <HoverSpoilerText masked={masked} shown={shown} className={className} />;
}

// First release on each server, one line, for list rows.
export function ReleaseLine({ releases, lang }: { releases: SeriesReleases[string] | undefined; lang: StoryLang }) {
  const day = useScheduleDay();
  const t = storyCopy(lang);
  const shown = SERVERS.flatMap((server) => {
    const first = releases?.[server]?.[0];
    return first ? [{ server, text: `${day(first.date)}${first.estimated ? ` (${t.estimated})` : ''}` }] : [];
  });
  if (shown.length === 0) return <span className="text-xs text-neutral-500 dark:text-neutral-400">{t.noDate}</span>;
  return (
    <span className="flex flex-wrap gap-x-4 text-xs tabular-nums text-neutral-600 dark:text-neutral-300">
      {shown.map(({ server, text }) => (
        <span key={server}>
          <span className="text-neutral-500 dark:text-neutral-400">{SERVER_LABELS[server]}</span> {text}
        </span>
      ))}
    </span>
  );
}

// `suffix` (the part of a series released in steps) stays on the line of the title it belongs to.
// `pill` (the category) leads the first line: the volume line when there is one, otherwise the title, so the title starts at the left edge.
export function SeriesTitle({ label, main, large = false, suffix, pill }: { label: string; main: boolean; large?: boolean; suffix?: string | null; pill?: ReactNode }) {
  const { context, title } = splitSeriesTitle(label, main);
  return (
    <span className="flex min-w-0 flex-col gap-1 break-words">
      {context && (
        <span className="flex items-center gap-2 text-xs font-normal leading-relaxed text-neutral-600 dark:text-neutral-400">
          {pill}
          {context}
        </span>
      )}
      <span className={large ? 'text-xl font-bold leading-tight sm:text-2xl' : 'text-[15px] font-bold leading-snug group-hover:underline'}>
        {!context && pill && <span className="mr-2 inline-block align-[1px]">{pill}</span>}
        {title}
        {suffix && <span className="ml-2 text-xs font-semibold text-neutral-600 dark:text-neutral-300">{suffix}</span>}
      </span>
    </span>
  );
}

export function seriesPath(index: StoryIndex, seriesId: string, langQuery: string): string {
  const slug = seriesSlug(seriesId, index.series[seriesId]);
  const query = storyQuery(langQuery, { focus: new URLSearchParams(langQuery).get('focus') ?? slug });
  return `/utils/story/${encodeURIComponent(slug)}${query}`;
}

export function storyPath(index: StoryIndex, storyId: string, langQuery: string): string {
  const seriesId = index.stories[storyId]?.s ?? '';
  const slug = seriesSlug(seriesId, index.series[seriesId]);
  const query = storyQuery(langQuery, { focus: new URLSearchParams(langQuery).get('focus') ?? slug });
  return `/utils/story/${encodeURIComponent(slug)}/${storyId}${query}`;
}

export function characterPath(key: string, langQuery: string): string {
  return `/utils/story${storyQuery(langQuery, { character: key, category: null, q: null, year: null, focus: null })}`;
}

function formatRelease(release: Release, lang: StoryLang): string {
  return `${release.date}${release.estimated ? ` (${storyCopy(lang).estimated})` : ''}${release.label ? ` - ${release.label}` : ''}`;
}

interface ReleaseDatesProps {
  releases: SeriesReleases[string] | undefined;
  own?: Partial<Record<(typeof SERVERS)[number], Release | null>>;
  compact?: boolean; // first release only, with the number of further steps (the episode list shows each step)
  lang?: StoryLang;
}

// Dates on each server; a story that belongs to one step of its series shows only that step.
export function ReleaseDates({ releases, own, compact, lang = 'en' }: ReleaseDatesProps) {
  // Nothing is shown for a series that is not released on a day (content explanations).
  if (SERVERS.every((server) => !releases?.[server]?.length)) return null;
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
      {SERVERS.map((server) => {
        const steps = collapseSameDate(releases?.[server] ?? []);
        const shown = own?.[server] ? [own[server]] : compact ? steps.slice(0, 1) : steps;
        return (
          <div key={server} className="contents">
            <dt className="text-neutral-500">{SERVER_LABELS[server]}</dt>
            <dd className="flex flex-col">
              {shown.length === 0 ? (
                <span className="text-neutral-400">-</span>
              ) : (
                shown.map(
                  (release) =>
                    release && (
                      <span key={release.date}>
                        {formatRelease(release, lang)}
                        {compact && steps.length > 1 ? ` (+${steps.length - 1} ${storyCopy(lang).more})` : ''}
                      </span>
                    ),
                )
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-t border-neutral-100 pt-4 dark:border-neutral-800">
      <h2 className="text-xs font-bold text-neutral-500 dark:text-neutral-400">{title}</h2>
      {children}
    </div>
  );
}

export function BgmList({ keys, index }: { keys: string[]; index: StoryIndex }) {
  const tracks = keys.flatMap((key) => (index.bgm[key] ? [{ key, track: index.bgm[key] }] : []));
  if (tracks.length === 0) return null;
  return (
    <Section title="BGM">
      <ul className="flex flex-col gap-0.5 text-sm">
        {tracks.map(({ key, track }) => {
          const label = `${track.t}${track.v ? ` (${track.v})` : ''}${track.c ? ` - ${track.c}` : ''}`;
          // Tracks of the jukebox are numbered like their theme (Theme_16 -> 16); only those it knows get a link.
          const jukeboxId = track.y ? /^Theme_0*(\d+)/.exec(key)?.[1] : undefined;
          return (
            <li key={key} className="min-w-0 truncate" title={label}>
              {jukeboxId ? (
                <StoryLink to={`/utils/jukebox?bgm=${jukeboxId}`} className="underline hover:text-neutral-600 dark:hover:text-neutral-300">
                  {label}
                </StoryLink>
              ) : (
                label
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export function CharacterChips({ keys, index, lang, langQuery }: { keys: string[]; index: StoryIndex; lang: StoryLang; langQuery: string }) {
  if (keys.length === 0) return null;
  const searchable = searchableCharacters(index);
  const chips = (items: string[]) =>
    items.map((key) => {
      const label = (
        <span className="flex items-center gap-1">
          {index.cs[key] && (
            <span className="size-4 shrink-0 rounded-full bg-neutral-100 dark:bg-neutral-800">
              <SheetIcon sheet="student" id={index.cs[key]} alt="" className="size-4 rounded-full" />
            </span>
          )}
          {characterLabel(index, key, lang)}
        </span>
      );
      // A character of one story only has nothing else to find, so the chip is not a link.
      return searchable.has(key) ? (
        <StoryLink
          key={key}
          to={characterPath(key, langQuery)}
          className="inline-flex h-7 items-center rounded border border-neutral-300 px-2 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
          title={storyCopy(lang).characterStories}
        >
          {label}
        </StoryLink>
      ) : (
        <span
          key={key}
          className="inline-flex h-7 items-center rounded border border-dashed border-neutral-300 px-2 text-xs text-neutral-500 dark:border-neutral-700 dark:text-neutral-400"
          title={storyCopy(lang).oneSeriesCharacter}
        >
          {label}
        </span>
      );
    });
  return (
    <Section title={storyCopy(lang).characters}>
      <div className="flex flex-wrap gap-1.5">{chips(keys.slice(0, 8))}</div>
      {keys.length > 8 && (
        <details>
          <summary className="cursor-pointer py-2 text-xs font-medium text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200">
            {storyCopy(lang).showCharacters} ({keys.length})
          </summary>
          <div className="flex flex-wrap gap-1.5">{chips(keys.slice(8))}</div>
        </details>
      )}
    </Section>
  );
}
