import React, { useEffect, useRef, useState } from 'react';
import type { ReportStudentData } from '../../../../types/raidReport';
import type { GameServer, RaidInfo } from '~/types/data';
import { useTranslation } from 'react-i18next';
import { HiOutlineFunnel } from 'react-icons/hi2';
import { MdTranslate } from 'react-icons/md';
import { useStudentFilterSearch } from '../../dashboard/useStudentFilterSearch';
import { FilterDialog } from '~/components/ui/FilterDialog';
import { VideoQuickControls, VideoAdvancedFilters } from './VideoFilterControls';
import { createStudentFilter } from '../../dashboard/studentFilter';
import { createVideoFilters, getActiveVideoFilterCount, getVideoPartyMembers, matchesVideoFilters, matchesVideoScore, type VideoFilterState, type VideoSort } from './videoFilters';
import type { Locale } from '~/utils/i18n/config';
import { Pagination } from '~/components/ui/Pagination';
import { usePagination } from '~/hooks/usePagination';
import { CheckboxSelect } from '~/components/ui/CheckboxSelect';
import { VideoStatsPanel } from './VideoStatsPanel';
import { useTitleDictionary } from './VideoTitle';
import { loadScheduleDataV2 } from '~/utils/calender.data.v2';
import { type RaidPeriod } from './videoUploadTiming';
import { useMergedVideos } from './useMergedVideos';
import { matchesScope, type VideoScope } from './videoMerge';
import { useJpRankStats } from './useJpRankStats';
import { VideoCard } from './VideoCard';
import { useGlobalStore } from '~/store/planner/useGlobalStore';
import { useIsHydrated } from '~/hooks/useIsHydrated';
import { useGachaPlannedPulls } from '~/hooks/useGachaPlannedPulls';
import { getCombatStyleRepresentativeId } from '~/utils/combatStyle';
import { Button } from '~/components/ui/Button';

// Multiples of 24 fill the 1-4 column grid evenly
const VIDEO_PAGE_SIZES = [24, 48, 96, 192];

