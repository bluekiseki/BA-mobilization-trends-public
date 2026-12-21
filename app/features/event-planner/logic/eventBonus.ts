import type { TotalBonusMap } from '~/features/event-planner/types';
import type { EventData, StudentData } from '~/types/plannerData';

/**
 * Applies an event bonus to a repeatable reward.
 * The game rounds the bonus portion up for each run before adding it to the base reward.
 */
export function applyRepeatableEventBonus(baseAmount: number, bonusPercent: number): number {
  if (bonusPercent <= 0) return baseAmount;
  return baseAmount + Math.ceil((baseAmount * bonusPercent) / 10_000);
}

/**
 * Total bonus per event currency for the selected students: the best 4 strikers and 2 specials that boost each currency.
 */
export function calculateBonusMap(studentIds: readonly string[], eventData: Pick<EventData, 'currency' | 'bonus'>, allStudents: StudentData): TotalBonusMap {
  const bonusMap: TotalBonusMap = {};
  const bonus = eventData.bonus ?? {};
  for (const currency of eventData.currency ?? []) {
    const relevantStudents = studentIds
      .map((id) => {
        const bonusInfo = bonus[id];
        if (!bonusInfo) return null;
        const typeIndex = bonusInfo.EventContentItemType.indexOf(currency.EventContentItemType);
        if (typeIndex === -1) return null;
        return {
          squadType: allStudents[Number(id)]?.SquadType || (Number(id) < 20000 ? 'Main' : 'Support'),
          bonusValue: bonusInfo.BonusPercentage[typeIndex],
        };
      })
      .filter((student): student is NonNullable<typeof student> => student !== null);

    const strikers = relevantStudents
      .filter((student) => student.squadType === 'Main')
      .sort((a, b) => b.bonusValue - a.bonusValue)
      .slice(0, 4);
    const specials = relevantStudents
      .filter((student) => student.squadType === 'Support')
      .sort((a, b) => b.bonusValue - a.bonusValue)
      .slice(0, 2);
    bonusMap[currency.ItemUniqueId] = [...strikers, ...specials].reduce((sum, student) => sum + student.bonusValue, 0);
  }
  return bonusMap;
}
