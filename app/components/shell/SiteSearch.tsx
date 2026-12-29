import { ShortcutPills, ShortcutStar } from './ShortcutPills';
import { StudentIcon } from '~/components/student/studentIcon';
import { usePlanLookup } from '~/hooks/usePlanLookup';
import { isUnrecruited } from '~/utils/student/recruitState';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  HiOutlineCalendarDays,
  HiOutlineChartBar,
  HiOutlineCube,
  HiOutlineDocumentText,
  HiOutlineGift,
  HiOutlineHome,
  HiOutlineMagnifyingGlass,
  HiOutlineQrCode,
  HiOutlineShieldCheck,
  HiOutlineUserGroup,
  HiOutlineVideoCamera,
} from 'react-icons/hi2';
import { SearchableDropdown } from '~/components/ui/SearchableDropdown';
import { useIsDarkState } from '~/store/isDarkState';
import { RaidIndicators } from '~/components/raid/RaidIndicators';
import { recruitTypeLabel, recruitTypeOf } from '~/utils/students/recruitType';
import { estimateRaidClearTimes } from '~/utils/calculateTimeFromScore';
import { formatTimeToTimestamp } from '~/utils/time';
import { type_translation } from '~/components/raid/raidToString';
import { searchSiteEntries, type SearchEntry } from '~/utils/siteSearch';
import { isTypingTarget } from '~/utils/typingTarget';
import { needsDocumentLoad } from '~/hooks/isolatedRoutes';
import { useSearchMatcher } from '~/hooks/useSearchMatcher';
import { getLocaleShortName, selectedGameLocale, type Locale } from '~/utils/i18n/config';
import { localeLink } from '~/utils/localeLink';

const MIN_RAID_SCORE = 1_000_000;
const isKnownCombatType = (type: string): type is keyof typeof type_translation => Object.hasOwn(type_translation, type);
const PAGE_THUMBNAILS: Partial<Record<string, string>> = {
  '/students': 'growth',
  '/planner/students': 'growth',
  '/planner/event': 'p',
  '/planner/gacha': 'gacha',
  '/planner/equipment': 'equipment',
  '/charts/jp/ranking': '1',
  '/charts/kr/ranking': '1',
  '/charts/jp/heatmap': '2',
  '/charts/kr/heatmap': '2',
  '/charts/favor': 'f',
  '/dashboard/jp': '3',
  '/dashboard/kr': '3',
  '/scanner/item': 'scanner',
  '/utils/favor': 'favorcalc',
  '/utils/jukebox': 'j',
  '/my/raids': 'myRaids',
  '/my/gacha': 'myGacha',
};

function SearchResultIcon({ entry, isDark }: { entry: SearchEntry; isDark: boolean }) {
  const { path, type } = entry;
  const iconClassName = 'size-[18px]';
  const thumbnail = PAGE_THUMBNAILS[path];
  const image = thumbnail ? `/img/${thumbnail}${isDark && thumbnail !== '2' ? '_dark' : ''}.webp` : path === '/scanner/student' ? '/img/student-scanner.webp' : undefined;
  if (image) return <img src={image} alt="" className="size-full object-cover" width={36} height={36} loading="lazy" decoding="async" />;
  if (path === '/') return <HiOutlineHome className={iconClassName} />;
  if (path === '/calendar') return <HiOutlineCalendarDays className={iconClassName} />;
  if (type === 'event' || path === '/planner/event') return <HiOutlineGift className={iconClassName} />;
  if (path.startsWith('/scanner/')) return <HiOutlineQrCode className={iconClassName} />;
  if (path.startsWith('/charts/')) return <HiOutlineChartBar className={iconClassName} />;
  if (path.endsWith('/videos')) return <HiOutlineVideoCamera className={iconClassName} />;
  if (type === 'raid' || path.startsWith('/dashboard/') || path === '/live') return <HiOutlineShieldCheck className={iconClassName} />;
  if (path.startsWith('/planner/')) return <HiOutlineCube className={iconClassName} />;
  return <HiOutlineDocumentText className={iconClassName} />;
}

