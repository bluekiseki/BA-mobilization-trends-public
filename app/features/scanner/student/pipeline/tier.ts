// Tier is read with OCR (a "T" + digits grammar), not with a fixed-class classifier. Neither a
// CNN/CRNN with a closed tier set nor the equipment icon's own tier (equipment id % 1000 + 1)
// can be the primary source: a new tier (e.g. T11) would be unreadable until the model or the
// icon embeddings are rebuilt. Keep `max` a caller-supplied limit, not a list of known tiers.
// The badge CNN (tierBadge.ts) is only a fallback for slots OCR could not read; see resolveTier.
export const parseTier = (raw: string, max: number): number | null => {
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned.startsWith('T')) return null;
  const digits = cleaned
    .slice(1)
    .replace(/D/g, '1')
    .split('')
    .filter((character) => /\d/.test(character))
    .join('');
  if (!digits) return null;
  const tier = Number(digits);
  return tier >= 1 && tier <= max ? tier : null;
};

export type TierFallback = { tier: number; confidence: number; blue: number };

// OCR first. Only when OCR produced no tier at all is the badge CNN consulted, and only if
//  - the badge is visible (blue share >= noBadgeBlue; an empty slot has no tier, not T1),
//  - OCR did not read a tier beyond the CNN's range (T11 would be mistaken for T1..T10),
//  - the CNN is confident enough.
export const resolveTier = (
  raw: string,
  max: number,
  fallback: TierFallback | null,
  options: { noBadgeBlue: number; minConfidence: number },
): { tier: number | null; source: 'ocr' | 'cnn' | null } => {
  const ocr = parseTier(raw, max);
  if (ocr !== null) return { tier: ocr, source: 'ocr' };
  if (!fallback || fallback.blue < options.noBadgeBlue) return { tier: null, source: null };
  const beyondRange = parseTier(raw, Number.MAX_SAFE_INTEGER);
  if (beyondRange !== null && beyondRange > max) return { tier: null, source: null };
  return fallback.confidence >= options.minConfidence ? { tier: fallback.tier, source: 'cnn' } : { tier: null, source: null };
};
