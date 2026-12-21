import { getTerrainLabel } from '~/components/raid/teran';
import { typecolor } from '~/components/raid/raidToString';
import type { GameServer, RaidInfo } from '~/types/data';
import type { Locale } from '~/utils/i18n/config';
import bossData from '~/data/bossdata.json';
import { loadScheduleDataV2 } from '~/utils/calender.data.v2';

interface BossDataEntry {
  name: Record<string, string>;
  teran: string | string[];
  armorType: string;
}

type BossDataMap = Record<string, BossDataEntry>;

// live is a beta service and is not always updated. The metadata of this file is updated only when the live data is updated.

// export const LiveRaidInfos = [
// { Id: 'R92', Boss: 'Perorozilla', Location: 'Indoor', Date: '2026-09-02 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Lunatic: 1, Torment: 1, Insane: 1 } },
// { Id: 'E36', Boss: 'Binah', Location: 'Outdoor', Type: 'LightArmor', Date: '2026-08-19 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Torment: 1, Insane: 1 } },
// { Id: 'E36', Boss: 'Binah', Location: 'Outdoor', Type: 'HeavyArmor', Date: '2026-08-19 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Torment: 1, Insane: 1 } },
// { Id: 'E36', Boss: 'Binah', Location: 'Outdoor', Type: 'ElasticArmor', Date: '2026-08-19 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Insane: 1 } },
// { Id: 'R91', Boss: 'Hieronymus_Street', Location: 'Street', Date: '2026-08-05 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Lunatic: 1, Torment: 1, Insane: 1 } },
// { Id: 'E35', Boss: 'HOD_Indoor', Location: 'Indoor', Type: 'HeavyArmor', Date: '2026-07-15 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Torment: 1, Insane: 1 } },
// { Id: 'E35', Boss: 'HOD_Indoor', Location: 'Indoor', Type: 'ElasticArmor', Date: '2026-07-15 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Torment: 1, Insane: 1 } },
// { Id: 'E35', Boss: 'HOD_Indoor', Location: 'Indoor', Type: 'LightArmor', Date: '2026-07-15 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Insane: 1 } },
// { Id: 'R90', Boss: 'EN0005', Location: 'Indoor', Date: '2026-07-01 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Lunatic: 1, Torment: 1, Insane: 1 } },
// { Id: 'E34', Boss: 'HoverCraft', Location: 'Outdoor', Type: 'Unarmed', Date: '2026-06-17 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Torment: 1, Insane: 1 } },
// { Id: 'E34', Boss: 'HoverCraft', Location: 'Outdoor', Type: 'ElasticArmor', Date: '2026-06-17 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Torment: 1, Insane: 1 } },
// { Id: 'E34', Boss: 'HoverCraft', Location: 'Outdoor', Type: 'LightArmor', Date: '2026-06-17 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Insane: 1 } },
// { Id: 'R89', Boss: 'EN0022', Location: 'Street', Date: '2026-06-03 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Lunatic: 1, Torment: 1, Insane: 1 } },
// { Id: 'E33', Boss: 'EN0006', Location: 'Street', Type: 'Unarmed', Date: '2026-05-13 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Torment: 1, Insane: 1 } },
// { Id: 'E33', Boss: 'EN0006', Location: 'Street', Type: 'LightArmor', Date: '2026-05-13 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Torment: 1, Insane: 1 } },
// { Id: 'E33', Boss: 'EN0006', Location: 'Street', Type: 'ElasticArmor', Date: '2026-05-13 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Insane: 1 } },
// { Id: 'R88', Boss: 'Kaitenger_Street', Location: 'Outdoor', Date: '2026-04-29 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Lunatic: 1, Torment: 1, Insane: 1 } },
// { Id: 'E32', Boss: 'Perorozilla_Outdoor', Location: 'Outdoor', Type: 'HeavyArmor', Date: '2026-04-08 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Torment: 1, Insane: 1 } },
// { Id: 'E32', Boss: 'Perorozilla_Outdoor', Location: 'Outdoor', Type: 'Unarmed', Date: '2026-04-08 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Torment: 1, Insane: 1 } },
// { Id: 'E32', Boss: 'Perorozilla_Outdoor', Location: 'Outdoor', Type: 'ElasticArmor', Date: '2026-04-08 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Insane: 1 } },
// { Id: 'R87', Boss: 'Goz', Location: 'Outdoor', Date: '2026-03-25 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Lunatic: 1, Torment: 1, Insane: 1 } },
// { Id: 'E31', Boss: 'Hieronymus_Street', Location: 'Street', Type: 'HeavyArmor', Date: '2026-03-04 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Torment: 1, Insane: 1 } },
// { Id: 'E31', Boss: 'Hieronymus_Street', Location: 'Street', Type: 'Unarmed', Date: '2026-03-04 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Torment: 1, Insane: 1 } },
// { Id: 'E31', Boss: 'Hieronymus_Street', Location: 'Street', Type: 'LightArmor', Date: '2026-03-04 11:00:00', Alias: '', MaxLv: 90, Cnt: { All: 20000, Insane: 1 } },
// { Id: 'E30', Boss: 'ShiroKuro', Location: 'Street', Type: 'Unarmed', Date: '2026-01-14', Alias: '', MaxLv: 90, Cnt: { All: 20000, Torment: 1, Insane: 1 },},
// { Id: 'E30', Boss: 'ShiroKuro', Location: 'Street', Type: 'ElasticArmor', Date: '2026-01-14', Alias: '', MaxLv: 90, Cnt: { All: 20000, Torment: 1, Insane: 1 },},
// { Id: 'E30', Boss: 'ShiroKuro', Location: 'Street', Type: 'HeavyArmor', Date: '2026-01-14', Alias: '', MaxLv: 90, Cnt: { All: 20000, Insane: 1 },},
// { "Id": "R85", "Boss": "HoverCraft", "Location": "Outdoor", "Date": "2025-12-31", "Alias": "", "MaxLv": 90, "Cnt": { "All": 20000, "Lunatic": 1, "Torment": 1, "Insane": 1 } },
// { "Id": "E29", "Boss": "Kaitenger", "Location": "Street", "Type": "LightArmor", "Date": "2025-12-10", "Alias": "", "MaxLv": 90, "Cnt": { "All": 20000, "Insane": 1 } },
// { "Id": "E29", "Boss": "Kaitenger", "Location": "Street", "Type": "HeavyArmor", "Date": "2025-12-10", "Alias": "", "MaxLv": 90, "Cnt": { "All": 20000, "Torment": 1, "Insane": 1 } },
// { "Id": "E29", "Boss": "Kaitenger", "Location": "Street", "Type": "Unarmed", "Date": "2025-12-10", "Alias": "", "MaxLv": 90, "Cnt": { "All": 20000, "Torment": 1, "Insane": 1 } },
// { "Id": "R84", "Boss": "EN0006", "Location": "Street", "Date": "2025-11-26", "Alias": "", "MaxLv": 90, "Cnt": { "All": 20000, "Lunatic": 1, "Torment": 1, "Insane": 1 } },
// { "Id": "E28", "Boss": "Hieronymus", "Location": "Street", "Type": "Unarmed", "Date": "2025-11-12", "Alias": "", "MaxLv": 90, "Cnt": { "All": 20000, "Torment": 1, "Insane": 1 } },
// { "Id": "E28", "Boss": "Hieronymus", "Location": "Street", "Type": "LightArmor", "Date": "2025-11-12", "Alias": "", "MaxLv": 90, "Cnt": { "All": 20000, "Torment": 1, "Insane": 1 } },
// { "Id": "E28", "Boss": "Hieronymus", "Location": "Street", "Type": "ElasticArmor", "Date": "2025-11-12", "Alias": "", "MaxLv": 90, "Cnt": { "All": 20000, "Insane": 1 } }
// { "Id": "R83", "Boss": "Yesod", "Location": "Street", "Date": "2025-10-29", "Alias": "", "MaxLv": 90, "Cnt": { "All": 20000, "Lunatic": 1, "Torment": 1, "Insane": 1 } },
// { "Id": "E27", "Boss": "Shiro&Kuro", "Location": "Indoor", "Type": "LightArmor", "Date": "2025-10-15", "Alias": "", "MaxLv": 90, "Cnt": { "All": 20000, "Torment": 1,  "Insane": 1 } },
// { "Id": "E27", "Boss": "Shiro&Kuro", "Location": "Indoor", "Type": "ElasticArmor", "Date": "2025-10-15", "Alias": "", "MaxLv": 90, "Cnt": { "All": 20000, "Torment": 1,  "Insane": 1 } },
// { "Id": "E27", "Boss": "Shiro&Kuro", "Location": "Indoor", "Type": "Unarmed", "Date": "2025-10-15", "Alias": "", "MaxLv": 90, "Cnt": { "All": 20000, "Insane": 1} }
// ] as RaidInfo[];