/** Primitive props keep the memoized StudentIcon from re-rendering on every keystroke. */
function SearchStudentIcon({ id, attack, star, uw }: { id: number; attack?: string; star: number; uw: number }) {
  const student = useMemo(() => (attack ? { BulletType: attack } : undefined), [attack]);
  const character = useMemo(() => ({ id, level: 0, star, hasWeapon: uw > 0, weaponStar: uw, isAssist: false }), [id, star, uw]);
  return <StudentIcon size="compact" student={student} character={character} fallback={<HiOutlineUserGroup className="absolute inset-0 m-auto size-4.5" />} />;
}

function fetchSearchIndex(locale: Locale): Promise<SearchEntry[]> {
  return fetch(`/search-index/${locale}.json?v=${import.meta.env.DEV ? Date.now() : __COMMIT_SHA__}`).then((res): Promise<SearchEntry[]> => {
    if (!res.ok) throw new Error(`search index: ${res.status}`);
    return res.json();
  });
}

// Page names and kind labels come from app/locales (site language); student, raid and event names are game data.
// The site-language name stays searchable.
function withGameNames(entries: SearchEntry[], gameEntries: SearchEntry[]): SearchEntry[] {
  const byPath = new Map(gameEntries.map((entry) => [entry.path, entry]));
  return entries.map((entry) => {
    const game = entry.type === 'page' ? undefined : byPath.get(entry.path);
    return game ? { ...entry, name: game.name, aliases: [...(game.aliases ?? []), entry.name, ...(entry.aliases ?? [])] } : entry;
  });
}

// The index is a static file built by scripts/generate-search-index.mjs; fetch it once per locale, on first open.
const indexByLocale = new Map<Locale, Promise<SearchEntry[]>>();

function loadSearchIndex(locale: Locale): Promise<SearchEntry[]> {
  const cached = indexByLocale.get(locale);
  if (cached) return cached;
  const gameLocale = selectedGameLocale(locale);
  const loading =
    gameLocale === locale ? fetchSearchIndex(locale) : Promise.all([fetchSearchIndex(locale), fetchSearchIndex(gameLocale)]).then(([entries, gameEntries]) => withGameNames(entries, gameEntries));
  const request = loading.catch((error: unknown) => {
    indexByLocale.delete(locale);
    throw error;
  });
  indexByLocale.set(locale, request);
  return request;
}

