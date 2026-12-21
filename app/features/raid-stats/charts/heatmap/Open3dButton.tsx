import { useTranslation } from 'react-i18next';
import { LuBox } from 'react-icons/lu';
import { useShallow } from 'zustand/shallow';
import { useChartControlsStore } from '../chartControlsStore';

/** Opens the 3D view of the heatmap, the pick rates by raid and the totals by rank; disabled until there is data. */
export function Open3dButton() {
  const { t } = useTranslation('charts', { keyPrefix: 'heatmap.draw.view3d' });
  const { ready, setShow3d } = useChartControlsStore(useShallow((state) => ({ ready: state.chartDataByZ.size > 0 && state.selectedZValues.size > 0, setShow3d: state.setShow3d })));
  return (
    <button
      type="button"
      disabled={!ready}
      onClick={() => setShow3d(true)}
      className="inline-flex items-center gap-1.5 rounded-md bg-ba-btn-gray px-3 py-1.5 text-sm font-semibold text-neutral-800 hover:bg-neutral-300 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-600"
    >
      <LuBox aria-hidden className="h-4 w-4" />
      {t('open')}
    </button>
  );
}
