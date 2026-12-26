//'use client';

import { useScheduleDay } from '~/utils/displayTime';
import { lazy, Suspense, useState, useMemo, useEffect, useRef } from 'react';
import 'rc-slider/assets/index.css';
import type { GameServer, RaidInfo } from '~/types/data';
import { GAMESERVER_LIST } from '~/types/data';
import { difficultyInfo } from '~/components/raid/Difficulty';
import { countRaidsByBossType, countRaidsByDifficulty, countRaidsByKind } from '~/features/raid-stats/charts/raidFacetCounts';
import { CheckboxSelect, type CheckboxSelectOption } from '~/components/ui/CheckboxSelect';
import { useTranslation } from 'react-i18next';
import { FiChevronDown, FiChevronUp } from 'react-icons/fi';
import { getTerrainLabel } from '~/components/raid/teran';
import { InfoTip } from '~/components/ui/InfoTip';
import { SegmentedToggle } from '~/components/ui/SegmentedToggle';
import TooltipSlider from '~/components/ui/TooltipSlider';
import { raidToStringDated, raidToStringTsx, type_translation_sorted, typecolor, useRaidDateSetting } from '~/components/raid/raidToString';
import { useDataCache } from '~/hooks/cache';
import type { Route } from './+types/ranking';
import { useLoaderData, type LoaderFunctionArgs } from 'react-router';
import type { AppHandle } from '~/types/link';
import { getLocaleShortName, gameDataFor, type Locale } from '~/utils/i18n/config';
import { createLinkHreflang, createMetaDescriptor } from '~/components/shell/head';

import { latestOnlyRaids, processRankingData, type ProcessRankingInput } from '~/features/raid-stats/charts/ranking/processRankingData';
import { RaidPicker, type RaidPickerOption } from '~/features/raid-stats/charts/ranking/RaidPicker';
import { matchesRaidKind, type RaidKindSelect } from '~/features/raid-stats/charts/raidKind';
import { BOSS_TYPES, getRaidArmorTypes, getBossTypeOptions, matchesBossType, type BossType, type BossTypeSelect } from '~/features/raid-stats/charts/bossType';
import { RankingChart } from '~/features/raid-stats/charts/ranking/chart';
import { useView3d } from '~/features/raid-stats/charts/view3d';
import { ClientOnly } from '~/components/common/ClientOnly';
import { PlayIcon, StopIcon } from '~/components/common/SvgIcons';
import { PageHeader } from '~/components/ui/PageHeader';
import { getInstance } from '~/middleware/i18next';
import { cdn } from '~/utils/cdn';
import { CACHE_CONTROL_CONFIG } from '~/utils/cacheControl';
import { getCurrentGlobalraid } from '~/data/globalRaidDates';
import { type RecruitTypeFilter, type RankStudent, type TacticRoleFilter, type RawRatingData } from '~/features/raid-stats/charts/ranking/types';
import { studentSheetPreloadLinks } from '~/utils/iconSheet';
import { alignCappedRanking, RANKING_LIMITS, type CappedRankingData, type RankingLimit } from '~/features/raid-stats/charts/ranking/rankLimits';
import { Select } from '~/components/ui/Select';

export { shouldRevalidateExceptView3d as shouldRevalidate } from '~/features/raid-stats/charts/view3d';

// Loaded only when opened; it fetches three.js from the CDN itself
const Ranking3D = lazy(() => import('~/features/raid-stats/charts/ranking/Ranking3D.client'));

export function loader({ context, params }: LoaderFunctionArgs) {
  const { server } = params;
  if (!server || !GAMESERVER_LIST.includes(server as GameServer)) {
    throw new Response('Not Found', { status: 404 });
  }
  const g_server = server as GameServer;
  const i18n = getInstance(context);
  return {
    siteTitle: i18n.t('common:title'),
    title: i18n.t('ui:ranking'),
    description: i18n.t('charts:ranking.description1'),
    server: g_server,
  };
}

export const links: Route.LinksFunction = () => {
  return [];
};

export function meta({ loaderData }: Route.MetaArgs) {
  return createMetaDescriptor(loaderData.title + ' | ' + loaderData.siteTitle, loaderData.description, '/img/1.webp');
}

