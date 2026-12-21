// Stand-ins for hidden summaries and images. They depend only on a seed (the story id), never on the hidden content, so their size gives nothing away.

// FNV-1a: a small, stable string hash.
function hash(seed: string): number {
  let value = 0x811c9dc5;
  for (let at = 0; at < seed.length; at += 1) {
    value ^= seed.charCodeAt(at);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

// mulberry32: a sequence of numbers in [0, 1) from the hash of the seed.
export function seededRandom(seed: string): () => number {
  let state = hash(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A fake sentence of masked words ("*** ***** **"), between `minWords` and `maxWords` words long.
export function redactedText(seed: string, minWords = 18, maxWords = 30): string {
  const random = seededRandom(seed);
  const count = minWords + Math.floor(random() * (maxWords - minWords + 1));
  return Array.from({ length: count }, () => '*'.repeat(2 + Math.floor(random() * 5))).join(' ');
}

// Cells of a mirrored 8 x 4 pattern (left half picked, right half mirrored), each with a shade from 0 (empty) to 3.
export const PATTERN_COLUMNS = 8;
export const PATTERN_ROWS = 4;
export function hashPattern(seed: string): number[][] {
  const random = seededRandom(seed);
  const half = PATTERN_COLUMNS / 2;
  return Array.from({ length: PATTERN_ROWS }, () => {
    const left = Array.from({ length: half }, () => Math.floor(random() * 4));
    return [...left, ...[...left].reverse()];
  });
}
