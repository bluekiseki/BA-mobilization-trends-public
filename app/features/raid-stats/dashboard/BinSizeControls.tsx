import { useTranslation } from 'react-i18next';
import { Button } from '~/components/ui/Button';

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
          <Button
            key={factor}
            title={title}
            aria-label={title}
            disabled={factor === 0.5 ? !canHalve : !canDouble}
            onClick={(event) => {
              event.stopPropagation();
              onScale(factor);
            }}
          >
            {label}
          </Button>
        );
      })}
    </div>
  );
}
