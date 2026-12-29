import type { ProfileServer } from '~/store/authStore';
import type { RaidTrophy } from './resourcePlan';

export interface RaidHistoryStudent {
  id: number;
  star?: number;
  hasWeapon?: boolean;
  weaponStar?: number;
  isAssist?: boolean;
  isMulligan?: boolean;
  mulliganIndex?: number;
  level?: number;
  equipment?: [number, number, number];
  /** Bond gear tier, 0-2; only for students that have one. */
  gear?: number;
  skills?: { ex: number; normal: number; passive: number; sub: number };
  /** Bond rank, summed over the student's other outfits like the growth plan's. */
  affection?: number;
  /** Potential (ability release) level of each stat. */
  potential?: { hp: number; atk: number; heal: number };
  /** Deep consultation level, 0-46 (46 = EX skill cap raised). */
  engrave?: number;
  notes?: string;
}

/** Default growth of a student picked into a slot; never stored as is. */
export interface SuggestedStudentBuild extends RaidHistoryStudent {
  /** Party plans only: fills the optional values too, and tells which of them start checked. Without it only star and level are used. */
  include?: Record<'equipment' | 'gear' | 'skills' | 'affection' | 'potential' | 'engrave', boolean>;
}

export type RaidType = 'raid' | 'eraid' | 'jfd' | 'multifloor';

export type RaidHistoryServer = ProfileServer;

export interface RaidHistoryTeam {
  difficulty?: string;
  armorType?: string;
  score?: number;
  m: (RaidHistoryStudent | null)[];
  s: (RaidHistoryStudent | null)[];
  guideUrl?: string;
  noGuide?: boolean;
  notes?: string;
}

export interface RaidHistoryEntry {
  id: string;
  raidId: string;
  raidType: RaidType;
  server: RaidHistoryServer;
  date: string;
  difficulty?: string;
  trophy?: RaidTrophy;
  score?: number;
  rank?: number;
  floor?: number;
  clearTime?: string;
  teams?: RaidHistoryTeam[];
  m?: (RaidHistoryStudent | null)[];
  s?: (RaidHistoryStudent | null)[];
  guideUrl?: string;
  noGuide?: boolean;
  notes?: string;
}

export interface RaidHistoryData {
  entries: RaidHistoryEntry[];
}
