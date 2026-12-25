import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '~/components/ui/Button';

interface PlanSettingsBoxProps {
  title: string;
  /** Sets the planned count to the most the remaining currency allows. */
  onMax: () => void;
  maxDisabled?: boolean;
  /** Tooltip of the max button. */
  maxTitle?: string;
  /** Shown under the inputs, e.g. what must be done first. */
  note?: string;
  /** The count inputs, laid out in one row before the max button. */
  children: ReactNode;
}

/** Box of a minigame where the planned count is typed, with the button that sets it to the maximum at the end of the row. */
export const PlanSettingsBox = ({ title, onMax, maxDisabled, maxTitle, note, children }: PlanSettingsBoxProps) => {
  const { t: t_ui } = useTranslation('ui');
  return (
    <div className="rounded-lg bg-neutral-100 p-3 dark:bg-neutral-800">
      <h3 className="mb-2 text-sm font-bold dark:text-neutral-200">{title}</h3>
      <div className="flex items-center gap-2">
        {children}
        <Button variant="apply" size="lg" onClick={onMax} disabled={maxDisabled} title={maxTitle} className="shrink-0 self-stretch">
          {t_ui('setToMax')}
        </Button>
      </div>
      {note && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">{note}</p>}
    </div>
  );
};
