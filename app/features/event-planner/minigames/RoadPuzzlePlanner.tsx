// app/components/planner/minigame/RoadPuzzlePlanner.tsx
import { useState, useMemo, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { ItemIcon } from '../../../components/item/Icon';
import type { EventData, IconData } from '~/types/plannerData';
import { usePlanForEvent } from '~/store/planner/useEventPlanStore';
import { defaultRoadPuzzleConfig, type RoadPuzzleConfig } from '~/types/minigame/roadPuzzle';
import type { SolveResult } from '~/features/event-planner/logic/solveRoadPuzzle';
import { computeRoadPuzzleResult, getRoadPuzzleSelection, solveRoadPuzzleMaps } from '~/features/event-planner/logic/planSources/roadPuzzle';
import { ROAD_PUZZLE_MAPS, calculateMapRails } from '~/data/roadPuzzleMaps';
import { RoadPuzzleMapSolver } from './RoadPuzzleMapSolver';
import { NumberInput } from '../../../components/common/NumberInput';
import { SimRunButton } from '../components/SimRunButton';
import { type MapStats, buildRoundInfos } from '~/features/event-planner/logic/roadPuzzleSim';
import { findPrecomputed, simKey, roadPuzzleMapArgs, roadPuzzleMapSim } from '~/features/event-planner/sim/simDefs';
import { cachedSimAll, minPrecomputedRuns, useSimBundle, useSimSource, type SimMode } from '~/features/event-planner/sim/cachedSim';
import { PrecomputedSwitch, usePrecomputedSwitch } from '../components/PrecomputedSwitch';

interface RoadPuzzlePlannerProps {
  eventId: number;
  eventData: EventData;
  iconData: IconData;
}

interface McResult {
  perMap: Record<string, MapStats>;
  // Settings the result was computed for; a result for other settings counts as missing.
  settingsKey: string;
}

export const RoadPuzzlePlanner = (props: RoadPuzzlePlannerProps) => {
  const data = props.eventData.minigame_road_puzzle;
  return data ? <RoadPuzzlePlannerContent {...props} eventData={{ ...props.eventData, minigame_road_puzzle: data }} /> : null;
};

const RoadPuzzlePlannerContent = ({
  eventId,
  eventData,
  iconData,
}: RoadPuzzlePlannerProps & { eventData: RoadPuzzlePlannerProps['eventData'] & { minigame_road_puzzle: NonNullable<RoadPuzzlePlannerProps['eventData']['minigame_road_puzzle']> } }) => {
  const { t } = useTranslation('planner', { keyPrefix: 'road_puzzle' });
  const { t: t_ui } = useTranslation('ui');
  const { t: t_planner } = useTranslation('planner');
  const [activeTab, setActiveTab] = useState<'overview' | 'calculator' | 'maps'>('overview');
  const [mapsRound, setMapsRound] = useState<number>(1);
  const [simCount, setSimCount] = useState(1000);
  const [mcResult, setMcResult] = useState<McResult | null>(null);

  const { roadPuzzleConfig, setRoadPuzzleConfig } = usePlanForEvent(eventId);
  const config: RoadPuzzleConfig = roadPuzzleConfig ?? defaultRoadPuzzleConfig;

  const roadPuzzleData = eventData.minigame_road_puzzle;

  const tileTypes = useMemo(() => {
    const types = new Set<number>();
    for (const tile of roadPuzzleData.rail_tile) {
      if (tile.OriginalTile) types.add(tile.RailTileType);
    }
    return [...types].sort();
  }, [roadPuzzleData.rail_tile]);

  const roundInfos = useMemo(() => buildRoundInfos(roadPuzzleData), [roadPuzzleData]);

  // Solve all known maps after mount so initial render is not blocked
  const [autoSolveResults, setAutoSolveResults] = useState<Record<string, SolveResult>>({});
  useEffect(() => {
    setAutoSolveResults(solveRoadPuzzleMaps(roundInfos));
  }, [roundInfos]);

  // Stage view: stages 1..lastNonLoopRound = non-loop game rounds, later stages = loop iterations.
  const { startStage, effectiveEndStage, loopCount, includesLoop, selectedRounds } = useMemo(() => getRoadPuzzleSelection(roundInfos, config), [roundInfos, config]);

  // Simulate ALL maps across all rounds — independent of the user's selected range.
  const mapArgs = useMemo(() => {
    const list: { name: string; args: ReturnType<typeof roadPuzzleMapArgs> }[] = [];
    for (const roundInfo of roundInfos) {
      for (const m of roundInfo.maps) {
        const solveResult = autoSolveResults[m.name];
        if (!solveResult?.found || list.some((entry) => entry.name === m.name)) continue;
        list.push({ name: m.name, args: roadPuzzleMapArgs(m.name, m.toPlace, solveResult.minTiles) });
      }
    }
    return list;
  }, [roundInfos, autoSolveResults]);
  const simBundle = useSimBundle(eventId);
  const precomputedRuns = useMemo(() => (simBundle ? minPrecomputedRuns(mapArgs.map(({ args }) => findPrecomputed(roadPuzzleMapSim, args, simBundle))) : null), [simBundle, mapArgs]);

  const settingsKey = useMemo(() => mapArgs.map(({ args }) => simKey(roadPuzzleMapSim, args)).join(','), [mapArgs]);
  const handleRunMC = useCallback(
    (mode: SimMode) => {
      runSim(
        () =>
          cachedSimAll(
            roadPuzzleMapSim,
            mapArgs.map(({ args }) => args),
            simCount,
            eventId,
            mode,
          ),
        ({ outputs, source }, isCurrent) => {
          if (!isCurrent) return null;
          setMcResult({ perMap: Object.fromEntries(mapArgs.map(({ name }, i) => [name, outputs[i]])), settingsKey });
          return source;
        },
      );
    },
    // runSim (declared below, called only after render) is stable.
    [mapArgs, simCount, eventId, settingsKey],
  );
  const {
    source: simSource,
    isRunning: isSimulating,
    runSim,
  } = useSimSource({
    scope: `roadPuzzle:${eventId}`,
    settingsKey,
    precomputedAvailable: precomputedRuns !== null,
    hasResult: mcResult?.settingsKey === settingsKey,
    applyPrecomputed: () => handleRunMC('precomputed'),
  });
  const precomputedSwitch = usePrecomputedSwitch(simSource);

  // Cost and rewards of the planned rounds
  const planResult = useMemo(() => computeRoadPuzzleResult(roadPuzzleData, roundInfos, config, autoSolveResults), [roadPuzzleData, roundInfos, config, autoSolveResults]);

  const tileTypeName = (type: number) => t(`tileType${type as 1}`);

  const getMapDisplayName = (round: number, mapIndex: number, mapName: string, totalMaps: number, toPlace?: Record<number, number>): string => {
    const rails = toPlace
      ? { straight: toPlace[1] ?? 0, longCurve: toPlace[2] ?? 0, shortCurve: toPlace[3] ?? 0 }
      : (() => {
          const mapData = ROAD_PUZZLE_MAPS[mapName];
          return mapData ? calculateMapRails(mapData) : null;
        })();
    if (totalMaps === 1) {
      return rails ? t('mapDisplaySingle', { round, straight: rails.straight, longCurve: rails.longCurve, shortCurve: rails.shortCurve }) : String(round);
    }
    return rails ? t('mapDisplay', { round, mapIndex, straight: rails.straight, longCurve: rails.longCurve, shortCurve: rails.shortCurve }) : t('mapDisplayNoData', { round, mapIndex });
  };

  return (
    <>
      <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">{t('title')}</h2>

      <div className="mt-4 space-y-4">
        {/* Tab nav */}
        <div className="flex border-b border-neutral-200 dark:border-neutral-700">
          {(['overview', 'calculator', 'maps'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 text-sm font-semibold -mb-px border-b-2 ${activeTab === tab ? 'border-blue-500 dark:border-blue-400 text-blue-600 dark:text-blue-400' : 'border-transparent text-neutral-500 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-600'}`}
            >
              {tab === 'overview' ? t_ui('overview') : tab === 'calculator' ? t_ui('calculator') : t('tabMaps')}
            </button>
          ))}
        </div>

        {/* Overview tab */}
        {activeTab === 'overview' && (
          <div className="space-y-4">
            {/* Round table */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400">
                    <th className="text-left py-2 pr-3 font-semibold whitespace-nowrap">{t_ui('round')}</th>
                    {tileTypes.map((type) => (
                      <th key={type} className="hidden sm:table-cell text-center py-2 px-2 font-semibold whitespace-nowrap">
                        {tileTypeName(type)}
                      </th>
                    ))}
                    <th className="text-left py-2 pl-3 font-semibold">{t_ui('rewards')}</th>
                  </tr>
                </thead>
                <tbody>
                  {roundInfos.map((info) => {
                    // const isSelected = info.isLoop ? includesLoop : info.round >= startStage && info.round <= Math.min(effectiveEndStage, lastNonLoopRound);
                    return (
                      <tr key={info.uniqueId} className={`border-b border-neutral-300 dark:border-neutral-600`}>
                        <td className="py-2 pr-3 font-medium text-neutral-800 dark:text-neutral-200 whitespace-nowrap">
                          {info.isLoop ? (
                            <>
                              <span className="sm:hidden">{t('roundLoopShort')}</span>
                              <span className="hidden sm:inline">{t('roundLoop')}</span>
                            </>
                          ) : (
                            <>
                              <span className="sm:hidden">{info.round}</span>
                              <span className="hidden sm:inline">{t('roundLabel', { round: info.round })}</span>
                            </>
                          )}
                        </td>
                        {tileTypes.map((type) => {
                          if (info.isLoop) {
                            const counts = info.maps.map((m) => m.toPlace[type] ?? 0).filter((c) => c > 0);
                            if (counts.length === 0) {
                              return (
                                <td key={type} className="hidden sm:table-cell text-center py-2 px-2">
                                  <span className="text-neutral-300 dark:text-neutral-600 text-xs">—</span>
                                </td>
                              );
                            }
                            const min = Math.min(...counts);
                            const max = Math.max(...counts);
                            const display = min === max ? String(min) : `${min}-${max}`;
                            return (
                              <td key={type} className="hidden sm:table-cell text-center py-2 px-2 text-neutral-800 dark:text-neutral-200">
                                {display}
                              </td>
                            );
                          } else {
                            const count = info.maps[0]?.toPlace[type] ?? 0;
                            return (
                              <td key={type} className="hidden sm:table-cell text-center py-2 px-2 text-neutral-800 dark:text-neutral-200">
                                {count > 0 ? String(count) : <span className="text-neutral-300 dark:text-neutral-600">—</span>}
                              </td>
                            );
                          }
                        })}
                        <td className="py-2 pl-3">
                          <div className="flex flex-wrap gap-1 items-center max-sm:zoom-[0.8]">
                            {info.reward?.parcelId.map((id, idx) => (
                              <ItemIcon
                                key={`r${idx}`}
                                type={info.reward?.parcelTypeStr[idx] ?? ''}
                                itemId={String(id)}
                                amount={info.reward?.parcelAmount[idx] ?? 0}
                                size={10}
                                eventData={eventData}
                                iconData={iconData}
                              />
                            ))}
                            {info.additionalRewards.flatMap((ar, ai) =>
                              ar.parcelId.map((id, idx) => (
                                <ItemIcon key={`ar${ai}_${idx}`} type={ar.parcelTypeStr[idx]} itemId={String(id)} amount={ar.parcelAmount[idx]} size={10} eventData={eventData} iconData={iconData} />
                              )),
                            )}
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

        {/* Maps tab */}
        {activeTab === 'maps' && (
          <div className="space-y-3">
            {/* Round selector */}
            <div className="flex flex-wrap gap-1.5">
              {roundInfos.map((info) => (
                <button
                  key={info.round}
                  onClick={() => setMapsRound(info.round)}
                  className={`px-3 py-1 text-xs font-semibold rounded-full border transition-colors ${mapsRound === info.round ? 'bg-blue-500 dark:bg-blue-600 text-white border-blue-500 dark:border-blue-600' : 'border-neutral-300 dark:border-neutral-600 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700'}`}
                >
                  {info.isLoop ? `${info.round}+` : String(info.round)}
                </button>
              ))}
            </div>

            {/* Maps for selected round */}
            {roundInfos
              .filter((info) => info.round === mapsRound)
              .map((info) => (
                <div key={info.round} className="flex flex-col gap-4">
                  {info.maps.map((m, mapIndex) => {
                    const mapData = ROAD_PUZZLE_MAPS[m.name];
                    // Build game inventory for this map (AvailableRailTileAmount by type)
                    const gameInv: Record<number, number> = {};
                    for (const type of tileTypes) {
                      gameInv[type] = m.toPlace[type] ?? 0;
                    }
                    const mapDisplayName = getMapDisplayName(info.round, mapIndex + 1, m.name, info.maps.length, m.toPlace);
                    return (
                      <div key={`${info.round}-${mapIndex}-${m.name}`} className={`space-y-2 ${mapIndex > 0 ? 'border-t border-neutral-200 dark:border-neutral-700 pt-4' : ''}`}>
                        <div className="font-semibold text-sm text-neutral-700 dark:text-neutral-300">{mapDisplayName}</div>
                        {!mapData ? (
                          <div className="text-sm text-neutral-400 dark:text-neutral-500 italic">{t('mapDataMissing')}</div>
                        ) : (
                          <RoadPuzzleMapSolver
                            key={tileTypes.map((type) => gameInv[type]).join('-')}
                            mapName={m.name}
                            mapData={mapData}
                            tileTypes={tileTypes}
                            tileTypeName={tileTypeName}
                            gameInventory={gameInv}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
          </div>
        )}

        {/* Calculator tab */}
        {activeTab === 'calculator' &&
          (() => {
            const STICKER_PER_TILE = 150;

            // Total expected tiles from MC results + current range selection
            const totalExpected = mcResult
              ? selectedRounds.reduce((sum, roundInfo) => {
                  const mapsWithData = roundInfo.maps.filter((m) => mcResult.perMap[m.name] !== undefined);
                  if (mapsWithData.length === 0) return sum;
                  const plays = roundInfo.isLoop ? loopCount : 1;
                  const avgPerPlay = mapsWithData.reduce((s, m) => s + (mcResult.perMap[m.name]?.avg ?? 0), 0) / mapsWithData.length;
                  return sum + avgPerPlay * plays;
                }, 0)
              : 0;

            return (
              <div className="space-y-5 p-2 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg text-sm">
                {/* Simulation — runs for ALL maps, independent of range */}
                <div className="space-y-3 border-b dark:border-neutral-700 pb-4">
                  <h3 className="font-bold text-base dark:text-neutral-200">{t('mcTitle')}</h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('mcDesc')}</p>
                  <div className="flex flex-wrap gap-3 items-end">
                    <div>
                      <div className="flex items-center gap-3 mb-1 text-xs text-neutral-500 dark:text-neutral-400">
                        <label>{t('mcSimCount')}</label>
                        <PrecomputedSwitch
                          on={precomputedSwitch.on}
                          precomputedRuns={precomputedRuns}
                          isRunning={isSimulating}
                          onTurnOn={() => handleRunMC('precomputed')}
                          onTurnOff={precomputedSwitch.turnOff}
                        />
                      </div>
                      <div className="w-32 [&_input:disabled]:text-neutral-400 dark:[&_input:disabled]:text-neutral-500">
                        <NumberInput
                          value={precomputedSwitch.on ? (precomputedRuns ?? simCount) : simCount}
                          onChange={setSimCount}
                          min={1}
                          max={100000}
                          narrowButtonType="plus_only"
                          disabled={precomputedSwitch.on}
                        />
                      </div>
                    </div>
                    <SimRunButton
                      isRunning={isSimulating}
                      onClick={() => handleRunMC('local')}
                      disabled={precomputedSwitch.on}
                      className="px-4 py-1.5 text-sm font-semibold bg-blue-500 hover:bg-blue-600 dark:bg-blue-600 dark:hover:bg-blue-700 text-white rounded-lg"
                    >
                      {t_planner('button.runSimulation')}
                    </SimRunButton>
                  </div>

                  {mcResult && (
                    <div className="mt-2">
                      {roundInfos.map((roundInfo) => (
                        <div key={roundInfo.round}>
                          <div className="flex items-center gap-1.5 mt-2 mb-1">
                            <span className="text-sm font-bold text-neutral-700 dark:text-neutral-300">
                              {roundInfo.isLoop ? t('roundLoop', { round: roundInfo.round }) : t('roundLabel', { round: roundInfo.round })}
                            </span>
                            {roundInfo.isLoop && <span className="text-[10px] text-neutral-400 dark:text-neutral-500">{t('loopRandomNote')}</span>}
                          </div>
                          {roundInfo.maps.map((m, mIdx) => {
                            const stats = mcResult.perMap[m.name];
                            return (
                              <div key={m.name} className="flex items-center gap-3 py-2 border-t border-neutral-200 dark:border-neutral-700">
                                <span className="text-[11px] text-neutral-500 dark:text-neutral-400 flex-1 min-w-0">
                                  {getMapDisplayName(roundInfo.round, mIdx + 1, m.name, roundInfo.maps.length, m.toPlace)}
                                </span>
                                {stats !== undefined ? (
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">~{stats.avg.toFixed(1)}</span>
                                    <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                                      {t('tilesUnit')}
                                      {roundInfo.isLoop ? ` ${t('perPlay')}` : ''}
                                    </span>
                                    <span className="text-[10px] text-neutral-400 dark:text-neutral-500">
                                      {t('mcMin')} {stats.min} / {t('mcMax')} {stats.max} / σ {stats.stddev.toFixed(2)}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-neutral-400 dark:text-neutral-500 italic">{t_ui('noData')}</span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Plan — range selection + total based on MC results */}
                <div className="space-y-3 border-b dark:border-neutral-700 pb-4">
                  <h3 className="font-bold text-base dark:text-neutral-200">{t('planTitle')}</h3>
                  <div className="flex flex-wrap gap-3 items-end">
                    <div>
                      <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">{t_ui('start')}</label>
                      <div className="w-28">
                        <NumberInput value={startStage} onChange={(v) => setRoadPuzzleConfig({ ...config, startStage: v })} min={1} max={Infinity} narrowButtonType="plus_only" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">{t_ui('end')}</label>
                      <div className="w-28">
                        <NumberInput value={effectiveEndStage} onChange={(v) => setRoadPuzzleConfig({ ...config, endStage: v })} min={1} max={Infinity} narrowButtonType="plus_only" />
                      </div>
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 pb-1.5">
                      {selectedRounds.filter((r) => !r.isLoop).length > 0 && (
                        <span>
                          {t('planSummaryRounds', {
                            rounds: selectedRounds
                              .filter((r) => !r.isLoop)
                              .map((r) => r.round)
                              .join(', '),
                          })}
                        </span>
                      )}
                      {includesLoop && <span className="ml-1">{t('planSummaryLoop', { count: loopCount })}</span>}
                    </div>
                  </div>
                  {mcResult ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-2 items-center">
                        <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{t_ui('total')}</span>
                        <span className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                          ~{totalExpected.toFixed(1)} {t('tilesUnit')}
                        </span>
                        <span className="text-xs text-neutral-500 dark:text-neutral-400">
                          / ~{Math.round(totalExpected * STICKER_PER_TILE).toLocaleString()} {t('stickers')}
                        </span>
                      </div>

                      {/* Cost and rewards breakdown */}
                      {(() => {
                        const result = planResult;
                        const costEntries = Object.entries(result.cost);
                        const rewardEntries = Object.entries(result.rewards);

                        return (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
                            {/* Cost */}
                            {costEntries.length > 0 && (
                              <div className="bg-red-50 dark:bg-red-900/20 p-3 rounded-lg border border-red-100 dark:border-red-900/30">
                                <h4 className="font-semibold text-red-700 dark:text-red-300 mb-2 text-sm">{t('costTitle')}</h4>
                                <div className="flex flex-wrap gap-2">
                                  {costEntries.map(([key, amount]) => (
                                    <ItemIcon key={`cost-${key}`} type={key.split('_')[0]} itemId={key.split('_')[1]} amount={Math.ceil(amount)} size={10} eventData={eventData} iconData={iconData} />
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Rewards */}
                            {rewardEntries.length > 0 && (
                              <div className="bg-green-50 dark:bg-green-900/20 p-3 rounded-lg border border-green-100 dark:border-green-900/30">
                                <h4 className="font-semibold text-green-700 dark:text-green-300 mb-2 text-sm">{t('rewardsTitle')}</h4>
                                <div className="max-h-40 overflow-y-auto pr-2">
                                  <div className="flex flex-wrap gap-2">
                                    {rewardEntries.map(
                                      ([key, amount]) =>
                                        amount > 0 && (
                                          <ItemIcon
                                            key={`reward-${key}`}
                                            type={key.split('_')[0]}
                                            itemId={key.split('_')[1]}
                                            amount={Math.round(amount)}
                                            size={10}
                                            eventData={eventData}
                                            iconData={iconData}
                                          />
                                        ),
                                    )}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  ) : (
                    <p className="text-xs text-neutral-400 dark:text-neutral-500 italic">{t('mcRunFirst')}</p>
                  )}
                </div>
              </div>
            );
          })()}
      </div>
    </>
  );
};
