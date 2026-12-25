import type { RgbaImage } from './gridDetector.ts';
import { DEEPWIDE_INPUT_HEIGHT, DEEPWIDE_INPUT_WIDTH, DEEPWIDE_OUTPUT_STEPS, type DeepwideNetwork } from './quantityDeepwideReader.ts';
import { QUANTITY_CTC_ALPHABET } from './quantityCtcDecoder.ts';

/** Pixel rectangle, right and bottom edges excluded. */
export interface PixelBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TopBarAmount {
  value: number;
  /** Two differently scaled reads gave the same number, and every digit group has a plausible width. */
  reliable: boolean;
  /** Icon and number on the source frame, for the review crop. */
  box: PixelBox;
}

export interface TopBarReading {
  credit: TopBarAmount | null;
  pyroxene: TopBarAmount | null;
}

interface Blob {
  count: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The bar sits at the top; this share of the width also covers a window title bar above it. */
const SEARCH_HEIGHT = 0.13;
/** Sizes below are measured on a frame this wide and scale with the frame width. */
const REFERENCE_WIDTH = 900;
const INK_LUMA = 150;

function luma(data: ArrayLike<number>, offset: number): number {
  return data[offset] * 0.299 + data[offset + 1] * 0.587 + data[offset + 2] * 0.114;
}

function findBlobs(mask: Uint8Array, width: number, height: number, minCount: number): Blob[] {
  const blobs: Blob[] = [];
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start]) continue;
    const blob: Blob = { count: 0, x0: width, y0: height, x1: 0, y1: 0 };
    mask[start] = 0;
    stack.push(start);
    for (let point = stack.pop(); point !== undefined; point = stack.pop()) {
      const x = point % width;
      const y = (point - x) / width;
      blob.count++;
      blob.x0 = Math.min(blob.x0, x);
      blob.x1 = Math.max(blob.x1, x);
      blob.y0 = Math.min(blob.y0, y);
      blob.y1 = Math.max(blob.y1, y);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const next = ny * width + nx;
          if (!mask[next]) continue;
          mask[next] = 0;
          stack.push(next);
        }
      }
    }
    if (blob.count >= minCount) blobs.push(blob);
  }
  return blobs;
}

/** Finds the yellow credit card and the blue pyroxene gem on one line; null when the frame does not show the bar. */
export function locateTopBar(image: RgbaImage): { card: Blob; gem: Blob } | null {
  const { data, width } = image;
  const height = Math.min(image.height, Math.round(width * SEARCH_HEIGHT));
  const unit = width / REFERENCE_WIDTH;
  const yellow = new Uint8Array(width * height);
  const cyan = new Uint8Array(width * height);
  // Both icons are right of the screen title, so the left third is skipped.
  for (let y = 0; y < height; y++) {
    for (let x = Math.floor(width / 3); x < width; x++) {
      const point = y * width + x;
      const r = data[point * 4];
      const g = data[point * 4 + 1];
      const b = data[point * 4 + 2];
      if (r > 200 && g > 165 && b < 120) yellow[point] = 1;
      else if (b > 200 && b - r > 70 && g > 120) cyan[point] = 1;
    }
  }
  const sized = (blob: Blob, minW: number, maxW: number, minH: number, maxH: number): boolean => {
    const w = (blob.x1 - blob.x0 + 1) / unit;
    const h = (blob.y1 - blob.y0 + 1) / unit;
    return w > minW && w < maxW && h > minH && h < maxH;
  };
  const minCount = 20 * unit * unit;
  const cards = findBlobs(yellow, width, height, minCount).filter((blob) => sized(blob, 9, 32, 7, 26) && blob.x0 > width * 0.4 && blob.x0 < width * 0.7);
  if (cards.length === 0) return null;
  const gems = findBlobs(cyan, width, height, minCount).filter((blob) => sized(blob, 6, 26, 9, 28));
  for (const card of cards) {
    const cardCenter = (card.y0 + card.y1) / 2;
    const gem = gems
      .filter((blob) => Math.abs((blob.y0 + blob.y1) / 2 - cardCenter) < 6 * unit && blob.x0 - card.x1 > 60 * unit && blob.x0 - card.x1 < 220 * unit)
      .sort((left, right) => right.count - left.count)[0];
    if (gem) return { card, gem };
  }
  return null;
}

