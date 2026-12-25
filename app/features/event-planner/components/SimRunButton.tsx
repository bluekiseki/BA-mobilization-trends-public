import { useTranslation } from 'react-i18next';
import { Button } from '~/components/ui/Button';

interface SimRunButtonProps {
  isRunning: boolean;
  onClick: () => void;
  children: React.ReactNode;
  /** Placement only. */
  className?: string;
  disabled?: boolean;
}

export const SimRunButton = ({ isRunning, onClick, children, className = '', disabled = false }: SimRunButtonProps) => {
  const { t } = useTranslation('planner');
  return (
    <Button onClick={onClick} disabled={isRunning || disabled} variant="run" size="md" className={className}>
      {isRunning && <span className="inline-block w-3.5 h-3.5 border-2 border-current/40 border-t-current rounded-full animate-spin shrink-0" />}
      {isRunning ? t('button.simRunning') : children}
    </Button>
  );
};
