import { useCallback, useMemo } from 'react';
import { ItemIcon } from '../../../components/item/Icon';
import { SimRunButton } from '../components/SimRunButton';
import { rarityRowBackground } from '../components/rarityColors';
import type { EventData, IconData } from '~/types/plannerData';
import { usePlanForEvent } from '~/store/planner/useEventPlanStore';
import { useEventSettings } from '~/features/event-planner/useSettingsStore';

import { useTranslation } from 'react-i18next';
import { useIsDarkState } from '~/store/isDarkState';
import { getLocalizeEtcName } from '../../../utils/locale';
import type { Locale } from '~/utils/i18n/config';

import { type FortuneGachaAvgRates } from '~/types/minigame/fortuneGacha';
import type { WithNonNullable } from '~/utils/WithNonNullable';
import { findPrecomputed, fortuneGachaSim, simKey } from '~/features/event-planner/sim/simDefs';
import { cachedSim, useSimBundle, useSimSource, type SimMode } from '~/features/event-planner/sim/cachedSim';
import { PrecomputedSwitch, usePrecomputedSwitch } from '../components/PrecomputedSwitch';

export type { FortuneGachaAvgRates };

interface FortuneGachaPlannerProps {
  eventId: number;
  eventData: WithNonNullable<EventData, 'fortune_gacha'>;
  iconData: IconData;
  remainingCurrency: Record<number, number>;
}

