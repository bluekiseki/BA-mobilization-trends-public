import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Switch } from '~/components/common/Switch';
import type { SimSourceInfo } from '~/features/event-planner/sim/cachedSim';

interface PrecomputedSwitchProps {
  on: boolean;
  /** Run count of the precomputed result for the current settings; null when there is none. */
  precomputedRuns: number | null;
  isRunning: boolean;
  onTurnOn: () => void;
  onTurnOff: () => void;
  className?: string;
}

/**
 * "Use precomputed" switch before a planner's run button. On: the precomputed result is shown and the run-count input
 * (and, where it only runs the simulation, the run button) is disabled. Off: the user runs the simulation.
 * The label inherits its font from the parent, so it matches the label row it sits in.
 */
export const PrecomputedSwitch = ({ on, precomputedRuns, isRunning, onTurnOn, onTurnOff, className = '' }: PrecomputedSwitchProps) => {
  const { t, i18n } = useTranslation('ui');
  return (
    <Switch
      checked={on}
      // Clicks during a run are ignored without greying the switch out.
      onChange={(next) => {
        if (isRunning) return;
        if (next) onTurnOn();
        else onTurnOff();
      }}
      label={t('simSourcePrecomputed')}
      disabled={precomputedRuns === null}
      title={precomputedRuns === null ? t('simSourceUnavailable') : t('simSourcePrecomputedRuns', { n: precomputedRuns.toLocaleString(i18n.language) })}
      className={className}
    />
  );
};

/**
 * Switch state: on while the shown result is a precomputed one, until the user turns it off. Applying a precomputed
 * result again (a new `source`) turns it back on; a local run (or a result of unknown origin) leaves it off.
 */
export function usePrecomputedSwitch(source: SimSourceInfo | null): { on: boolean; turnOff: () => void } {
  const [offFor, setOffFor] = useState<SimSourceInfo | null>(null);
  return { on: source?.mode === 'precomputed' && offFor !== source, turnOff: () => setOffFor(source) };
}
