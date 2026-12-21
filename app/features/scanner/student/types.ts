import type { Student } from '~/types/plannerData';
import type { GrowthPlan } from '~/store/planner/useGlobalStore';

export type Box = { x: number; y: number; width: number; height: number };

export type Circle = { x: number; y: number; radius: number };

export type Anchors = {
  damageBadge: Box;
  armorBadge: Box;
  moodCircles: Circle[];
};

export type FixedLayout = {
  anchors: Anchors;
  panelBorders: [number, number];
  // Median equipment band over the sampled frames. Per-frame band detection occasionally lands a few
  // percent off (small / low-contrast captures) and the slot crops are fractions of this box, so every
  // frame of a video uses this one box instead of its own.
  equipmentBox?: Box;
  votes: number;
};

export type CandidateFrame = {
  frameIndex: number;
  time: number;
  blob: Blob;
};

// The fields matchStudents/filterByEquipment/etc. need out of this app's own Student type —
// derived (not duplicated) so it can never drift from the source type.
export type StudentRecord = Pick<
  Student,
  | 'Id'
  | 'Name'
  | 'StarGrade'
  | 'SquadType'
  | 'Position'
  | 'TacticRole'
  | 'WeaponType'
  | 'Cover'
  | 'BulletType'
  | 'ArmorType'
  | 'StreetBattleAdaptation'
  | 'OutdoorBattleAdaptation'
  | 'IndoorBattleAdaptation'
  | 'Equipment'
  | 'Weapon'
>;

export type TacticRole = Student['TacticRole'];

export type SkillState = { raw: string; max: boolean; level: number | null };

export type ReviewOverlayField =
  'level' | 'star' | 'uw' | 'uwLevel' | 'affection' | 'ex' | 'normal' | 'passive' | 'sub' | 'equipment1' | 'equipment2' | 'equipment3' | 'gear' | 'potentialHp' | 'potentialAtk' | 'potentialHeal';

export type ReviewOverlay = { field: ReviewOverlayField; box: Box };

export type ExtractionTiming = {
  // Layout detection only (anchors/borders) — decode time is tracked separately by the caller,
  // since the video pipeline decodes each raw candidate once and shares it with the dedup check.
  layoutMs: number;
  prepareMs: number;
  ocrMs: number;
  equipmentMs: number;
  matchingMs: number;
  totalMs: number;
};

// Recursively nullable — OCR/detection can fail on any field, and this pipeline shouldn't
// fabricate values it isn't confident about.
type DeepNullable<T> = T extends object ? { [K in keyof T]: DeepNullable<T[K]> } : T | null;

// Derived from GrowthPlan.current — every field nullable except affectionExp/eleph (never
// detected, always 0, see extract.ts) — so applyReviewRows.ts can write recognized fields
// straight into a plan's `current` block with no adapter.
export type StudentCurrent = DeepNullable<Omit<GrowthPlan['current'], 'affectionExp' | 'eleph'>> & Pick<GrowthPlan['current'], 'affectionExp' | 'eleph'>;

export type StudentResult = {
  frameIndex: number;
  time: number;
  previewUrl: string;
  sourceSize: { width: number; height: number };
  reviewOverlay: ReviewOverlay[];
  student: { id: number; name: string; confidence: number | null } | null;
  candidates: number;
  Cover: boolean;
  current: StudentCurrent;
  // Diagnostic/review-only data behind the growth-shaped `current` values above.
  raw: {
    skills: Record<'ex' | 'normal' | 'passive' | 'sub', SkillState>;
    equipment: { type: string | null; tier: number | null; raw: string; tierSource?: 'ocr' | 'cnn' | null }[];
    gear: { equipped: boolean | null; raw: string };
    // `defense` is kept for diagnostics only; it does not correspond to a real
    // in-game potential stat (quadrant misdetection, see GROWTHPLAN_MAPPING.md).
    potential: { hp: string; attack: string; defense: string; heal: string };
  };
  debug: {
    bulletType?: string;
    armorType?: string;
    position?: string;
    positionRaw?: string;
    squadType?: string;
    tacticRole?: TacticRole;
    tacticRoleScore?: number;
    tacticRoleConflict?: boolean;
    weaponType?: Student['WeaponType'];
    weaponTypeRaw?: string;
    weaponTypeMode?: 'plain' | 'with-icon';
    weaponTypeConflict?: boolean;
    coverConflict?: boolean;
    terrain?: string[];
    terrainConflict: boolean;
    layout: 'voted' | 'per-frame';
  };
};
