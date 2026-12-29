import { useTranslation } from 'react-i18next';
import { SheetIcon } from '~/components/common/SheetIcon';
import { ENGRAVE_STAT_LABEL_KEYS, engraveStatIcon } from '~/utils/student/engrave';

/** Buff icon and name of a stat raised by deep consultation. The icon scales with the text. */
export function EngraveStatLabel({ stat }: { stat: string }) {
  const { t } = useTranslation(['planner', 'stat']);
  const icon = engraveStatIcon(stat);
  return (
    <span className="flex items-center gap-1.5">
      {/* The box keeps the names aligned while the icon sheet loads and for a stat without an icon */}
      <span className="aspect-[47/54] h-[1.4em] shrink-0">{icon && <SheetIcon sheet="buff" id={icon} alt="" />}</span>
      {t(ENGRAVE_STAT_LABEL_KEYS[stat] ?? stat, { defaultValue: stat })}
    </span>
  );
}
