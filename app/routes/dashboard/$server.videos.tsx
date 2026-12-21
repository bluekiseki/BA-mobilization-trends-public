import { useEffect, useState, useMemo } from 'react';
import { useScheduleDay } from '~/utils/displayTime';
import { data, Link, type LoaderFunctionArgs, useLoaderData, useParams, useSearchParams } from 'react-router';
import { localeLink } from '~/utils/localeLink';
import { useTranslation } from 'react-i18next';
import type { GameServer, RaidInfo, Student } from '~/types/data';
import { GAMESERVER_LIST } from '~/types/data';
import { loadRaidInfos } from '~/utils/loadRaidInfo';
import type { ReportStudentData } from '~/types/raidReport';
import { cdn } from '~/utils/cdn';
import { VideoPageView } from '~/features/raid-stats/common/video/VideoPageView';
import { getScheduledRaidInfo } from '~/data/liveRaid';
import { getLocaleShortName, type Locale } from '~/utils/i18n/config';
import { HiOutlineChevronLeft } from 'react-icons/hi2';
import { type_translation, typecolor } from '~/components/raid/raidToString';
import { BossTabButton, tabTrackClass } from '~/features/raid-stats/live/bossTabs';
import { useDataCacheJson } from '~/hooks/useDataCacheJson';
import { getInstance } from '~/middleware/i18next';
import { createMetaDescriptor } from '~/components/shell/head';
import type { Route } from './+types/$server.videos';
import { formatLocations } from '~/utils/raidLocation';
import { studentSheetPreloadLinks } from '~/utils/iconSheet';
import type { AppHandle } from '~/types/link';
import { NotesTip } from '~/components/common/NotesTip';
import { getRaidArmorTypes } from '~/features/raid-stats/charts/bossType';
import { SearchableDropdown } from '~/components/common/SearchableDropdown';
import { useSearchMatcher } from '~/hooks/useSearchMatcher';

/** Defense-type colors of a season's bosses in boss order (a Total Assault lists them in one entry, a Grand Assault has one entry per boss). */
function getRaidTypeColors(entries: RaidInfo[]): string[] {
  return [...new Set(entries.flatMap(getRaidArmorTypes))].map((type) => typecolor[type]);
}

export function loader({ context, params }: LoaderFunctionArgs) {
  const { server } = params;
  if (!server || !GAMESERVER_LIST.includes(server as GameServer)) {
    throw new Response('Not Found', { status: 404 });
  }
  const i18n = getInstance(context);
  return data({
    title: i18n.t('ui:clearVideos'),
    siteTitle: i18n.t('common:title'),
  });
}

export function meta({ loaderData }: Route.MetaArgs) {
  return createMetaDescriptor(`${loaderData.title} | ${loaderData.siteTitle}`, loaderData.title, '/img/3.webp');
}

