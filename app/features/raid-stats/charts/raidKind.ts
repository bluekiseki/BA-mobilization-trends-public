import type { RaidInfo } from '~/types/data';
import { isTotalAssault } from '~/utils/raid/report';
import { getRaidArmorTypes } from './bossType';

export type RaidKind = 'total' | 'grand';
export type RaidKindSelect = RaidKind | 'All';

/** A grand assault season has three bosses, so one participant fields up to three teams, against one in a total assault. */
export const GRAND_ASSAULT_WEIGHT = 1 / 3;

export function raidKindOf(raid: RaidInfo): RaidKind {
  return isTotalAssault(raid) ? 'total' : 'grand';
}

export function matchesRaidKind(raid: RaidInfo, selected: Set<RaidKindSelect>): boolean {
  return selected.has('All') || selected.has(raidKindOf(raid));
}

function sameBossTerrainKey(raid: RaidInfo): string {
  const locations = Array.isArray(raid.Location) ? raid.Location : [raid.Location];
  // Total and grand assaults are not told apart: the same boss on the same terrain and armor type counts as one
  return `${raid.Boss}|${[...locations].sort().join(',')}|${[...getRaidArmorTypes(raid)].sort().join(',')}`;
}

export interface SameBossTerrainGroup {
  /** Raid indexes in ascending order; the last one is the most recent season */
  indexes: number[];
}

/** Groups seasons of the same boss fought on the same terrain with the same armor type. */
export function groupSameBossTerrain(raidInfo: readonly RaidInfo[], indexes: Iterable<number>): SameBossTerrainGroup[] {
  const groups = new Map<string, number[]>();
  for (const index of indexes) {
    const key = sameBossTerrainKey(raidInfo[index]);
    const group = groups.get(key);
    if (group) group.push(index);
    else groups.set(key, [index]);
  }
  return [...groups.values()].map((group) => ({ indexes: group.sort((a, b) => a - b) }));
}

/** Indexes of the raids that remain when a boss on the same terrain and armor type is counted only for its most recent season. */
export function latestPerBossTerrain(raidInfo: readonly RaidInfo[], indexes: Iterable<number>): Set<number> {
  return new Set(groupSameBossTerrain(raidInfo, indexes).map((group) => group.indexes[group.indexes.length - 1]));
}