export const VideoPageView: React.FC<{
  raidInfo: RaidInfo;
  server: GameServer;
  studentData: ReportStudentData;
  isGrandAssault: boolean;
  activeTab: string;
}> = ({ raidInfo, server, studentData, isGrandAssault, activeTab }) => {
  const raidPeriod = React.useMemo(() => {
    const id = `${raidInfo.Id.startsWith('E') ? 'eraid' : 'raid'}-${raidInfo.Id.slice(1)}`;
    return loadScheduleDataV2({ server, tracksToLoad: ['raid'] }).tracks.raid?.find((item) => item.id === id);
  }, [server, raidInfo.Id]);
  const { t } = useTranslation(['dashboard', 'mypage']);
  const referencePeriod = React.useCallback(
    (id: string, originServer: GameServer): RaidPeriod | undefined =>
      loadScheduleDataV2({ server: originServer, tracksToLoad: ['raid'] }).tracks.raid?.find((item) => item.id === `${id.startsWith('E') ? 'eraid' : 'raid'}-${id.slice(1)}`),
    [],
  );

  const { t: t_ui } = useTranslation('ui');
  const { i18n } = useTranslation('common');
  const locale = i18n.language as Locale;
  const merged = useMergedVideos(server, raidInfo.Id);
  const videoData = merged.loaded ? merged.videos : null;
  const loading = !merged.done;
  const [scope, setScope] = useState<VideoScope>('all');
  const [storedFilters, setFilters] = useState<VideoFilterState>(createVideoFilters);
  const growthPlans = useGlobalStore((state) => state.growthPlans);
  const isHydrated = useIsHydrated();
  const gachaPulls = useGachaPlannedPulls(server);
  // Students with a growth plan (recruited or planned) plus students planned in the gacha planner for this server;
  // null hides the recruited-only option (also before hydration, to match the server render).
  const myStudentIds = React.useMemo(() => {
    if (!isHydrated) return null;
    const ids = new Set(growthPlans.flatMap((plan) => (plan.studentId === null ? [] : [getCombatStyleRepresentativeId(plan.studentId)])));
    for (const [, students] of gachaPulls) for (const id of students) ids.add(getCombatStyleRepresentativeId(Number(id)));
    return ids.size > 0 ? ids : null;
  }, [growthPlans, gachaPulls, isHydrated]);
  const filters = React.useMemo(
    () => ({ ...storedFilters, targetTypeOnly: isGrandAssault && storedFilters.targetTypeOnly, recruitedOnly: myStudentIds !== null && storedFilters.recruitedOnly }),
    [storedFilters, isGrandAssault, myStudentIds],
  );
  const [sortBy, setSortBy] = useState<VideoSort>('score_desc');
  const resultsRef = useRef<HTMLDivElement>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [translateTitle, setTranslateTitle] = useState(true);
  const titleDict = useTitleDictionary(studentData, locale);
  // Scores are always placed in JP rankings: this season on the JP page, the linked JP season on the KR page.
  const { context: rankContext, parties: rankParties } = useJpRankStats(server, raidInfo, activeTab, merged.referenceRaidId, locale);

  const videoStudentCounts = React.useMemo(() => {
    if (!videoData) return new Map<number, number>();
    const map = new Map<number, number>();
    for (const v of videoData) {
      const seen = new Set<number>();
      for (const party of v.parties) {
        for (const s of party) {
          if (!seen.has(s.id)) {
            seen.add(s.id);
            map.set(s.id, (map.get(s.id) ?? 0) + 1);
          }
        }
      }
    }
    return map;
  }, [videoData]);

  // How often each student appears at each star (0 = grade missing), for the filter's star picker.
  // Counts follow every other active filter and leave out the student filter itself, like the other facet counts.
  const videoStudentStars = React.useMemo(() => {
    const stars = new Map<number, Map<number, number>>();
    const otherFilters = { ...filters, students: createStudentFilter() };
    for (const video of videoData ?? []) {
      if (!matchesScope(video, scope) || !matchesVideoFilters(video, otherFilters, activeTab, myStudentIds) || !matchesVideoScore(video, otherFilters)) continue;
      for (const party of getVideoPartyMembers(video)) {
        for (const member of party) {
          const counts = stars.get(member.id) ?? new Map<number, number>();
          counts.set(member.star, (counts.get(member.star) ?? 0) + 1);
          stars.set(member.id, counts);
        }
      }
    }
    return stars;
  }, [videoData, scope, filters, activeTab, myStudentIds]);

  const { studentNames, searchFn } = useStudentFilterSearch(studentData, locale, videoStudentCounts);
  const updateFilters = (patch: Partial<VideoFilterState>) => setFilters((current) => ({ ...current, ...patch }));
  const resetFilters = () => {
    setFilters(createVideoFilters());
    setScope('all');
  };
  const closeMobileFilters = () => setMobileFiltersOpen(false);
  const closeAndShowResults = () => {
    closeMobileFilters();
    requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ block: 'start' }));
  };

  useEffect(() => {
    const media = window.matchMedia('(min-width: 640px)');
    const closeOnDesktop = () => {
      if (media.matches) setMobileFiltersOpen(false);
    };
    media.addEventListener('change', closeOnDesktop);
    return () => media.removeEventListener('change', closeOnDesktop);
  }, []);

  // Apply score bounds after the remaining filters.
  const videosBeforeScoreFilter = React.useMemo(
    () => (videoData ?? []).filter((video) => matchesScope(video, scope) && matchesVideoFilters(video, filters, activeTab, myStudentIds)),
    [videoData, scope, filters, activeTab, myStudentIds],
  );
  const filteredVideos = React.useMemo(() => videosBeforeScoreFilter.filter((video) => matchesVideoScore(video, filters)), [videosBeforeScoreFilter, filters]);

  // Per-origin facet counts: apply every filter except the scope itself.
  const scopeCounts = React.useMemo(() => {
    let current = 0;
    let reference = 0;
    for (const video of videoData ?? []) {
      if (!matchesVideoFilters(video, filters, activeTab, myStudentIds) || !matchesVideoScore(video, filters)) continue;
      if (video.isReference) reference += 1;
      else current += 1;
    }
    return { current, reference };
  }, [videoData, filters, activeTab, myStudentIds]);

  // Cross-server videos are never part of this season's statistics.
  const statsVideos = React.useMemo(() => filteredVideos.filter((video) => !video.isReference), [filteredVideos]);

  const sortedVideos = React.useMemo(() => {
    return [...filteredVideos].sort((a, b) => {
      // Videos without a score always go last. Number(undefined) is NaN and would break the comparator.
      if (sortBy === 'score_desc' || sortBy === 'score_asc') {
        if (a.score == null || b.score == null) return Number(a.score == null) - Number(b.score == null);
        return sortBy === 'score_desc' ? b.score - a.score : a.score - b.score;
      }
      if (sortBy === 'upload_desc') return (b.timestamp || 0) - (a.timestamp || 0);
      // upload_asc
      return (a.timestamp || Number.MAX_VALUE) - (b.timestamp || Number.MAX_VALUE);
    });
  }, [filteredVideos, sortBy]);

  // Starts over from the first page whenever the result set (filters, sort) or the page size changes
  const { pageItems: pageVideos, currentPage, pageSize, setPageSize, goToPage, loadMore } = usePagination(sortedVideos, VIDEO_PAGE_SIZES);
  const scrollToResults = () => requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ block: 'start' }));
  const changePage = (next: number) => {
    goToPage(next);
    scrollToResults();
  };

  const difficulties = React.useMemo(() => {
    if (!videoData) return ['All'];
    const set = new Set<string>();
    for (const v of videoData) {
      if (v.difficulty) set.add(v.difficulty);
    }
    const order = ['Lunatic', 'Torment', 'Insane', 'Extreme', 'Hardcore', 'Veryhard', 'Hard', 'Normal'];
    const sorted = Array.from(set).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    return ['All', ...sorted];
  }, [videoData]);

  // Facet counts per difficulty: apply every filter except the difficulty itself.
  const difficultyCounts = React.useMemo(() => {
    const map = new Map<string, number>([['All', 0]]);
    for (const video of videoData ?? []) {
      if (!matchesScope(video, scope) || !matchesVideoFilters(video, { ...filters, difficulty: 'All' }, activeTab, myStudentIds) || !matchesVideoScore(video, filters)) continue;
      map.set('All', (map.get('All') ?? 0) + 1);
      if (video.difficulty) map.set(video.difficulty, (map.get(video.difficulty) ?? 0) + 1);
    }
    return map;
  }, [videoData, scope, filters, activeTab, myStudentIds]);

  const activeFilterCount = getActiveVideoFilterCount(filters) + (scope !== 'all' ? 1 : 0);
  const advancedProps = {
    filters,
    isGrandAssault,
    hasMyStudents: myStudentIds !== null,
    onChange: updateFilters,
    studentNames,
    starOptions: videoStudentStars,
    searchFn,
    usageCounts: videoStudentCounts,
    serverControl: merged.referenceRaidId ? (
      <div className="flex min-h-9 items-center gap-2 text-sm text-neutral-700 dark:text-neutral-200 sm:min-h-7">
        <span>{t('videos_scope_label')}</span>
        <CheckboxSelect<VideoScope>
          ariaLabel={t('videos_scope_label')}
          options={[
            { value: server === 'jp' ? 'current' : 'reference', label: 'JP', count: server === 'jp' ? scopeCounts.current : scopeCounts.reference },
            { value: server === 'kr' ? 'current' : 'reference', label: 'GL·KR', count: server === 'kr' ? scopeCounts.current : scopeCounts.reference },
          ]}
          selectedValues={new Set<VideoScope>(scope === 'all' ? ['current', 'reference'] : scope === 'none' ? [] : [scope])}
          onChange={(values) => {
            if (values.has('current') && values.has('reference')) setScope('all');
            else if (values.has('current')) setScope('current');
            else if (values.has('reference')) setScope('reference');
            else setScope('none');
          }}
          buttonClassName="flex min-h-9 min-w-32 items-center justify-between gap-2 border border-neutral-300 bg-white px-2 text-base text-neutral-900 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 sm:min-h-7 sm:text-sm"
        />
      </div>
    ) : undefined,
  };
  const quickProps = { difficulty: filters.difficulty, sortBy, difficulties, difficultyCounts, onDifficultyChange: (difficulty: string) => updateFilters({ difficulty }), onSortChange: setSortBy };

  if (isGrandAssault && activeTab === 'All') {
    return (
      <div className="min-h-[50vh] flex items-center justify-center">
        <div className="text-center">
          <p className="text-lg text-neutral-600 dark:text-neutral-300">{t('videos_select_boss')}</p>
        </div>
      </div>
    );
  }

  if (!loading && (!videoData || videoData.length === 0)) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center">
        <div className="text-lg text-neutral-400">{t('videos_empty')}</div>
      </div>
    );
  }

  return (
    <div className="w-full space-y-4 text-sm">
      <div className="sticky top-14 z-10 bg-neutral-50 py-2 dark:bg-neutral-900 sm:hidden">
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 max-[359px]:grid-cols-[minmax(0,1fr)_auto]">
          <VideoQuickControls {...quickProps} />
          <button
            type="button"
            aria-label={t_ui('filter')}
            title={t_ui('filter')}
            aria-haspopup="dialog"
            aria-expanded={mobileFiltersOpen}
            onClick={() => setMobileFiltersOpen(true)}
            className="relative flex h-9 w-9 items-center justify-center rounded-control bg-ba-btn-gray text-neutral-950 max-[359px]:col-start-2 max-[359px]:row-start-1"
          >
            <HiOutlineFunnel className="h-5 w-5" aria-hidden="true" />
            {activeFilterCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-ba-btn-blue text-[10px] font-semibold">{activeFilterCount}</span>
            )}
          </button>
        </div>
      </div>
      <div className="hidden space-y-2 border border-neutral-200 bg-white p-3 dark:border-neutral-700 dark:bg-neutral-800 sm:sticky sm:top-14 sm:z-10 sm:block">
        <VideoAdvancedFilters {...advancedProps} quickControls={<VideoQuickControls {...quickProps} />} />
      </div>
      <FilterDialog
        open={mobileFiltersOpen}
        onClose={closeMobileFilters}
        title={t_ui('filter')}
        onReset={resetFilters}
        resetDisabled={activeFilterCount === 0}
        resetLabel={t_ui('resetAll')}
        doneLabel={t('videos_view_results', { count: filteredVideos.length })}
        onDone={closeAndShowResults}
        fitVisualViewport
      >
        <VideoAdvancedFilters {...advancedProps} resultsPresentation="inline" quickControls={<VideoQuickControls {...quickProps} />} />
      </FilterDialog>
      <div ref={resultsRef} className="scroll-mt-44 space-y-2 sm:scroll-mt-64">
        <div className="flex flex-wrap items-center justify-between gap-2 text-neutral-600 dark:text-neutral-300">
          <span aria-live="polite">
            {filteredVideos.length} / {videoData?.length ?? 0}
          </span>
          <div className="flex items-center gap-2">
            {activeFilterCount > 0 && (
              <button type="button" onClick={resetFilters} className="min-h-9 sm:min-h-7 px-2">
                {t_ui('resetAll')}
              </button>
            )}
            {titleDict && (
              <label className="flex min-h-9 sm:min-h-7 cursor-pointer items-center gap-2">
                <input type="checkbox" className="h-4 w-4" checked={translateTitle} onChange={(event) => setTranslateTitle(event.target.checked)} />
                <span className="flex items-center gap-1">
                  <MdTranslate size={14} aria-hidden="true" />
                  {t('videos_translate_title')}
                </span>
              </label>
            )}
          </div>
        </div>
      </div>

      {/* Stats panel */}
      {statsVideos.length > 0 && (
        <div className="space-y-2">
          {merged.referenceRaidId && <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('videos_stats_server', { server: server === 'jp' ? 'JP' : 'GL·KR' })}</p>}
          <VideoStatsPanel videos={statsVideos} studentData={studentData} raidInfo={raidInfo} server={server} />
        </div>
      )}

      {/* Video Grid */}
      <>
        {loading && !videoData ? (
          <div className="py-10 text-sm text-neutral-400 dark:text-neutral-500">Loading</div>
        ) : sortedVideos.length > 0 ? (
          <div className="space-y-4">
            <Pagination currentPage={currentPage} totalItems={sortedVideos.length} itemsPerPage={pageSize} showmoreBtn={false} className="" onPageChange={changePage} />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-0 sm:gap-4 divide-y divide-neutral-300 dark:divide-neutral-600 sm:divide-y-0">
              {pageVideos.map((video) => (
                <VideoCard
                  key={video.url}
                  video={video}
                  studentData={studentData}
                  locale={locale}
                  raidPeriod={video.isReference && video.origin ? referencePeriod(video.origin.raidId, video.origin.server) : raidPeriod}
                  raidInfo={raidInfo}
                  server={server}
                  titleDict={translateTitle ? titleDict : null}
                  descriptionDict={titleDict}
                  rankContext={rankContext}
                  rankParties={rankParties}
                />
              ))}
            </div>
            <Pagination
              currentPage={currentPage}
              totalItems={sortedVideos.length}
              itemsPerPage={pageSize}
              showmoreBtn
              className=""
              pageSizeOptions={VIDEO_PAGE_SIZES}
              onPageChange={changePage}
              onItemsPerPageChange={setPageSize}
              onLoadMore={loadMore}
              onScrollToTop={scrollToResults}
            />
          </div>
        ) : (
          <div className="space-y-2 py-12 text-center text-neutral-500 dark:text-neutral-400">
            <p>{t_ui('noResults')}</p>
            <Button onClick={resetFilters} size="md">
              {t_ui('resetAll')}
            </Button>
          </div>
        )}
      </>
    </div>
  );
};
