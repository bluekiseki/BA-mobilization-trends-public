import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiMiniChartBar } from 'react-icons/hi2';
import { PartyIconRow } from '~/components/student/PartyIconRow';
import { TIER_COLORS } from '~/data/raidInfo';
import { useIsDarkState } from '~/store/isDarkState';
import type { ReportStudentData } from '~/types/raidReport';
import { processGroup, sortVariants, type AggregatedComp } from '../../dashboard/teamDetail/compositionAggregate';
import { RankScatterPlot } from '../../dashboard/teamDetail/RankScatterPlot';
import { ScoreDistributionChart, type ScoreMarker } from '../../dashboard/teamDetail/scoreDistributionChart';
import { computeStarGroups, StarDistribution, teamIds } from '../../dashboard/teamDetail/starDistribution';
import { VariantStats } from '../../dashboard/teamDetail/VariantStats';
import type { VideoEntry } from './types';
import type { JpPartyIndex, JpRankContext } from './useJpRankStats';
import { VideoDialog } from './VideoDialog';
import { compositionKey, contiguousRankEnd, countWithinRank, estimateRank, medianOf, tierOfRank, videoLineupKey, videoPartyKeys, type CompositionIndex, type RankEstimate } from './rankEstimate';

const ZOOM_RANKS = [1000];
// The tier color is too pale for a thin line on white, so light mode uses a deeper shade of it.
const platinumLine = (dark: boolean) => (dark ? TIER_COLORS.Platinum : '#9a5cf0');
const SCORE_CHART_HEIGHT = 200;

type DetailTab = 'score' | 'everyone' | 'stars' | 'variants';

interface RangeOption {
  key: string;
  limit: number;
  label: string;
}

/** The whole lineup or one party of the video, matched against the collected JP records. */
interface Target {
  id: string;
  kind: 'lineup' | 'party';
  key: string;
  partyNumber?: number;
}

const formatPercent = (part: number, whole: number) => {
  const pct = whole > 0 ? (part / whole) * 100 : 0;
  // Two significant digits below 1% so a small share never reads as 0.00%.
  return pct > 0 && pct < 1 ? String(Number(pct.toPrecision(2))) : pct.toFixed(1);
};

interface VideoRankStatsProps {
  video: VideoEntry;
  context: JpRankContext;
  parties: JpPartyIndex;
  studentData: ReportStudentData;
  // Star and placement tabs; off where the composition detail right above already shows them
  compositionTabs?: boolean;
}

export function VideoRankStats({ video, context, parties, studentData, compositionTabs = true }: VideoRankStatsProps) {
  const { t } = useTranslation('dashboard');
  const [open, setOpen] = useState(false);
  const estimate = useMemo(() => (typeof video.score === 'number' ? estimateRank(context.scores, video.score) : null), [video.score, context.scores]);
  if (!estimate || typeof video.score !== 'number') return null;

  // Exact rank, or the span of ranks when others have the very same score.
  const rankLabel = t('rankLookup', { rank: estimate.rankTo > estimate.rank ? `${estimate.rank.toLocaleString()}–${estimate.rankTo.toLocaleString()}` : estimate.rank.toLocaleString() });

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        title={`${t('videos_rank_stats')}: ${rankLabel}`}
        onClick={() => {
          parties.load();
          setOpen(true);
        }}
        className="inline-flex cursor-pointer items-center gap-0.5 rounded-sm text-[10px] tabular-nums text-neutral-500 transition-colors hover:text-neutral-950 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-neutral-400 dark:hover:text-white dark:focus-visible:outline-blue-400"
      >
        #{estimate.rank.toLocaleString()}
        <HiMiniChartBar aria-hidden="true" className="size-3 shrink-0" />
      </button>
      <VideoDialog open={open} onClose={() => setOpen(false)} title={t('videos_rank_stats')}>
        {/* Mounted only while open, so the many closed cards on a page never aggregate the shared records. */}
        <RankStatsBody video={video} score={video.score} estimate={estimate} rankLabel={rankLabel} context={context} parties={parties} studentData={studentData} compositionTabs={compositionTabs} />
      </VideoDialog>
    </>
  );
}

