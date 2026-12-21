// src/components/event/CardMatchPlanner.tsx

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { FaFlag } from 'react-icons/fa';
import { ItemIcon } from '../../../components/item/Icon';
import { SimRunButton } from '../components/SimRunButton';
import type { EventData, IconData, ConcentrationReward } from '~/types/plannerData';
import { useTranslation } from 'react-i18next';

import { getItemSortPriority } from '~/features/event-planner/logic/itemSort';
import { usePlanForEvent } from '~/store/planner/useEventPlanStore';
import { useEventSettings } from '~/features/event-planner/useSettingsStore';
import { type CardMatchSimConifg, defaultCardMatchSimConfig } from '~/types/minigame/cardMatch';
import type { WithNonNullable } from '~/utils/WithNonNullable';
import { runAsync } from '~/utils/runAsync';
import { cardMatchFlipsSim, findPrecomputed, runSimDef } from '~/features/event-planner/sim/simDefs';
import { buildCardMatchRoundReward, computeCardMatchResult } from '~/features/event-planner/logic/planSources/simMinigames';
import { useSimBundle, type SimMode, type SimSourceInfo } from '~/features/event-planner/sim/cachedSim';
import { PrecomputedSwitch, usePrecomputedSwitch } from '../components/PrecomputedSwitch';

export type { CardMatchSimConifg };
export { defaultCardMatchSimConfig };

// Source of the shown flips figure per event. The plan keeps the result across tab switches but not where its flips came
// from, so it is remembered here (module-level: survives tab switches, not reloads).
const flipSourceCache = new Map<number, SimSourceInfo>();

// ----------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------

interface CardMatchPlannerProps {
  eventId: number;
  eventData: WithNonNullable<EventData, 'currency' | 'concentration'>;
  iconData: IconData;
  remainingCurrency: Record<number, number>;
}

// ----------------------------------------------------------------------
// Component
// ----------------------------------------------------------------------

