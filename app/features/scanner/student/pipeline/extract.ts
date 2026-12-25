import { EQUIPMENT_ICON_CROP, NAMEPLATE, SUB_FIELDS } from './calibration';
import { classifyArmor, classifyBullet, classifySquad, classifyTerrain, countStars, findPotentialBadges, isWeaponLocked } from './classify';
import { classifyEquipmentTypesBatch, LOCKED_TYPE_MIN_SCORE } from './equipment';
import { crop, fractionBox, loadImageData, reshapeBox, unionBoxes } from './image';
import { locateAnchors, locatePanelBorders } from './layout';
import { matchStudents, narrowByEquipmentRoleWeaponCover, parsePosition, rankByPortrait, uniqueEquipmentMatch } from './match';
import { recognizeBatch } from './ocr';
import { getSections } from './sections';
import { parseTier, resolveTier } from './tier';
import { NO_BADGE_BLUE_FRACTION, readTierBadges, TIER_CNN_MIN_CONFIDENCE } from './tierBadge';
import { classifyTacticRole } from './tactic-role';
import { coverFromWeaponTypeMode, hasWeaponTypeIcon, selectWeaponType } from './weapon-type';
import type { Anchors, CandidateFrame, ExtractionTiming, FixedLayout, SkillState, StudentRecord, StudentResult } from '../types';

const digits = (value: string) => {
  const found = value.match(/\d+/g);
  return found ? Number(found.join('')) : null;
};
const parseSkill = (raw: string): SkillState => ({ raw, max: /MAX/i.test(raw), level: /MAX/i.test(raw) ? null : digits(raw) });

// The regular skill level caps (see app/data/growthData.ts: skillLevelUpCredit levels 2-10 for Normal/Passive/Sub,
// exSkillLevelUpCredit levels 2-5 for EX). Some students can raise EX to 6; "MAX" alone does not tell the two apart,
// so the review row keeps a saved higher level (see buildReviewRows.ts).
const SKILL_MAX_LEVEL = { ex: 5, normal: 10, passive: 10, sub: 10 } as const;
const resolveSkillLevel = (key: keyof typeof SKILL_MAX_LEVEL, skill: SkillState): number | null => (skill.max ? SKILL_MAX_LEVEL[key] : skill.level);

// Core extraction, given an already-decoded frame. The video pipeline decodes each raw candidate
// once (for the dedup signature) and passes that same ImageData straight in here when the
// candidate turns out to be kept, instead of decoding the blob a second time.
// Thrown when the frame has no student profile UI, so callers can skip it rather than report a failure.
export class LayoutNotFoundError extends Error {}