export default function RaidVideosPage() {
  const day = useScheduleDay();
  const { server } = useParams<{ server: string }>();
  const { title } = useLoaderData<typeof loader>();
  const { t, i18n } = useTranslation('dashboard');
  const { t: t_ui } = useTranslation('ui');
  const locale = i18n.language as Locale;

  const [searchParams, setSearchParams] = useSearchParams();
  const [studentData, setStudentData] = useState<ReportStudentData>({});
  const [loading, setLoading] = useState(true);
  const fetchStudents = useDataCacheJson<Record<string, Student>>();

  // Get all raids (announced + past) sorted by date descending
  // Keep all Type variations for Grand Assault, but deduplicate by Id for sorting reference
  const { allRaids, dashboardIds } = useMemo(() => {
    const allData = loadRaidInfos(server as GameServer, locale);
    const scheduledData = getScheduledRaidInfo(locale, server as GameServer);

    // Finalized entries take precedence over schedule metadata.
    const merged: RaidInfo[] = [...allData, ...scheduledData];

    // Dedupe by Id+Type so a raid still tracked in scheduledData after its official data has
    // landed doesn't produce duplicate boss-type entries.
    const seenIdType = new Set<string>();
    const deduped = merged.filter((raid) => {
      const key = `${raid.Id}::${raid.Type ?? ''}`;
      if (seenIdType.has(key)) return false;
      seenIdType.add(key);
      return true;
    });

    // Sort by date descending (most recent first) - this groups same Id raids together
    deduped.sort((a, b) => new Date(b.Date).getTime() - new Date(a.Date).getTime());

    // Seasons with a dashboard; upcoming seasons only exist in the schedule
    return { allRaids: deduped, dashboardIds: new Set(allData.map((raid) => raid.Id)) };
  }, [server, locale]);

  // Get unique raid IDs for dropdown display (only first of each Id)
  const uniqueRaidIds = useMemo(() => {
    const seen = new Set<string>();
    return allRaids.filter((raid) => {
      if (seen.has(raid.Id)) return false;
      seen.add(raid.Id);
      return true;
    });
  }, [allRaids]);

  const requestedId = searchParams.get('raid');
  const selectedId = uniqueRaidIds.some((raid) => raid.Id === requestedId) ? requestedId : null;

  // Raid picker: `raidQuery` null shows the selected raid's label, otherwise the text being typed
  const [raidQuery, setRaidQuery] = useState<string | null>(null);
  const [raidOpen, setRaidOpen] = useState(false);
  const matcher = useSearchMatcher(locale);
  const { t: tGame } = useTranslation('game');
  const allRaidOptions = useMemo(
    () =>
      uniqueRaidIds.map((raid) => {
        const mode = raid.Id.startsWith('E') ? tGame('eraid') : tGame('raid');
        const title = `${raid.Boss} (${formatLocations(raid.Location)})`;
        const meta = [raid.Id, raid.Date && day(raid.Date)].filter(Boolean).join(' · ');
        return {
          mode,
          title,
          meta,
          label: [mode, title, meta].join(' · '),
          id: raid.Id,
          // Defense-type colors of the raid's bosses, in boss order
          colors: getRaidTypeColors(allRaids.filter((r) => r.Id === raid.Id)),
        };
      }),
    [uniqueRaidIds, allRaids, tGame],
  );
  const selectedLabel = allRaidOptions.find((option) => option.id === selectedId)?.label ?? '';
  const raidOptions = useMemo(() => {
    const text = raidQuery?.trim().toLowerCase();
    return text ? allRaidOptions.filter((option) => matcher(option.label, text)) : allRaidOptions;
  }, [allRaidOptions, raidQuery, matcher]);

  // Get raid info for selected id (from allRaids which includes live + past)
  const raidInfo = useMemo(() => {
    if (!selectedId) return null;
    const raids = allRaids.filter((r) => r.Id === selectedId);
    return raids?.[0];
  }, [selectedId, allRaids]);

  const raidInfos = useMemo(() => {
    if (!selectedId) return [];
    return allRaids.filter((r) => r.Id === selectedId);
  }, [selectedId, allRaids]);

  const isGrandAssault = raidInfos[0]?.Id.startsWith('E');
  const requestedType = searchParams.get('type');
  const selectedType = isGrandAssault && raidInfos.some((raid) => raid.Type === requestedType) ? requestedType : null;

  // Back goes to the selected season's dashboard when it has one, in the view the link came from, otherwise to the season list
  const backParams = new URLSearchParams();
  if (searchParams.get('view') === 'detail') backParams.set('view', 'detail');
  if (selectedType) backParams.set('tab', selectedType);
  const backPath = selectedId !== null && dashboardIds.has(selectedId) ? `/dashboard/${server}/${selectedId}${backParams.size ? `?${backParams}` : ''}` : `/dashboard/${server}`;

  const updateSelection = (raid: string | null, type: string | null) => {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (raid) next.set('raid', raid);
        else next.delete('raid');
        if (type) next.set('type', type);
        else next.delete('type');
        return next;
      },
      { preventScrollReset: true },
    );
  };

  useEffect(() => {
    setLoading(true);
    fetchStudents(cdn(`/w/v2/${getLocaleShortName(locale)}.students.bin`))
      .then((studentJson) => {
        if (studentJson) setStudentData(studentJson);
      })
      .catch((err: unknown) => {
        console.error('Failed to load student data:', err);
      })
      .finally(() => setLoading(false));
  }, [locale]);

  return (
    <div className="py-4 px-4 sm:px-6">
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center gap-2 mb-6">
          <Link to={localeLink(locale, backPath)} className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded transition-colors">
            <HiOutlineChevronLeft className="w-5 h-5 text-neutral-600 dark:text-neutral-400" />
          </Link>
          <h1 className="text-2xl font-bold text-neutral-800 dark:text-neutral-100">
            {title} {t('videos_experimental')} <NotesTip label={title} notes={[t('videos_missing_note'), t('video_extraction_note')]} />
          </h1>
        </div>

        {/* Raid Selector */}
        <div className="flex flex-col gap-3">
          <label htmlFor="raid-select" className="text-sm ios-compact-14 font-semibold text-neutral-700 dark:text-neutral-200">
            {t('videos_select_raid')}
          </label>
          <SearchableDropdown
            inputId="raid-select"
            listboxId="raid-select-list"
            value={raidQuery ?? selectedLabel}
            onChange={setRaidQuery}
            isOpen={raidOpen}
            onOpenChange={(open) => {
              setRaidOpen(open);
              if (!open) setRaidQuery(null);
            }}
            placeholder={t('videos_select_raid_placeholder')}
            inputClassName="w-full rounded-lg border border-neutral-300 bg-white py-2 pl-4 pr-8 text-sm outline-none focus:border-blue-500 dark:border-neutral-600 dark:bg-neutral-900"
            items={raidOptions.map((option) => ({
              id: option.id,
              content: (
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs font-semibold dark:bg-neutral-800">{option.mode}</span>
                  <span className="flex min-w-0 items-center gap-2">
                    <span>{option.title}</span>
                    {option.colors.length > 0 && (
                      <span className="flex shrink-0 gap-1" aria-hidden>
                        {option.colors.map((color, i) => (
                          <span key={i} className="size-2.5 rounded-full" style={{ backgroundColor: color }} />
                        ))}
                      </span>
                    )}
                  </span>
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">{option.meta}</span>
                </span>
              ),
            }))}
            onSelectIndex={(index) => {
              const option = raidOptions[index];
              if (!option) return;
              updateSelection(option.id, null);
              setRaidQuery(null);
              setRaidOpen(false);
            }}
            itemClassName="flex min-h-9 w-full items-center gap-3 border-b border-neutral-100 px-3 py-1.5 text-left text-sm text-neutral-800 hover:bg-neutral-100 dark:border-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
            noResultsText={t('noResults')}
          />
        </div>

        {/* Boss Type Selector (Grand Assault only) */}
        {selectedId && isGrandAssault && (
          <nav className={`mt-4 ${tabTrackClass}`}>
            {raidInfos.map((r, i) => {
              const typeLabel = r.Type ? (type_translation[r.Type as keyof typeof type_translation]?.[getLocaleShortName(locale)] ?? r.Type) : r.Type;
              const isSelected = selectedType === r.Type;
              return (
                <BossTabButton
                  key={r.Type}
                  active={isSelected}
                  raidInfos={raidInfos}
                  id={`boss${i + 1}`}
                  name={typeLabel ?? ''}
                  onClick={() => updateSelection(selectedId, isSelected ? null : r.Type || null)}
                />
              );
            })}
          </nav>
        )}
      </div>

      <div className="h-4" aria-hidden="true" />

      {/* Content */}
      {!selectedId ? (
        <div className="text-center py-12 text-neutral-400">
          <p>{t('videos_select_boss')}</p>
        </div>
      ) : loading ? (
        <div className="min-h-[50vh] flex justify-center items-center text-2xl cursor-progress">{t_ui('loading')}</div>
      ) : raidInfo ? (
        <VideoPageView key={`${server}:${selectedId}`} raidInfo={raidInfo} server={server as GameServer} studentData={studentData} isGrandAssault={isGrandAssault} activeTab={selectedType || 'All'} />
      ) : (
        <div className="text-center py-12 text-neutral-400">{t_ui('loading')}</div>
      )}
    </div>
  );
}

export const handle: AppHandle = {
  preload: () => studentSheetPreloadLinks(),
};
