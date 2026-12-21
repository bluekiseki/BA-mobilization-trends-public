import type { RaidInfo } from '~/types/data';
import { difficultyInfo } from '~/utils/difficultyPolicy';
import { raidKindOf, type RaidKindSelect } from './raidKind';
import { BOSS_TYPES, getRaidArmorTypes, matchesBossType, type BossTypeSelect } from './bossType';

const SELECTABLE_DIFFICULTIES = difficultyInfo.filter(({ name }) => name !== 'Extreme').map(({ name }) => name);

/** Number of raids per difficulty (plus 'All'), honoring the boss type selection but not the difficulty selection itself. */
export function countRaidsByDifficulty(raidInfo: readonly RaidInfo[], selectedBossTypes: Set<BossTypeSelect>): Map<string, number> {
  const counts = new Map<string, number>([['All', 0]]);
  for (const raid of raidInfo) {
    if (!matchesBossType(raid, selectedBossTypes)) continue;
    let hasAny = false;
    for (const name of SELECTABLE_DIFFICULTIES) {
      if (!(name in raid.Cnt)) continue;
      hasAny = true;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    if (hasAny) counts.set('All', (counts.get('All') ?? 0) + 1);
  }
  return counts;
}

/** Number of raids per boss armor type (plus 'All'), honoring the difficulty selection but not the boss type selection itself. */
export function countRaidsByBossType(raidInfo: readonly RaidInfo[], selectedDifficulties: Set<string>): Map<BossTypeSelect, number> {
  const counts = new Map<BossTypeSelect, number>([['All', 0]]);
  const difficulties = selectedDifficulties.has('All') ? SELECTABLE_DIFFICULTIES : [...selectedDifficulties];
  for (const raid of raidInfo) {
    if (!difficulties.some((name) => name in raid.Cnt)) continue;
    counts.set('All', (counts.get('All') ?? 0) + 1);
    const types = getRaidArmorTypes(raid);
    for (const type of BOSS_TYPES) {
      if (types.includes(type)) counts.set(type, (counts.get(type) ?? 0) + 1);
    }
  }
  return counts;
}

/** Number of raids per kind (plus 'All'), honoring the difficulty and boss type selections but not the kind itself. */
export function countRaidsByKind(raidInfo: readonly RaidInfo[], selectedDifficulties: Set<string>, selectedBossTypes: Set<BossTypeSelect>): Map<RaidKindSelect, number> {
  const counts = new Map<RaidKindSelect, number>([
    ['All', 0],
    ['total', 0],
    ['grand', 0],
  ]);
  const difficulties = selectedDifficulties.has('All') ? SELECTABLE_DIFFICULTIES : [...selectedDifficulties];
  for (const raid of raidInfo) {
    if (!matchesBossType(raid, selectedBossTypes) || !difficulties.some((name) => name in raid.Cnt)) continue;
    counts.set('All', (counts.get('All') ?? 0) + 1);
    const kind = raidKindOf(raid);
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return counts;
}