/** Tight box of the dark digits between x0 and x1 on the bar line; the light separators and blue icons are not ink. */
function findInk(image: RgbaImage, x0: number, x1: number, centerY: number, halfHeight: number): PixelBox | null {
  const left = Math.max(0, Math.round(x0));
  const right = Math.min(image.width - 1, Math.round(x1));
  const top = Math.max(0, Math.round(centerY - halfHeight));
  const bottom = Math.min(image.height - 1, Math.round(centerY + halfHeight));
  let minX = image.width;
  let maxX = -1;
  let minY = image.height;
  let maxY = -1;
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const offset = (y * image.width + x) * 4;
      // Digits are a neutral dark blue-grey; saturated blue belongs to the gem.
      if (luma(image.data, offset) >= INK_LUMA || image.data[offset + 2] - image.data[offset] > 70) continue;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  return maxX < 0 || maxY - minY < 3 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

interface DigitLayout {
  /** Inclusive x ranges of the comma-separated groups on the frame. */
  groups: Array<[number, number]>;
  digitHeight: number;
}

/** Only commas have ink below the digits, so the bottom rows of the text give their positions. */
function splitGroups(image: RgbaImage, ink: PixelBox): DigitLayout | null {
  let best: (DigitLayout & { cost: number }) | null = null;
  for (const depth of [0.84, 0.88, 0.92]) {
    for (const threshold of [120, 150, 170, 190]) {
      const commas: Array<[number, number]> = [];
      for (let x = 0; x < ink.w; x++) {
        let marked = false;
        for (let y = ink.y + Math.round(ink.h * depth); y < ink.y + ink.h; y++) {
          if (image.data[(y * image.width + ink.x + x) * 4 + 1] < threshold) marked = true;
        }
        if (!marked) continue;
        const last = commas.at(-1);
        if (last && x - last[1] < Math.max(2, ink.h * 0.1)) last[1] = x;
        else commas.push([x, x]);
      }
      const groups: Array<[number, number]> = [];
      let from = 0;
      for (const [start, end] of commas) {
        groups.push([from, start - 1]);
        from = end + 1 + Math.round(ink.h * 0.08);
      }
      groups.push([from, ink.w - 1]);
      const widths = groups.map(([start, end]) => (end - start + 1) / ink.h);
      // Every group after the first holds exactly three digits.
      if (widths[0] < 0.2 || widths[0] > 2 || widths.slice(1).some((width) => width < 1.25 || width > 2)) continue;
      const cost = Math.abs(threshold - 150) + Math.abs(depth - 0.88) * 100;
      if (!best || cost < best.cost) best = { groups: groups.map(([start, end]) => [ink.x + start, ink.x + end]), digitHeight: ink.h * 0.84, cost };
    }
  }
  if (best) return best;
  // Without a comma the whole box is digits, down to the baseline.
  return ink.w / ink.h < 2.4 ? { groups: [[ink.x, ink.x + ink.w - 1]], digitHeight: ink.h } : null;
}

/** How a digit group is placed in the network input. */
interface Placement {
  digitHeight: number;
  stretch: number;
}

// The quantity model was trained on slanted item quantities, so the upright bar digits are slanted the same way.
const SLANT = 0.24;
const TEXT_RIGHT = 84;
const PLACEMENTS: readonly Placement[] = [
  { digitHeight: 16, stretch: 1.18 },
  { digitHeight: 18, stretch: 1 },
  { digitHeight: 17, stretch: 1.09 },
  { digitHeight: 15, stretch: 1.1 },
];

function sampleGreen(image: RgbaImage, x: number, y: number): number {
  const left = Math.floor(x);
  const top = Math.floor(y);
  const fx = x - left;
  const fy = y - top;
  const read = (px: number, py: number): number => (px < 0 || py < 0 || px >= image.width || py >= image.height ? 250 : image.data[(py * image.width + px) * 4 + 1]);
  return (read(left, top) * (1 - fx) + read(left + 1, top) * fx) * (1 - fy) + (read(left, top + 1) * (1 - fx) + read(left + 1, top + 1) * fx) * fy;
}

function readGroup(network: DeepwideNetwork, image: RgbaImage, [start, end]: [number, number], ink: PixelBox, digitHeight: number, placement: Placement): string {
  const input = network.input();
  const scaleY = digitHeight / placement.digitHeight;
  const scaleX = scaleY / placement.stretch;
  const centerY = ink.y + digitHeight / 2;
  for (let y = 0; y < DEEPWIDE_INPUT_HEIGHT; y++) {
    const rowOffset = y + 0.5 - DEEPWIDE_INPUT_HEIGHT / 2;
    const sourceY = centerY + rowOffset * scaleY - 0.5;
    for (let x = 0; x < DEEPWIDE_INPUT_WIDTH; x++) {
      const sourceX = end + 1 + (x + 0.5 + rowOffset * SLANT - TEXT_RIGHT) * scaleX - 0.5;
      let green = 250;
      // Outside the group is blank paper, so neighbouring commas and digits stay out of the sample.
      if (sourceX >= start - 1 && sourceX <= end + 1) {
        green = 0;
        for (const dy of [-0.25, 0.25]) for (const dx of [-0.25, 0.25]) green += sampleGreen(image, sourceX + dx * scaleX, sourceY + dy * scaleY) / 4;
      }
      input[y * DEEPWIDE_INPUT_WIDTH + x] = (green / 255 - 0.5) * 2;
    }
  }
  const probabilities = network.run();
  const symbols = QUANTITY_CTC_ALPHABET.length;
  let previous = 0;
  let text = '';
  for (let step = 0; step < DEEPWIDE_OUTPUT_STEPS; step++) {
    let best = 0;
    for (let symbol = 1; symbol < symbols; symbol++) if (probabilities[step * symbols + symbol] > probabilities[step * symbols + best]) best = symbol;
    if (best !== 0 && best !== previous) text += QUANTITY_CTC_ALPHABET[best];
    previous = best;
  }
  // The model may still add the quantity prefix it was trained with.
  return text.replace(/^x/, '');
}

/**
 * One, two and three digits measure about 0.7, 1.4 and 2.0 text heights, so a dropped or doubled digit does not fit its group.
 * The ranges of neighbouring digit counts do not overlap.
 */
function widthFits(digits: number, [start, end]: [number, number], digitHeight: number): boolean {
  const width = (end - start + 1) / digitHeight;
  return width > digits * 0.7 - 0.35 && width < digits * 0.7 + 0.25;
}

/** "1,234,567" without its commas: no leading zero, and three digits in every group after the first. */
function isAmount(groups: string[]): boolean {
  const [first, ...rest] = groups;
  return (/^[1-9]\d{0,2}$/.test(first) || (first === '0' && rest.length === 0)) && rest.every((group) => /^\d{3}$/.test(group));
}

/** Lets the page paint and handle input between reads. A message, unlike a timer, is not throttled in a hidden tab. */
function yieldToPage(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

async function readAmount(network: DeepwideNetwork, image: RgbaImage, ink: PixelBox, icon: Blob): Promise<TopBarAmount | null> {
  const layout = splitGroups(image, ink);
  if (!layout) return null;
  // One read costs tens of milliseconds, so further placements run only until two of them agree on a fitting number.
  const votes = new Map<string, { groups: string[]; count: number; fits: boolean }>();
  let agreed: string[] | null = null;
  for (const placement of PLACEMENTS) {
    await yieldToPage();
    const groups = layout.groups.map((group) => readGroup(network, image, group, ink, layout.digitHeight, placement));
    if (!isAmount(groups)) continue;
    const key = groups.join();
    const vote = votes.get(key) ?? { groups, count: 0, fits: groups.every((group, index) => widthFits(group.length, layout.groups[index], layout.digitHeight)) };
    vote.count++;
    votes.set(key, vote);
    if (vote.count < 2 || !vote.fits) continue;
    agreed = groups;
    break;
  }
  const chosen = agreed ?? [...votes.values()].sort((left, right) => Number(right.fits) - Number(left.fits) || right.count - left.count)[0]?.groups;
  if (!chosen) return null;
  const pad = Math.round(ink.h * 0.3);
  const x = Math.max(0, icon.x0 - pad);
  const y = Math.max(0, Math.min(icon.y0, ink.y) - pad);
  return {
    value: Number(chosen.join('')),
    reliable: agreed !== null,
    box: {
      x,
      y,
      w: Math.min(image.width, ink.x + ink.w + pad) - x,
      h: Math.min(image.height, Math.max(icon.y1 + 1, ink.y + ink.h) + pad) - y,
    },
  };
}

/**
 * Reads the `wanted` amounts from the bar above the inventory; null when the frame does not show the bar.
 * The network must not be used by anything else until the promise settles.
 */
export async function readTopBar(network: DeepwideNetwork, image: RgbaImage, wanted: readonly (keyof TopBarReading)[] = ['credit', 'pyroxene']): Promise<TopBarReading | null> {
  const bar = locateTopBar(image);
  if (!bar) return null;
  const unit = image.width / REFERENCE_WIDTH;
  const centerY = (bar.gem.y0 + bar.gem.y1) / 2;
  const halfHeight = Math.max(5, (bar.gem.y1 - bar.gem.y0) / 2);
  const creditInk = wanted.includes('credit') && findInk(image, bar.card.x1 + 5 * unit, bar.gem.x0 - 10 * unit, centerY, halfHeight);
  const pyroxeneInk = wanted.includes('pyroxene') && findInk(image, bar.gem.x1 + 4 * unit, bar.gem.x1 + 75 * unit, centerY, halfHeight);
  const credit = creditInk ? await readAmount(network, image, creditInk, bar.card) : null;
  const pyroxene = pyroxeneInk ? await readAmount(network, image, pyroxeneInk, bar.gem) : null;
  return credit || pyroxene ? { credit, pyroxene } : null;
}

/** Seconds between stored bar images: often enough to skip a covered bar, rarely enough to cost nothing next to tracking. */
const SAMPLE_INTERVAL_SECONDS = 1;
const MAX_SAMPLES = 3;

/**
 * Keeps the bar of a few recent frames while a scan runs and reads the numbers once at the end:
 * reading costs a few hundred milliseconds, finding the bar only a few.
 */
export class TopBarSampler {
  private readonly samples: RgbaImage[] = [];
  private nextAt = Number.NEGATIVE_INFINITY;

  push(image: RgbaImage, seconds: number): void {
    if (seconds < this.nextAt) return;
    this.nextAt = seconds + SAMPLE_INTERVAL_SECONDS;
    if (!locateTopBar(image)) return;
    // Full-width rows keep every measure in the reader, which scales with the frame width, unchanged.
    const height = Math.min(image.height, Math.round(image.width * SEARCH_HEIGHT));
    this.samples.push({ data: image.data.slice(0, image.width * height * 4), width: image.width, height });
    if (this.samples.length > MAX_SAMPLES) this.samples.shift();
  }

  get isEmpty(): boolean {
    return this.samples.length === 0;
  }

  /** The newest reliable reading of each amount, or the newest doubtful one; `image` is the frame part its `box` refers to. */
  async read(network: DeepwideNetwork): Promise<Record<keyof TopBarReading, (TopBarAmount & { image: RgbaImage }) | null>> {
    const result: Awaited<ReturnType<TopBarSampler['read']>> = { credit: null, pyroxene: null };
    for (const image of [...this.samples].reverse()) {
      const wanted = (['credit', 'pyroxene'] as const).filter((key) => !result[key]?.reliable);
      if (wanted.length === 0) break;
      const reading = await readTopBar(network, image, wanted);
      for (const key of wanted) {
        const amount = reading?.[key];
        if (amount && (!result[key] || (amount.reliable && !result[key].reliable))) result[key] = { ...amount, image };
      }
    }
    return result;
  }
}
