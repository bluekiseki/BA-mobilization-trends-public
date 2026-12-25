import { useTranslation } from 'react-i18next';
import { getFavorStatAt } from '~/utils/student/favorStats';
import { PLAN_STAT_LABEL_KEYS, type PlanStatKey } from '~/utils/student/planStats';

// Column order of this table
const STAT_ORDER: PlanStatKey[] = ['AttackPower', 'MaxHP', 'DefensePower', 'HealPower'];
type Outfit = { Id: number; Name: string; FavorStatType: string[]; FavorStatValue: number[][] };

/** Which stats each outfit raises with bond rank, at the chosen rank, with the gain from the previous rank. */
export function StudentFavorTable({ rank, currentId, outfits }: { rank: number; currentId: number; outfits: Outfit[] }) {
  const { t } = useTranslation('students');
  const { t: stat } = useTranslation('stat');
  const types = STAT_ORDER.filter((type) => outfits.some((outfit) => outfit.FavorStatType.includes(type)));
  const rows = outfits.map((outfit) => {
    const bonuses = getFavorStatAt(outfit.FavorStatValue, rank);
    const previous = getFavorStatAt(outfit.FavorStatValue, rank - 1);
    return {
      outfit,
      values: types.map((type) => {
        const index = outfit.FavorStatType.indexOf(type);
        const value = bonuses[index] ?? null;
        // Gain from the previous rank; 0 past rank 50 where nothing is added
        return { value, delta: value === null ? 0 : value - (previous[index] ?? 0) };
      }),
    };
  });
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="border-b border-neutral-200 text-right dark:border-neutral-700">
            <th scope="col" className="py-1 pl-2 pr-3 text-left font-semibold">
              {t('outfits')}
            </th>
            {types.map((type) => (
              <th key={type} scope="col" className="px-3 py-1 font-semibold">
                {stat(PLAN_STAT_LABEL_KEYS[type])}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ outfit, values }) => (
            <tr
              key={outfit.Id}
              aria-current={outfit.Id === currentId || undefined}
              className={`border-b border-neutral-100 text-right dark:border-neutral-800 ${outfit.Id === currentId ? 'bg-neutral-100 font-bold dark:bg-neutral-800' : ''}`}
            >
              <th scope="row" className="py-1 pl-2 pr-3 text-left font-[inherit]">
                {outfit.Name}
              </th>
              {values.map(({ value, delta }, i) => (
                <td key={types[i]} className={`px-3 py-1 ${value === null ? 'text-neutral-400 dark:text-neutral-600' : ''}`}>
                  {value === null ? '-' : `+${value}`}
                  {delta > 0 && <span className="ml-1 text-xs font-normal text-green-600 dark:text-green-400">(+{delta})</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
