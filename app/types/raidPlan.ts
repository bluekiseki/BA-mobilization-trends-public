import type { RaidHistoryServer, RaidHistoryTeam } from './raidHistory';

/** One candidate party for a raid. Only included parties count toward growth goals. */
export interface RaidPlanParty {
  id: string;
  label?: string;
  included: boolean;
  teams: RaidHistoryTeam[];
  /** Where the party comes from: the record it was copied from, or a guide. All optional. */
  score?: number;
  rank?: number;
  guideUrl?: string;
  notes?: string;
}

/** Candidate parties for one scheduled raid; `raidId` is the same id as `RaidHistoryEntry.raidId` (e.g. `R12`, `E5`, `JFD3`, `F2`). */
export interface RaidPlan {
  id: string;
  server: RaidHistoryServer;
  raidId: string;
  /** Grand assault only: each armor type is its own plan, since the parties of one armor type are independent of the others. */
  armorType?: string;
  /** `false` leaves the whole raid out of the growth goals; missing means counted. */
  included?: boolean;
  parties: RaidPlanParty[];
}

export interface RaidPlanData {
  plans: RaidPlan[];
}
