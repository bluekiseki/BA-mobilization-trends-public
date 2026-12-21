// TreasurePlanner.tsx
import { useState, useCallback, useMemo } from 'react';
import Tooltip from 'rc-tooltip';
import 'rc-tooltip/assets/bootstrap.css';
import { HiOutlineInformationCircle } from 'react-icons/hi2';
import { InteractiveSimulator } from './treasure/InteractiveSimulator';
import { ProbabilityCalculator } from './treasure/ProbabilityCalculator';
import { ShapeGlyph } from './treasure/TreasureShape';
import { ItemIcon } from '../../../components/item/Icon';
import { SimRunButton } from '../components/SimRunButton';
import type { EventData, IconData, TreasureRound } from '~/types/plannerData';
import { usePlanForEvent } from '~/store/planner/useEventPlanStore';

import { useTranslation } from 'react-i18next';
import { getItemSortPriority } from '~/features/event-planner/logic/itemSort';
import { type TreasureSimConfig, type TreasureStrategy, type TreasureGoal, DefaultTreasureSimConfig } from '~/types/minigame/treasure';
import { certainOpenChargeCountOf } from '~/features/event-planner/logic/treasureSimulation';
import { findPrecomputed, treasureRoundSim, type TreasureCertainOpenMode } from '~/features/event-planner/sim/simDefs';
import { getTreasureRoundArgs, getTreasureSettingsKey, hasTreasureCertainOpen, treasureRoundOutcome } from '~/features/event-planner/logic/planSources/simMinigames';
import { useEventSettings } from '~/features/event-planner/useSettingsStore';
import { cachedSimAll, minPrecomputedRuns, useSimBundle, useSimSource, type SimMode } from '~/features/event-planner/sim/cachedSim';
import { PrecomputedSwitch, usePrecomputedSwitch } from '../components/PrecomputedSwitch';
import { maxEndRound } from '~/features/event-planner/logic/maxEndRound';

export type { TreasureSimConfig };
export { DefaultTreasureSimConfig };

type CertainOpenMode = TreasureCertainOpenMode;

// --- React Component ---
interface TreasurePlannerProps {
  eventId: number;
  eventData: EventData;
  iconData: IconData;
  remainingCurrency: Record<number, number>;
}

export const TreasurePlanner = (props: TreasurePlannerProps) => {
  const data = props.eventData.treasure;
  return data ? <TreasurePlannerContent {...props} eventData={{ ...props.eventData, treasure: data }} /> : null;
};

