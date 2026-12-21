import { disassemble, getChoseong } from 'es-hangul';

const latinKeys = 'qwertyuiopasdfghjklzxcvbnm';
const jamoKeys = 'ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔㅁㄴㅇㄹㅎㅗㅓㅏㅣㅋㅌㅊㅍㅠㅜㅡ';
const shiftedJamo: Record<string, string> = { Q: 'ㅃ', W: 'ㅉ', E: 'ㄸ', R: 'ㄲ', T: 'ㅆ', O: 'ㅒ', P: 'ㅖ' };

/** Hangul the keys would have typed on the Korean layout, or null when the query is not a plain Latin word. */
export function fromLatinLayout(query: string): string | null {
  const q = query.trim();
  return /^[A-Za-z]{3,}$/.test(q) ? Array.from(q, (key) => shiftedJamo[key] ?? jamoKeys[latinKeys.indexOf(key.toLowerCase())]).join('') : null;
}

/**
 * Direct matching, plus a wrong-layout retry for Hangul targets: a Latin query can only match a Latin target directly, so a
 * Hangul target is tried with the keys re-read as Korean (e.g. '아루' for 'dkfn'). The two never match the same target.
 */
export default function match(target: string, query: string): boolean {
  if (!target || !query) return false;

  const t = target.trim();
  const q = query.trim();

  // 1. [Basic] Match full characters (Fastest)
  // e.g., '라면' -> '라면'
  if (t.toLowerCase().includes(q.toLowerCase())) {
    return true;
  }

  // 2. Choseong (initial consonant) search, e.g. '라면' -> 'ㄹㅁ'.
  const isChoseongQuery = /[ㄱ-ㅎ]/.test(q) && !/[가-힣]/.test(q);
  if (isChoseongQuery) {
    const tChoseong = getChoseong(t); // '라면' -> 'ㄹㅁ'
    // Whether to remove whitespace before comparison depends on the design (simple inclusion is used here)
    if (tChoseong.includes(q)) {
      return true;
    }
  }

  // 3. [Decomposition] Match incremental typing (Key feature!)
  // e.g., '라면' -> '람' (ㄹ+ㅏ+ㅁ), '라면' -> '라ㅁ' (ㄹ+ㅏ+ㅁ)
  try {
    const tJamo = disassemble(t); // '라면' -> 'ㄹㅏㅁㅕㄴ' (Returns decomposed string)
    const qJamo = disassemble(q); // '람' -> 'ㄹㅏㅁ', '라ㅁ' -> 'ㄹㅏㅁ'

    if (tJamo.includes(qJamo)) return true;
  } catch (e) {
    console.error(e);
    // Ignore cases where disassembly fails (e.g., due to special characters)
    return false;
  }

  // 4. [Wrong layout] The re-read query is Hangul jamo, so this recursion cannot repeat.
  const alternate = /[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(t) ? fromLatinLayout(q) : null;
  return alternate !== null && match(t, alternate);
}