export const extractStudentFromImage = async (
  image: ImageData,
  candidate: CandidateFrame,
  database: StudentRecord[],
  fixedLayout: FixedLayout | null,
  onTiming: ((timing: ExtractionTiming) => void) | undefined,
  loadPortrait: Parameters<typeof rankByPortrait>[3],
): Promise<StudentResult> => {
  const startedAt = performance.now();
  const anchors: Anchors | null = fixedLayout?.anchors ?? locateAnchors(image);
  const borders = fixedLayout?.panelBorders ?? locatePanelBorders(image);
  if (!anchors || !borders) throw new LayoutNotFoundError(`Student UI layout not found at ${candidate.time.toFixed(1)}s`);
  const layoutAt = performance.now();
  const anchorBox = unionBoxes([
    anchors.damageBadge,
    anchors.armorBadge,
    ...anchors.moodCircles.map((circle) => ({ x: circle.x - circle.radius, y: circle.y - circle.radius, width: circle.radius * 2, height: circle.radius * 2 })),
  ]);
  const panel = getSections(image, borders[0], borders[1]);
  if (fixedLayout?.equipmentBox) panel.equipment = fixedLayout.equipmentBox;
  const starGrade = countStars(image, fractionBox(anchorBox, NAMEPLATE.starGrade));
  const weaponStars = countStars(image, fractionBox(panel.weapon, SUB_FIELDS.weaponStar), true);
  const weaponLocked = isWeaponLocked(image, panel.weapon, weaponStars);
  const bullet = classifyBullet(image, anchors.damageBadge);
  const armor = classifyArmor(image, anchors.armorBadge);
  const terrain = anchors.moodCircles.map((circle) => classifyTerrain(image, circle));
  const squad = classifySquad(crop(image, fractionBox(anchorBox, NAMEPLATE.squadType)));
  const tacticRolePrediction = classifyTacticRole(image, anchors.damageBadge);
  const tacticRole = tacticRolePrediction?.role;

  const labels: string[] = ['level', 'bondRank', 'position', 'weaponLevel', 'weaponTypePlain', 'weaponTypeWithIcon'];
  const ocrCrops: ImageData[] = [
    crop(image, fractionBox(anchorBox, NAMEPLATE.level)),
    crop(image, fractionBox(anchorBox, NAMEPLATE.bondRank)),
    crop(image, fractionBox(anchorBox, NAMEPLATE.position)),
    crop(image, fractionBox(panel.weapon, SUB_FIELDS.weaponLevel)),
    crop(image, fractionBox(panel.weapon, SUB_FIELDS.weaponTypePlain)),
    crop(image, fractionBox(panel.weapon, SUB_FIELDS.weaponTypeWithIcon)),
  ];
  SUB_FIELDS.skills.forEach((spec, index) => {
    labels.push(`skill${index}`);
    ocrCrops.push(crop(image, fractionBox(panel.skill, spec)));
  });
  const tierBadgeCrops = SUB_FIELDS.equipmentTier.map((spec) => crop(image, fractionBox(panel.equipment, spec)));
  tierBadgeCrops.forEach((badge, index) => {
    labels.push(`equipment${index}`);
    ocrCrops.push(badge);
  });
  labels.push('gear');
  ocrCrops.push(crop(image, fractionBox(panel.equipment, SUB_FIELDS.gearTier)));
  const potentialBadges = findPotentialBadges(crop(image, panel.stat));
  potentialBadges.forEach(({ quadrant, image: badge }) => {
    labels.push(`potential:${quadrant}`);
    ocrCrops.push(badge);
  });
  const equipmentIconCrops = SUB_FIELDS.equipmentIcon.map((spec) => crop(image, reshapeBox(fractionBox(panel.equipment, spec), EQUIPMENT_ICON_CROP.aspect, EQUIPMENT_ICON_CROP.heightScale)));
  const preparedAt = performance.now();
  // ONNX Runtime Web's WASM backend can't run two inference sessions at once (Firefox
  // reports "Session already started"), so model runs must stay sequential.
  const recognizedText = await recognizeBatch(ocrCrops);
  const ocrAt = performance.now();
  const equipmentPredictions = await classifyEquipmentTypesBatch(equipmentIconCrops);
  const text = Object.fromEntries(labels.map((label) => [label, ''])) as Record<string, string>;
  recognizedText.forEach((value, index) => {
    text[labels[index]] = value;
  });
  const position = parsePosition(text.position);
  const weaponTypePrediction = selectWeaponType(text.weaponTypePlain, text.weaponTypeWithIcon, hasWeaponTypeIcon(image, panel.weapon));
  const cover = coverFromWeaponTypeMode(weaponTypePrediction.mode);
  const equipmentTypes = equipmentPredictions.map((prediction) => prediction.type);
  // OCR first; the badge CNN only reads slots OCR could not, and only where a badge is visible.
  const ocrMissing = SUB_FIELDS.equipmentTier.map((_spec, index) => parseTier(text[`equipment${index}`], 10) === null);
  const tierFallbackInputs = tierBadgeCrops.filter((_badge, index) => ocrMissing[index]);
  const tierFallbackReadings = await readTierBadges(tierFallbackInputs);
  const tierAt = performance.now();
  let nextFallback = 0;
  const equipmentTierResults = SUB_FIELDS.equipmentTier.map((_spec, index) =>
    resolveTier(text[`equipment${index}`], 10, ocrMissing[index] ? tierFallbackReadings[nextFallback++] : null, { noBadgeBlue: NO_BADGE_BLUE_FRACTION, minConfidence: TIER_CNN_MIN_CONFIDENCE }),
  );
  const equipmentTiers = equipmentTierResults.map((result) => result.tier);
  // A locked slot has no tier (nothing is worn) but its dimmed icon still names the gear type, so it can help tell students apart.
  const equipmentTypeKnown = equipmentTiers.map((tier, index) => tier !== null || (equipmentPredictions[index].locked && equipmentPredictions[index].score >= LOCKED_TYPE_MIN_SCORE));
  const equipmentReady = equipmentTypeKnown.every(Boolean);
  let matches = matchStudents(database, { bullet, armor, squad, position, stars: starGrade, terrain, weaponStars });
  let terrainConflict = false;
  if (!matches.length) {
    const categoricalMatches = matchStudents(database, { bullet, armor, squad, position, stars: starGrade });
    const equipmentMatch = equipmentReady ? uniqueEquipmentMatch(categoricalMatches, equipmentTypes) : [];
    if (equipmentMatch.length === 1) {
      matches = equipmentMatch;
      terrainConflict = true;
    }
    console.warn(
      terrainConflict
        ? '[BA Student Status] Terrain classification conflicted; recovered the single candidate matching all three equipment slots.'
        : '[BA Student Status] No student candidates. Compare matching inputs with the reference pipeline.',
      {
        frameIndex: candidate.frameIndex,
        time: candidate.time,
        databaseSize: database.length,
        observed: { bullet, armor, squad, position, tacticRole, weaponType: weaponTypePrediction.type, positionRaw: text.position, stars: starGrade, terrain, weaponStars },
        equipment: { types: equipmentTypes, tiers: equipmentTiers },
        categoricalCandidates: categoricalMatches.map((student) => `${student.Name}(#${student.Id})`),
        recoveredStudent: equipmentMatch[0] ? `${equipmentMatch[0].Name}(#${equipmentMatch[0].Id})` : null,
      },
    );
  }
  const narrowed = narrowByEquipmentRoleWeaponCover(matches, equipmentTypes, equipmentReady, tacticRole, weaponTypePrediction.type, cover);
  matches = narrowed.matches;
  const { tacticRoleConflict, weaponTypeConflict, coverConflict } = narrowed;
  const ranked = matches.length > 1 ? await rankByPortrait(image, borders[0], matches, loadPortrait) : matches.map((student) => ({ student, score: null }));
  const winner = ranked[0] ?? null;
  const equipmentRaw = SUB_FIELDS.equipmentTier.map((_spec, index) => ({
    type: equipmentTiers[index] === null ? null : (equipmentPredictions[index]?.type ?? winner?.student.Equipment[index] ?? null),
    tier: equipmentTiers[index],
    raw: text[`equipment${index}`],
    tierSource: equipmentTierResults[index].source,
  }));
  const skillKeys = ['ex', 'normal', 'passive', 'sub'] as const;
  const skills = Object.fromEntries(skillKeys.map((key, index) => [key, parseSkill(text[`skill${index}`])])) as Record<(typeof skillKeys)[number], SkillState>;
  // `defense` is a quadrant-detection artifact (no such in-game stat); kept in raw only. See GROWTHPLAN_MAPPING.md.
  const potentialRaw = { hp: '', attack: '', defense: '', heal: '' };
  potentialBadges.forEach(({ quadrant }) => {
    potentialRaw[quadrant] = text[`potential:${quadrant}`];
  });
  const giftTier = parseTier(text.gear, 2);
  // 'defense' has no real overlay field (see findPotentialBadges) — it never gets a review box.
  const potentialOverlayField = { hp: 'potentialHp', attack: 'potentialAtk', heal: 'potentialHeal' } as const;
  const reviewOverlay: StudentResult['reviewOverlay'] = [
    { field: 'level', box: fractionBox(anchorBox, NAMEPLATE.level) },
    { field: 'star', box: fractionBox(anchorBox, NAMEPLATE.starGrade) },
    { field: 'uw', box: fractionBox(panel.weapon, SUB_FIELDS.weaponStar) },
    { field: 'uwLevel', box: fractionBox(panel.weapon, SUB_FIELDS.weaponLevel) },
    { field: 'affection', box: fractionBox(anchorBox, NAMEPLATE.bondRank) },
    ...SUB_FIELDS.skills.map((spec, index) => ({ field: (['ex', 'normal', 'passive', 'sub'] as const)[index], box: fractionBox(panel.skill, spec) })),
    ...SUB_FIELDS.equipmentTier.map((spec, index) => ({ field: (['equipment1', 'equipment2', 'equipment3'] as const)[index], box: fractionBox(panel.equipment, spec) })),
    { field: 'gear', box: fractionBox(panel.equipment, SUB_FIELDS.gearTier) },
    ...potentialBadges
      .filter((badge): badge is typeof badge & { quadrant: keyof typeof potentialOverlayField } => badge.quadrant in potentialOverlayField)
      .map((badge) => ({
        field: potentialOverlayField[badge.quadrant],
        box: { x: panel.stat.x + badge.box.x, y: panel.stat.y + badge.box.y, width: badge.box.width, height: badge.box.height },
      })),
  ];
  const result: StudentResult = {
    frameIndex: candidate.frameIndex,
    time: candidate.time,
    previewUrl: URL.createObjectURL(candidate.blob),
    sourceSize: { width: image.width, height: image.height },
    reviewOverlay,
    student: winner ? { id: winner.student.Id, name: winner.student.Name, confidence: winner.score } : null,
    candidates: matches.length,
    Cover: cover,
    current: {
      level: digits(text.level),
      star: starGrade,
      uw: weaponStars,
      uwLevel: weaponLocked ? null : digits(text.weaponLevel),
      ex: resolveSkillLevel('ex', skills.ex),
      normal: resolveSkillLevel('normal', skills.normal),
      passive: resolveSkillLevel('passive', skills.passive),
      sub: resolveSkillLevel('sub', skills.sub),
      affection: digits(text.bondRank),
      affectionExp: 0,
      eleph: 0,
      equipment: [equipmentRaw[0].tier, equipmentRaw[1].tier, equipmentRaw[2].tier],
      gear: giftTier,
      potential: { hp: digits(potentialRaw.hp), atk: digits(potentialRaw.attack), heal: digits(potentialRaw.heal) },
    },
    raw: {
      skills,
      equipment: equipmentRaw,
      potential: potentialRaw,
      gear: { equipped: giftTier ? true : null, raw: text.gear },
    },
    debug: {
      bulletType: bullet,
      armorType: armor,
      position,
      positionRaw: text.position,
      squadType: squad,
      tacticRole,
      tacticRoleScore: tacticRolePrediction?.score,
      tacticRoleConflict,
      weaponType: weaponTypePrediction.type,
      weaponTypeRaw: weaponTypePrediction.raw,
      weaponTypeMode: weaponTypePrediction.mode,
      weaponTypeConflict,
      coverConflict,
      terrain,
      terrainConflict,
      layout: fixedLayout ? 'voted' : 'per-frame',
    },
  };
  const finishedAt = performance.now();
  onTiming?.({
    layoutMs: layoutAt - startedAt,
    prepareMs: preparedAt - layoutAt,
    ocrMs: ocrAt - preparedAt,
    equipmentMs: tierAt - ocrAt,
    matchingMs: finishedAt - tierAt,
    totalMs: finishedAt - startedAt,
  });
  return result;
};

// Screenshot batches have no upstream dedup pass to share a decode with, so this decodes the
// blob itself before delegating to the shared extraction core.
export const extractStudent = async (
  candidate: CandidateFrame,
  database: StudentRecord[],
  fixedLayout: FixedLayout | null,
  onTiming: ((timing: ExtractionTiming) => void) | undefined,
  loadPortrait: Parameters<typeof rankByPortrait>[3],
): Promise<StudentResult> => {
  const image = await loadImageData(candidate.blob);
  return extractStudentFromImage(image, candidate, database, fixedLayout, onTiming, loadPortrait);
};
