import { useTranslation } from 'react-i18next';
import { ItemIcon } from '~/components/item/Icon';
import { ChipIconFilter, ChipItemIcon } from '~/components/common/ChipItemIcon';
import { chipClass } from '~/components/item/InventoryFilterBar';
import type { EventData, IconData } from '~/types/plannerData';

export const GOAL_FACTORS = ['star', 'uwLevel', 'level', 'skills', 'equipment', 'potential', 'engrave', 'affection'] as const;
export type GoalFactor = (typeof GOAL_FACTORS)[number];

// A typical growth item of each factor (never credits), as the inventory filter shows its types
const FACTOR_ITEM: Record<GoalFactor, [type: string, id: string]> = {
  star: ['Item', '23'],
  uwLevel: ['Equipment', '43'],
  level: ['Item', '13'],
  skills: ['Item', '3012'],
  equipment: ['Equipment', '4'],
  potential: ['Item', '2002'],
  engrave: ['Item', '10010001'],
  affection: ['Item', '5997'],
};

interface Props {
  shown: ReadonlySet<GoalFactor>;
  onToggle: (factor: GoalFactor) => void;
  onShowAll: () => void;
  eventData: EventData;
  iconData: IconData;
}

/** Pills that pick which growth factors the goal table shows. */
export function GoalFactorFilter({ shown, onToggle, onShowAll, eventData, iconData }: Props) {
  const { t: t_ui } = useTranslation('ui');
  const { t: t_g } = useTranslation('game');
  const { t: t_p } = useTranslation('planner');
  const label: Record<GoalFactor, string> = {
    star: t_g('starRank'),
    uwLevel: t_p('basicStatsTab.uwLevel'),
    level: t_g('level'),
    skills: t_g('skills'),
    equipment: t_g('equipment'),
    potential: t_p('potentialTab.title'),
    engrave: t_g('engrave'),
    affection: t_g('affection'),
  };
  return (
    <div className="flex flex-wrap items-center gap-1">
      <ChipIconFilter />
      <button type="button" aria-pressed={shown.size === GOAL_FACTORS.length} onClick={onShowAll} className={chipClass(shown.size === GOAL_FACTORS.length, false)}>
        {t_ui('all')}
      </button>
      {GOAL_FACTORS.map((factor) => {
        const [type, id] = FACTOR_ITEM[factor];
        return (
          <button key={factor} type="button" aria-pressed={shown.has(factor)} onClick={() => onToggle(factor)} className={chipClass(shown.has(factor), false, true)}>
            <ChipItemIcon picked={shown.has(factor)}>
              <ItemIcon type={type} itemId={id} amount={0} size={5} eventData={eventData} iconData={iconData} />
            </ChipItemIcon>
            {label[factor]}
          </button>
        );
      })}
    </div>
  );
}
