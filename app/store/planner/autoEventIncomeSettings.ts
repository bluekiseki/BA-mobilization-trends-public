import { useMemo } from 'react';
import type { AutoIncomeApSettings } from '~/features/event-planner/logic/eventAutoIncome';
import type { DefaultLeftoverDest } from '~/features/inventory/logic/supplyOutlook';
import type { ResourcePlanData, TempAutoEventIncomeV1 } from '~/types/resourcePlan';
import { TACTICAL_RELAY_MAX_DIFFICULTY } from '~/data/tacticalRelayDrops';
import { DEFAULT_DUNGEON_SETTINGS, scrimmageApSpend, type DungeonMode, type DungeonSettings } from '~/utils/dungeonTickets';
import { DEFAULT_AUTO_INCOME_AP, type AutoIncomeMode } from './useAutoEventIncomeStore';
import { useResourcePlanStore } from './useResourcePlanStore';

// The lighter settings of the event income estimate. They live in the synced resource plan (so per server), where a
// missing field reads as its default; the heavy per-event and per-week overrides stay in useAutoEventIncomeStore.

type SettingsSource = Pick<ResourcePlanData, 'monthlyPass' | 'halfPass' | 'bountyDifficulty' | 'scrimmageDifficulty' | 'tempAutoEventIncomeV1'>;

/** The Virtual Aptitude Test as a use of leftover AP. */
export interface RelaySettings {
  /** How the runs split over the material colors; off = never farmed on its boosts. */
  mode: DungeonMode;
  difficulty: number;
  /** On days boosted alike, whether it goes before the campaign boosts (Normal, Hard, Commissions) or after them. */
  first: boolean;
}

export const DEFAULT_RELAY_SETTINGS: RelaySettings = { mode: 'shortage', difficulty: TACTICAL_RELAY_MAX_DIFFICULTY, first: true };

export interface AutoIncomeSettingsView {
  mode: AutoIncomeMode;
  /** The AP calculator's settings; the scrimmage runs follow `dungeons`. */
  ap: AutoIncomeApSettings;
  highAreaFirst: boolean;
  defaultLeftover: DefaultLeftoverDest;
  dungeons: DungeonSettings;
  relay: RelaySettings;
  /** Events the user chose by event id; an event the user never touched has no entry. */
  included: Partial<Record<string, boolean>>;
}

/** The settings as the estimate reads them: the saved fields over the defaults. */
export function readAutoIncomeSettings(source: SettingsSource): AutoIncomeSettingsView {
  const saved = source.tempAutoEventIncomeV1 ?? {};
  const dungeons: DungeonSettings = {
    monthlyPass: source.monthlyPass ?? DEFAULT_DUNGEON_SETTINGS.monthlyPass,
    halfPass: source.halfPass ?? DEFAULT_DUNGEON_SETTINGS.halfPass,
    bounty: saved.bounty ?? DEFAULT_DUNGEON_SETTINGS.bounty,
    scrimmage: saved.scrimmage ?? DEFAULT_DUNGEON_SETTINGS.scrimmage,
    bountyDifficulty: source.bountyDifficulty ?? DEFAULT_DUNGEON_SETTINGS.bountyDifficulty,
    scrimmageDifficulty: source.scrimmageDifficulty ?? DEFAULT_DUNGEON_SETTINGS.scrimmageDifficulty,
  };
  const included: Partial<Record<string, boolean>> = {};
  for (const id of saved.includedOff ?? []) included[id] = false;
  for (const id of saved.includedOn ?? []) included[id] = true;
  return {
    mode: saved.mode ?? 'off',
    ap: { ...DEFAULT_AUTO_INCOME_AP, ...saved.ap, ...scrimmageApSpend(dungeons) },
    highAreaFirst: saved.highAreaFirst ?? true,
    defaultLeftover: saved.defaultLeftover ?? 'auto',
    dungeons,
    relay: {
      mode: saved.relay ?? DEFAULT_RELAY_SETTINGS.mode,
      difficulty: saved.relayDifficulty ?? DEFAULT_RELAY_SETTINGS.difficulty,
      first: saved.relayFirst ?? DEFAULT_RELAY_SETTINGS.first,
    },
    included,
  };
}