export const handle: AppHandle = {
  preload: (data, routeMatch) => {
    const dataObj = data as Record<string, unknown>;
    // Create a link dynamically using the return value (data) of the root loader
    const pathname = routeMatch?.pathname || '';
    const match = pathname.match(/\/charts\/([a-zA-Z]{2})\//);
    if (!match || !GAMESERVER_LIST.includes(match[1] as GameServer)) return [];
    const server = match[1] as GameServer;
    const locale = dataObj?.locale;
    if (!locale || typeof locale !== 'string') return [];
    const localeTyped = locale as Locale;

    return [
      ...studentSheetPreloadLinks(),
      {
        rel: 'preload',
        href: cdn(`/w/v2/${server}/play_rate_rank.bin`),
        crossOrigin: 'anonymous',
        as: 'fetch',
      },
      {
        rel: 'preload',
        href: cdn(`/w/v2/${gameDataFor(localeTyped).stats}.students.bin`),
        as: 'fetch',
        crossOrigin: 'anonymous',
      },
      {
        rel: 'preload',
        href: cdn(`/w/v2/${server}/${gameDataFor(localeTyped).stats}.raid_info.bin`),
        as: 'fetch',
        crossOrigin: 'anonymous',
      },
      ...createLinkHreflang(`/charts/${server}/ranking`),
    ];
  },
};

export function headers({}: Route.HeadersArgs) {
  if (process.env.NODE_ENV === 'production')
    return {
      'Cache-Control': CACHE_CONTROL_CONFIG,
    };
}

export default function RankingChartPage() {
  const day = useScheduleDay();
  const gmt9 = useRaidDateSetting();
  const [isRelativeMode, setIsRelativeMode] = useState<boolean>(false);
  const [rawRatingData, setRawRatingData] = useState<RawRatingData>({});
  const [studentMap, setStudentMap] = useState<Record<number, RankStudent>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [rankLimit, setRankLimit] = useState<RankingLimit>('platinum');
  const [cappedResult, setCappedResult] = useState<{ key: string; data: CappedRankingData | null }>();
  const [displayMode, setDisplayMode] = useState<'total' | 'average'>('average');

  const [selectedSquadType, setSelectedSquadType] = useState<string>('All');
  const [selectedTacticRoles, setSelectedTacticRoles] = useState<Set<TacticRoleFilter>>(new Set(['All']));
  const [selectedStudentType, setSelectedStudentType] = useState<string>('All');
  const [selectedRecruitTypes, setSelectedRecruitTypes] = useState<Set<RecruitTypeFilter>>(new Set(['All']));
  const [allStudents, setAllStudents] = useState<Record<string, RankStudent>>({});
  const [raidInfo, setraidInfo] = useState<RaidInfo[]>([]);

  const glFutureIndex = useMemo(() => {
    const r = getCurrentGlobalraid()[0];
    // console.log('r', r);
    const s = r.startsWith('R') ? Number(r.substring(1)) * 4 - 211 : Number(r.substring(1)) * 4 + 10;
    return s;
  }, []);
  const [selectedRaidIds, setSelectedRaidIds] = useState<number[]>([0, 134]);
  const [selectedDifficulties, setSelectedDifficulties] = useState<Set<string>>(new Set(['All']));
  const [selectedBossTypes, setSelectedBossTypes] = useState<Set<BossTypeSelect>>(new Set(['All']));
  const [selectedRaidKind, setSelectedRaidKind] = useState<Set<RaidKindSelect>>(new Set(['All']));
  const [weightGrandAssault, setWeightGrandAssault] = useState(false);
  const [latestOnly, setLatestOnly] = useState(false);
  const [studentReview, setStudentReview] = useState(false);
  const [showLatestTable, setShowLatestTable] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const currentLocale = useTranslation().i18n.language as Locale;
  const { t, i18n } = useTranslation('charts', { keyPrefix: 'ranking' });
  const { t: t_raids } = useTranslation('raidInfo');
  const { t: t_ui } = useTranslation('ui');
  const { t: t_g } = useTranslation('game');
  const { t: t_rank } = useTranslation('charts', { keyPrefix: 'heatmap.control.displayOptions' });
  const locale = i18n.language as Locale;

  const { server } = useLoaderData<typeof loader>();

  // Create a ref for the SVG container
  const containerRef = useRef<HTMLDivElement>(null);
  // State to hold the dynamic width of the SVG container
  const [svgWidth, setSvgWidth] = useState(800); // window.innerWidth - 50

  const fetchData = useDataCache<RawRatingData>();
  const fetchStudents = useDataCache<Record<string, RankStudent>>();
  const fetchRaids = useDataCache<RaidInfo[]>();
  const fetchCappedRanking = useDataCache<CappedRankingData>();
  const cappedPath = rankLimit === 'platinum' ? null : `/ranking-data/${server}-${rankLimit}.bin`;

  useEffect(() => {
    // Function to get the current container width
    const updateWidth = () => {
      if (containerRef.current) {
        setSvgWidth(containerRef.current.offsetWidth);
      }
    };

    // Set initial width
    updateWidth();
    setSvgWidth(Math.min(window.innerWidth, 1280) - (window.innerWidth < 640 ? 32 : 48));

    // Add event listener for window resize
    window.addEventListener('resize', updateWidth);

    // Clean up event listener
    return () => {
      window.removeEventListener('resize', updateWidth);
    };
  }, []);

  useEffect(() => {
    const fetchDataAndStudents = async () => {
      try {
        const [ratings, students, raids] = await Promise.all([
          fetchData(cdn(`/w/v2/${server}/play_rate_rank.bin`), (res) => res.json() as unknown as Promise<RawRatingData>),
          fetchStudents(cdn(`/w/v2/${gameDataFor(currentLocale).stats}.students.bin`), (res) => res.json() as unknown as Promise<Record<string, RankStudent>>),
          fetchRaids(cdn(`/w/v2/${server}/${gameDataFor(currentLocale).stats}.raid_info.bin`), (res) => res.json() as unknown as Promise<RaidInfo[]>),
        ]);

        setAllStudents(students);

        const nameMap: Record<number, RankStudent> = {};
        for (const key in students) {
          const studentId = parseInt(key, 10);
          if (!isNaN(studentId)) {
            nameMap[studentId] = students[key];
          }
        }

        setStudentMap(nameMap);
        setRawRatingData(ratings);
        setraidInfo(raids);
        setSelectedRaidIds([locale == 'ja' || server == 'kr' ? 0 : glFutureIndex, raids.length - 1]);
      } catch (error) {
        console.error('Error fetching data:', error);
      } finally {
        setLoading(false);
      }
    };
    void fetchDataAndStudents();
  }, [fetchData, fetchStudents, fetchRaids, currentLocale, server, locale, glFutureIndex]);

  useEffect(() => {
    if (!cappedPath) return;
    let active = true;
    void fetchCappedRanking(cappedPath, (res) => res.json(), false).then(
      (data) => {
        if (active) setCappedResult({ key: cappedPath, data });
      },
      () => {
        if (active) setCappedResult({ key: cappedPath, data: null });
      },
    );
    return () => {
      active = false;
    };
  }, [cappedPath, fetchCappedRanking]);

  const cappedData = cappedPath && cappedResult?.key === cappedPath ? cappedResult.data : undefined;
  const cappedRanking = useMemo(() => (cappedData ? alignCappedRanking(cappedData, raidInfo) : null), [cappedData, raidInfo]);
  const filteredRatingData = rankLimit === 'platinum' ? rawRatingData : cappedRanking?.counts;

  const rankingInput = useMemo<ProcessRankingInput | null>(
    () =>
      filteredRatingData
        ? {
            rawRatingData: filteredRatingData,
            rankLimit: rankLimit === 'platinum' ? undefined : rankLimit,
            allStudents,
            selectedRaidIds,
            displayMode,
            selectedSquadType,
            selectedTacticRoles,
            selectedRecruitTypes,
            selectedDifficulties,
            selectedBossTypes,
            selectedRaidKind,
            weightGrandAssault,
            latestOnly,
            raidInfo,
            selectedStudentType,
            studentMap,
            isRelativeMode,
            svgWidth,
          }
        : null,
    [
      filteredRatingData,
      rankLimit,
      allStudents,
      selectedRaidIds,
      displayMode,
      selectedSquadType,
      selectedTacticRoles,
      selectedRecruitTypes,
      selectedDifficulties,
      selectedBossTypes,
      selectedRaidKind,
      weightGrandAssault,
      latestOnly,
      raidInfo,
      selectedStudentType,
      studentMap,
      isRelativeMode,
      svgWidth,
    ],
  );
  const processedData = useMemo(() => (rankingInput ? processRankingData(rankingInput) : []), [rankingInput]);
  const view3d = useView3d();

  // Create marks for the slider
  // const raidIds = Object.keys(raidInfo).map(Number).filter(id => !isNaN(id));

  // Nothing to weight when only total assaults are shown
  const onlyTotalAssault = !selectedRaidKind.has('All') && !selectedRaidKind.has('grand');
  const kindRaidInfo = useMemo(() => raidInfo.filter((raid) => matchesRaidKind(raid, selectedRaidKind)), [raidInfo, selectedRaidKind]);
  const kindCounts = useMemo(() => countRaidsByKind(raidInfo, selectedDifficulties, selectedBossTypes), [raidInfo, selectedDifficulties, selectedBossTypes]);
  const difficultyCounts = useMemo(() => countRaidsByDifficulty(kindRaidInfo, selectedBossTypes), [kindRaidInfo, selectedBossTypes]);
  const bossTypeCounts = useMemo(() => countRaidsByBossType(kindRaidInfo, selectedDifficulties), [kindRaidInfo, selectedDifficulties]);
  const bossTypeOptions = useMemo(() => getBossTypeOptions(locale).map((option) => ({ ...option, count: bossTypeCounts.get(option.value) ?? 0 })), [locale, bossTypeCounts]);

  // Student counts per role / recruit type: apply the squad type and the other student filter, but not the facet's own selection.
  const { roleCounts, recruitCounts } = useMemo(() => {
    const roles = new Map<string, number>([['All', 0]]);
    const recruits = new Map<string, number>([['All', 0]]);
    for (const student of Object.values(allStudents)) {
      if (selectedSquadType !== 'All' && student.SquadType !== selectedSquadType) continue;
      const recruit = String(student.IsLimited ?? 0);
      if (selectedRecruitTypes.has('All') || selectedRecruitTypes.has(recruit as RecruitTypeFilter)) {
        roles.set('All', (roles.get('All') ?? 0) + 1);
        roles.set(student.TacticRole, (roles.get(student.TacticRole) ?? 0) + 1);
      }
      if (selectedTacticRoles.has('All') || selectedTacticRoles.has(student.TacticRole)) {
        recruits.set('All', (recruits.get('All') ?? 0) + 1);
        recruits.set(recruit, (recruits.get(recruit) ?? 0) + 1);
      }
    }
    return { roleCounts: roles, recruitCounts: recruits };
  }, [allStudents, selectedSquadType, selectedRecruitTypes, selectedTacticRoles]);

  const difficultiesToShow = selectedDifficulties.has('All') ? new Set(difficultyInfo.filter((d) => d.name !== 'Extreme').map((d) => d.name)) : selectedDifficulties;

  const filteredRaidInfoByDifficulty = raidInfo
    .map((raid, index) => ({ ...raid, index }))
    .filter((raid) => {
      if (!matchesRaidKind(raid, selectedRaidKind)) return false;
      if (!matchesBossType(raid, selectedBossTypes)) return false;
      for (const difficulty of difficultiesToShow) {
        if (difficulty in raid.Cnt) return true;
      }
      return false;
    });

  // A capped file can lag behind the newest raids; draw the covered ones and say how many were left out
  const rangeRaids = filteredRaidInfoByDifficulty.filter(({ index }) => index >= selectedRaidIds[0] && index <= selectedRaidIds[1]);
  const uncoveredRaids = cappedRanking ? rangeRaids.filter(({ index }) => !cappedRanking.coveredBoards.has(index)).length : 0;
  const cappedUnavailable = cappedData === null || (cappedRanking !== null && rangeRaids.length > 0 && uncoveredRaids === rangeRaids.length);

  // Seasons the "latest only" option counts, and those it leaves out, so the basis is visible
  const latestBasis = useMemo(
    () => (latestOnly ? latestOnlyRaids({ raidInfo, selectedRaidIds, difficultiesToInclude: difficultiesToShow, selectedBossTypes, selectedRaidKind }) : null),
    [latestOnly, raidInfo, selectedRaidIds, difficultiesToShow, selectedBossTypes, selectedRaidKind],
  );

  // One row per boss and terrain, one column per armor type; a cell holds the season that counts and the earlier ones it replaced
  const latestRows = useMemo(() => {
    if (!latestBasis) return [];
    const rows = new Map<string, { boss: string; locations: string[]; cells: Map<BossType, { kept: RaidInfo; dropped: RaidInfo[] }[]> }>();
    for (const { indexes } of latestBasis.groups) {
      const keptRaid = raidInfo[indexes[indexes.length - 1]];
      const locations = Array.isArray(keptRaid.Location) ? keptRaid.Location : [keptRaid.Location];
      const boss = keptRaid.Boss;
      const key = `${boss}|${[...locations].sort().join(',')}`;
      const row = rows.get(key) ?? { boss, locations, cells: new Map<BossType, { kept: RaidInfo; dropped: RaidInfo[] }[]>() };
      rows.set(key, row);
      for (const type of getRaidArmorTypes(keptRaid)) {
        row.cells.set(type, [...(row.cells.get(type) ?? []), { kept: keptRaid, dropped: indexes.slice(0, -1).map((index) => raidInfo[index]) }]);
      }
    }
    // Sorted by boss name, then terrain
    const terrainOf = (locations: string[]) => locations.map((location) => getTerrainLabel(location, locale)).join(' / ');
    return [...rows.values()].sort((a, b) => a.boss.localeCompare(b.boss, locale.replace('_', '-')) || terrainOf(a.locations).localeCompare(terrainOf(b.locations), locale.replace('_', '-')));
  }, [latestBasis, raidInfo, locale]);

  const toFilteredRaidId = (origID: number) => {
    for (let i = 0; i < filteredRaidInfoByDifficulty.length; i++) {
      const raid = filteredRaidInfoByDifficulty[i];
      if (raid.index >= origID) return i;
    }
    return filteredRaidInfoByDifficulty.length - 1;
  };

  const labelMap: Record<number, React.ReactNode> = filteredRaidInfoByDifficulty.reduce<Record<number, React.ReactNode>>((map, raid) => {
    map[raid.index] = raidToStringDated(raid, locale, gmt9);
    return map;
  }, {});

  const pickerOptions: RaidPickerOption[] = filteredRaidInfoByDifficulty.map((raid) => ({
    index: raid.index,
    text: `${raid.Id} ${raidToStringDated(raid, locale, gmt9)}`,
    label: (
      <>
        <span className="font-bold text-blue-600 dark:text-blue-400">{raid.Id}</span> {raidToStringDated(raid, locale, gmt9)}
      </>
    ),
  }));

  // Keep the range ordered by moving the opposite handle when the handles would cross
  const pickStart = (next: number) => setSelectedRaidIds([next, Math.max(next, selectedRaidIds[1])]);
  const pickEnd = (next: number) => setSelectedRaidIds([Math.min(next, selectedRaidIds[0]), next]);

  const markMap: Record<number, React.ReactNode> = filteredRaidInfoByDifficulty.reduce<Record<number, React.ReactNode>>((map, raid) => {
    map[raid.index] = ' ';
    return map;
  }, {});

  // animation
  useEffect(() => {
    // The 3D view covers the play button, so the playback waits until it is closed
    if (!isPlaying || view3d.isOpen || !filteredRaidInfoByDifficulty.length) {
      return;
    }

    const maxIndex = filteredRaidInfoByDifficulty[filteredRaidInfoByDifficulty.length - 1].index;

    const interval = setInterval(() => {
      setSelectedRaidIds((prevIds) => {
        if (prevIds[1] + 1 > maxIndex) {
          setIsPlaying(false);
          return prevIds;
        }
        return [prevIds[0] + 1, prevIds[1] + 1];
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isPlaying, view3d.isOpen, filteredRaidInfoByDifficulty]);

  return (
    <div data-component-name="RankingChartPage" className="flex flex-col items-center justify-center py-6">
      <div className="w-full mx-auto p-4 sm:p-6 pt-0 sm:pt-0 bg-neutral-50 dark:bg-neutral-900  transition-colors duration-300">
        <PageHeader title={`${t('title')} (${server.toUpperCase()})`} description={t('description1')} />

        {/* Control groups: Configure reactive layouts using grids */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-3">
          {/* 1. Display Mode Section */}
          <div className="space-x-4">
            <h3 className="text-base mb-2 font-semibold text-neutral-800 dark:text-white">{t('control.display_mode')}</h3>
            <div className="flex flex-col sm:flex-row items-center gap-1">
              <div className="flex justify-between items-center w-full px-1 ">
                <SegmentedToggle
                  label={t('control.bar_option.name')}
                  options={[
                    { value: true, label: t_ui('max') },
                    {
                      value: false,
                      label: t('control.bar_option.absolute'),
                    },
                  ]}
                  value={isRelativeMode}
                  onChange={setIsRelativeMode}
                />
              </div>
              <div className="flex justify-between items-center w-full  px-1">
                <SegmentedToggle
                  label={t('control.sum_option.name')}
                  options={[
                    {
                      value: 'total',
                      label: t_ui('total'),
                    },
                    {
                      value: 'average',
                      label: t_ui('avg'),
                    },
                  ]}
                  value={displayMode}
                  onChange={setDisplayMode}
                />
              </div>
            </div>
          </div>

          {/* 2. Detailed Filter */}
          <div data-component-name="RankingChartPage_DetailedFilter" className="space-y-2">
            <h3 className="text-base font-semibold text-neutral-800 dark:text-white">{t_ui('filter')}</h3>
            <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:flex sm:flex-wrap sm:items-center sm:gap-x-4">
              <div className="flex flex-col items-start gap-1 min-w-0 sm:flex-row sm:items-center sm:gap-2 py-0.5">
                <label htmlFor="ranking-limit" className="text-sm font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                  {t_rank('rankLimit')}
                </label>
                <Select
                  id="ranking-limit"
                  value={rankLimit}
                  onChange={(event) => {
                    const next = RANKING_LIMITS.find((limit) => String(limit) === event.target.value);
                    setRankLimit(next ?? 'platinum');
                  }}
                  size="md"
                  className="w-full sm:w-auto"
                >
                  <option value="platinum">{t_rank('rankPlatinum')}</option>
                  {RANKING_LIMITS.map((limit) => (
                    <option key={limit} value={limit}>
                      {t_rank('rankTop', { rank: limit.toLocaleString(locale) })}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex flex-col items-start gap-1 min-w-0 sm:flex-row sm:items-center sm:gap-2 py-0.5">
                <label htmlFor="student-type-select" className="text-sm font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                  {t('control.rank')}
                </label>
                <Select id="student-type-select" value={selectedStudentType} onChange={(e) => setSelectedStudentType(e.target.value)} size="md" className="w-full sm:w-auto ios-compact-14">
                  <option value="All">{t_ui('all')}</option>
                  <option value="Normal">{t('control.rank_normal')}</option>
                  <option value="Helper">{t('control.rank_assist')}</option>
                </Select>
              </div>

              <div className="flex flex-col items-start gap-1 min-w-0 sm:flex-row sm:items-center sm:gap-2 py-0.5">
                <label htmlFor="squad-type-select" className="text-sm font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                  {t('control.squad_type')}
                </label>
                <Select id="squad-type-select" value={selectedSquadType} onChange={(e) => setSelectedSquadType(e.target.value)} size="md" className="w-full sm:w-auto ios-compact-14">
                  <option value="All">{t_ui('all')}</option>
                  <option value="Main">{t_g('squad_type.main')}</option>
                  <option value="Support">{t_g('squad_type.support')}</option>
                </Select>
              </div>

              <div className="flex flex-col items-start gap-1 min-w-0 sm:flex-row sm:items-center sm:gap-2 py-0.5">
                <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap">{t_g('difficulty')}</label>
                <CheckboxSelect
                  ariaLabel={t_g('difficulty')}
                  options={
                    difficultyInfo
                      .filter(({ name }) => name !== 'Extreme')
                      .map(({ name }) => ({ value: name, label: t_raids(name), count: difficultyCounts.get(name) ?? 0 })) satisfies CheckboxSelectOption<string>[]
                  }
                  selectedValues={selectedDifficulties}
                  onChange={(next) => setSelectedDifficulties(next.size === 0 ? new Set(['All']) : next)}
                  allOption={{ value: 'All', label: t_ui('all'), count: difficultyCounts.get('All') ?? 0 }}
                  className="w-full sm:w-32"
                />
              </div>

              <div className="flex flex-col items-start gap-1 min-w-0 sm:flex-row sm:items-center sm:gap-2 py-0.5">
                <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap">{t('control.tactic_role')}</label>
                <CheckboxSelect<TacticRoleFilter>
                  ariaLabel={t('control.tactic_role')}
                  options={
                    [
                      { value: 'DamageDealer', count: roleCounts.get('DamageDealer') ?? 0, label: t_g('tactic_roles.damageDealer') },
                      { value: 'Healer', count: roleCounts.get('Healer') ?? 0, label: t_g('tactic_roles.healer') },
                      { value: 'Supporter', count: roleCounts.get('Supporter') ?? 0, label: t_g('tactic_roles.supporter') },
                      { value: 'Tanker', count: roleCounts.get('Tanker') ?? 0, label: t_g('tactic_roles.tanker') },
                      { value: 'Vehicle', count: roleCounts.get('Vehicle') ?? 0, label: t_g('tactic_roles.vehicle') },
                    ] satisfies CheckboxSelectOption<TacticRoleFilter>[]
                  }
                  selectedValues={selectedTacticRoles}
                  onChange={(next) => setSelectedTacticRoles(next.size === 0 ? new Set(['All']) : next)}
                  allOption={{ value: 'All', label: t_ui('all'), count: roleCounts.get('All') ?? 0 }}
                  className="w-full sm:w-32"
                />
              </div>

              <div className="flex flex-col items-start gap-1 min-w-0 sm:flex-row sm:items-center sm:gap-2 py-0.5">
                <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap">{t('control.recruit_type')}</label>
                <CheckboxSelect<RecruitTypeFilter>
                  ariaLabel={t('control.recruit_type')}
                  options={
                    [
                      { value: '3', count: recruitCounts.get('3') ?? 0, label: t_g('fest') },
                      { value: '1', count: recruitCounts.get('1') ?? 0, label: t_g('limited') },
                      { value: '0', count: recruitCounts.get('0') ?? 0, label: t_g('recruitNormal') },
                      { value: '4', count: recruitCounts.get('4') ?? 0, label: t_g('recruitArchive') },
                      { value: '2', count: recruitCounts.get('2') ?? 0, label: t_g('recruitWelfare') },
                    ] satisfies CheckboxSelectOption<RecruitTypeFilter>[]
                  }
                  selectedValues={selectedRecruitTypes}
                  onChange={(next) => setSelectedRecruitTypes(next.size === 0 ? new Set(['All']) : next)}
                  allOption={{ value: 'All', label: t_ui('all'), count: recruitCounts.get('All') ?? 0 }}
                  className="w-full sm:w-32"
                />
              </div>

              <div className="flex flex-col items-start gap-1 min-w-0 sm:flex-row sm:items-center sm:gap-2 py-0.5">
                <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap">{t_g('boss_armor_type')}</label>
                <CheckboxSelect<BossTypeSelect>
                  ariaLabel={t_g('boss_armor_type')}
                  options={bossTypeOptions}
                  colorDotsInTrigger={false}
                  selectedValues={selectedBossTypes}
                  onChange={(next) => setSelectedBossTypes(next.size === 0 ? new Set(['All']) : next)}
                  allOption={{ value: 'All', label: t_ui('all'), count: bossTypeCounts.get('All') ?? 0 }}
                  className="w-full sm:w-32"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="mt-2 space-y-2">
          <button
            type="button"
            onClick={() => setShowMoreOptions((open) => !open)}
            aria-expanded={showMoreOptions}
            className="flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
          >
            {showMoreOptions ? t('control.less') : t('control.more')}
            {showMoreOptions ? <FiChevronUp aria-hidden="true" className="h-4 w-4" /> : <FiChevronDown aria-hidden="true" className="h-4 w-4" />}
          </button>
          {showMoreOptions && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-neutral-200 pt-2 dark:border-neutral-700">
              <div className="flex items-center gap-2 py-0.5">
                <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap">{t('control.raid_kind')}</label>
                <CheckboxSelect<RaidKindSelect>
                  ariaLabel={t('control.raid_kind')}
                  options={
                    [
                      { value: 'total', label: t_g('raid'), count: kindCounts.get('total') ?? 0 },
                      { value: 'grand', label: t_g('eraid'), count: kindCounts.get('grand') ?? 0 },
                    ] satisfies CheckboxSelectOption<RaidKindSelect>[]
                  }
                  selectedValues={selectedRaidKind}
                  onChange={(next) => setSelectedRaidKind(next.size === 0 ? new Set(['All']) : next)}
                  allOption={{ value: 'All', label: t_ui('all'), count: kindCounts.get('All') ?? 0 }}
                  className="w-32"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <label className={`flex items-center gap-1.5 text-sm ${onlyTotalAssault ? 'text-neutral-400 dark:text-neutral-600' : 'text-neutral-700 dark:text-neutral-300'}`}>
                  <input type="checkbox" checked={weightGrandAssault} disabled={onlyTotalAssault} onChange={(event) => setWeightGrandAssault(event.target.checked)} />
                  {t('control.grand_weight')}
                </label>
                <InfoTip label={t('control.grand_weight')} text={t('control.grand_weight_desc')} />
              </div>
              <div className="flex items-center gap-1.5">
                <label className="flex items-center gap-1.5 text-sm text-neutral-700 dark:text-neutral-300">
                  <input type="checkbox" checked={latestOnly} onChange={(event) => setLatestOnly(event.target.checked)} />
                  {t('control.latest_only')}
                </label>
              </div>
              <div className="flex items-center gap-1.5">
                <label className="flex items-center gap-1.5 text-sm text-neutral-700 dark:text-neutral-300">
                  <input type="checkbox" checked={studentReview} onChange={(event) => setStudentReview(event.target.checked)} />
                  {t('control.student_review')}
                </label>
              </div>
              {latestBasis && (
                <div className="w-full space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                  <button
                    type="button"
                    onClick={() => setShowLatestTable((open) => !open)}
                    aria-expanded={showLatestTable}
                    className="flex items-center gap-1 font-medium text-neutral-700 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white"
                  >
                    {t('control.latest_only_basis', { kept: latestBasis.kept.length, dropped: latestBasis.dropped.length })}
                    {showLatestTable ? <FiChevronUp aria-hidden="true" /> : <FiChevronDown aria-hidden="true" />}
                  </button>
                  {showLatestTable && (
                    <div className="overflow-x-auto rounded-md border border-neutral-200 dark:border-neutral-700">
                      <table className="w-full min-w-max border-collapse text-left">
                        <thead className="bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                          <tr>
                            <th className="px-2 py-1 font-medium">{t('control.latest_only_table.boss')}</th>
                            <th className="px-2 py-1 font-medium">{t('control.latest_only_table.terrain')}</th>
                            {BOSS_TYPES.map((type) => (
                              <th key={type} className="px-2 py-1 font-medium" style={{ color: typecolor[type] }}>
                                {type_translation_sorted[type][getLocaleShortName(locale)]}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {latestRows.map((row) => (
                            <tr key={`${row.boss}|${row.locations.join(',')}`} className="border-t border-neutral-200 dark:border-neutral-700">
                              <td className="px-2 py-1 text-neutral-800 dark:text-neutral-200">{row.boss}</td>
                              <td className="px-2 py-1 whitespace-nowrap">{row.locations.map((location) => getTerrainLabel(location, locale)).join(' / ')}</td>
                              {BOSS_TYPES.map((type) => (
                                <td key={type} className="px-2 py-1 whitespace-nowrap align-top">
                                  {row.cells.get(type)?.map(({ kept, dropped }) => (
                                    <div key={kept.Id}>
                                      <span className="font-bold text-blue-600 dark:text-blue-400">{kept.Id}</span> {day(kept.Date)}
                                      {dropped.length > 0 && (
                                        <span className="ml-1 text-neutral-400 line-through dark:text-neutral-500" title={t('control.latest_only_table.dropped')}>
                                          {dropped.map((raid) => raid.Id).join(', ')}
                                        </span>
                                      )}
                                    </div>
                                  )) ?? <span className="text-neutral-300 dark:text-neutral-600">-</span>}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <hr className="my-3 border-neutral-200 dark:border-neutral-700" />

        {/* 3. Raid Period Setting Slider Section */}
        <div data-component-name="RankingChartPage_Slider" className="w-full">
          <div className="flex justify-center items-center gap-x-3 mb-2">
            <h3 className="font-semibold text-neutral-800 dark:text-white select-none">{t_g('raid')}</h3>
            <button
              onClick={() => setIsPlaying(!isPlaying)}
              disabled={!filteredRaidInfoByDifficulty.length || selectedRaidIds[1] >= filteredRaidInfoByDifficulty[filteredRaidInfoByDifficulty.length - 1].index}
              className={`
                  w-5 h-5 flex items-center justify-center rounded-sm transition-colors duration-200
                  bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600
                  focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 dark:focus:ring-offset-neutral-900

                  ${
                    isPlaying
                      ? // Stop:
                        'text-blue-600 dark:text-blue-400'
                      : // Play
                        'text-neutral-600 dark:text-neutral-400'
                  }
                  disabled:bg-neutral-200 disabled:text-neutral-400 disabled:cursor-not-allowed
                  dark:disabled:bg-neutral-800 dark:disabled:text-neutral-600
                `}
              aria-label={isPlaying ? 'Stop' : 'Play'}
            >
              <span>{isPlaying ? <StopIcon /> : <PlayIcon />}</span>
            </button>
          </div>
          <div className="px-2 select-none [&_.rc-slider-dot]:hidden">
            <TooltipSlider
              range
              labelMap={labelMap}
              // min={0}
              min={filteredRaidInfoByDifficulty.length ? filteredRaidInfoByDifficulty[0].index : 0}
              // max={filteredRaidInfoByDifficulty.length - 1}
              max={filteredRaidInfoByDifficulty.length ? filteredRaidInfoByDifficulty[filteredRaidInfoByDifficulty.length - 1].index : 0}
              // defaultValue={selectedRaidIds.map(v => toFilteredRaidId(v))}
              value={selectedRaidIds}
              marks={markMap}
              step={null}
              onChange={(value) => {
                if (Array.isArray(value)) {
                  setSelectedRaidIds(value);
                }
              }}
            />
          </div>
          <div className="flex justify-between items-center text-xs sm:text-sm mt-3 text-neutral-600 dark:text-neutral-400">
            {filteredRaidInfoByDifficulty.length ? (
              <>
                <RaidPicker
                  options={pickerOptions}
                  value={filteredRaidInfoByDifficulty[toFilteredRaidId(selectedRaidIds[0])].index}
                  otherValue={filteredRaidInfoByDifficulty[toFilteredRaidId(selectedRaidIds[1])].index}
                  onSelect={pickStart}
                  align="left"
                  ariaLabel={t_ui('start')}
                >
                  {(chevron) => (
                    <div className="text-left flex flex-col sm:flex-row">
                      {/* <div className="font-bold text-blue-600 dark:text-blue-400 sm:inline">{raidInfo[selectedRaidIds[0]].Id}</div> */}
                      <div className="font-bold text-blue-600 dark:text-blue-400 flex items-center gap-0.5">
                        {filteredRaidInfoByDifficulty[toFilteredRaidId(selectedRaidIds[0])].Id}
                        {chevron}
                      </div>
                      {/* <div className="sm:ml-2 sm:inline">{raidToStringTsx(filteredRaidInfoByDifficulty[Math.max(filteredRaidInfoByDifficulty[0].index, selectedRaidIds[0])], locale, true)}</div> */}
                      <div className="sm:ml-2 sm:inline">{raidToStringTsx(filteredRaidInfoByDifficulty[toFilteredRaidId(selectedRaidIds[0])], locale, true, false, gmt9)}</div>
                    </div>
                  )}
                </RaidPicker>
                <div className="font-semibold text-neutral-800 dark:text-white px-2 whitespace-nowrap">
                  {/* {t('total_x', { 'x': selectedRaidIds[1] - selectedRaidIds[0] + 1 })} -  */}
                  {t('total_x').replace(
                    /{x}/,
                    `${((from: number, to: number) => {
                      if (!filteredRaidInfoByDifficulty.length) return 0;

                      const filteredMin = filteredRaidInfoByDifficulty[0].index;
                      if (from < filteredMin && to < filteredMin) return 0;

                      const filteredMax = filteredRaidInfoByDifficulty[filteredRaidInfoByDifficulty.length - 1].index;
                      if (from > filteredMax && to > filteredMax) return 0;

                      return toFilteredRaidId(to) - toFilteredRaidId(from) + 1;
                    })(selectedRaidIds[0], selectedRaidIds[1])}`,
                  )}
                  {/* {t('total_x')} */}
                </div>
                <RaidPicker
                  options={pickerOptions}
                  value={filteredRaidInfoByDifficulty[toFilteredRaidId(selectedRaidIds[1])].index}
                  otherValue={filteredRaidInfoByDifficulty[toFilteredRaidId(selectedRaidIds[0])].index}
                  onSelect={pickEnd}
                  align="right"
                  ariaLabel={t_ui('end')}
                >
                  {(chevron) => (
                    <div className="text-right flex flex-col sm:flex-row">
                      {/* <div className="font-bold text-blue-600 dark:text-blue-400">{raidInfo[selectedRaidIds[1]].Id}</div> */}
                      <div className="font-bold text-blue-600 dark:text-blue-400 flex items-center justify-end gap-0.5">
                        {filteredRaidInfoByDifficulty[toFilteredRaidId(selectedRaidIds[1])].Id}
                        {chevron}
                      </div>
                      {/* <div className="ml-2 sm:inline">{raidToStringTsx(filteredRaidInfoByDifficulty[Math.min(filteredRaidInfoByDifficulty[filteredRaidInfoByDifficulty.length-1].index, selectedRaidIds[1])], locale, true)}</div> */}
                      <div className="ml-2 sm:inline">{raidToStringTsx(filteredRaidInfoByDifficulty[toFilteredRaidId(selectedRaidIds[1])], locale, true, false, gmt9)}</div>
                    </div>
                  )}
                </RaidPicker>
              </>
            ) : (
              <> {t('total_x').replace(/{x}/, '0')}</>
            )}
          </div>
        </div>
      </div>

      {/* Attach the ref to the container div */}
      <div className="relative w-full bg-white p-4 sm:p-6 rounded-lg shadow-xl overflow-x-auto dark:bg-neutral-800 dark:shadow-xl transition-colors duration-300 dark:text-neutral-300">
        {loading || (cappedPath && cappedData === undefined) ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16">
            <div className="w-5 h-5 border-2 border-neutral-400 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-neutral-500 dark:text-neutral-400">{t_ui('loading')}</p>
          </div>
        ) : cappedUnavailable ? (
          <p role="status" className="py-8 text-center text-sm text-neutral-600 dark:text-neutral-400">
            {t('rankDataUnavailable')}
          </p>
        ) : (
          <>
            {uncoveredRaids > 0 && <p className="mb-3 text-xs text-amber-600 dark:text-amber-400">{t('rankDataPartial', { count: uncoveredRaids })}</p>}
            <RankingChart svgWidth={svgWidth} containerRef={containerRef} processedData={processedData} displayMode={displayMode} isRelativeMode={isRelativeMode} studentReview={studentReview} />
          </>
        )}
      </div>
      {view3d.isOpen && rankingInput && processedData.length > 0 && (
        <ClientOnly>
          <Suspense fallback={null}>
            <Ranking3D input={rankingInput} ranking={processedData} onClose={view3d.close} />
          </Suspense>
        </ClientOnly>
      )}
    </div>
  );
}
