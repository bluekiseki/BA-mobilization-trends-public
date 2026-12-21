import { useTranslation } from 'react-i18next';

export interface BinSizeControlsProps {
  canHalve: boolean;
  canDouble: boolean;
  onScale: (factor: number) => void;
}

export default function BinSizeControls({ canHalve, canDouble, onScale }: BinSizeControlsProps) {
  const { t } = useTranslation('dashboard');
  return (
    <div role="group" aria-label={t('binSize')} className="inline-flex shrink-0 gap-1">
      {([0.5, 2] as const).map((factor) => {
        const label = factor === 0.5 ? '½×' : '2×';
        const title = `${t('binSize')} ${label}`;
        return (
          <button
            key={factor}
            type="button"
            title={title}
            aria-label={title}
            disabled={factor === 0.5 ? !canHalve : !canDouble}
            onClick={(event) => {
              event.stopPropagation();
              onScale(factor);
            }}
            className="h-7 w-9 rounded-md bg-ba-btn-gray text-sm font-semibold text-neutral-900 enabled:hover:bg-ba-btn-blue disabled:opacity-40 dark:bg-neutral-700 dark:text-neutral-100 dark:enabled:hover:text-neutral-900"
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