/** The settings of the server the resource plan is on, read once (for event handlers). */
export const getAutoIncomeSettings = (): AutoIncomeSettingsView => readAutoIncomeSettings(useResourcePlanStore.getState());

/** The settings of the server the resource plan is on. */
export function useAutoIncomeSettings(): AutoIncomeSettingsView {
  const monthlyPass = useResourcePlanStore((s) => s.monthlyPass);
  const halfPass = useResourcePlanStore((s) => s.halfPass);
  const bountyDifficulty = useResourcePlanStore((s) => s.bountyDifficulty);
  const scrimmageDifficulty = useResourcePlanStore((s) => s.scrimmageDifficulty);
  const tempAutoEventIncomeV1 = useResourcePlanStore((s) => s.tempAutoEventIncomeV1);
  return useMemo(
    () => readAutoIncomeSettings({ monthlyPass, halfPass, bountyDifficulty, scrimmageDifficulty, tempAutoEventIncomeV1 }),
    [monthlyPass, halfPass, bountyDifficulty, scrimmageDifficulty, tempAutoEventIncomeV1],
  );
}

function patchSaved(patch: Partial<TempAutoEventIncomeV1>) {
  const { tempAutoEventIncomeV1, update } = useResourcePlanStore.getState();
  update({ tempAutoEventIncomeV1: { ...tempAutoEventIncomeV1, ...patch } });
}

export const setAutoIncomeMode = (mode: AutoIncomeMode) => patchSaved({ mode });
/** The user picks a mode for all events: earlier exclusions would outrank it, so they are dropped. */
export const chooseAutoIncomeMode = (mode: AutoIncomeMode) => patchSaved({ mode, includedOff: [] });
export const setAutoIncomeHighAreaFirst = (highAreaFirst: boolean) => patchSaved({ highAreaFirst });
export const setAutoIncomeDefaultLeftover = (defaultLeftover: DefaultLeftoverDest) => patchSaved({ defaultLeftover });
export const updateAutoIncomeRelay = ({ mode, difficulty, first }: Partial<RelaySettings>) =>
  patchSaved({ ...(mode !== undefined && { relay: mode }), ...(difficulty !== undefined && { relayDifficulty: difficulty }), ...(first !== undefined && { relayFirst: first }) });

/** The fields the user sets; the scrimmage runs are worked out from the dungeon settings. */
export type AutoIncomeApPatch = Partial<Omit<AutoIncomeApSettings, 'exchangeRuns' | 'exchangeCost'>>;
export function updateAutoIncomeAp(patch: AutoIncomeApPatch) {
  patchSaved({ ap: { ...useResourcePlanStore.getState().tempAutoEventIncomeV1?.ap, ...patch } });
}

export function updateAutoIncomeDungeons(patch: Partial<DungeonSettings>) {
  const { bounty, scrimmage, ...plan } = patch;
  const modes: Partial<Pick<DungeonSettings, 'bounty' | 'scrimmage'>> = {};
  if (bounty !== undefined) modes.bounty = bounty;
  if (scrimmage !== undefined) modes.scrimmage = scrimmage;
  if (Object.keys(modes).length > 0) patchSaved(modes);
  if (Object.keys(plan).length > 0) useResourcePlanStore.getState().update(plan);
}

/** Choose or leave out events; each id sits in exactly one of the two lists afterwards. */
export function setAutoIncomeIncluded(eventIds: readonly number[], included: boolean) {
  const saved = useResourcePlanStore.getState().tempAutoEventIncomeV1;
  const moved = new Set(eventIds);
  const without = (ids: number[] | undefined) => (ids ?? []).filter((id) => !moved.has(id));
  const on = without(saved?.includedOn);
  const off = without(saved?.includedOff);
  patchSaved(included ? { includedOn: [...on, ...moved], includedOff: off } : { includedOn: on, includedOff: [...off, ...moved] });
}