// --- React Component ---
export const FortuneGachaPlanner = ({ eventId, eventData, iconData, remainingCurrency }: FortuneGachaPlannerProps) => {
  const { t, i18n } = useTranslation('planner', { keyPrefix: 'fortune_gacha' });
  const { t: t_ui } = useTranslation('ui');
  const locale = i18n.language as Locale;
  const { isDark } = useIsDarkState();
  const { fortuneGachaSimRuns: simRuns, fortuneGachaFinalPulls: finalPulls, setFortuneGachaSimRuns: setSimRuns, setFortuneGachaFinalPulls: setFinalPulls } = usePlanForEvent(eventId);
  // The rates are a simulation result, kept in memory like the other minigames' results. The plan's
  // fortuneGachaAvgRates field (written by older versions) is left in the schema but no longer read or written.
  const { fortuneGachaAvgRates: avgRates, fortuneGachaRatesKey: ratesKey, setFortuneGachaAvgRates: setAvgRates } = useEventSettings(eventId);

  const gachaData = eventData.fortune_gacha;
  const simArgs = useMemo(() => ({ gacha: gachaData }), [gachaData]);
  const simBundle = useSimBundle(eventId);
  const precomputedRuns = useMemo(() => findPrecomputed(fortuneGachaSim, simArgs, simBundle)?.runs ?? null, [simArgs, simBundle]);
  const settingsKey = useMemo(() => simKey(fortuneGachaSim, simArgs), [simArgs]);

  const handleRunSimulation = useCallback(
    (mode: SimMode) => {
      runSim(
        () => cachedSim(fortuneGachaSim, simArgs, simRuns, eventId, mode),
        (run, isCurrent) => {
          if (!isCurrent) return null;
          setAvgRates(run.output, settingsKey);
          return { mode: run.precomputed ? 'precomputed' : 'local', runs: run.runs };
        },
      );
    },
    // runSim (declared below, called only after render) is stable.
    [simArgs, simRuns, eventId, settingsKey],
  );
  // Rates are in memory only, so after a reload the precomputed ones (when the event has them) are applied again.
  const {
    source: simSource,
    isRunning,
    runSim,
  } = useSimSource({
    scope: `fortuneGacha:${eventId}`,
    settingsKey,
    precomputedAvailable: precomputedRuns !== null,
    // Rates kept from other settings (e.g. the event data changed) count as missing, so the new ones are applied.
    hasResult: avgRates !== null && avgRates !== undefined && ratesKey === settingsKey,
    applyPrecomputed: () => handleRunSimulation('precomputed'),
  });
  const precomputedSwitch = usePrecomputedSwitch(simSource);

  const handleSetMaxPulls = useCallback(() => {
    if (!avgRates || !gachaData) {
      alert('Please do the average compensation calculation first.');
      return;
    }

    // 1. Check the currency ID consumed by this minigame
    const costItemId = gachaData.shop[0].CostGoods.ConsumeParcelId[0];

    // 2. Check the amount of that currency I currently have
    const availableGachaCurrency = remainingCurrency[costItemId] || 0;

    // 3. Check the average consumption per draw
    const costPerPull = avgRates.avgCost;

    if (availableGachaCurrency <= 0 || costPerPull <= 0) {
      setFinalPulls(finalPulls + 0);
      return;
    }

    // 4. Calculate the maximum possible draws

    const affordablePulls = Math.floor(availableGachaCurrency / costPerPull);
    setFinalPulls(finalPulls + affordablePulls);
  }, [avgRates, remainingCurrency, gachaData]);

  if (!gachaData) return null;

  const costItem = gachaData.shop[0].CostGoods;
  const costKey = `${costItem.ConsumeParcelTypeStr[0]}_${costItem.ConsumeParcelId[0]}`;

  return (
    <>
      <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">{t('title')}</h2>
      <div className="mt-3 divide-y divide-neutral-200 dark:divide-neutral-700">
        <div className="py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-sm dark:text-neutral-200">
            <h3>{t('calcAvgRewards')}</h3>
            <PrecomputedSwitch
              on={precomputedSwitch.on}
              precomputedRuns={precomputedRuns}
              isRunning={isRunning}
              onTurnOn={() => handleRunSimulation('precomputed')}
              onTurnOff={precomputedSwitch.turnOff}
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              value={precomputedSwitch.on ? (precomputedRuns ?? simRuns) : simRuns}
              disabled={precomputedSwitch.on}
              onChange={(e) => setSimRuns(parseInt(e.target.value) || 10000)}
              className="w-full p-2 rounded border dark:bg-neutral-700 dark:border-neutral-600 dark:text-neutral-200 disabled:text-neutral-400 dark:disabled:text-neutral-500"
            />
            <SimRunButton
              isRunning={isRunning}
              onClick={() => handleRunSimulation('local')}
              disabled={precomputedSwitch.on}
              className="bg-green-500 hover:bg-green-600 dark:bg-green-600 dark:hover:bg-green-700 text-white font-bold py-2 px-4 rounded-lg shrink-0"
            >
              {t_ui('run')}
            </SimRunButton>
          </div>
          {avgRates && (
            <div className="space-y-2 pt-1">
              <div>
                <p className="text-xs font-semibold text-green-700 dark:text-green-400">{t('avgRewardsPerPull')}</p>
                <div className="flex flex-wrap gap-2 mt-1">
                  {Object.entries(avgRates.avgRewards)
                    .sort(([, a], [, b]) => b - a)
                    .map(([key, amount]) => {
                      const [type, id] = key.split('_');
                      return <ItemIcon key={key} type={type} itemId={id} amount={amount} size={10} eventData={eventData} iconData={iconData} />;
                    })}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-red-700 dark:text-red-400">{t('avgCostPerPull')}</p>
                <div className="flex flex-wrap gap-2 mt-1">
                  <ItemIcon type={costKey.split('_')[0]} itemId={costKey.split('_')[1]} amount={avgRates.avgCost} size={10} eventData={eventData} iconData={iconData} />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="py-3 space-y-2">
          <h3 className="font-bold text-sm dark:text-neutral-200">{t('planTotalPulls')}</h3>
          <div className="flex items-center gap-2">
            <input
              type="number"
              value={finalPulls || ''}
              onChange={(e) => setFinalPulls(parseInt(e.target.value) || 0)}
              className="w-full p-2 text-lg rounded border dark:bg-neutral-700 dark:border-neutral-600 dark:text-neutral-200"
              placeholder={t('totalPullsPlaceholder')}
            />
            <button
              onClick={handleSetMaxPulls}
              className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold px-4 py-2 rounded-lg shrink-0 disabled:bg-neutral-400 dark:disabled:bg-neutral-600"
              disabled={!avgRates}
              title={!avgRates ? t('runAvgCalcFirst') : t('setMaxPullsTooltip')}
            >
              {t_ui('setToMax')}
            </button>
          </div>
        </div>

        {/* Probability Table */}
        {(() => {
          const totalBaseProb = gachaData.shop.reduce((sum, item) => sum + item.Prob, 0);
          const pityInfo = gachaData.modify[0];
          const theme = isDark === 'dark' ? 'dark' : 'light';

          // Group items by reward signature + max probability + name
          const rewardSignatureMap = new Map<string, (typeof gachaData.shop)[0][]>();
          gachaData.shop.forEach((item) => {
            const rewardSig = item.RewardParcelId.map((id, idx) => `${item.RewardParcelTypeStr[idx]}_${id}_${item.RewardParcelAmount[idx]}`)
              .sort()
              .join('|');
            const name = getLocalizeEtcName(item.FortuneGachaGroup.LocalizeEtc, locale);
            const signature = `${rewardSig}|${item.ProbModifyLimit}|${name}`;
            if (!rewardSignatureMap.has(signature)) {
              rewardSignatureMap.set(signature, []);
            }
            rewardSignatureMap.get(signature)?.push(item);
          });

          const groupedItems = Array.from(rewardSignatureMap.values());

          return (
            <div className="py-3">
              <h3 className="font-bold text-sm mb-2 dark:text-neutral-200">3. {t('probTable')}</h3>
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-600">
                    <th className="text-left py-1 pr-2 font-semibold text-neutral-600 dark:text-neutral-400">{t_ui('nameLabel')}</th>
                    <th className="text-right py-1 pr-2 font-semibold text-neutral-600 dark:text-neutral-400">{t('baseProb')}</th>
                    <th className="text-right py-1 pr-2 font-semibold text-neutral-600 dark:text-neutral-400">{t('maxProb')}</th>
                    <th className="text-left py-1 font-semibold text-neutral-600 dark:text-neutral-400">{t_ui('rewards')}</th>
                  </tr>
                </thead>
                <tbody>
                  {groupedItems.map((items) => {
                    const groupProb = items.reduce((sum, item) => sum + item.Prob, 0);
                    const basePct = ((groupProb / totalBaseProb) * 100).toFixed(2);
                    const firstItem = items[0];
                    const hasPityChange = items.some((item) => item.ProbModifyValue !== 0);

                    // For pity, use the first item's modification pattern (or aggregate if needed)
                    const groupModifyProb = items.reduce((sum, item) => sum + item.ProbModifyLimit, 0);
                    const limitPct = ((groupModifyProb / totalBaseProb) * 100).toFixed(2);
                    const stepsToLimit = hasPityChange ? Math.ceil(Math.abs(groupModifyProb - groupProb) / Math.abs(firstItem.ProbModifyValue)) : 0;
                    const name = getLocalizeEtcName(firstItem.FortuneGachaGroup.LocalizeEtc, locale);
                    const rowBg = rarityRowBackground(theme, firstItem.Grade - 1);

                    return (
                      <tr key={items.map((item) => item.Id).join('_')} className="border-b border-neutral-100 dark:border-neutral-800" style={{ backgroundColor: rowBg }}>
                        <td className="py-1.5 pr-2 dark:text-neutral-200">{name}</td>
                        <td className="py-1.5 pr-2 text-right tabular-nums dark:text-neutral-300">{basePct}%</td>
                        <td
                          className={`py-1.5 pr-2 text-right tabular-nums ${hasPityChange ? (firstItem.ProbModifyValue > 0 ? 'text-green-600 dark:text-green-400 font-semibold' : 'text-red-500 dark:text-red-400 font-semibold') : 'text-neutral-400 dark:text-neutral-500'}`}
                        >
                          {hasPityChange ? (
                            <span title={t('pityDetail', { start: pityInfo.ProbModifyStartCount, steps: stepsToLimit, total: pityInfo.ProbModifyStartCount + stepsToLimit })}>{limitPct}%</span>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="py-1.5">
                          <div className="flex flex-wrap gap-1">
                            {firstItem.RewardParcelId.map((id, idx) => {
                              const type = firstItem.RewardParcelTypeStr[idx];
                              const key = `${type}_${id}`;
                              return <ItemIcon key={key} type={type} itemId={String(id)} amount={firstItem.RewardParcelAmount[idx]} size={10} eventData={eventData} iconData={iconData} />;
                            })}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-2 text-[11px] text-neutral-500 dark:text-neutral-400">{t('pityNote', { start: pityInfo.ProbModifyStartCount })}</p>
            </div>
          );
        })()}
      </div>
    </>
  );
};
