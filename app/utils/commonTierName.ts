/** Longest run of tokens found in every list; the first one wins a tie. */
function commonRun(lists: string[][]): string[] {
  const [first, ...rest] = lists;
  for (let length = first.length; length > 0; length--) {
    for (let start = 0; start + length <= first.length; start++) {
      const run = first.slice(start, start + length);
      const isIn = (list: string[]) => list.some((_, at) => run.every((token, i) => list[at + i] === token));
      if (rest.every(isIn)) return run;
    }
  }
  return [];
}

/**
 * What the names of one item series share.
 * Names with spaces are compared by word over the top two tiers. Names without (Japanese, Chinese) are compared by character
 * over the top three, as two alone can share a piece of their adjective ("低純度" and "高純度").
 *
 * @param names Lowest tier first
 * @returns The top tier's whole name when they share less than two characters
 */
export function commonTierName(names: string[]): string {
  const top = names[names.length - 1] ?? '';
  if (names.length < 2) return top;
  const byWord = names.slice(-2).every((name) => name.includes(' '));
  const shared = byWord
    ? commonRun(names.slice(-2).map((name) => name.split(' '))).join(' ')
    : commonRun(names.slice(-3).map((name) => Array.from(name)))
        .join('')
        .replace(/^[の的]|[の的]$/g, '')
        .trim();
  return shared.length >= 2 ? shared : top;
}