export const CardMatchPlanner = ({ eventId, eventData, iconData, remainingCurrency }: CardMatchPlannerProps) => {
  const { t } = useTranslation('planner', { keyPrefix: 'cardmatch' });
  const { t: t_ui } = useTranslation('ui');
  const { t: t_planner } = useTranslation('planner');

  // UI State
  const [isRunning, setIsRunning] = useState(false);
  // const [activeTab, setActiveTab] = useState<'simulation' | 'info'>('simulation');
  // const [viewMode, setViewMode] = useState<'total' | 'average'>('total');

  const {
    cardMatchActiveTab: activeTab,
    setCardMatchActiveTab: setActiveTab,
    cardMatchViewMode: viewMode,
    setCardMatchViewMode: setViewMode,
    cardMatchDisplayResult: displayResult,
    setCardMatchDisplayResult: setDisplayResult,
  } = useEventSettings(eventId);

  const { cardMatchSimConfig, setCardMatchSimConfig: setConfig } = usePlanForEvent(eventId);
  const config = cardMatchSimConfig ?? defaultCardMatchSimConfig;

  const concentrationData = eventData.concentration;
  const simBundle = useSimBundle(eventId);
  const maxOpenCount = concentrationData.info[0].MaxCardOpenCount;
  const precomputedFlips = findPrecomputed(cardMatchFlipsSim, { maxOpenCount }, simBundle);
  // Requested source of the flips figure for the next run: set by the run button, the switch and the auto calculators.
  const flipSourceRef = useRef<SimMode>(flipSourceCache.get(eventId)?.mode ?? 'precomputed');
  const [flipSource, setFlipSourceState] = useState<SimSourceInfo | null>(() => flipSourceCache.get(eventId) ?? null);
  const setFlipSource = useCallback(
    (info: SimSourceInfo) => {
      flipSourceCache.set(eventId, info);
      setFlipSourceState(info);
    },
    [eventId],
  );
  const precomputedSwitch = usePrecomputedSwitch(displayResult ? flipSource : null);
  // Turning the switch off keeps the shown result; the next run (and the auto calculators) simulate the flips here.
  const turnOffPrecomputed = () => {
    flipSourceRef.current = 'local';
    precomputedSwitch.turnOff();
  };
  // Average flips per round: the precomputed figure in that mode, otherwise a local run of `runs` games.
  const flipsOf = useCallback(
    (runs: number): { avgFlips: number; stdFlips: number; source: SimSourceInfo } => {
      if (flipSourceRef.current === 'precomputed' && precomputedFlips) {
        return { avgFlips: precomputedFlips.output.avg, stdFlips: precomputedFlips.output.stdDev, source: { mode: 'precomputed', runs: precomputedFlips.runs } };
      }
      const { avg, stdDev } = runSimDef(cardMatchFlipsSim, { maxOpenCount }, runs).output;
      return { avgFlips: avg, stdFlips: stdDev, source: { mode: 'local', runs } };
    },
    [precomputedFlips, maxOpenCount],
  );

  // ----------------------------------------------------------------------
  // Helpers: Data Processing
  // ----------------------------------------------------------------------

  // Every item a round can drop
  const droppableItemIds = useMemo(() => new Set(concentrationData.reward.flatMap((r) => r.RewardParcelId)), [concentrationData]);

  // Rewards of one cleared round (pair matches plus the round renewal reward)
  const calculateRoundReward = useMemo(() => buildCardMatchRoundReward(concentrationData), [concentrationData]);

  // ----------------------------------------------------------------------
  // Main Logic: Simulation Run
  // ----------------------------------------------------------------------
  const runSimulation = useCallback(
    (overrideTargetClears?: number) => {
      if (!config) return;

      const targetClears = overrideTargetClears ?? config.targetClears;
      const flips = flipsOf(config.simIterations);
      setFlipSource(flips.source);
      setDisplayResult(computeCardMatchResult(concentrationData, config.startRound, targetClears, flips, calculateRoundReward));

      if (overrideTargetClears !== undefined) {
        // setConfig(prev => ({ ...prev, targetClears: overrideTargetClears }));
        setConfig({ ...config, targetClears: overrideTargetClears });
      }
    },
    [concentrationData, config.targetClears, config.startRound, config.simIterations, calculateRoundReward, flipsOf, setFlipSource],
  );

  const handleRunSimulationButton = useCallback(
    (source: SimMode) => {
      flipSourceRef.current = source;
      setIsRunning(true);
      void runAsync(() => runSimulation()).finally(() => setIsRunning(false));
    },
    [runSimulation],
  );

  // ----------------------------------------------------------------------
  // Auto Calculators
  // ----------------------------------------------------------------------

  // The auto calculators follow the switch: precomputed flips while it is on (or before any result), local ones when off.
  const syncFlipSourceToSwitch = () => {
    flipSourceRef.current = !displayResult || precomputedSwitch.on ? 'precomputed' : 'local';
  };

  // 1. Consume all entry tickets (Cost Items)
  const handleSetMaxPlayable = () => {
    syncFlipSourceToSwitch();
    const info = concentrationData.info[0];
    const costId = info.CostGoods.ConsumeParcelId[0];
    const costAmount = info.CostGoods.ConsumeParcelAmount[0];
    const costKey = `Item_${costId}`;

    const prevCost = displayResult?.totalCosts[costKey] || 0;
    const currentBalance = (remainingCurrency[costId] || 0) + prevCost;

    if (currentBalance <= 0) {
      runSimulation(0);
      return;
    }

    const { avgFlips } = flipsOf(500);
    const costPerRound = avgFlips * costAmount;

    if (costPerRound <= 0) return;

    const maxRounds = Math.floor(currentBalance / costPerRound);
    runSimulation(maxRounds);
  };

  // 2. Fill in missing reward items (Reward Items)
  const handleSetTargetDeficit = () => {
    syncFlipSourceToSwitch();
    const info = concentrationData.info[0];
    const instantClearRound = info.InstantClearRound || 10;

    // Filter only items dropped in this mini-game
    // Identify reward items (exclude cost item)
    const costId = info.CostGoods.ConsumeParcelId[0];
    const rewardItems = eventData.currency.filter((c) => c.ItemUniqueId !== costId && droppableItemIds.has(c.ItemUniqueId));

    const deficits: Record<number, number> = {};
    let hasDeficit = false;

    rewardItems.forEach((item) => {
      const key = `${item.EventContentItemType === 2 ? 'Currency' : 'Item'}_${item.ItemUniqueId}`;
      const prevReward = displayResult?.totalRewards[key] || 0;
      // Undo calculated simulation results to calculate net balance
      const baseBalance = (remainingCurrency[item.ItemUniqueId] || 0) - prevReward;

      if (baseBalance < 0) {
        deficits[item.ItemUniqueId] = -baseBalance; // Convert to positive number and save required amount
        hasDeficit = true;
      }
    });

    if (!hasDeficit) {
      runSimulation(0);
      return;
    }

    let simulatedRounds = 0;
    const accumulatedRewards: Record<number, number> = {};
    const maxLimit = 500;

    while (simulatedRounds < maxLimit) {
      const unsatisfied = Object.entries(deficits).some(([idStr, needed]) => {
        const id = Number(idStr);
        return (accumulatedRewards[id] || 0) < needed;
      });

      if (!unsatisfied) break;

      const currentRound = config.startRound + simulatedRounds;
      const roundRewards = calculateRoundReward(currentRound, instantClearRound);

      Object.entries(roundRewards).forEach(([key, amount]) => {
        const id = Number(key.split('_')[1]);
        accumulatedRewards[id] = (accumulatedRewards[id] || 0) + amount;
      });

      simulatedRounds++;
    }

    console.log('simulatedRounds', simulatedRounds);
    runSimulation(simulatedRounds);
  };

  // ----------------------------------------------------------------------
  // Icon Lookups for Buttons
  // ----------------------------------------------------------------------
  const costItemInfo = useMemo(() => {
    const id = concentrationData.info[0].CostGoods.ConsumeParcelId[0];
    // Consumable items are usually type Item(4)
    return { type: 'Item', id };
  }, [concentrationData]);

  const mainRewardItemInfo = useMemo(() => {
    const costId = concentrationData.info[0].CostGoods.ConsumeParcelId[0];

    // Find items among event currencies that are not cost items and exist in the drop list
    const targetCurrency = eventData.currency.find((c) => c.ItemUniqueId !== costId && droppableItemIds.has(c.ItemUniqueId));

    console.log('targetCurrency', targetCurrency);
    if (targetCurrency) {
      return {
        type: targetCurrency.EventContentItemType === 2 ? 'Currency' : 'Item',
        id: targetCurrency.ItemUniqueId,
      };
    }

    console.log('droppableItemIds', droppableItemIds);
    // Fallback: Any one of the drop IDs
    const firstDropId = Array.from(droppableItemIds)[0];
    return firstDropId ? { type: 'Item', id: firstDropId } : null;
  }, [concentrationData, eventData, droppableItemIds]);

  // Unused: rewardTable grouped by round (kept for reference).

  // Initial run, once the precomputed bundle (or its absence) is known
  useEffect(() => {
    if (!displayResult && simBundle) {
      runSimulation();
    }
  }, [simBundle]);

  const { matchRewards, roundRewards } = useMemo(() => {
    const matches: ConcentrationReward[] = [];
    const rounds: Record<number, ConcentrationReward[]> = {};

    concentrationData.reward.forEach((r) => {
      if (r.ConcentrationRewardTypeStr === 'PairMatch') {
        matches.push(r);
      } else {
        // RoundRenewal and others
        if (!rounds[r.Round]) rounds[r.Round] = [];
        rounds[r.Round].push(r);
      }
    });

    // Sort matches by rarity (SSR -> N)
    matches.sort((a, b) => b.Rarity - a.Rarity);

    return { matchRewards: matches, roundRewards: rounds };
  }, [concentrationData]);

  return (
    <>
      <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100"> {t('page.cardMatchSimulator', 'Card Match')}</h2>

      <div className="mt-4 ">
        {/* Tabs */}
        <div className="flex border-b dark:border-neutral-700 mb-4">
          <button
            className={`px-4 py-2 font-bold border-b-2 transition-colors ${activeTab === 'simulation' ? 'text-blue-600 border-blue-600' : 'text-neutral-500 border-transparent hover:text-neutral-700'}`}
            onClick={() => setActiveTab('simulation')}
          >
            {t('tab.simulation', 'Simulator')}
          </button>
          <button
            className={`px-4 py-2 font-bold border-b-2 transition-colors ${activeTab === 'info' ? 'text-blue-600 border-blue-600' : 'text-neutral-500 border-transparent hover:text-neutral-700'}`}
            onClick={() => setActiveTab('info')}
          >
            {t('tab.rewardInfo', 'Reward Info')}
          </button>
        </div>

        {/* ---------------------------------------------------------------------- */}
        {/* Tab 1: Simulation & Planner */}
        {/* ---------------------------------------------------------------------- */}
        {activeTab === 'simulation' && (
          <div className="space-y-6 animate-fade-in">
            {/* Algorithm Info */}
            <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg border border-blue-100 dark:border-blue-800/30">
              <div className="flex items-start gap-3">
                <div>
                  <h4 className="font-bold text-blue-800 dark:text-blue-200 text-sm mb-1">{t('cardMatch.algoTitle', 'Simulation Algorithm: Perfect Memory')}</h4>
                  <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                    {t(
                      'cardMatch.algoDesc',
                      'This simulation assumes the player remembers every flipped card. If a pair location is known, it is matched immediately. This calculates the minimum expected cost for clearing the board.',
                    )}
                  </p>
                </div>
              </div>
            </div>

            {/* Controls */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Left: Settings */}
              <div className="space-y-4">
                <h3 className="font-bold text-neutral-800 dark:text-neutral-200 border-b pb-2 dark:border-neutral-700">{t_ui('settings')}</h3>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-neutral-500 dark:text-neutral-400 mb-1">{t_ui('startRound', 'Start Round')}</label>
                    <input
                      type="number"
                      min={1}
                      value={config.startRound}
                      //  onChange={e => setConfig(p => ({ ...p, startRound: Math.max(1, parseInt(e.target.value) || 1) }))}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          startRound: Math.max(1, parseInt(e.target.value) || 1),
                        })
                      }
                      className="w-full p-2 rounded bg-neutral-50 border dark:bg-neutral-700 dark:border-neutral-600 dark:text-neutral-100"
                    />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-x-2 mb-1 text-xs font-bold text-neutral-500 dark:text-neutral-400">
                      <label>{t('label.simIterations', 'Sim Iterations')}</label>
                      <PrecomputedSwitch
                        on={precomputedSwitch.on}
                        precomputedRuns={precomputedFlips?.runs ?? null}
                        isRunning={isRunning}
                        onTurnOn={() => handleRunSimulationButton('precomputed')}
                        onTurnOff={turnOffPrecomputed}
                      />
                    </div>
                    <input
                      type="number"
                      step={100}
                      min={100}
                      value={precomputedSwitch.on ? (precomputedFlips?.runs ?? config.simIterations) : config.simIterations}
                      disabled={precomputedSwitch.on}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          simIterations: parseInt(e.target.value) || 1000,
                        })
                      }
                      className={'w-full p-2 rounded bg-neutral-50 border dark:bg-neutral-700 dark:border-neutral-600 dark:text-neutral-100 disabled:text-neutral-400 dark:disabled:text-neutral-500'}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-500 dark:text-neutral-400 mb-1">{t('label.targetClears', 'Target Clears (Rounds)')}</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={0}
                      value={config.targetClears}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          targetClears: Math.max(0, parseInt(e.target.value) || 0),
                        })
                      }
                      className="grow p-2 rounded bg-neutral-50 border dark:bg-neutral-700 dark:border-neutral-600 dark:text-neutral-100"
                    />
                    <SimRunButton
                      isRunning={isRunning}
                      onClick={() => handleRunSimulationButton(precomputedSwitch.on ? 'precomputed' : 'local')}
                      className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 rounded shadow-sm transition-all active:scale-95"
                    >
                      {t_planner('button.runSimulation')}
                    </SimRunButton>
                  </div>
                </div>
              </div>

              {/* Right: Auto Calculators */}
              <div className="space-y-4">
                <h3 className="font-bold text-neutral-800 dark:text-neutral-200 border-b pb-2 dark:border-neutral-700">{t('ui.autoCalculate', 'Auto-Set Rounds')}</h3>
                <div className="grid grid-cols-1 gap-3">
                  {/* Button 1: Use All Cost Item */}
                  <button
                    onClick={handleSetMaxPlayable}
                    className="flex items-center justify-between p-3 rounded border border-neutral-200 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors text-left group"
                  >
                    <div>
                      <div className="font-bold text-sm text-neutral-800 dark:text-neutral-200">{t('button.consumeAllCost', 'Use All Tickets')}</div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{t('desc.consumeAllCost', 'Set rounds to consume all owned cost items.')}</div>
                    </div>
                    <div className="group-hover:scale-110 transition-transform">
                      {costItemInfo && (
                        // <ItemIcon
                        //     type={costItemInfo.type}
                        //     itemId={String(costItemInfo.id)}
                        //     size={28}
                        //     eventData={eventData}
                        //     iconData={iconData}
                        // />

                        <img src={`data:image/webp;base64,${iconData.Item?.[costItemInfo.id]}`} className="inline w-14 h-14 ml-0.5 object-cover" />
                      )}
                    </div>
                  </button>

                  {/* Button 2: Fulfill Deficit (Main Currency) */}
                  <button
                    onClick={handleSetTargetDeficit}
                    className="flex items-center justify-between p-3 rounded border border-neutral-200 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors text-left group"
                  >
                    <div>
                      <div className="font-bold text-sm text-neutral-800 dark:text-neutral-200">{t('button.fulfillDeficit', 'Fulfill Deficits')}</div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{t('desc.fulfillDeficit', 'Set rounds to acquire missing shop items.')}</div>
                    </div>
                    <div className="group-hover:scale-110 transition-transform">
                      {mainRewardItemInfo && (
                        // <ItemIcon
                        //     type={mainRewardItemInfo.type}
                        //     itemId={String(mainRewardItemInfo.id)}
                        //     size={28}
                        //     eventData={eventData}
                        //     iconData={iconData}
                        // />
                        <img src={`data:image/webp;base64,${iconData.Item?.[mainRewardItemInfo.id]}`} className="inline w-14 h-14 ml-0.5 object-cover" />
                      )}
                    </div>
                  </button>
                </div>
              </div>
            </div>

            {/* Results Display */}
            {displayResult && (
              <div className="mt-8 space-y-4 pt-4 border-t dark:border-neutral-700">
                <div className="flex justify-between items-center">
                  <h3 className="font-bold text-lg text-neutral-800 dark:text-neutral-100">{t('ui.simulationResults', 'Simulation Results')}</h3>

                  {/* View Mode Toggle */}
                  <div className="bg-neutral-100 dark:bg-neutral-700 p-1 rounded-lg flex text-xs font-bold">
                    <button
                      onClick={() => setViewMode('total')}
                      className={`px-3 py-1.5 rounded-md transition-all ${viewMode === 'total' ? 'bg-white dark:bg-neutral-600 shadow text-blue-600 dark:text-blue-400' : 'text-neutral-500 dark:text-neutral-400'}`}
                    >
                      {t('label.total', 'Total')}
                    </button>
                    <button
                      onClick={() => setViewMode('average')}
                      className={`px-3 py-1.5 rounded-md transition-all ${viewMode === 'average' ? 'bg-white dark:bg-neutral-600 shadow text-blue-600 dark:text-blue-400' : 'text-neutral-500 dark:text-neutral-400'}`}
                    >
                      {t('label.average', 'Avg / Round')}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Cost Display */}
                  <div className="bg-red-50 dark:bg-red-900/20 p-4 rounded-xl border border-red-100 dark:border-red-900/30">
                    <div className="flex justify-between mb-3">
                      <span className="font-bold text-red-700 dark:text-red-300">{t('label.estimatedCost', 'Estimated Cost')}</span>
                      <span className="text-xs font-medium text-red-600/70 bg-red-100 dark:bg-red-900/50 px-2 py-0.5 rounded-full">
                        {t('label.avgFlips', 'Avg Flips')}: {displayResult.avgFlipsPerRound.toFixed(2)}
                        {displayResult.stdFlipsPerRound !== undefined && ` (σ ${displayResult.stdFlipsPerRound.toFixed(2)})`}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      {Object.entries(displayResult.totalCosts).map(([key, total]) => {
                        const amount = viewMode === 'average' && displayResult.targetClears > 0 ? total / displayResult.targetClears : total;
                        return (
                          <div key={key} className="flex flex-col items-center">
                            <ItemIcon type={key.split('_')[0]} itemId={key.split('_')[1]} amount={amount} size={11} eventData={eventData} iconData={iconData} />
                            {/* <span className="text-xs font-bold text-red-600 mt-1">
                                            -{Math.round(amount).toLocaleString()}
                                        </span> */}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Reward Display */}
                  <div className="bg-green-50 dark:bg-green-900/20 p-4 rounded-xl border border-green-100 dark:border-green-900/30">
                    <div className="mb-3 font-bold text-green-700 dark:text-green-300">{t('label.estimatedRewards', 'Estimated Rewards')}</div>
                    <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto pr-1">
                      {Object.entries(displayResult.totalRewards)
                        .sort(([key_a], [key_b]) => getItemSortPriority(key_a, eventData) - getItemSortPriority(key_b, eventData))
                        .map(([key, total]) => {
                          if (total <= 0) return null;
                          const amount = viewMode === 'average' && displayResult.targetClears > 0 ? total / displayResult.targetClears : total;

                          if (amount < 0.1) return null;

                          return (
                            <div key={key} className="flex flex-col items-center">
                              <ItemIcon type={key.split('_')[0]} itemId={key.split('_')[1]} amount={amount} size={11} eventData={eventData} iconData={iconData} />
                              {/* <span className="text-xs font-bold text-green-600 mt-1">
                                                +{Math.round(amount).toLocaleString()}
                                            </span> */}
                            </div>
                          );
                        })}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ---------------------------------------------------------------------- */}
        {/* Tab 2: Reward Info */}
        {/* ---------------------------------------------------------------------- */}
        {activeTab === 'info' && (
          <div className="space-y-8 animate-fade-in">
            {/* 1. Card Flip Rewards Table */}
            <div className="overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700">
              <div className="px-4 py-2 bg-neutral-100 dark:bg-neutral-700/50 border-b dark:border-neutral-700 font-bold text-sm flex items-center gap-2">
                <span></span> {t('cardMatch.flipRewardTitle', 'Card Match Rewards')}
                <span className="text-xs font-normal text-neutral-500 dark:text-neutral-400 ml-auto">* {t('cardMatch.flipRewardDesc', 'Obtained every time a pair is matched')}</span>
              </div>
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-neutral-700 uppercase bg-neutral-50 dark:bg-neutral-700 dark:text-neutral-400">
                  <tr>
                    <th className="px-4 py-3 w-1/3">{t('label.type')}</th>
                    <th className="px-4 py-3">{t_ui('reward')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y dark:divide-neutral-700 bg-white dark:bg-neutral-800">
                  {matchRewards.map((reward) => (
                    <tr key={`match-${reward.UniqueId}`} className="hover:bg-neutral-50 dark:hover:bg-neutral-700">
                      <td className="px-4 py-3 align-middle">
                        <span
                          className={`font-bold text-xs px-2 py-1 rounded border ${
                            reward.Rarity === 3
                              ? 'text-purple-600 border-purple-200 bg-purple-50 dark:bg-purple-900/20 dark:border-purple-800 dark:text-purple-300'
                              : reward.Rarity === 2
                                ? 'text-amber-600 border-amber-200 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-800 dark:text-amber-300'
                                : reward.Rarity === 1
                                  ? 'text-blue-600 border-blue-200 bg-blue-50 dark:bg-blue-900/20 dark:border-blue-800 dark:text-blue-300'
                                  : 'text-neutral-600 border-neutral-200 bg-neutral-50 dark:bg-neutral-700 dark:border-neutral-600 dark:text-neutral-300'
                          }`}
                        >
                          {reward.Rarity === 3 ? 'SSR' : reward.Rarity === 2 ? 'SR' : reward.Rarity === 1 ? 'R' : 'N'}
                        </span>
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex flex-wrap gap-1">
                          {reward.RewardParcelId.map((pid, i) => (
                            <ItemIcon key={i} type={reward.RewardParcelTypeStr[i]} itemId={String(pid)} amount={reward.RewardParcelAmount[i]} size={10} eventData={eventData} iconData={iconData} />
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* 2. Round Clear Rewards Table */}
            <div className="overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700">
              <div className="px-4 py-2 bg-neutral-100 dark:bg-neutral-700/50 border-b dark:border-neutral-700 font-bold text-sm flex items-center gap-2">
                <FaFlag /> {t('cardMatch.clearRewardTitle', 'Round Clear Rewards')}
                <span className="text-xs font-normal text-neutral-500 dark:text-neutral-400 ml-auto">* {t('cardMatch.clearRewardDesc', 'Obtained when clearing the board')}</span>
              </div>
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-neutral-700 uppercase bg-neutral-50 dark:bg-neutral-700 dark:text-neutral-400">
                  <tr>
                    <th className="px-4 py-3 w-24">{t_ui('round')}</th>
                    <th className="px-4 py-3">{t_ui('reward')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y dark:divide-neutral-700 bg-white dark:bg-neutral-800">
                  {Object.entries(roundRewards).map(([roundStr, rewards]) => {
                    const round = Number(roundStr);
                    // Loop round check logic (assuming last items are loops or explicit flag)
                    const isLoop = rewards.some((r) => r.IsLoop);

                    return (
                      <tr key={`round-${round}`} className="hover:bg-neutral-50 dark:hover:bg-neutral-700">
                        <td className="px-4 py-3 font-medium border-r dark:border-neutral-700 bg-neutral-50/50 dark:bg-neutral-800/50">
                          {isLoop ? (
                            <span className="flex items-center gap-1">
                              {round}+ <span className="text-[10px] uppercase text-neutral-400">(Loop)</span>
                            </span>
                          ) : (
                            <span>{round}</span>
                          )}
                        </td>
                        <td className="px-4 py-2">
                          <div className="flex flex-col gap-1">
                            {rewards.map((reward, rIdx) => (
                              <div key={rIdx} className="flex flex-wrap gap-1 items-center">
                                {reward.RewardParcelId.map((pid, i) => (
                                  <ItemIcon
                                    key={`${rIdx}-${i}`}
                                    type={reward.RewardParcelTypeStr[i]}
                                    itemId={String(pid)}
                                    amount={reward.RewardParcelAmount[i]}
                                    size={10}
                                    eventData={eventData}
                                    iconData={iconData}
                                  />
                                ))}
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </>
  );
};
