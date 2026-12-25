import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Await, Link, redirect, useLoaderData, useLocation, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { HiArrowLeft, HiExternalLink } from 'react-icons/hi';
import type { Route } from './+types/detail';
import { getInstance } from '~/middleware/i18next';
import { getCombatStyleRepresentativeId } from '~/utils/combatStyle';
import { recruitTypeLabel, recruitTypeOf } from '~/features/students/logic/recruitType';
import { StudentArtPanel } from '~/features/students/components/StudentArtPanel';
import { StudentRecruitHistory } from '~/features/students/components/StudentRecruitHistory';
import { loadStudentDetail } from '~/features/students/data/student.server';
import { loadStudentPageExtras, loadStudentUsageHighlight } from '~/features/students/data/studentPageExtras.server';
import type { StudentPageExtras } from '~/features/students/data/studentPageExtras.server';
import { loadClientStudentSources } from '~/features/students/data/clientStudentData';
import { buildStudentDetail } from '~/features/students/data/studentDetail';
import { useStudentExtras } from '~/features/students/data/studentExtras';
import { StudentAffectionSection, StudentSkillsSection } from '~/features/students/components/StudentPublicSections';
import { createLinkHreflang, createLocalizedUrl, createMetaDescriptor } from '~/components/shell/head';
import { buildContentItems } from '~/features/students/logic/contentItems';
import { ClientOnly } from '~/components/common/ClientOnly';
import { StudentGrowthSection } from '~/features/students/components/StudentGrowthSection';
import { StudentUsageSection } from '~/features/students/components/StudentUsageSection';
import { StudentUsageSummary } from '~/features/students/components/StudentUsageSummary';
import { SheetIcon } from '~/components/common/SheetIcon';
import { localeLink } from '~/utils/localeLink';
import { isTypingTarget } from '~/utils/typingTarget';
import { StudentTraits } from '~/features/students/components/StudentTraits';
import { StudentQuickSearch } from '~/features/students/components/StudentQuickSearch';
import { BULLET_COLORS } from '~/utils/gameColors';
import { DEFAULT_LOCALE, SUPORTED_LOCALES, type Locale } from '~/utils/i18n/config';
import { parseStudentTab, rememberStudentTab, studentPath } from '~/features/students/logic/studentTab';
import { useStudentLink } from '~/features/students/logic/useStudentLink';
import { useStudentListLink } from '~/features/students/logic/useStudentListLink';
import { studentSheetPreloadLinks } from '~/utils/iconSheet';
import type { AppHandle } from '~/types/link';
import { CACHE_CONTROL_CONFIG } from '~/utils/cacheControl';
import i18next from 'i18next';
import { Kbd } from '~/components/ui/Kbd';
import { tabClass } from '~/components/ui/Tabs';
import { isView3dPath } from '~/features/raid-stats/charts/view3d';

export { shouldRevalidateExceptView3d as shouldRevalidate } from '~/features/raid-stats/charts/view3d';

// Pulls in the story data, so it only loads when the tab is opened
const StudentScenarioSection = lazy(() => import('~/features/students/components/StudentScenarioSection').then((m) => ({ default: m.StudentScenarioSection })));

// The growth plan and the stories belong to the primary combat style, so the secondary form's tabs open on the primary one.
// The 3D view belongs to the statistics tab.
function tabRedirect(url: URL, locale: Locale, studentId: string | undefined) {
  const tab = url.searchParams.get('tab');
  if (isView3dPath(url.pathname) && tab !== 'stats') {
    const search = new URLSearchParams(url.searchParams);
    search.set('tab', 'stats');
    return redirect(localeLink(locale, `/students/${studentId}/3d?${search.toString()}`));
  }
  const requestedId = Number(studentId);
  if (!Number.isInteger(requestedId) || (tab !== 'growth' && tab !== 'story')) return null;
  const primaryId = String(getCombatStyleRepresentativeId(requestedId));
  return primaryId === studentId ? null : redirect(localeLink(locale, `/students/${primaryId}?${url.searchParams.toString()}`));
}

