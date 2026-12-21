import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GameServer, RaidInfo } from '~/types/data';
import type { ReportEntry, ReportEntryRank } from '~/types/raidReport';
import type { Locale } from '~/utils/i18n/config';
import { loadRaidInfos } from '~/utils/loadRaidInfo';
import { cdn } from '~/utils/cdn';
import { useDataCacheJson } from '~/hooks/useDataCacheJson';
import { loadFullData } from '../../dashboard/fullData';
import { rankReportEntries } from '../../dashboard/rankReportEntries';
import { buildCompositionIndex, type CompositionIndex } from './rankEstimate';

/** JP season a video score is ranked against. */
export interface JpRankContext {
  raid: RaidInfo;
  /** Scores in descending order for the viewed boss (the per-type column in grand assault). */
  scores: Int32Array;
  tierCounter: Record<string, number>;
}

export interface JpPartyIndex {
  status: 'idle' | 'loading' | 'ok' | 'failed';
  index: CompositionIndex | null;
  load: () => void;
}

/**
 * Rank context for the video list, always from JP data: the season itself on the JP page and the linked
 * JP season on the KR page. Scores load up front (small); party records only on the first `load()`.
 */
export function useJpRankStats(
  server: GameServer,
  raidInfo: RaidInfo,
  activeTab: string,
  referenceRaidId: string | null,
  locale: Locale,
  // Ranked records the caller already holds for this JP season and boss (the JP dashboard), so nothing is fetched again
  loadedEntries?: ReportEntryRank[],
): { context: JpRankContext | null; parties: JpPartyIndex } {
  const jpId = server === 'jp' ? raidInfo.Id : referenceRaidId;
  const isGrandAssault = raidInfo.Id.startsWith('E');

  // Only finished JP seasons have a dashboard (and so score files).
  const { jpRaid, typeIndex } = useMemo(() => {
    if (!jpId) return { jpRaid: null, typeIndex: -1 };
    const raids = loadRaidInfos('jp', locale).filter((raid) => raid.Id === jpId);
    if (!isGrandAssault) return { jpRaid: raids[0] ?? null, typeIndex: -1 };
    const index = raids.findIndex((raid) => raid.Type === activeTab);
    return { jpRaid: index >= 0 ? raids[index] : null, typeIndex: index };
  }, [jpId, isGrandAssault, activeTab, locale]);

  const [scoreState, setScoreState] = useState<{ id: string; scores: Int32Array; tierCounter: Record<string, number> } | null>(null);
  useEffect(() => {
    if (!jpRaid) return;
    let cancelled = false;
    loadFullData('jp', jpRaid.Id)
      .then((full) => {
        if (cancelled) return;
        const column = isGrandAssault ? full[`rank_${typeIndex + 1}` as 'rank_1' | 'rank_2' | 'rank_3'] : (full.rank_default ?? full.rank);
        setScoreState(column ? { id: `${jpRaid.Id}:${jpRaid.Type ?? ''}`, scores: column, tierCounter: full.tier_counter } : null);
      })
      .catch((err: unknown) => {
        console.error('Failed to load JP scores:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [jpRaid, isGrandAssault, typeIndex]);

  const context = useMemo<JpRankContext | null>(
    () => (jpRaid && scoreState?.id === `${jpRaid.Id}:${jpRaid.Type ?? ''}` ? { raid: jpRaid, scores: scoreState.scores, tierCounter: scoreState.tierCounter } : null),
    [jpRaid, scoreState],
  );

  const partyUrl = jpRaid ? cdn(isGrandAssault ? `/w/v2/jp/eraid/${jpRaid.Id.slice(1)}-${jpRaid.Type}.bin` : `/w/v2/jp/raid/${jpRaid.Id.slice(1)}.bin`) : null;
  const fetchParties = useDataCacheJson<ReportEntry[]>();
  const [partyState, setPartyState] = useState<{ url: string; status: JpPartyIndex['status']; index: CompositionIndex | null } | null>(null);
  const current = partyState?.url === partyUrl ? partyState : null;
  const status = current?.status ?? 'idle';

  // The index is still built only on the first `load()`, as building it walks every record.
  const preloaded = server === 'jp' && loadedEntries && loadedEntries.length > 0 ? loadedEntries : null;
  const [preloadRequested, setPreloadRequested] = useState(false);
  const preloadedIndex = useMemo(() => (preloaded && preloadRequested ? buildCompositionIndex(preloaded) : null), [preloaded, preloadRequested]);

  const load = useCallback(() => {
    if (preloaded) {
      setPreloadRequested(true);
      return;
    }
    if (!partyUrl || status === 'loading' || status === 'ok') return;
    setPartyState({ url: partyUrl, status: 'loading', index: null });
    fetchParties(partyUrl)
      .then((entries) => {
        // Same ranking as the dashboard detail view.
        const index = buildCompositionIndex(rankReportEntries(entries, isGrandAssault));
        setPartyState((prev) => (prev?.url === partyUrl ? { url: partyUrl, status: 'ok', index } : prev));
      })
      .catch((err: unknown) => {
        console.error('Failed to load JP party records:', err);
        setPartyState((prev) => (prev?.url === partyUrl ? { ...prev, status: 'failed' } : prev));
      });
  }, [preloaded, partyUrl, status, fetchParties, isGrandAssault]);

  const parties = useMemo<JpPartyIndex>(
    () => (preloaded ? { status: preloadedIndex ? 'ok' : 'idle', index: preloadedIndex, load } : { status, index: current?.index ?? null, load }),
    [preloaded, preloadedIndex, status, current, load],
  );

  return { context, parties };
}
