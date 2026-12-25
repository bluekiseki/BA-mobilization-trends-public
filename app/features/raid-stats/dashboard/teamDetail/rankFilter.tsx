import { useEffect, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { RaidInfo } from '~/types/data';
import { difficultyInfo } from '~/components/raid/Difficulty';
import { PlainNumberInput } from '~/components/ui/PlainNumberInput';
import { Button } from '~/components/ui/Button';
import { ToggleButton } from '~/components/ui/ToggleButton';

export interface RankRange {
  id: string;
  name: string;
  min: number;
  max: number;
}

interface RankFilterProps {
  currentMin: number;
  currentMax: number;
  activeRangeId: string;
  onRangeChange: (min: number, max: number, id?: string) => void;
  raidInfo: RaidInfo;
  /** Number of ranks that actually have party data; buttons beyond it are hidden. */
  dataCount: number;
}

export const RankFilter: React.FC<RankFilterProps> = ({ currentMin, currentMax, onRangeChange, raidInfo, dataCount }) => {
  // Actively utilize local state for immediate UI responsiveness.
  const [minRankInput, setMinRankInput] = useState(currentMin);
  const [maxRankInput, setMaxRankInput] = useState(currentMax);
  const { t: t_ui } = useTranslation('ui');

  // Synchronize only when parent values change externally (e.g., reset, clicking different presets)
  // (Caution may be needed to avoid synchronization during user input, but overwriting is fine in the current structure)
  useEffect(() => {
    setMinRankInput(currentMin);
    setMaxRankInput(currentMax);
  }, [currentMin, currentMax]);

  // --- 1. Button list generation logic ---
  const { minOptions, maxOptions } = useMemo(() => {
    const mins: { label?: string; value: number }[] = [];
    const maxs: { label?: string; value: number }[] = [];

    let currentCount = 1;

    // Iterate through difficulty levels
    for (const diff of difficultyInfo) {
      // If data for the corresponding difficulty exists
      if (raidInfo.Cnt[diff.name]) {
        const count = raidInfo.Cnt[diff.name] || 0;
        const startRank = currentCount;
        const endRank = currentCount + count - 1;

        // Skip difficulties that have no party data at all
        if (startRank <= dataCount) {
          // Min button: Difficulty starting point (e.g., 1, 10001...)
          mins.push({
            value: startRank,
            label: diff.name, // Save difficulty name
          });

          // Max button: Difficulty end point. A difficulty cut off by the data ends at the last ranked party instead.
          maxs.push(endRank <= dataCount ? { value: endRank, label: diff.name } : { value: dataCount });
        }

        // Update next difficulty count
        currentCount += count;
      }
    }

    // Add fixed major cutoffs (e.g., IN100)
    // Exclude numbers that already exist as difficulty boundaries to prevent duplicates
    const fixedCuts = [100, 1000, 10000, 12000, 15000, 20000];
    fixedCuts.forEach((cut) => {
      if (cut <= Math.min(raidInfo.Cnt.All, dataCount) && !maxs.find((m) => m.value === cut)) {
        maxs.push({ value: cut }); // No label
      }
    });

    // Sort in ascending order
    mins.sort((a, b) => a.value - b.value);
    maxs.sort((a, b) => a.value - b.value);

    return { minOptions: mins, maxOptions: maxs };
  }, [raidInfo, dataCount]);

  // --- 2. Asynchronous handler (To prevent UI blocking) ---
  const handleApply = (newMin: number, newMax: number) => {
    const validatedMax = Math.max(newMin, newMax);

    // [Step 1] Immediate UI update (Optimistic Update)
    // Enhance responsiveness by updating the screen before the heavy onRangeChange execution
    setMinRankInput(newMin);
    setMaxRankInput(validatedMax);

    // [Step 2] Defer heavy computations to the next rendering cycle
    // Using setTimeout 0 allows execution after the browser finishes the current rendering (e.g., button color change)
    setTimeout(() => {
      onRangeChange(newMin, validatedMax, 'custom');
    }, 0);
  };

  const handleMinClick = (val: number) => {
    // If the selected Min is greater than the current Max, push Max to the same value
    const newMax = Math.max(val, maxRankInput);
    handleApply(val, newMax);
  };

  const handleMaxClick = (val: number) => {
    // If the selected Max is smaller than the current Min, reduce Min accordingly
    const newMin = Math.min(val, minRankInput);
    handleApply(newMin, val);
  };

  const handleInputConfirm = () => {
    handleApply(minRankInput, maxRankInput);
  };

  return (
    <div className="flex flex-col gap-3 p-1">
      {/* Row 1: Min Buttons (Start Points) */}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-neutral-400 text-xs font-bold uppercase w-12 shrink-0">Start</span>
        {minOptions.map((opt) => (
          <ToggleButton
            key={`min-${opt.value}`}
            onClick={() => handleMinClick(opt.value)}
            // React immediately by using minRankInput (local value) instead of currentMin (parent value) as the styling criterion
            disabled={opt.value > maxRankInput}
            active={minRankInput === opt.value}
            tone="yellow"
          >
            {opt.value.toLocaleString()}
            {opt.label && <span className="opacity-70 font-normal">({opt.label})</span>}
          </ToggleButton>
        ))}
      </div>

      {/* Row 2: Max Buttons (End Points) */}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-neutral-400 text-xs font-bold uppercase w-12 shrink-0">End</span>
        {maxOptions.map((opt) => (
          <ToggleButton key={`max-${opt.value}`} onClick={() => handleMaxClick(opt.value)} disabled={opt.value < minRankInput} active={maxRankInput === opt.value} tone="yellow">
            {opt.value.toLocaleString()}
            {opt.label && <span className="opacity-70 font-normal">({opt.label})</span>}
          </ToggleButton>
        ))}
      </div>

      {/* Row 3: Inputs & Confirm */}
      <div className="flex items-center gap-3 mt-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
        <div className="flex items-center bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 overflow-hidden focus-within:ring-2 focus-within:ring-blue-400 transition-shadow rounded-control shadow-control">
          <PlainNumberInput
            // type="number"
            value={minRankInput}
            onChange={(e) => setMinRankInput(Number(e))}
            className="w-24 p-2 text-center bg-transparent outline-none text-neutral-900 dark:text-white placeholder-neutral-400 text-sm"
            placeholder="Min"
          />
          <div className="w-px h-5 bg-neutral-300 dark:bg-neutral-600"></div>
          <PlainNumberInput
            // type="number"
            value={maxRankInput}
            onChange={(e) => setMaxRankInput(Number(e))}
            className="w-24 p-2 text-center bg-transparent outline-none text-neutral-900 dark:text-white placeholder-neutral-400 text-sm"
            placeholder="Max"
          />
        </div>

        <Button onClick={handleInputConfirm} variant="primary" size="md" className="self-stretch">
          {t_ui('confirm')}
        </Button>
      </div>
    </div>
  );
};
