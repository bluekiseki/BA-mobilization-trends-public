import { useTranslation } from 'react-i18next';
import { LuBox } from 'react-icons/lu';
import { useView3d } from '../view3d';

/** Opens the 3D view of the page's chart; disabled until there is data. */
export function Open3dButton({ ready }: { ready: boolean }) {
  const { t } = useTranslation('charts', { keyPrefix: 'heatmap.draw.view3d' });
  const { open } = useView3d();
  return (
    <button
      type="button"
      disabled={!ready}
      onClick={open}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-ba-btn-gray px-3 py-1.5 text-sm font-semibold text-neutral-800 hover:bg-neutral-300 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-600"
    >
      <LuBox aria-hidden className="h-4 w-4" />
      {t('open')}
    </button>
  );
}