export async function loader({ request, url, params, context }: Route.LoaderArgs) {
  const i18n = getInstance(context);
  const locale = i18n.language as Locale;
  const moved = tabRedirect(url, locale, params.studentId);
  if (moved) throw moved;
  const tab = parseStudentTab(url.searchParams.get('tab'));
  // loadStudentDetail rejects every id that is not a positive integer, so the parsed id is the student's Id whenever the page renders
  const requestedId = Number(params.studentId);
  const validId = Number.isSafeInteger(requestedId) && requestedId > 0;
  const extras = loadStudentPageExtras(locale, requestedId, tab);
  // Streamed, not awaited: the JP statistics highlight is optional, so a slow statistics read must not hold up the
  // profile. It starts before the profile is read so both run at the same time. Bots still get it in the HTML,
  // since their SSR waits for everything.
  const usageSummary = validId ? loadStudentUsageHighlight(request, locale, requestedId, tab, extras) : null;
  const detail = await loadStudentDetail(request, locale, params.studentId);
  return {
    ...detail,
    // A plain value here; a page opened in the browser receives it as a promise (see clientLoader)
    extras: extras as StudentPageExtras | Promise<StudentPageExtras>,
    usageSummary,
    locale,
    title: i18n.t('students:title'),
    siteTitle: i18n.t('common:title'),
  };
}

// Moving to a student inside the site builds the profile from the student files the browser keeps, instead of a server
// round trip per student. Only the schedules, recruit history and statistics come from the server, and they stream in
// after the profile is shown. The first visit is rendered on the server as before (no hydrate).
export async function clientLoader({ url, params, serverLoader }: Route.ClientLoaderArgs) {
  const lang = url.searchParams.get('lang') ?? params.locale;
  const locale: Locale = lang && SUPORTED_LOCALES.includes(lang as Locale) ? (lang as Locale) : DEFAULT_LOCALE;
  // A language switch also needs the other locale's translations, which the server load brings along
  if (locale !== i18next.language) return serverLoader();
  const moved = tabRedirect(url, locale, params.studentId);
  if (moved) throw moved;
  const tab = parseStudentTab(url.searchParams.get('tab'));
  let detail: ReturnType<typeof buildStudentDetail>;
  try {
    detail = buildStudentDetail(await loadClientStudentSources(locale), params.studentId ?? '');
  } catch (error) {
    // An unknown student is the same 404 as on the server; anything else (offline catalog, bad entry) asks the server
    if (error instanceof Response && error.status === 404) throw error;
    return serverLoader();
  }
  // The schedules, recruit history and statistics stay on the server; its loader answers after the profile is already shown
  const server = serverLoader();
  return {
    ...detail,
    extras: server.then((data) => data.extras),
    usageSummary: tab === 'story' ? null : server.then((data) => data.usageSummary),
    locale,
    title: i18next.t('students:title'),
    siteTitle: i18next.t('common:title'),
  };
}

export function headers() {
  if (process.env.NODE_ENV === 'production') return { 'Cache-Control': CACHE_CONTROL_CONFIG };
}

export function meta({ loaderData: data }: Route.MetaArgs) {
  if (!data) return [{ title: 'Student not found' }, { name: 'robots', content: 'noindex' }];
  const path = `/students/${data.student.Id}`;
  const description = data.student.ProfileIntroduction.replace(/\s+/g, ' ').slice(0, 160);
  return [
    ...createMetaDescriptor(`${data.student.Name} · ${data.title} | ${data.siteTitle}`, description, '/img/equipment.webp', createLocalizedUrl(data.locale, path)),
    { tagName: 'link', rel: 'canonical', href: createLocalizedUrl(data.locale, path) },
    ...createLinkHreflang(path).map((link) => ({ tagName: 'link', ...link })),
  ];
}

