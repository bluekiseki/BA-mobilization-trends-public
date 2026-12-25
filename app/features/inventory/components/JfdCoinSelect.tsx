import { JFD_COIN_LEVELS, jfdCoinLevel } from '~/data/raidCoinData';
import { Select } from '~/components/ui/Select';

interface JfdCoinSelectProps {
  /** Coins of one run; null follows `fallback`. */
  value: number | null;
  /** The default a season falls back to; when given, the list offers it first. */
  fallback?: number;
  defaultLabel?: string;
  onChange: (coins: number | null) => void;
  /** Placement only. */
  className?: string;
  ariaLabel: string;
  autoFocus?: boolean;
  onBlur?: () => void;
}

/** Joint Firing Drill coins of one run, picked from the levels the game pays (40, 50, 55 … 140). */
export function JfdCoinSelect({ value, fallback, defaultLabel, onChange, className, ariaLabel, autoFocus, onBlur }: JfdCoinSelectProps) {
  return (
    <Select
      value={value === null ? '' : jfdCoinLevel(value)}
      onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      aria-label={ariaLabel}
      autoFocus={autoFocus}
      onBlur={onBlur}
      className={className}
    >
      {fallback !== undefined && <option value="">{`${defaultLabel ?? ''} (${jfdCoinLevel(fallback)})`}</option>}
      {JFD_COIN_LEVELS.map((coins) => (
        <option key={coins} value={coins}>
          {coins}
        </option>
      ))}
    </Select>
  );
}
