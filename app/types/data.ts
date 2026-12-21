// app/types/data.ts

import type { DifficultyName } from '~/utils/difficultyPolicy';

// The interface of initial data row after parsing the TSV file
export interface RawDataRow {
  x: number;
  y: number;
  z: number;
  w: number;
  difficulty: DifficultyName;
}

// The interface after dividing the y value by the interval
export interface BinnedDataRow {
  x: number;
  y_prime: string; // y changed to interval (e.g., "0-499")
  z: number;
  w: number;
  difficulty: DifficultyName;
}

// Interface of final chart data to be passed to Plotly
export interface ChartData {
  heatmap: {
    x: string[]; // number[] -> string[]
    x_show: string[];
    y: string[];
    z: (number | null)[][];
    counts: number[][];
  };
  topBar: {
    x: string[]; // number[] -> string[]
    values: number[];
  };
  rightBar: {
    y: string[];
    values: number[];
  };
}

export interface Student {
  Name: string;
  StarGrade: number;
  IsLimited?: (0 | 1 | 2 | 3 | 4)[]; // 0: Permanent, 1: Limited, 2: Welfare/Event, 3: FES, 4: Archive
  SearchTags: string[];
  Position: 'Back' | 'Front' | 'Middle';
  SquadType: 'Main' | 'Support';
  TacticRole: 'DamageDealer' | 'Healer' | 'Supporter' | 'Tanker' | 'Vehicle';
  School: string;
  BulletType: 'Explosion' | 'Mystic' | 'Pierce' | 'Sonic' | 'Chemical';
  CombatStyleIndex?: 1 | 2; // for hosino
  FamilyName?: string;
  BirthDay: string;
  Id: number;
  DefaultOrder: number;
}

export type RaidArmorType = 'LightArmor' | 'HeavyArmor' | 'Unarmed' | 'ElasticArmor' | 'CompositeArmor';

export interface RaidInfo {
  Id: string;
  Boss: string;
  Type?: RaidArmorType;
  /** Every armor type the boss has in this season. Used for filtering only; a season can have several. */
  ArmorTypes?: RaidArmorType[];
  Date: string;
  Location: string | string[];
  Alias?: string;
  MaxLv: number;
  Cnt: {
    All: number;
    Lunatic: number;
    Torment: number;
    Insane: number;
    Extreme?: number;
    Hardcore?: number;
    Veryhard?: number;
    Hard?: number;
    Normal?: number;
  };
}

export interface RaidFullInfo extends RaidInfo {
  Platinum: number;
  Tier: { '4'?: number; '3'?: number; '2'?: number; '1'?: number };
  TotalParticipants?: number;
}

export interface RaidInfoFiltered extends RaidInfo {
  index: number;
}

export type GameServerParams = {
  server: GameServer;
};

export type GameServer = 'jp' | 'kr';

export const GAMESERVER_LIST: GameServer[] = ['jp', 'kr'];

export interface FullData {
  tier_counter: { [key: string]: number };
  rank: Int32Array;
  rank_1?: Int32Array;
  rank_2?: Int32Array;
  rank_3?: Int32Array;
  rank_default?: Int32Array;
}
