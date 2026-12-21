export const QUANTITY_CTC_ALPHABET = '_x0123456789K';
const CTC_BEAM_WIDTH = 4;

type BeamScore = { blank: number; nonblank: number };
export type CtcReading = { text: string | null; confidence: number };

function logAdd(left: number, right: number): number {
  if (!Number.isFinite(left)) return right;
  if (!Number.isFinite(right)) return left;
  const maximum = Math.max(left, right);
  return maximum + Math.log(Math.exp(left - maximum) + Math.exp(right - maximum));
}

function canExtend(prefix: string, symbol: string): boolean {
  if (prefix.length === 0) return symbol === 'x';
  if (!prefix.startsWith('x')) return false;
  const suffix = prefix.slice(1);
  if (symbol === 'K') return suffix.length > 0 && suffix !== '0' && !suffix.endsWith('K');
  if (!/^\d+$/.test(symbol)) return false;
  return suffix.length < 4 && !suffix.endsWith('K') && suffix !== '0';
}

function greedyCollapse(probabilities: Float32Array, steps: number): string {
  let previous = 0;
  let collapsed = '';
  for (let time = 0; time < steps; time++) {
    const offset = time * QUANTITY_CTC_ALPHABET.length;
    let bestSymbol = 0;
    let bestProbability = probabilities[offset];
    for (let symbol = 1; symbol < QUANTITY_CTC_ALPHABET.length; symbol++) {
      const probability = probabilities[offset + symbol];
      if (probability > bestProbability) {
        bestProbability = probability;
        bestSymbol = symbol;
      }
    }
    if (bestSymbol === 0) previous = 0;
    else {
      if (bestSymbol !== previous) collapsed += QUANTITY_CTC_ALPHABET[bestSymbol];
      previous = bestSymbol;
    }
  }
  return collapsed;
}

/** Same guarded width-4 CTC beam used by the production quantity reader, with explicit time steps. */
export function decodeQuantityCtc(probabilities: Float32Array, steps: number, rejectGreedyEmpty = true): CtcReading {
  if (!Number.isInteger(steps) || steps <= 0 || probabilities.length !== steps * QUANTITY_CTC_ALPHABET.length) {
    return { text: null, confidence: 0 };
  }
  let beams = new Map<string, BeamScore>([['', { blank: 0, nonblank: Number.NEGATIVE_INFINITY }]]);
  if (rejectGreedyEmpty) {
    const greedy = greedyCollapse(probabilities, steps);
    if (greedy.length === 0 || greedy === 'x') return { text: null, confidence: 0 };
  }
  for (let time = 0; time < steps; time++) {
    const offset = time * QUANTITY_CTC_ALPHABET.length;
    const next = new Map<string, BeamScore>();
    const update = (prefix: string, blank: number, nonblank: number): void => {
      const score = next.get(prefix) ?? { blank: Number.NEGATIVE_INFINITY, nonblank: Number.NEGATIVE_INFINITY };
      score.blank = logAdd(score.blank, blank);
      score.nonblank = logAdd(score.nonblank, nonblank);
      next.set(prefix, score);
    };
    for (const [prefix, score] of beams) {
      const total = logAdd(score.blank, score.nonblank);
      update(prefix, total + Math.log(Math.max(probabilities[offset], 1e-12)), Number.NEGATIVE_INFINITY);
      const last = prefix.length ? prefix[prefix.length - 1] : '';
      for (let symbolIndex = 1; symbolIndex < QUANTITY_CTC_ALPHABET.length; symbolIndex++) {
        const symbol = QUANTITY_CTC_ALPHABET[symbolIndex];
        const logProbability = Math.log(Math.max(probabilities[offset + symbolIndex], 1e-12));
        if (symbol === last) {
          update(prefix, Number.NEGATIVE_INFINITY, score.nonblank + logProbability);
          if (canExtend(prefix, symbol)) update(prefix + symbol, Number.NEGATIVE_INFINITY, score.blank + logProbability);
        } else if (canExtend(prefix, symbol)) {
          update(prefix + symbol, Number.NEGATIVE_INFINITY, total + logProbability);
        }
      }
    }
    beams = new Map([...next.entries()].sort((a, b) => logAdd(b[1].blank, b[1].nonblank) - logAdd(a[1].blank, a[1].nonblank)).slice(0, CTC_BEAM_WIDTH));
  }
  let bestText: string | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const [text, score] of beams) {
    if (!/^x(?:0|[1-9]\d{0,3})K?$/.test(text)) continue;
    const combined = logAdd(score.blank, score.nonblank);
    if (combined > bestScore) {
      bestScore = combined;
      bestText = text;
    }
  }
  if (bestText === null) return { text: null, confidence: 0 };
  return { text: bestText, confidence: Math.exp(bestScore / steps) };
}