// Cutoff scores / max level are not part of the schedule; the /live page pulls the real numbers from R2.
const PLACEHOLDER_MAX_LV = 90;
const PLACEHOLDER_TOP_DIFFICULTIES = ['Lunatic', 'Torment', 'Insane'] as const;

// Placeholder clear counts: 1 for the schedule's max difficulty and every lower top difficulty, 0 above it.
// An unknown or missing difficulty falls back to Lunatic (all three available).
function placeholderCnt(maxDifficulty: string | undefined): RaidInfo['Cnt'] {
  const found = PLACEHOLDER_TOP_DIFFICULTIES.findIndex((name) => name === maxDifficulty);
  const start = found < 0 ? 0 : found;
  const [Lunatic, Torment, Insane] = PLACEHOLDER_TOP_DIFFICULTIES.map((_, i) => (i >= start ? 1 : 0));
  return { All: 20000, Lunatic, Torment, Insane };
}
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

// GMT+9 wall-clock string ("YYYY-MM-DD HH:mm:ss"), matching the format the entries used to be written in by hand.
const toGmt9DateString = (iso: string) => new Date(new Date(iso).getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');

// Derived from the JP raid schedule instead of a hand-maintained list: the most recently started raid.
function getCurrentLiveRaid(server: GameServer = 'jp') {
  return findCurrentLiveRaid(server).current;
}

// `nextStartMs` is when the current season stops being the latest started one (Infinity if none is scheduled).
function findCurrentLiveRaid(server: GameServer) {
  const now = Date.now();
  const raidTrack = (loadScheduleDataV2({ server, tracksToLoad: ['raid'] }).tracks.raid ?? []).filter((item) => item.type === 'raid' || item.type === 'eraid');
  const started = raidTrack.filter((item) => new Date(item.startTime).getTime() <= now).sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  const nextStartMs = Math.min(Infinity, ...raidTrack.map((item) => new Date(item.startTime).getTime()).filter((ms) => ms > now));
  return { current: started.at(-1), nextStartMs };
}

// Round a partial day up: a 4-day, 4-hour raid is displayed as 5 days.
export function getLiveRaidDuration(): number {
  const current = getCurrentLiveRaid();
  if (!current) return 0;

  const duration = new Date(current.endTime).getTime() - new Date(current.startTime).getTime();
  // console.log('getLiveRaidDuration', Math.max(0, Math.ceil(duration / MILLISECONDS_PER_DAY)));
  return Math.max(0, Math.ceil(duration / MILLISECONDS_PER_DAY));
}

// Start/end dates (GMT+9, "YYYY-MM-DD") of every past or current JP raid / elimination raid season, keyed by season number.
export function getRaidSeasonPeriods(type: 'raid' | 'eraid'): Record<string, { start: string; end: string }> {
  const track = loadScheduleDataV2({ server: 'jp', tracksToLoad: ['raid'] }).tracks.raid ?? [];
  const periods: Record<string, { start: string; end: string }> = {};
  for (const item of track) {
    if (item.type !== type) continue;
    periods[item.id.split('-')[1]] = { start: toGmt9DateString(item.startTime).slice(0, 10), end: toGmt9DateString(item.endTime).slice(0, 10) };
  }
  return periods;
}

function buildLiveRaidInfos(server: GameServer = 'jp', scheduled?: ReturnType<typeof getCurrentLiveRaid>): RaidInfo[] {
  const current = scheduled ?? getCurrentLiveRaid(server);
  if (!current) return [];

  const season = current.id.split('-')[1];
  const date = toGmt9DateString(current.startTime);
  const location = current.details?.terrain ?? '';

  if (current.type === 'raid') {
    const armor = current.details?.armorType;
    return [
      {
        Id: `R${season}`,
        ArmorTypes: armor && Object.hasOwn(typecolor, armor) ? [armor] : undefined,
        Boss: current.bossKey ?? '',
        Location: location,
        Date: date,
        Alias: '',
        MaxLv: PLACEHOLDER_MAX_LV,
        Cnt: placeholderCnt(current.details?.maxDifficulty),
      },
    ];
  }

  // Grand Assault — one entry per defense type.
  return (current.details?.bosses ?? []).map((boss) => ({
    Id: `E${season}`,
    Boss: current.bossKey ?? '',
    Type: boss.armorType,
    Location: location,
    Date: date,
    Alias: '',
    MaxLv: PLACEHOLDER_MAX_LV,
    Cnt: placeholderCnt(boss.difficulty),
  }));
}

// The current season only changes when the next season starts, so a memo valid until that instant never serves a
// stale season to a long-lived process (dev server, warm Worker isolate), and SSR and the client agree until then.
const cached: Partial<Record<GameServer, { infos: RaidInfo[]; expiresAt: number }>> = {};
// Lazy + memoized: keeps schedule data out of client bundles that only need live raid metadata.
const getLiveRaidInfos = (server: GameServer = 'jp') => {
  const hit = cached[server];
  if (hit && hit.expiresAt > Date.now()) return hit.infos;
  const { current, nextStartMs } = findCurrentLiveRaid(server);
  const infos = buildLiveRaidInfos(server, current);
  cached[server] = { infos, expiresAt: nextStartMs };
  return infos;
};

/** Schedule-derived placeholder for the season currently running on `server`, so it can be selected before statistics exist. */
export const getLiveRaidInfo = (locale: Locale, server: GameServer = 'jp') => {
  const bossDataMap = bossData as unknown as BossDataMap;
  return getLiveRaidInfos(server).map((v) => ({
    ...v,
    Boss: ((locale: Locale) => {
      const boss = bossDataMap[v.Boss];
      if (!boss) return v.Boss;
      if (locale == 'ko') return boss.name.ko;
      else if (locale == 'ja') return boss.name.ja;
      else if (locale == 'en') return boss.name.en;
      else return boss.name.zh_Hant;
    })(locale),
  }));
};

// Get unique raids by Id for display
export const getUniqueLiveRaids = () => {
  const seen = new Set<string>();
  return getLiveRaidInfos().filter((raid) => {
    if (seen.has(raid.Id)) return false;
    seen.add(raid.Id);
    return true;
  });
};

/** All announced seasons, including future seasons without a statistics dashboard. */
export function getScheduledRaidInfo(locale: Locale, server: GameServer = 'jp'): RaidInfo[] {
  const bosses = bossData as unknown as BossDataMap;
  const language = locale === 'zh-Hant' ? 'zh_Hant' : locale;
  return (loadScheduleDataV2({ server, tracksToLoad: ['raid'] }).tracks.raid ?? [])
    .filter((item) => item.type === 'raid' || item.type === 'eraid')
    .flatMap((item) => buildLiveRaidInfos(server, item))
    .map((raid) => ({
      ...raid,
      Boss: bosses[raid.Boss]?.name[language] ?? raid.Boss,
      Location: Array.isArray(raid.Location) ? raid.Location.map((terrain) => getTerrainLabel(terrain, locale)) : getTerrainLabel(raid.Location, locale),
    }));
}