const TreasurePlannerContent = ({
  eventId,
  eventData,
  iconData,
  remainingCurrency,
}: TreasurePlannerProps & { eventData: TreasurePlannerProps['eventData'] & { treasure: NonNullable<TreasurePlannerProps['eventData']['treasure']> } }) => {
  const [interactiveSimState, setInteractiveSimState] = useState<{
    show: boolean;
    roundData: TreasureRound | null;
  }>({ show: false, roundData: null });
  const [activeTab, setActiveTab] = useState<'info' | 'calculator' | 'probability'>('info');
  const treasureData = eventData.treasure;
  const hasCertainOpen = hasTreasureCertainOpen(treasureData);
  // How the simulation spends guaranteed-open charges, and the cells-per-round figures per settings: kept in memory
  // (survive tab switches, not reloads) and out of the synced plan, since they can be recomputed.
  const { treasureCertainOpenMode: certainOpenMode, setTreasureCertainOpenMode: setCertainOpenMode, treasureSimResults, setTreasureSimResults: setSimResult } = useEventSettings(eventId);
  // The mode only matters for events that have the gauge
  const effectiveMode: CertainOpenMode = hasCertainOpen ? certainOpenMode : 'none';

  const { t } = useTranslation('planner');
  const { t: t_ui } = useTranslation('ui');

  const {
    treasureSimConfig: config,
    treasureStartRound: startRound,
    treasureFinalTotalRounds: finalTotalRounds,
    setTreasureSimConfig: setConfig,
    setTreasureStartRound: setStartRound,
    setTreasureFinalTotalRounds: setFinalTotalRounds,
  } = usePlanForEvent(eventId);

  const costPerCell = treasureData.round[0].CellCheckGoods.ConsumeParcelAmount[0];
  const costItemId = treasureData.round[0].CellCheckGoods.ConsumeParcelId[0];
  const costItemKey = `${treasureData.round[0].CellCheckGoods.ConsumeParcelTypeStr[0]}_${costItemId}`;
  // Rounds can differ in charge count; the help text names them all when they do
  const chargeCounts = [...new Set(treasureData.round.map((r) => certainOpenChargeCountOf(treasureData.info[0].IsCertainOpen, r)).filter((n) => n > 0))].sort((a, b) => a - b);
  const certainOpenHelp = t('treasure.certainOpenHelp', { n: chargeCounts.join('/') });

  // Rounds simulated for the cells-per-round figures: every round before the loop, plus the loop round itself.
  const roundArgs = useMemo(() => getTreasureRoundArgs(treasureData, config, effectiveMode), [treasureData, config, effectiveMode]);
  // Identifies the simulation settings; the shown figures are the ones stored under it (none until computed).
  const settingsKey = useMemo(() => getTreasureSettingsKey(roundArgs), [roundArgs]);
  const resultKey = settingsKey;
  const simResult = treasureSimResults[settingsKey] ?? null;

  const simBundle = useSimBundle(eventId);
  const precomputedRuns = useMemo(() => (simBundle ? minPrecomputedRuns(roundArgs.map(({ args }) => findPrecomputed(treasureRoundSim, args, simBundle))) : null), [simBundle, roundArgs]);

  const handleRunSimulation = useCallback(
    (mode: SimMode) => {
      const key = resultKey;
      runSim(
        () =>
          cachedSimAll(
            treasureRoundSim,
            roundArgs.map(({ args }) => args),
            config.simRuns,
            eventId,
            mode,
          ),
        ({ outputs, source }) => {
          // Stored under the settings the run started with, even when they changed meanwhile.
          setSimResult(key, Object.fromEntries(roundArgs.map(({ roundData }, i) => [roundData.TreasureRound, outputs[i]])));
          return source;
        },
      );
    },
    // runSim (declared below, called only after render) is stable.
    [roundArgs, config.simRuns, setSimResult, eventId, resultKey],
  );
  const {
    source: simSource,
    isRunning: isSimulating,
    runSim,
    clearSource,
  } = useSimSource({
    scope: `treasure:${eventId}`,
    settingsKey,
    precomputedAvailable: precomputedRuns !== null,
    hasResult: simResult !== null,
    applyPrecomputed: () => handleRunSimulation('precomputed'),
  });
  const precomputedSwitch = usePrecomputedSwitch(simSource);

  const handleResultChange = (round: number, value: string) => {
    const cost = parseFloat(value) || 0;
    clearSource();
    setSimResult(resultKey, {
      ...(simResult ?? {}),
      [round]: { ...(simResult?.[round] ?? { avg: 0, min: 0, max: 0, stdDev: 0 }), avg: cost },
    });
  };

  const loopRoundNum = treasureData.info[0].LoopRound;

  // Average cost and rewards of one round (at most the loop round), from the cells-per-round figures. Null when the
  // round is unknown or has no figure yet.
  const roundOutcome = useCallback((roundNum: number) => treasureRoundOutcome(treasureData, config.goal, simResult, roundNum), [treasureData, config.goal, simResult]);

  // 'Max' button logic
  const handleSetMaxRounds = () => {
    if (!simResult) return;
    setFinalTotalRounds(
      maxEndRound({
        remaining: remainingCurrency,
        start: startRound,
        plannedEnd: finalTotalRounds,
        loopRound: loopRoundNum,
        rewardsAt: (round) => roundOutcome(round)?.rewards ?? {},
      }),
    );
  };

  const strategyOptions = [
    { id: 'heuristic', name: t('treasure.strategyHeuristic') },
    { id: 'checkerboard', name: t('treasure.strategyCheckerboard') },
    // { id: 'hunt_biggest_wiki', name: 'Strategy: Prioritize Biggest Treasure' },
    { id: 'custom', name: t('treasure.strategyCustom') },
  ];
  const goalOptions = [
    { id: 'clear_all', name: t('treasure.goalClearAll') },
    { id: 'biggest_only', name: t('treasure.goalBiggestOnly') },
  ];

  if (!treasureData || !costPerCell) return null;

  const loopRound = treasureData.round.find((r) => r.TreasureRound === loopRoundNum);
  const roundsForInfo = [...treasureData.round.filter((r) => r.TreasureRound < loopRoundNum), ...(loopRound ? [loopRound] : [])];
  // Rounds with identical board, cost and rewards are shown once, labelled with every round number ("1, 4, 8")
  const uniqueRoundsForInfo = (() => {
    const groups = new Map<string, { r: TreasureRound; rounds: number[] }>();
    for (const r of roundsForInfo) {
      // Compare by resolved content: ids differ per round even when the rewards are the same
      const parcels = (x?: { RewardParcelTypeStr: string[]; RewardParcelId: number[]; RewardParcelAmount: number[] }) => (x ? [x.RewardParcelTypeStr, x.RewardParcelId, x.RewardParcelAmount] : null);
      const { ConsumeParcelTypeStr, ConsumeParcelId, ConsumeParcelAmount } = r.CellCheckGoods;
      const key = JSON.stringify([
        r.TreasureRoundSize,
        [ConsumeParcelTypeStr, ConsumeParcelId, ConsumeParcelAmount],
        parcels(treasureData.cell_reward[r.CellRewardId]),
        r.RewardId.map((id, i) => [r.RewardAmount[i], treasureData.reward[id]?.CellUnderImageWidth, treasureData.reward[id]?.CellUnderImageHeight, parcels(treasureData.reward[id])]),
      ]);
      const g = groups.get(key);
      if (g) g.rounds.push(r.TreasureRound);
      else groups.set(key, { r, rounds: [r.TreasureRound] });
    }
    return [...groups.values()];
  })();

  const [costType, costId] = costItemKey.split('_');

  return (
    <>
      <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">{t('treasure.title')}</h2>

      <div className="mt-4 space-y-4">
        {/* Tab Navigation */}
        <div className="flex border-b border-neutral-200 dark:border-neutral-700">
          {(['info', 'calculator', 'probability'] as const).map((tab) => {
            const label = tab === 'info' ? t_ui('info') : tab === 'calculator' ? t_ui('calculator') : t('treasure.probCalc');
            return (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-4 py-2 text-sm font-semibold -mb-px border-b-2 ${activeTab === tab ? 'border-blue-500 dark:border-blue-400 text-blue-600 dark:text-blue-400' : 'border-transparent text-neutral-500 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-600'}`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* ── Info Tab ── */}
        {activeTab === 'info' && (
          <div className="divide-y divide-neutral-200 dark:divide-neutral-700">
            {uniqueRoundsForInfo.map(({ r, rounds }) => {
              const isLoop = rounds.includes(loopRoundNum);
              const cellReward = treasureData.cell_reward[r.CellRewardId];
              const goods = r.CellCheckGoods;
              return (
                <section key={r.TreasureRound} className="py-3 first:pt-0">
                  {/* Round header */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2">
                    <span className="font-bold text-sm text-neutral-900 dark:text-neutral-100">{t('treasure.roundLabel', { round: rounds.join(', ') })}</span>
                    {isLoop && (
                      <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">{t('dream_maker.overview.repeat')}</span>
                    )}
                    <span className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                      {t('treasure.boardSize')} {r.TreasureRoundSize[0]}×{r.TreasureRoundSize[1]}
                    </span>
                    <div className="flex items-center gap-3 ml-auto">
                      {goods.ConsumeParcelId.map((pid, idx) => (
                        <div key={`cost-${idx}`} className="flex items-center gap-1">
                          <span className="text-xs text-neutral-500 dark:text-neutral-400">{t('treasure.costPerCell')}</span>
                          <ItemIcon type={goods.ConsumeParcelTypeStr[idx]} itemId={String(pid)} amount={0} size={7} eventData={eventData} iconData={iconData} />
                          <span className="text-sm font-semibold tabular-nums text-neutral-800 dark:text-neutral-200">×{goods.ConsumeParcelAmount[idx].toLocaleString()}</span>
                        </div>
                      ))}
                      {cellReward && (
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-neutral-500 dark:text-neutral-400">{t('treasure.cellBaseReward')}</span>
                          {cellReward.RewardParcelId.map((pid, idx) => (
                            <span key={idx} className="flex items-center gap-1">
                              <ItemIcon type={cellReward.RewardParcelTypeStr[idx]} itemId={String(pid)} amount={0} size={7} eventData={eventData} iconData={iconData} />
                              <span className="text-sm font-semibold tabular-nums text-neutral-800 dark:text-neutral-200">×{cellReward.RewardParcelAmount[idx].toLocaleString()}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  {/* Treasures */}
                  <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {r.RewardId.map((rewardId, idx) => {
                      const treasure = treasureData.reward[rewardId];
                      if (!treasure) return null;
                      return (
                        <div key={`${rewardId}-${idx}`} className="flex items-center gap-3 py-1.5">
                          <div className="flex w-10 shrink-0 flex-col items-center gap-0.5">
                            <ShapeGlyph w={treasure.CellUnderImageWidth} h={treasure.CellUnderImageHeight} typeIndex={idx} />
                            <span className="text-[10px] leading-none tabular-nums text-neutral-400 dark:text-neutral-500">
                              {treasure.CellUnderImageWidth}×{treasure.CellUnderImageHeight}
                            </span>
                          </div>
                          <div className="w-8 shrink-0 text-sm font-bold tabular-nums text-neutral-900 dark:text-neutral-100">×{r.RewardAmount[idx]}</div>
                          <div className="flex flex-wrap gap-0.5">
                            {treasure.RewardParcelId.map((pid, ridx) => (
                              <ItemIcon
                                key={ridx}
                                type={treasure.RewardParcelTypeStr[ridx]}
                                itemId={String(pid)}
                                amount={treasure.RewardParcelAmount[ridx]}
                                size={9}
                                eventData={eventData}
                                iconData={iconData}
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {/* ── Calculator Tab ── */}
        {activeTab === 'calculator' && (
          <div className="space-y-4">
            <div className="space-y-4">
              {/* Simulation Config */}
              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg space-y-3">
                <div>
                  <label className="text-sm font-bold dark:text-neutral-300">{t('treasure.selectStrategy')}</label>
                  <div className="flex flex-wrap gap-2 mt-1">
                    {strategyOptions.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => setConfig((p) => ({ ...p, strategy: s.id as TreasureStrategy }))}
                        className={`${config.strategy === s.id ? 'border-ba-btn-blue bg-ba-btn-blue text-neutral-900' : 'bg-white dark:bg-neutral-700 dark:border-neutral-600 dark:hover:bg-neutral-600'} border rounded-md px-2 py-1 text-xs`}
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                </div>

                {config.strategy !== 'custom' ? (
                  <>
                    <div>
                      <label className="text-sm font-bold dark:text-neutral-300">{t('treasure.selectGoal')}</label>
                      <div className="flex flex-wrap gap-2 mt-1">
                        {goalOptions.map((g) => (
                          <button
                            key={g.id}
                            onClick={() => setConfig((p) => ({ ...p, goal: g.id as TreasureGoal }))}
                            className={`${config.goal === g.id ? 'border-ba-btn-blue bg-ba-btn-blue text-neutral-900' : 'bg-white dark:bg-neutral-700 dark:border-neutral-600 dark:hover:bg-neutral-600'} border rounded-md px-2 py-1 text-xs`}
                          >
                            {g.name}
                          </button>
                        ))}
                      </div>
                    </div>
                    {hasCertainOpen && (
                      <div>
                        <div className="flex items-center gap-1">
                          <label className="text-sm font-bold dark:text-neutral-300">{t('treasure.certainOpen')}</label>
                          <Tooltip
                            placement="top"
                            trigger={['hover', 'click']}
                            mouseEnterDelay={0.05}
                            overlay={
                              <div className="w-64 text-xs leading-relaxed" style={{ maxWidth: 'calc(100vw - 32px)' }}>
                                {certainOpenHelp}
                              </div>
                            }
                          >
                            <button type="button" className="p-1 text-neutral-400 dark:text-neutral-500" aria-label={certainOpenHelp}>
                              <HiOutlineInformationCircle className="text-base" />
                            </button>
                          </Tooltip>
                        </div>
                        <div className="flex flex-wrap gap-2 mt-1">
                          {(['none', 'asap', 'bank'] as const).map((m) => (
                            <button
                              key={m}
                              onClick={() => setCertainOpenMode(m)}
                              className={`${certainOpenMode === m ? 'border-ba-btn-blue bg-ba-btn-blue text-neutral-900' : 'bg-white dark:bg-neutral-700 dark:border-neutral-600 dark:hover:bg-neutral-600'} border rounded-md px-2 py-1 text-xs`}
                            >
                              {t(m === 'none' ? 'treasure.certainOpenNone' : m === 'asap' ? 'treasure.certainOpenAsap' : 'treasure.certainOpenBank')}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold dark:text-neutral-300">
                        <label>{t('treasure.simulationRuns')}</label>
                        <PrecomputedSwitch
                          on={precomputedSwitch.on}
                          precomputedRuns={precomputedRuns}
                          isRunning={isSimulating}
                          onTurnOn={() => handleRunSimulation('precomputed')}
                          onTurnOff={precomputedSwitch.turnOff}
                        />
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <input
                          type="number"
                          value={precomputedSwitch.on ? (precomputedRuns ?? config.simRuns) : config.simRuns}
                          disabled={precomputedSwitch.on}
                          onChange={(e) => setConfig((p) => ({ ...p, simRuns: parseInt(e.target.value) || 100 }))}
                          className="flex-1 min-w-0 p-2 rounded border dark:bg-neutral-700 dark:border-neutral-600 dark:text-neutral-200 disabled:text-neutral-400 dark:disabled:text-neutral-500"
                        />
                        <SimRunButton
                          isRunning={isSimulating}
                          onClick={() => handleRunSimulation('local')}
                          disabled={precomputedSwitch.on}
                          className="bg-green-500 hover:bg-green-600 dark:bg-green-600 dark:hover:bg-green-700 text-white font-bold py-2 px-4 rounded-lg shrink-0"
                        >
                          {t('treasure.runAvgCalc')}
                        </SimRunButton>
                      </div>
                    </div>
                  </>
                ) : (
                  <div>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-2">{t('treasure.customStrategyDescription')}</p>
                    <div className="grid grid-cols-3 gap-2 mt-1">
                      {treasureData.round.map((r) => (
                        <button
                          key={r.TreasureRound}
                          onClick={() => setInteractiveSimState({ show: true, roundData: r })}
                          className="bg-purple-500 hover:bg-purple-600 dark:bg-purple-600 dark:hover:bg-purple-700 text-white border rounded-md px-2 py-1 text-xs"
                        >
                          {t('treasure.recordRound', { round: r.TreasureRound })}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Round Range */}
              <div className="p-3 bg-yellow-50 dark:bg-yellow-900/40 rounded-lg">
                <h3 className="font-bold text-sm mb-2 dark:text-yellow-200">{t('treasure.planSettingsRoundRange')}</h3>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    className="w-full p-2 text-lg rounded border text-center dark:bg-neutral-700 dark:border-neutral-600 dark:text-neutral-200"
                    value={startRound || ''}
                    onChange={(e) => setStartRound(parseInt(e.target.value) || 1)}
                  />
                  <span className="shrink-0 dark:text-neutral-300">{t('treasure.fromRound')}</span>
                  <input
                    type="number"
                    min={startRound}
                    className="w-full p-2 text-lg rounded border text-center dark:bg-neutral-700 dark:border-neutral-600 dark:text-neutral-200"
                    value={finalTotalRounds || ''}
                    onChange={(e) => setFinalTotalRounds(parseInt(e.target.value) || 0)}
                  />
                  <span className="shrink-0 dark:text-neutral-300">{t('treasure.toRound')}</span>
                  <button
                    onClick={handleSetMaxRounds}
                    className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold px-4 py-2 rounded-lg shrink-0 disabled:bg-neutral-400 dark:disabled:bg-neutral-600"
                    disabled={!simResult}
                    title={!simResult ? t('treasure.runAvgCalcFirst') : t('treasure.setMaxRoundsTooltip')}
                  >
                    {t('treasure.setToMax')}
                  </button>
                </div>
                {/* Without the cells-per-round figures the range has nothing to multiply, so say so instead of silently ignoring it. */}
                {!simResult && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">{t('treasure.runAvgCalcFirst')}</p>}
              </div>

              {/* Per-round sim results */}
              {simResult && (
                <div>
                  <div className="flex items-baseline gap-2 mb-2">
                    <h3 className="font-bold dark:text-neutral-200">{t('treasure.cellsNeededPerRound')}</h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('treasure.avgOrModifiedValue')}</p>
                  </div>
                  <div className="space-y-1.5">
                    {Object.entries(simResult)
                      .sort(([a], [b]) => Number(a) - Number(b))
                      .map(([round, stats]) => (
                        <div key={round} className="flex items-center gap-2 p-2 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
                          <span className="font-semibold text-sm dark:text-neutral-300 w-20 shrink-0">{t('treasure.roundLabel', { round })}</span>
                          <input
                            type="number"
                            value={stats.avg % 1 === 0 ? stats.avg : stats.avg.toFixed(1)}
                            onChange={(e) => handleResultChange(Number(round), e.target.value)}
                            className="w-20 p-1.5 rounded border text-right text-sm tabular-nums dark:bg-neutral-700 dark:border-neutral-600 dark:text-neutral-200 shrink-0"
                          />
                          <span className="text-xs text-neutral-400 dark:text-neutral-500 shrink-0">{t('treasure.digCells')}</span>
                          <div className="flex items-center gap-1.5 text-[10px] tabular-nums text-neutral-400 dark:text-neutral-500 shrink-0">
                            <span>
                              {t('road_puzzle.mcMin')} {stats.min}
                            </span>
                            <span>
                              {t('road_puzzle.mcMax')} {stats.max}
                            </span>
                            <span>σ {stats.stdDev.toFixed(1)}</span>
                          </div>
                          <div className="ml-auto shrink-0">
                            <ItemIcon type={costType} itemId={costId} amount={Math.ceil(stats.avg * costPerCell)} size={9} eventData={eventData} iconData={iconData} />
                          </div>
                        </div>
                      ))}
                  </div>

                  {/* Plan Result */}
                  {finalTotalRounds >= startRound &&
                    (() => {
                      let totalCost = 0;
                      const totalRewards: Record<string, number> = {};
                      const repeatingRoundData = treasureData.round.find((r) => r.TreasureRound === loopRoundNum);
                      if (!repeatingRoundData) return null;

                      for (let i = startRound; i <= finalTotalRounds; i++) {
                        const roundNum = i < loopRoundNum ? i : loopRoundNum;
                        const roundData = roundNum === loopRoundNum ? repeatingRoundData : treasureData.round.find((r) => r.TreasureRound === roundNum);
                        const avgCells = simResult[roundNum]?.avg ?? 0;
                        if (!roundData || avgCells === 0) continue;

                        totalCost += avgCells * costPerCell;

                        const cellReward = treasureData.cell_reward[roundData.CellRewardId];
                        if (cellReward) {
                          const cellKey = `${cellReward.RewardParcelTypeStr[0]}_${cellReward.RewardParcelId[0]}`;
                          totalRewards[cellKey] = (totalRewards[cellKey] || 0) + cellReward.RewardParcelAmount[0] * avgCells;
                        }

                        const treasuresInRound = roundData.RewardId.map((id) => treasureData.reward[id]);
                        const biggestTreasure = [...treasuresInRound].sort((a, b) => b.CellUnderImageWidth * b.CellUnderImageHeight - a.CellUnderImageWidth * a.CellUnderImageHeight)[0];

                        roundData.RewardId.forEach((tid, index) => {
                          const treasure = treasureData.reward[tid];
                          const quantity = roundData.RewardAmount[index];
                          if (config.goal === 'clear_all' || (config.goal === 'biggest_only' && treasure.Id === biggestTreasure.Id)) {
                            for (let q = 0; q < quantity; q++) {
                              treasure.RewardParcelId.forEach((id, rIndex) => {
                                const key = `${treasure.RewardParcelTypeStr[rIndex]}_${id}`;
                                totalRewards[key] = (totalRewards[key] || 0) + treasure.RewardParcelAmount[rIndex];
                              });
                            }
                          }
                        });
                      }

                      const sortedRewards = Object.entries(totalRewards).sort(([ka], [kb]) => getItemSortPriority(ka, eventData) - getItemSortPriority(kb, eventData));

                      return (
                        <div className="mt-4">
                          <h3 className="font-bold dark:text-neutral-200 mb-2">{t('treasure.planResultTitle', { start: startRound, end: finalTotalRounds })}</h3>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Cost */}
                            <div className="bg-red-50 dark:bg-red-900/40 rounded-lg overflow-hidden">
                              <div className="px-3 py-2 border-b border-red-100 dark:border-red-800/50">
                                <h4 className="font-semibold text-red-800 dark:text-red-300 text-sm">{t_ui('totalCost')}</h4>
                              </div>
                              <div className="p-3">
                                <ItemIcon type={costType} itemId={costId} amount={Math.ceil(totalCost)} size={10} eventData={eventData} iconData={iconData} />
                              </div>
                            </div>

                            {/* Rewards table */}
                            <div className="bg-green-50 dark:bg-green-900/40 rounded-lg overflow-hidden">
                              <div className="px-3 py-2 border-b border-green-100 dark:border-green-800/50">
                                <h4 className="font-semibold text-green-800 dark:text-green-300 text-sm">{t('treasure.totalExpectedRewards')}</h4>
                              </div>
                              <div className="overflow-x-auto">
                                <table className="w-full text-xs border-collapse">
                                  <thead>
                                    <tr className="border-b border-green-100 dark:border-green-800/50">
                                      <th className="text-left py-1.5 px-3 font-semibold text-green-700 dark:text-green-400">{t_ui('item')}</th>
                                      <th className="text-right py-1.5 px-3 font-semibold text-green-700 dark:text-green-400">{t_ui('amount')}</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-green-100/60 dark:divide-green-800/30">
                                    {sortedRewards.map(([key, amount]) => {
                                      const [type, id] = key.split('_');
                                      return (
                                        <tr key={key} className="hover:bg-green-100/40 dark:hover:bg-green-800/20 transition-colors">
                                          <td className="py-1.5 px-3">
                                            <ItemIcon type={type} itemId={id} amount={0} size={9} eventData={eventData} iconData={iconData} />
                                          </td>
                                          <td className="py-1.5 px-3 text-right font-semibold tabular-nums dark:text-neutral-200">{Math.round(amount).toLocaleString()}</td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Probability Tab ── */}
        {activeTab === 'probability' && <ProbabilityCalculator rounds={roundsForInfo} rewards={treasureData.reward} loopRound={loopRoundNum} />}
      </div>

      {interactiveSimState.show && interactiveSimState.roundData && (
        <InteractiveSimulator
          roundData={interactiveSimState.roundData}
          treasureRewards={treasureData.reward}
          onClose={() => setInteractiveSimState({ show: false, roundData: null })}
          onComplete={(clicks) => {
            const roundData = interactiveSimState.roundData;
            if (roundData) {
              handleResultChange(roundData.TreasureRound, clicks.toString());
            }
            setInteractiveSimState({ show: false, roundData: null });
          }}
        />
      )}
    </>
  );
};