// The value itself, or what the promise resolves to (null until then and when it fails), without suspending the page
function useSettled<T>(value: T | Promise<T>): T | null {
  const [settled, setSettled] = useState<{ source: Promise<T>; value: T } | null>(null);
  useEffect(() => {
    if (!(value instanceof Promise)) return;
    let alive = true;
    value.then(
      (resolved) => {
        if (alive) setSettled({ source: value, value: resolved });
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [value]);
  if (!(value instanceof Promise)) return value;
  return settled?.source === value ? settled.value : null;
}

export default function StudentDetail() {
  const data = useLoaderData<typeof clientLoader>();
  const { student, summons, styles, related, posters, fullArt, usageSummary, locale } = data;
  // Rendered on the server it is already here; after a move inside the site it arrives just after the profile
  const extras = useSettled(data.extras);
  const growthSchedules = extras?.growthSchedules ?? null;
  const { t } = useTranslation('students');
  const [searchParams] = useSearchParams();
  // Filters of the list this page was opened from, so going back keeps them
  const location = useLocation();
  const navState: unknown = location.state;
  const studentLink = useStudentLink(locale);
  const studentListLink = useStudentListLink(locale);
  const listSearch = (location.state as { listSearch?: unknown } | null)?.listSearch;
  // "U" goes up to the list, like the link itself
  const listLinkRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // `code`, not `key`: with a Korean or Japanese input mode on, `key` is not "u"
      if (event.code !== 'KeyU' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (event.repeat || event.defaultPrevented || event.isComposing || isTypingTarget(event.target)) return;
      if (document.querySelector('dialog[open], [role="dialog"], [aria-modal="true"]')) return;
      event.preventDefault();
      listLinkRef.current?.click();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
  // The tab lives in the URL so it survives reloads and can be linked directly
  const tabParam = searchParams.get('tab');
  // Tabs of the student's primary combat style, the one the growth plan and the stories are kept under
  const primaryId = getCombatStyleRepresentativeId(student.Id);
  const hasArt = !!fullArt || posters.length > 0;
  const tab = tabParam === 'stats' || tabParam === 'growth' || tabParam === 'story' ? tabParam : 'info';
  // The story tab only needs the stories; the profile also reads the jukebox and the item icons (for the gifts)
  const { memorialRank, bgm, gifts, favorStories } = useStudentExtras(student, locale, { stories: tab === 'info' || tab === 'story', music: tab === 'info', icons: tab === 'info' });
  const { t: club } = useTranslation('club');
  const { t: game } = useTranslation('game');
  const { t: charts } = useTranslation('charts');
  const { i18n } = useTranslation();
  const today = new Date().toISOString().slice(0, 10);
  const growthContentItems = {
    kr: growthSchedules ? buildContentItems([...growthSchedules.kr.raid, ...growthSchedules.kr.multifloor], today, locale, i18n) : [],
    jp: growthSchedules ? buildContentItems([...growthSchedules.jp.raid, ...growthSchedules.jp.multifloor], today, locale, i18n) : [],
  };
  const familyName = student.FamilyNameRuby ? (
    <ruby>
      {student.FamilyName}
      <rt>{student.FamilyNameRuby}</rt>
    </ruby>
  ) : (
    student.FamilyName
  );
  const { t: ui } = useTranslation('ui');
  const unavailableHighlight = <p className="text-sm text-neutral-500 dark:text-neutral-400">{ui('noData')}</p>;
  const jpHighlight = usageSummary && (
    <div className="min-h-52 border-b border-neutral-200 dark:border-neutral-700 sm:min-h-36">
      <Suspense
        fallback={
          <section aria-busy="true" className="space-y-3">
            <h2 className="text-sm font-semibold">{t('usageSummary.title')}</h2>
            <div aria-hidden="true" className="space-y-2">
              <div className="h-3 w-4/5 bg-neutral-200 dark:bg-neutral-800" />
              <div className="h-3 w-11/12 bg-neutral-200 dark:bg-neutral-800" />
              <div className="h-3 w-2/3 bg-neutral-200 dark:bg-neutral-800" />
            </div>
          </section>
        }
      >
        <Await resolve={usageSummary} errorElement={unavailableHighlight}>
          {(summary) => (summary ? <StudentUsageSummary summary={summary} student={student} summons={summons} locale={locale} framed={false} /> : unavailableHighlight)}
        </Await>
      </Suspense>
    </div>
  );
  const facts: [string, ReactNode][] = [
    [t('school'), club(student.School, { defaultValue: student.School })],
    [t('club'), club(student.Club, { defaultValue: student.Club })],
    [t('voice'), student.CharacterVoice],
    [t('height'), student.CharHeightMetric],
    [t('age'), student.CharacterAge],
    [t('birthday'), student.Birthday],
    [t('hobby'), student.Hobby],
  ];
  return (
    <div className="px-4 py-6 text-neutral-900 dark:text-neutral-100">
      <div className="flex items-center justify-between gap-3">
        <Link
          ref={listLinkRef}
          aria-keyshortcuts="U"
          prefetch="intent"
          className="flex shrink-0 items-center gap-1 text-sm text-blue-600 hover:underline dark:text-blue-400"
          to={typeof listSearch === 'string' ? localeLink(locale, listSearch ? `/students?${listSearch}` : '/students') : studentListLink}
        >
          <HiArrowLeft aria-hidden size={14} />
          {t('title')}
          <Kbd aria-hidden className="ml-1 text-neutral-500 max-sm:hidden dark:text-neutral-400">
            U
          </Kbd>
        </Link>
        <StudentQuickSearch locale={locale} tab={tab} listState={navState} />
      </div>
      <header className="my-4 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 sm:gap-x-5">
        <div className="relative h-16 w-16 overflow-hidden rounded bg-neutral-100 dark:bg-neutral-800 sm:row-span-2 sm:h-24 sm:w-24">
          <SheetIcon sheet="student" id={student.Id} alt={student.Name} />
          <div className="absolute inset-x-0 bottom-0 h-1" style={{ backgroundColor: BULLET_COLORS[student.BulletType] }} />
        </div>
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-bold leading-tight sm:text-3xl">
            {student.FamilyName && student.FamilyName !== student.Name && <span className="mr-2 text-neutral-500 dark:text-neutral-400">{familyName}</span>}
            {student.Name}
          </h1>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-neutral-600 dark:text-neutral-400">
            <span>
              {club(student.School, { defaultValue: student.School })} · {club(student.Club, { defaultValue: student.Club })}
            </span>
            <span
              title={charts('ranking.control.recruit_type')}
              className="rounded border border-neutral-300 px-1.5 py-0.5 text-xs font-semibold text-neutral-700 dark:border-neutral-600 dark:text-neutral-200"
            >
              {recruitTypeLabel(recruitTypeOf(student.IsLimited), (key) => game(key))}
            </span>
          </p>
        </div>
        {/* Full width under the icon on phones so the badges do not wrap into a narrow column */}
        <div className="col-span-2 space-y-2 sm:col-span-1 sm:col-start-2">
          <StudentTraits student={student} locale={locale} />
          {styles.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-neutral-500 dark:text-neutral-400">{t('combatStyle')}</span>
              {styles.map((style) => (
                <Link
                  key={style.Id}
                  prefetch="intent"
                  replace
                  preventScrollReset
                  state={navState}
                  aria-current={style.Id === student.Id ? 'page' : undefined}
                  to={localeLink(locale, studentPath(style.Id, tab))}
                  className={`rounded border px-2 py-0.5 ${style.Id === student.Id ? 'border-ba-btn-blue bg-ba-btn-blue text-neutral-900' : 'border-neutral-300 dark:border-neutral-600'}`}
                >
                  {style.Name} · {game(`tactic_roles.${style.TacticRole.charAt(0).toLowerCase() + style.TacticRole.slice(1)}`, { defaultValue: style.TacticRole })}
                </Link>
              ))}
            </div>
          )}
        </div>
      </header>
      <nav aria-label={t('tabs')} className="mb-4 flex flex-wrap border-b border-neutral-200 dark:border-neutral-700">
        <Link
          replace
          preventScrollReset
          prefetch="intent"
          state={navState}
          onClick={() => rememberStudentTab('info')}
          aria-current={tab === 'info' ? 'page' : undefined}
          className={tabClass(tab === 'info')}
          to={localeLink(locale, `/students/${student.Id}`)}
        >
          {t('tabInfo')}
        </Link>
        <Link
          replace
          preventScrollReset
          prefetch="intent"
          state={navState}
          onClick={() => rememberStudentTab('stats')}
          aria-current={tab === 'stats' ? 'page' : undefined}
          className={tabClass(tab === 'stats')}
          to={localeLink(locale, `/students/${student.Id}?tab=stats`)}
        >
          {t('tabUsage')}
        </Link>
        <Link
          replace
          preventScrollReset
          prefetch="intent"
          state={navState}
          onClick={() => rememberStudentTab('growth')}
          aria-current={tab === 'growth' ? 'page' : undefined}
          className={tabClass(tab === 'growth')}
          to={localeLink(locale, `/students/${primaryId}?tab=growth`)}
        >
          {t('tabGrowth')}
        </Link>
        <Link
          replace
          preventScrollReset
          prefetch="intent"
          state={navState}
          onClick={() => rememberStudentTab('story')}
          aria-current={tab === 'story' ? 'page' : undefined}
          className={tabClass(tab === 'story')}
          to={localeLink(locale, `/students/${primaryId}?tab=story`)}
        >
          {t('tabScenario')}
        </Link>
      </nav>
      {(tab === 'info' || tab === 'growth') && jpHighlight}
      {tab === 'stats' ? (
        <StudentUsageSection key={student.Id} studentId={student.Id} jpHighlight={jpHighlight} platinumRanks={extras?.platinumRanks ?? null} />
      ) : tab === 'story' ? (
        <ClientOnly>
          <Suspense fallback={null}>
            <StudentScenarioSection
              key={student.Id}
              studentId={student.Id}
              favorStories={favorStories}
              globalReleased={student.IsReleased[1] ?? true}
              locale={locale}
              outfitNames={Object.fromEntries([student, ...related].map((outfit) => [`Favor/${outfit.Id}`, outfit.Name]))}
            />
          </Suspense>
        </ClientOnly>
      ) : tab === 'growth' ? (
        <StudentGrowthSection key={student.Id} studentId={student.Id} starGrade={student.StarGrade} contentItems={growthContentItems} schedules={growthSchedules} today={today} />
      ) : (
        <>
          <section id="profile" className={`scroll-mt-24 grid gap-x-4 gap-y-4 py-6 lg:gap-x-8 ${hasArt ? 'grid-cols-[1fr_auto]' : ''}`}>
            <h2 className="col-span-full -mb-2 text-xl font-bold">{t('profile')}</h2>
            <p className="whitespace-pre-line text-sm leading-6">{student.ProfileIntroduction.trim().replace(/\n{2,}/g, '\n')}</p>
            {hasArt && (
              <StudentArtPanel
                key={`art-${student.Id}`}
                studentId={student.Id}
                name={student.Name}
                art={fullArt ?? null}
                posters={posters}
                locale={locale}
                className="col-start-2 row-start-2 sm:row-span-3"
              />
            )}
            <dl aria-label={t('factsTitle')} className={`grid grid-cols-2 gap-x-6 text-sm ${hasArt ? 'col-span-2 sm:col-span-1 sm:col-start-1' : 'sm:grid-cols-4'}`}>
              {facts.map(([label, value]) => (
                <div key={label} className="border-t border-neutral-200 py-2 dark:border-neutral-700">
                  <dt className="text-xs text-neutral-500 dark:text-neutral-400">{label}</dt>
                  <dd className="font-medium">{value || t('unknown')}</dd>
                </div>
              ))}
            </dl>
            {!!related.length && (
              <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${hasArt ? 'col-span-2 sm:col-span-1 sm:col-start-1' : ''}`}>
                <h3 className="text-sm font-semibold">{t('outfits')}</h3>
                {related.map((alt) => (
                  <Link key={alt.Id} prefetch="intent" className="flex items-center gap-2 text-sm hover:underline" to={studentLink(alt.Id)}>
                    <span className="h-8 w-8 shrink-0 overflow-hidden rounded bg-neutral-100 dark:bg-neutral-800">
                      <SheetIcon sheet="student" id={alt.Id} alt="" />
                    </span>
                    {alt.Name}
                  </Link>
                ))}
              </div>
            )}
            {student.PathName && (
              <a
                href={`https://schaledb.com/student/${student.PathName}`}
                target="_blank"
                rel="noreferrer"
                className={`flex items-center gap-1 text-xs text-neutral-500 hover:text-blue-600 dark:text-neutral-400 dark:hover:text-blue-400 ${hasArt ? 'col-span-2 sm:col-span-1 sm:col-start-1' : ''}`}
              >
                {t('dataSource')}: SchaleDB
                <HiExternalLink aria-hidden />
              </a>
            )}
          </section>
          <StudentSkillsSection key={`skills-${student.Id}`} student={student} summons={summons} />
          <div className="grid gap-x-10 lg:grid-cols-2">
            <StudentAffectionSection key={`affection-${student.Id}`} student={student} outfits={related} gifts={gifts} memorialRank={memorialRank} bgm={bgm} locale={locale} />
            <div>{extras && <StudentRecruitHistory key={`recruit-${student.Id}`} history={extras.recruitHistory} events={extras.eventRewards} locale={locale} />}</div>
          </div>
        </>
      )}
    </div>
  );
}

export const handle: AppHandle = {
  preload: () => studentSheetPreloadLinks(),
};
