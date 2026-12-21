// School order for tactical BD (Item_3000+school*10+grade) and tech notes (Item_4000+school*10+grade).
// Verified against icon_info.json on 2026-11-29 — do not reorder without re-verifying. Labels live in app/locales/*/club.json.
// Index 11 (Item_3110 / Item_4110) does not exist in the game data; Odyssey sits at index 12.
export const BD_NOTE_SCHOOL_SLOTS = ['Hyakkiyako', 'RedWinter', 'Trinity', 'Gehenna', 'Abydos', 'Millennium', 'Arius', 'Shanhaijing', 'Valkyrie', 'Highlander', 'WildHunt', null, 'Odyssey'] as const;

export type BdNoteSchoolKey = Exclude<(typeof BD_NOTE_SCHOOL_SLOTS)[number], null>;

/** Schools with BD/notes, each with its slot index in the item ids. */
export const BD_NOTE_SCHOOLS: readonly { school: BdNoteSchoolKey; index: number }[] = BD_NOTE_SCHOOL_SLOTS.flatMap((school, index) => (school ? [{ school, index }] : []));

export type BdNoteGrade = 0 | 1 | 2 | 3;

// Grade tiers reuse the game's N/R/SR/SSR rarity naming rather than "basic/normal/advanced/premium".
export const BD_NOTE_GRADE_LABEL: Record<BdNoteGrade, string> = {
  0: 'N',
  1: 'R',
  2: 'SR',
  3: 'SSR',
};

export function getBdNoteItemKey(base: 3000 | 4000, schoolIndex: number, grade: BdNoteGrade): string {
  return `Item_${base + schoolIndex * 10 + grade}`;
}

// Decode: given a BD/Note item id (e.g. 3023), recover its school key. Returns null if out of range.
export function getBdNoteSchoolKey(id: number, base: 3000 | 4000): BdNoteSchoolKey | null {
  const schoolIndex = Math.floor((id - base) / 10);
  return BD_NOTE_SCHOOL_SLOTS[schoolIndex] ?? null;
}
