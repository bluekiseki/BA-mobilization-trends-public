import { useTranslation } from 'react-i18next';
import { SegmentedToggle } from '~/components/ui/SegmentedToggle';

export type MaterialDetailLevel = 'total' | 'split' | 'detail';

// Total, table and details are generic terms shared across the site; only "split" is specific to this table.
const LEVEL_LABEL_KEYS: Record<MaterialDetailLevel, string> = { total: 'ui:total', split: 'planner:materialTable.level.split', detail: 'ui:details' };

export const MATERIAL_DETAIL_LEVELS: readonly MaterialDetailLevel[] = ['total', 'split', 'detail'];

interface MaterialLevelToggleProps {
  value: MaterialDetailLevel;
  onChange: (level: MaterialDetailLevel) => void;
  className?: string;
}

/** Segmented control for how much of the obtainable amount a material table shows. */
export const MaterialLevelToggle = ({ value, onChange, className = '' }: MaterialLevelToggleProps) => {
  const { t } = useTranslation(['planner', 'ui']);
  const tStr = t as (key: string) => string;
  return (
    <SegmentedToggle options={MATERIAL_DETAIL_LEVELS.map((level) => ({ value: level, label: tStr(LEVEL_LABEL_KEYS[level]) }))} value={value} onChange={onChange} size="xs" className={className} />
  );
};
