import { useTranslation } from 'react-i18next';
import type { EventData, IconData } from '~/types/plannerData';
import { getDisplayAmount, type DisplayMode, type ResourceEntry } from '~/features/inventory/logic/inventoryDashboard';
import { ResourceIconButton } from './ResourceIconButton';

/** How the flat grid and the matrices show an item: the compared numbers and what a click does. */
export interface ResourceDisplayProps {
  eventData: EventData;
  iconData: IconData;
  showTarget: boolean;
  displayMode: DisplayMode;
  activeKey: string | null;
  onEditItem: (itemKey: string) => void;
  // Fungible-pool-aware overrides (reports/equipment enhancement stones) — a key present here
  // (even at 0) belongs to a pool with active demand, so its status dot and deficit/diff number
  // reflect the whole pool's coverage rather than this one tier's raw owned/needed count. See
  // ~/utils/groupMaterialNeeds compactPoolDeficit/compactPoolNet for how these are computed.
  fungibleDeficitByKey?: Record<string, number>; // always >= 0, used for 'deficit' mode + the status dot
  fungibleDiffByKey?: Record<string, number>; // signed, used for 'diff' mode
  // Carry-up: pool-wide owned/goal counts re-expressed as the fewest highest-denomination items (see
  // ~/utils/groupMaterialNeeds compactPoolOwned). Display only: status, 'deficit' mode and the edit sheet ignore it.
  carryUp: boolean;
  fungibleOwnedByKey?: Record<string, number>;
  // Reports and enhancement stones only. Without carry-up their 'diff' is each tier's own owned - goal,
  // so the owned, goal and diff numbers of a tier always add up.
  fungibleNeededByKey?: Record<string, number>;
}

/** One inventory item with its amount and status dot. */
export function ResourceEntryButton({
  entry,
  size,
  eventData,
  iconData,
  showTarget,
  displayMode,
  activeKey,
  onEditItem,
  fungibleDeficitByKey,
  fungibleDiffByKey,
  carryUp,
  fungibleOwnedByKey,
  fungibleNeededByKey,
}: ResourceDisplayProps & { entry: ResourceEntry; size: number }) {
  const { t } = useTranslation('planner');
  // A key present in fungibleDeficitByKey (even at 0) belongs to a fungible pool that has
  // active demand — its coverage is judged pool-wide, not by this one tier's raw owned/needed.
  const poolDeficit = fungibleDeficitByKey != null && entry.key in fungibleDeficitByKey ? fungibleDeficitByKey[entry.key] : null;
  const status = !showTarget ? null : poolDeficit != null ? (poolDeficit > 0 ? 'short' : 'ok') : entry.needed <= 0 ? null : entry.owned + entry.incoming >= entry.needed ? 'ok' : 'short';
  const carriedNeeded = fungibleNeededByKey?.[entry.key];
  const amount =
    displayMode === 'deficit' && poolDeficit != null
      ? poolDeficit
      : displayMode === 'diff' && poolDeficit != null && fungibleDiffByKey && (carryUp || carriedNeeded === undefined)
        ? (fungibleDiffByKey[entry.key] ?? 0)
        : displayMode === 'owned' && carryUp && fungibleOwnedByKey != null && entry.key in fungibleOwnedByKey
          ? fungibleOwnedByKey[entry.key]
          : displayMode === 'needed' && carryUp && carriedNeeded !== undefined
            ? carriedNeeded
            : getDisplayAmount(entry.owned, entry.needed, displayMode, entry.incoming);
  return (
    <ResourceIconButton
      itemKey={entry.key}
      category={entry.category}
      id={entry.id}
      amount={amount}
      showZero={poolDeficit != null && (displayMode === 'deficit' || displayMode === 'diff')}
      icons={eventData.icons}
      iconData={iconData}
      size={size}
      title={showTarget && entry.needed > 0 ? `${entry.name} — ${t('inventory.helperShowOwned', { owned: entry.owned.toLocaleString(), needed: entry.needed.toLocaleString() })}` : entry.name}
      status={status}
      isActive={entry.key === activeKey}
      onEditItem={onEditItem}
    />
  );
}
