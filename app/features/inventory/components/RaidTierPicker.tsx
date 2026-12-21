// The raid ranking tier: the trophy of the inventory's synced raid settings, picked by its in-game color.
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useOutsideClick } from '~/hooks/useOutsideClick';
import { useResourcePlanStore } from '~/store/planner/useResourcePlanStore';
import { TIER_COLORS } from '~/data/raidInfo';
import { DEFAULT_RAID_CONFIG, TIER_TROPHY, type DifficultyName } from '~/data/raidCoinData';

// Modes ranked by trophy.
export const RANKED_KINDS = ['raid', 'eraid'] as const;
export type RankedKind = (typeof RANKED_KINDS)[number];
export type Tier = 1 | 2 | 3 | 4;
const RAID_TIERS: readonly Tier[] = [4, 3, 2, 1];
// The in-game tier colors.
const TIER_DOT_COLORS: Record<Tier, string> = { 4: TIER_COLORS.Platinum, 3: TIER_COLORS.Gold, 2: TIER_COLORS.Silver, 1: TIER_COLORS.Bronze };
const TIER_LABEL_KEYS = {
  4: 'planner:gacha.income.settings.raid_rank.platinum',
  3: 'planner:gacha.income.settings.raid_rank.gold',
  2: 'planner:gacha.income.settings.raid_rank.silver',
  1: 'planner:gacha.income.settings.raid_rank.bronze',
} as const satisfies Record<Tier, string>;
const GLOBAL_CONFIG_KEY = { raid: 'raidGlobalConfig', eraid: 'eraidGlobalConfig' } as const;

/** Each ranked mode's default settings, whether the inventory plans it at all, and the tier names. */
export function useRankedTiers() {
  const { t } = useTranslation(['planner']);
  const raidGlobalConfig = useResourcePlanStore((s) => s.raidGlobalConfig);
  const eraidGlobalConfig = useResourcePlanStore((s) => s.eraidGlobalConfig);
  const updatePlan = useResourcePlanStore((s) => s.update);
  const globalConfig = (kind: RankedKind) => (kind === 'raid' ? raidGlobalConfig : eraidGlobalConfig) ?? DEFAULT_RAID_CONFIG;
  // A mode the inventory leaves unplanned (null default) only shows its default tier: writing a config here would plan its clears.
  const unplanned = (kind: RankedKind) => (kind === 'raid' ? raidGlobalConfig : eraidGlobalConfig) === null;
  const setGlobalTier = (kind: RankedKind, tier: Tier) => updatePlan({ [GLOBAL_CONFIG_KEY[kind]]: { ...globalConfig(kind), trophy: TIER_TROPHY[tier] } });
  const setGlobalDifficulty = (kind: RankedKind, killDifficulty: DifficultyName) => updatePlan({ [GLOBAL_CONFIG_KEY[kind]]: { ...globalConfig(kind), killDifficulty } });
  const tierLabel = (tier: Tier) => t(TIER_LABEL_KEYS[tier]);
  return { globalConfig, unplanned, setGlobalTier, setGlobalDifficulty, tierLabel };
}

export function TierDot({ tier }: { tier: Tier }) {
  return <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-neutral-400/60" style={{ backgroundColor: TIER_DOT_COLORS[tier] }} />;
}

interface TierPickerProps {
  /** The chosen tier; null follows `fallback`. */
  value: Tier | null;
  /** The default a row falls back to; when given, the list offers it first. */
  fallback?: Tier;
  label: string;
  tierLabel: (tier: Tier) => string;
  defaultLabel?: string;
  onChange: (tier: Tier | null) => void;
  /** Show the tier's name beside its dot on the button (the toolbar); rows show the dot alone. */
  showLabel?: boolean;
  /** Set when the tier cannot be changed here; shown as the button's tooltip. */
  disabledTitle?: string;
}

/** Raid tier choice shown as its in-game color; a native select cannot color its options, so this lists them itself. */
export function TierPicker({ value, fallback, label, tierLabel, defaultLabel, onChange, showLabel = false, disabledTitle }: TierPickerProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useOutsideClick(ref, close);
  const effective = value ?? fallback ?? 3;
  const choices: (Tier | null)[] = fallback === undefined ? [...RAID_TIERS] : [null, ...RAID_TIERS];
  return (
    <span ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        disabled={disabledTitle !== undefined}
        aria-expanded={open}
        aria-label={`${label} ${tierLabel(effective)}`}
        title={disabledTitle ?? tierLabel(effective)}
        className={`flex items-center gap-1.5 rounded enabled:hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50 dark:enabled:hover:bg-neutral-800 ${showLabel ? 'border border-neutral-300 px-1.5 py-0.5 dark:border-neutral-600' : 'p-1'}`}
      >
        <TierDot tier={effective} />
        {showLabel && tierLabel(effective)}
      </button>
      {open && disabledTitle === undefined && (
        <span className="absolute left-0 top-full z-20 mt-1 flex min-w-max flex-col rounded border border-neutral-200 bg-white py-1 dark:border-neutral-700 dark:bg-neutral-900">
          {choices.map((tier) => (
            <button
              key={tier ?? 'default'}
              type="button"
              aria-pressed={value === tier}
              onClick={() => {
                onChange(tier);
                setOpen(false);
              }}
              className={`flex items-center gap-2 px-2 py-1 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800 ${value === tier ? 'font-semibold text-blue-600 dark:text-blue-400' : ''}`}
            >
              <TierDot tier={tier ?? effective} />
              {tier === null ? `${defaultLabel} (${tierLabel(fallback ?? effective)})` : tierLabel(tier)}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
