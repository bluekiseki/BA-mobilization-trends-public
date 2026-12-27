import { SegmentedToggle } from '~/components/ui/SegmentedToggle';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/shallow';
import ChartControls from '~/features/raid-stats/charts/heatmap/ChartControls';
import ChartDataContainer from '~/features/raid-stats/charts/heatmap/ChartDataContainer';
import { Open3dButton } from '~/features/raid-stats/charts/heatmap/Open3dButton';
import { StudentNetworkGraphClient } from '~/features/raid-stats/charts/network/StudentNetworkGraphClient';
import { useChartControlsStore, useHeatmapReady } from '~/features/raid-stats/charts/chartControlsStore';
import { useDataCache } from '~/hooks/cache';
import { cdn } from '~/utils/cdn';
import { gameDataFor, type Locale } from '~/utils/i18n/config';
import { usageRaidInfoPath, type UsageRankLimit, type UsageRankSelection } from '~/utils/studentUsageAssets';
import type { RaidInfo, Student } from '~/types/data';

type UsageServer = 'jp' | 'kr';
const SERVERS: readonly UsageServer[] = ['jp', 'kr'];

// The mobilization statistics of one server. Keyed by server so switching starts from a clean chart state.
function UsageBody({
  studentId,
  server,
  rankFilter,
  rankLimit,
}: {
  studentId: number;
  server: UsageServer;
  rankFilter: { value: UsageRankSelection; onChange: (value: UsageRankSelection) => void };
  rankLimit: UsageRankLimit;
}) {
  const { t, i18n } = useTranslation('students');
  const locale = i18n.language as Locale;
  const fetchStudents = useDataCache<Record<string, Student>>();
  const fetchRaids = useDataCache<RaidInfo[]>();
  const [students, setStudents] = useState<Record<string, Student> | null>(null);
  const { setRaidInfo, setSelectedStudentId, setSelectedZValues, seasonsWithData, availableZValueCounter, isLoading, selectedDifficulties, selectedBossTypes, hideXThreshold } = useChartControlsStore(
    useShallow((state) => ({
      setRaidInfo: state.setRaidInfo,
      setSelectedStudentId: state.setSelectedStudentId,
      setSelectedZValues: state.setSelectedZValues,
      seasonsWithData: state.seasonsWithData,
      availableZValueCounter: state.availableZValueCounter,
      isLoading: state.isLoading,
      selectedDifficulties: state.selectedDifficulties,
      selectedBossTypes: state.selectedBossTypes,
      hideXThreshold: state.hideXThreshold,
    })),
  );
  // Student whose request has finished at least once; "no data" is only claimed after that
  const [loadedFor, setLoadedFor] = useState<number | null>(null);
  const sawLoading = useRef(false);
  const [raidsReady, setRaidsReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const short = gameDataFor(locale).stats;
    setLoadFailed(false);
    void Promise.all([fetchStudents(cdn(`/w/v2/${short}.students.bin`), (res: Response) => res.json()), fetchRaids(cdn(usageRaidInfoPath(server, locale)), (res) => res.json())])
      .then(([studentData, raidData]) => {
        if (cancelled) return;
        setStudents(studentData);
        setRaidInfo(raidData);
        setRaidsReady(true);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchStudents, fetchRaids, locale, server, setRaidInfo]);

  useEffect(() => {
    setSelectedStudentId(studentId);
    sawLoading.current = false;
    // Drop the previous student's selection; every grade is selected once this student's data arrives
    setSelectedZValues([]);
  }, [studentId, setSelectedStudentId, setSelectedZValues]);

  useEffect(() => {
    if (isLoading) sawLoading.current = true;
    else if (sawLoading.current) setLoadedFor(studentId);
  }, [isLoading, studentId]);

  // Show the heatmap by default: select every grade once per student, after which the reader's choice stands
  const autoSelectedFor = useRef<number | null>(null);
  useEffect(() => {
    if (loadedFor !== studentId || autoSelectedFor.current === studentId) return;
    autoSelectedFor.current = studentId;
    if (availableZValueCounter.size > 0) setSelectedZValues([...availableZValueCounter.keys()]);
  }, [loadedFor, studentId, availableZValueCounter, setSelectedZValues]);

  // Only the default view (every difficulty and boss, platinum ranks) can stand for "no records"; an empty narrowed view must keep the controls so the filter can be undone
  const isDefaultView = selectedDifficulties.has('All') && selectedBossTypes.has('All') && hideXThreshold === 0 && rankFilter.value === 'platinum';
  const isEmpty = isDefaultView && loadedFor === studentId && !isLoading && seasonsWithData.length === 0;

  if (loadFailed) return <p className="py-6 text-sm text-red-600 dark:text-red-400">{t('usageLoadFailed')}</p>;
  if (!students || !raidsReady) return <p className="py-6 text-sm text-neutral-500 dark:text-neutral-400">{t('usageLoading')}</p>;

  return (
    <div>
      {isEmpty && (
        // No recorded fielding at all, which is different from a 0% rate
        <p className="py-8 text-center text-sm text-neutral-500 dark:text-neutral-400">{t('usageEmpty', { server: server.toUpperCase() })}</p>
      )}
      {/* Stay mounted while empty: the container is what starts the data request */}
      <div hidden={isEmpty}>
        <ChartControls server={server} students={students} hideStudentPicker rankFilter={rankFilter} />
        <ChartDataContainer server={server} rankLimit={rankLimit} reserveHeight />
      </div>
      <div className="mt-10 border-t border-neutral-200 pt-6 dark:border-neutral-700">
        <h3 className="mb-3 text-sm font-semibold">{t('usageNetwork')}</h3>
        {server !== 'jp' && <p className="mb-3 text-xs text-neutral-500 dark:text-neutral-400">{t('usageNetworkJpOnly')}</p>}
        <StudentNetworkGraphClient key={studentId} studentId={studentId} seasons={[]} studentMode height={500} />
      </div>
    </div>
  );
}

export function StudentUsageSection({ studentId, jpHighlight, platinumRanks }: { studentId: number; jpHighlight: ReactNode; platinumRanks: Record<UsageServer, Record<string, number>> | null }) {
  const { t } = useTranslation('students');
  const [server, setServer] = useState<UsageServer>('jp');
  const [rankSelection, setRankSelection] = useState<UsageRankSelection>('platinum');
  const heatmapReady = useHeatmapReady();
  const rankLimit = rankSelection === 'platinum' ? (platinumRanks?.[server] ?? null) : rankSelection;
  // Kept stable so the memoized chart controls do not re-render on every render of this section
  const rankFilter = useMemo(() => ({ value: rankSelection, onChange: setRankSelection }), [rankSelection]);
  return (
    <>
      {server === 'jp' && jpHighlight}
      <div className="space-y-3 py-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedToggle options={SERVERS.map((value) => ({ value, label: value.toUpperCase() }))} value={server} onChange={setServer} />
          <Open3dButton ready={heatmapReady} />
        </div>
        {server === 'kr' && <p className="text-sm text-amber-600 dark:text-amber-400">{t('usageKrStopped')}</p>}
        <UsageBody key={server} studentId={studentId} server={server} rankFilter={rankFilter} rankLimit={rankLimit} />
      </div>
    </>
  );
}