function SearchDialog({ locale, onClose }: { locale: Locale; onClose: () => void }) {
  const { t } = useTranslation('ui');
  const { t: game } = useTranslation('game');
  const { t: students } = useTranslation('students');
  const isDark = useIsDarkState((state) => state.isDark === 'dark');
  const navigate = useNavigate();
  const matcher = useSearchMatcher(locale);
  const { planOf } = usePlanLookup();
  const localeKey = getLocaleShortName(locale);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [index, setIndex] = useState<{ locale: Locale; attempt: number; entries: SearchEntry[] | null } | null>(null);
  const currentIndex = index?.locale === locale && index.attempt === attempt ? index : null;
  const entries = currentIndex?.entries;
  const raid = game('raid');
  const eraid = game('eraid');

  useEffect(() => {
    let cancelled = false;
    void Promise.all([loadSearchIndex(locale), import('~/utils/currentRaidSearch')])
      .then(([items, { currentRaidSearch }]) => currentRaidSearch(items, selectedGameLocale(locale), { raid, eraid }))
      .then(
        (items) => {
          if (!cancelled) setIndex({ locale, attempt, entries: items });
        },
        () => {
          if (!cancelled) setIndex({ locale, attempt, entries: null });
        },
      );
    return () => {
      cancelled = true;
    };
  }, [locale, attempt, raid, eraid]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    dialog.querySelector<HTMLInputElement>('#site-search-input')?.focus();
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
    };
  }, []);

  const results = useMemo(() => (entries ? searchSiteEntries(entries, query, matcher) : []), [entries, query, matcher]);
  const scoreText = query.trim().normalize('NFKC');
  const score = /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(scoreText) ? Number(scoreText.replaceAll(',', '')) : 0;
  const isRaidScore = Number.isSafeInteger(score) && score >= MIN_RAID_SCORE;
  const clearTimes = isRaidScore ? estimateRaidClearTimes(score) : [];
  const numberFormat = new Intl.NumberFormat(locale);
  const combatLabel = (type: string) => (isKnownCombatType(type) ? type_translation[type][localeKey] : type);

  const open = (entry: SearchEntry) => {
    onClose();
    const to = localeLink(locale, entry.path);
    // Isolated routes only get their COOP/COEP headers on a full document load.
    if (needsDocumentLoad(entry.path)) window.location.assign(to);
    else void navigate(to);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label={t('siteSearchPlaceholder')}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none items-start justify-center bg-transparent px-3 pt-[8vh] text-neutral-900 backdrop:bg-black/45 open:flex dark:text-neutral-100 sm:px-4 sm:pt-[12vh]"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <SearchableDropdown
        className="relative max-h-[80dvh] w-full max-w-xl overflow-y-auto rounded-xl border border-neutral-200 bg-white p-2.5 dark:border-neutral-700 dark:bg-neutral-900"
        value={query}
        onChange={setQuery}
        isOpen
        onOpenChange={(next) => !next && onClose()}
        placeholder={t('siteSearchPlaceholder')}
        inputClassName="h-11 w-full rounded-lg border border-neutral-200 bg-neutral-50 pl-9 pr-8 text-base text-neutral-900 outline-none focus-visible:border-ba-btn-blue-dark dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 sm:text-sm"
        inputLeading={<HiOutlineMagnifyingGlass aria-hidden="true" className="pointer-events-none absolute top-3 left-2.5 size-5 text-neutral-500 dark:text-neutral-400" />}
        inputId="site-search-input"
        listboxId="site-search-results"
        resultsPresentation="inline"
        itemClassName="flex min-h-12 min-w-0 w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm text-neutral-900 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ba-btn-blue-dark dark:text-neutral-100 dark:hover:bg-neutral-800"
        noResultsText={entries && !isRaidScore ? t('noResults') : undefined}
        infiniteScroll
        beforeResults={
          <>
            {!query.trim() && <ShortcutPills locale={locale} onNavigate={onClose} />}
            {!currentIndex ? (
              <p role="status" className="flex min-h-11 items-center px-2 text-sm text-neutral-600 dark:text-neutral-400">
                {t('loading')}
              </p>
            ) : (
              !entries && (
                <div className="flex min-h-11 flex-wrap items-center gap-x-3 px-2 text-sm">
                  <p role="status" className="text-red-700 dark:text-red-400">
                    {t('siteSearchLoadError')}
                  </p>
                  <button
                    type="button"
                    className="min-h-11 underline underline-offset-2"
                    onClick={() => {
                      dialogRef.current?.querySelector<HTMLInputElement>('#site-search-input')?.focus();
                      setAttempt((count) => count + 1);
                    }}
                  >
                    {t('history.retry')}
                  </button>
                </div>
              )
            )}
            {isRaidScore && (
              <section className="mt-2 rounded-md border border-neutral-200 px-3 py-2 text-sm dark:border-neutral-700">
                <h2 className="font-medium">
                  {t('siteSearchRaidScore')} {numberFormat.format(score)}
                </h2>
                {clearTimes.length ? (
                  <>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('siteSearchRaidScoreHint')}</p>
                    <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 tabular-nums">
                      {clearTimes.map(({ limit, seconds }) => (
                        <div key={limit}>
                          <dt className="text-xs text-neutral-500 dark:text-neutral-400">{limit}</dt>
                          <dd>{formatTimeToTimestamp(seconds)}</dd>
                        </div>
                      ))}
                    </dl>
                  </>
                ) : (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('siteSearchRaidScoreUnavailable')}</p>
                )}
              </section>
            )}
          </>
        }
        items={results.map((entry) => {
          const studentId = entry.type === 'student' ? Number(entry.path.split('/').pop()) : undefined;
          const plan = studentId === undefined ? undefined : planOf(studentId);
          const current = plan && !isUnrecruited(plan) ? plan.current : undefined;
          return {
            id: entry.path,
            trailing: <ShortcutStar locale={locale} to={localeLink(locale, entry.path)} label={entry.name} />,
            to: localeLink(locale, entry.path),
            reloadDocument: needsDocumentLoad(entry.path),
            content: (
              <>
                <div
                  aria-hidden="true"
                  className="relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-md bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                >
                  {studentId === undefined ? (
                    <SearchResultIcon entry={entry} isDark={isDark} />
                  ) : (
                    <SearchStudentIcon id={studentId} attack={entry.student?.attack} star={current?.star ?? 0} uw={current?.uw ?? 0} />
                  )}
                </div>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="truncate font-medium" title={entry.name}>
                      {entry.name}
                    </span>
                    {!!entry.armors?.length && (
                      <span role="img" aria-label={entry.armors.map(combatLabel).join(', ')} title={entry.armors.map(combatLabel).join(', ')} className="shrink-0">
                        <RaidIndicators armors={entry.armors} terrains={[]} />
                      </span>
                    )}
                  </span>
                  {entry.student && (
                    <span className="flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-neutral-600 dark:text-neutral-300">
                      <span title={t('siteSearchAttackType')}>{combatLabel(entry.student.attack)}</span>
                      <span title={t('siteSearchArmorType')}>{combatLabel(entry.student.armor)}</span>
                      <span>{recruitTypeLabel(recruitTypeOf(entry.student.recruit), game)}</span>
                      <span>{students(entry.student.squad === 'Main' ? 'striker' : 'special')}</span>
                      <span>{t('siteSearchStars', { count: entry.student.stars })}</span>
                      {current && (
                        <span className="sr-only">
                          {t('current')} {t('siteSearchStars', { count: current.star })}
                          {current.uw > 0 && ` · ${game('uniqueWeapon')} ${t('siteSearchStars', { count: current.uw })}`}
                        </span>
                      )}
                    </span>
                  )}
                  {entry.eventDates && (
                    <span className="flex flex-wrap gap-x-3 text-xs tabular-nums text-neutral-600 dark:text-neutral-300">
                      {(['jp', 'kr'] as const).map((server) => {
                        const dates = entry.eventDates?.[server];
                        return (
                          <span key={server}>
                            {server.toUpperCase()} {dates ? `${dates.start} – ${dates.end}${dates.estimated ? ` (${t('siteSearchEstimated')})` : ''}` : '—'}
                          </span>
                        );
                      })}
                    </span>
                  )}
                  {!!(entry.raidClears?.Lunatic || entry.raidClears?.Torment) && (
                    <span className="flex flex-wrap gap-x-3 text-xs tabular-nums text-neutral-600 dark:text-neutral-300">
                      {(['Lunatic', 'Torment'] as const)
                        .filter((difficulty) => (entry.raidClears?.[difficulty] ?? 0) > 0)
                        .map((difficulty) => (
                          <span key={difficulty}>
                            {game(difficulty === 'Lunatic' ? 'difficulties.lunatic' : 'difficulties.torment')} {numberFormat.format(entry.raidClears?.[difficulty] ?? 0)}
                          </span>
                        ))}
                    </span>
                  )}
                  {entry.detail && <span className="text-xs text-neutral-500 dark:text-neutral-400">{entry.detail}</span>}
                </span>
              </>
            ),
          };
        })}
        onSelectIndex={(index) => {
          const entry = results[index];
          if (entry) open(entry);
        }}
      />
    </dialog>
  );
}

/** Search dialog; Ctrl/Cmd+K toggles it from anywhere, and a bare "/" opens it unless a field has focus. */
export function SiteSearch({ locale, isOpen, onOpenChange }: { locale: Locale; isOpen: boolean; onOpenChange: (open: boolean) => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key?.toLowerCase() === 'k') {
        event.preventDefault();
        onOpenChange(!isOpen);
      } else if (event.key === '/' && !isOpen && !event.ctrlKey && !event.metaKey && !event.altKey && !event.isComposing && !isTypingTarget(event.target)) {
        // preventDefault keeps the slash out of the input that is about to get focus
        event.preventDefault();
        onOpenChange(true);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onOpenChange]);

  return isOpen ? <SearchDialog locale={locale} onClose={() => onOpenChange(false)} /> : null;
}