function RankStatsBody({
  video,
  score,
  estimate,
  rankLabel,
  context,
  parties,
  studentData,
  compositionTabs,
}: Required<VideoRankStatsProps> & { score: number; estimate: RankEstimate; rankLabel: string }) {
  const { t } = useTranslation(['dashboard', 'mypage', 'charts']);
  const { t: t_ui } = useTranslation('ui');
  const { isDark } = useIsDarkState();
  // null = default: Platinum when the video is inside it, otherwise everything collected
  const [rangeKey, setRangeKey] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<DetailTab>('everyone');
  const targets = useMemo<Target[]>(() => {
    const lineupKey = videoLineupKey(video);
    const partyTargets = videoPartyKeys(video).map(({ index, key }): Target => ({ id: `party-${index}`, kind: 'party', key, partyNumber: index + 1 }));
    // A single recognized party is the same as the whole lineup, so it is listed once.
    if (!lineupKey || partyTargets.length <= 1) return lineupKey ? [{ id: 'lineup', kind: 'lineup', key: lineupKey }] : [];
    return [{ id: 'lineup', kind: 'lineup', key: lineupKey }, ...partyTargets];
  }, [video]);

  // Platinum cut: last Platinum rank and its score (per boss in grand assault, as on the dashboard tier card).
  const platinum = useMemo(() => {
    const rank = context.tierCounter['4'];
    const score = rank ? context.scores[rank - 1] : undefined;
    return rank && score !== undefined ? { rank, score } : null;
  }, [context]);

  const index: CompositionIndex | null = parties.index;

  // Range presets cut at the Platinum line or a top-N rank; only those narrower than the collected data are offered.
  const ranges = useMemo<RangeOption[]>(() => {
    // The collected range ends where team data stops being gap-free: grand assault records cover every user down to some
    // boss rank (E36 LightArmor: 44,403) and only scattered ones after it (up to 137,315). Total assault records have no gaps.
    const lastRank = index ? contiguousRankEnd(index.ranks) || (index.ranks[index.ranks.length - 1] ?? Infinity) : Infinity;
    const options: RangeOption[] = [{ key: 'all', limit: lastRank, label: t('videos_rank_range_all') }];
    if (platinum && platinum.rank < lastRank) options.push({ key: 'platinum', limit: platinum.rank, label: t('charts:heatmap.control.displayOptions.rankPlatinum') });
    for (const limit of ZOOM_RANKS) {
      if (limit < lastRank && (!platinum || limit < platinum.rank))
        options.push({ key: String(limit), limit, label: t('charts:heatmap.control.displayOptions.rankTop', { rank: limit.toLocaleString() }) });
    }
    return options;
  }, [index, platinum, t]);
  const defaultRangeKey = platinum && estimate.rank <= platinum.rank ? 'platinum' : 'all';
  const range = ranges.find((option) => option.key === (rangeKey ?? defaultRangeKey)) ?? ranges[0];
  const inRange = index ? countWithinRank(index.ranks, range.limit) : 0;

  // Positions are ascending (best first), so those below `inRange` are exactly the users in range.
  const matched = (target: Target): number[] => (index?.[target.kind].get(target.key) ?? []).filter((position) => position < inRange);

  const selected = targets.find((target) => target.id === selectedId) ?? targets.find((target) => index && matched(target).length > 0) ?? targets[0];
  const selectedEntries = useMemo(
    () => (selected && index ? (index[selected.kind].get(selected.key) ?? []).filter((position) => position < inRange).map((position) => index.entries[position]) : []),
    [selected, index, inRange],
  );
  const rangeEntries = useMemo(() => (index ? index.entries.slice(0, inRange) : []), [index, inRange]);

  // Placement and mulligan variants, aggregated the same way as the dashboard composition list.
  const selectedComp = useMemo<AggregatedComp | null>(() => {
    if (!selected) return null;
    const map = new Map<string, AggregatedComp>();
    for (const entry of selectedEntries) {
      const rank = entry.typeRanking || entry.r;
      if (selected.kind === 'lineup') {
        processGroup(entry.t, rank, map, false, true);
      } else {
        const team = entry.t.find((candidate) => compositionKey(teamIds(candidate)) === selected.key);
        if (team) processGroup([team], rank, map, false, false);
      }
    }
    const comp = map.get(selected.key);
    return comp ? sortVariants(comp) : null;
  }, [selected, selectedEntries]);

  const starGroups = useMemo(() => {
    if (!selected) return [];
    // Report mode splits by the most common party arrangement, as the dashboard detail view does.
    const layout = selectedComp?.posVariants[0]?.teams.map((team) => teamIds(team));
    return computeStarGroups(selectedEntries, selected.key.split(',').map(Number), studentData, selected.kind === 'lineup' ? 'report' : 'team', layout);
  }, [selected, selectedEntries, selectedComp, studentData]);

  const tier = tierOfRank(context.tierCounter, estimate.rank);
  const ready = parties.status === 'ok' && index !== null && inRange > 0;
  // Without party info only the overall score distribution applies.
  const activeTab: DetailTab = targets.length > 0 ? tab : 'everyone';

  const firstRank = index?.ranks[0] ?? 1;
  const lastRank = index && inRange > 0 ? index.ranks[inRange - 1] : 1;
  const span = Math.max(1, lastRank - firstRank + 1);
  // Same placement as RankScatterPlot, so the overlay lines sit on its scale.
  const rankLeft = (rank: number) => `${Math.min(100, Math.max(0, ((rank - firstRank) / span) * 100))}%`;

  const dark = isDark === 'dark';
  const platinumColor = platinumLine(dark);
  const scoreMarkers: ScoreMarker[] = [
    { score, color: dark ? '#f5f5f5' : '#171717', label: t('videos_rank_this_video') },
    ...(platinum ? [{ score: platinum.score, color: platinumColor, label: t('videos_rank_platinum_cut') }] : []),
  ];

  const targetLabel = (target: Target) => (target.kind === 'lineup' ? t('videos_same_lineup') : t('mypage:raids.modal.party', { n: target.partyNumber }));

  // One selectable row per lineup/party: usage, best/median rank and the dashboard's rank strip on a shared scale.
  const targetRow = (target: Target) => {
    const positions = index ? matched(target) : [];
    const ranks = index ? positions.map((position) => index.ranks[position]) : [];
    // The selection only drives the per-target tabs, so it is not shown on the everyone tab.
    const isSelected = activeTab !== 'everyone' && target.id === selected?.id;
    return (
      <button
        key={target.id}
        type="button"
        aria-pressed={isSelected}
        onClick={() => {
          setSelectedId(target.id);
          if (activeTab === 'everyone') setTab('score');
        }}
        className={`flex flex-col gap-1 border-l-2 px-2 py-1.5 text-left ${isSelected ? 'border-ba-btn-blue bg-neutral-100 dark:bg-neutral-800' : 'border-transparent hover:bg-neutral-50 dark:hover:bg-neutral-800/60'}`}
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold">{targetLabel(target)}</span>
          {target.kind === 'party' && <PartyIconRow ids={target.key.split(',').map(Number)} studentData={studentData} />}
        </span>
        <span className="flex flex-wrap gap-x-3 text-xs tabular-nums">
          <span className="text-neutral-800 dark:text-neutral-100">
            {t('videos_used_by', { count: positions.length.toLocaleString(), total: inRange.toLocaleString(), percent: formatPercent(positions.length, inRange) })}
          </span>
          {ranks.length > 0 && (
            <span className="text-neutral-500 dark:text-neutral-400">
              {t('bestRank')} {ranks[0].toLocaleString()} · {t('mypage:gacha.stats.median')} {medianOf(ranks).toLocaleString()}
            </span>
          )}
        </span>
        <span className="relative block w-full">
          <RankScatterPlot ranks={ranks} start_rank={firstRank} max_rank={span} />
          {platinum && platinum.rank <= lastRank && (
            <span aria-hidden="true" className="absolute inset-y-0 w-0.5 -translate-x-1/2" style={{ left: rankLeft(platinum.rank), backgroundColor: platinumColor }} />
          )}
          {estimate.rank <= lastRank && <span aria-hidden="true" className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-neutral-900 dark:bg-neutral-100" style={{ left: rankLeft(estimate.rank) }} />}
        </span>
      </button>
    );
  };

  const tabs: { key: DetailTab; label: string }[] = selected
    ? [
        { key: 'everyone', label: t('videos_rank_everyone') },
        // Named after the row picked above, so it reads as a counterpart to the everyone tab.
        { key: 'score', label: selected.kind === 'lineup' ? t('videos_rank_tab_lineup') : t('videos_rank_tab_party', { n: selected.partyNumber }) },
        ...(compositionTabs
          ? [
              { key: 'stars' as const, label: t_ui('starDistribution') },
              { key: 'variants' as const, label: t('videos_rank_tab_variants') },
            ]
          : []),
      ]
    : [];

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="font-mono text-lg font-bold text-blue-600 dark:text-blue-400">{score.toLocaleString()}</span>
          <span className="text-base font-semibold">{rankLabel}</span>
          {tier && (
            <span className="inline-flex items-center gap-1 text-neutral-700 dark:text-neutral-200">
              <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ backgroundColor: TIER_COLORS[tier] }} />
              {tier}
            </span>
          )}
        </div>
        {platinum && (
          <p className="text-xs tabular-nums text-neutral-700 dark:text-neutral-200">
            {t('videos_rank_platinum_line', { rank: platinum.rank.toLocaleString(), score: platinum.score.toLocaleString() })}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3 border-t border-neutral-200 pt-3 dark:border-neutral-700">
        {parties.status === 'failed' ? (
          <p className="text-xs text-red-600 dark:text-red-400">{t('videos_rank_load_failed')}</p>
        ) : !ready ? (
          <p className="text-xs text-neutral-500 dark:text-neutral-400">{t_ui('loading')}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {ranges.length > 1 && (
                <select
                  aria-label={t('videos_rank_range')}
                  value={range.key}
                  onChange={(event) => setRangeKey(event.target.value)}
                  className="h-7 rounded border border-neutral-300 bg-white px-1.5 text-xs dark:border-neutral-600 dark:bg-neutral-900"
                >
                  {ranges.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {targets.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('videos_party_info_missing')}</p>
            ) : (
              <div className="flex flex-col">
                {targets.map(targetRow)}
                {/* Axis ends of the rank strips, with the legend between them. */}
                <div className="flex items-center justify-between gap-3 px-2 text-[10px] tabular-nums text-neutral-500 dark:text-neutral-400">
                  <span>{t('rankLookup', { rank: firstRank.toLocaleString() })}</span>
                  <span className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <span aria-hidden="true" className="h-3 w-0.5 bg-neutral-900 dark:bg-neutral-100" />
                      {t('videos_rank_this_video')}
                    </span>
                    {platinum && (
                      <span className="inline-flex items-center gap-1">
                        <span aria-hidden="true" className="h-3 w-0.5" style={{ backgroundColor: platinumColor }} />
                        {t('videos_rank_platinum_cut')}
                      </span>
                    )}
                  </span>
                  <span>{t('rankLookup', { rank: lastRank.toLocaleString() })}</span>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2">
              {tabs.length > 0 && (
                <div role="tablist" aria-label={selected ? targetLabel(selected) : undefined} className="flex flex-wrap border-b border-neutral-200 text-xs dark:border-neutral-700">
                  {tabs.map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === option.key}
                      onClick={() => setTab(option.key)}
                      className={`-mb-px border-b-2 px-3 py-1.5 ${activeTab === option.key ? 'border-ba-btn-blue font-semibold text-neutral-900 dark:text-neutral-100' : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200'}`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              )}
              {activeTab === 'everyone' ? (
                <ScoreDistributionChart data={rangeEntries} raid={context.raid} server="jp" markers={scoreMarkers} height={SCORE_CHART_HEIGHT} />
              ) : selectedEntries.length === 0 ? (
                <p className="py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">{t('mypage:raids.stats.noData')}</p>
              ) : activeTab === 'score' ? (
                <ScoreDistributionChart data={selectedEntries} raid={context.raid} server="jp" markers={scoreMarkers} height={SCORE_CHART_HEIGHT} />
              ) : activeTab === 'stars' ? (
                <StarDistribution groups={starGroups} studentData={studentData} />
              ) : (
                selectedComp && <VariantStats comp={selectedComp} studentData={studentData} />
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
