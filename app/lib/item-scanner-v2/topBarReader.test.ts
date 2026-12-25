import { describe, expect, it } from 'vitest';
import type { RgbaImage } from './gridDetector';
import type { DeepwideNetwork } from './quantityDeepwideReader';
import { QUANTITY_CTC_ALPHABET } from './quantityCtcDecoder';
import { locateTopBar, readTopBar, TopBarSampler } from './topBarReader';

type Rgb = readonly [number, number, number];
const YELLOW: Rgb = [250, 215, 60];
const CYAN: Rgb = [90, 200, 250];
const INK: Rgb = [60, 75, 100];

function fill(image: RgbaImage, x: number, y: number, w: number, h: number, [r, g, b]: Rgb): void {
  for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) image.data.set([r, g, b, 255], (row * image.width + col) * 4);
}

/** An 1800 px wide frame with both icons and block digits: credits 12,345 and pyroxenes 678. */
function frameWithBar(): RgbaImage {
  const image: RgbaImage = { data: new Uint8ClampedArray(1800 * 400 * 4).fill(250), width: 1800, height: 400 };
  fill(image, 950, 20, 40, 30, YELLOW);
  fill(image, 1270, 16, 30, 38, CYAN);
  const digit = (x: number) => fill(image, x, 24, 14, 21, INK);
  // Two digits, a comma that reaches below the baseline, three digits.
  [1010, 1026].forEach(digit);
  fill(image, 1043, 41, 3, 8, INK);
  [1050, 1066, 1082].forEach(digit);
  [1320, 1336, 1352].forEach(digit);
  return image;
}

/** A network that answers with the given texts in turn. */
function scriptedNetwork(answers: string[]): DeepwideNetwork & { calls: () => number } {
  const input = new Float32Array(96 * 32);
  let calls = 0;
  return {
    input: () => input,
    run: () => {
      const probabilities = new Float32Array(48 * QUANTITY_CTC_ALPHABET.length);
      const text = answers[calls++ % answers.length];
      for (let step = 0; step < 48; step++) {
        const symbol = step % 2 === 1 ? QUANTITY_CTC_ALPHABET.indexOf(text[(step - 1) / 2] ?? '_') : 0;
        probabilities[step * QUANTITY_CTC_ALPHABET.length + symbol] = 1;
      }
      return probabilities;
    },
    calls: () => calls,
  };
}

describe('top bar', () => {
  it('finds the icons and ignores frames without them', () => {
    expect(locateTopBar(frameWithBar())).toMatchObject({ card: { x0: 950 }, gem: { x0: 1270 } });
    expect(locateTopBar({ data: new Uint8ClampedArray(1800 * 400 * 4).fill(230), width: 1800, height: 400 })).toBeNull();
  });

  it('joins comma groups and accepts a number two reads agree on', async () => {
    const network = scriptedNetwork(['12', '345', '12', '345', '678', 'x678']);
    expect(await readTopBar(network, frameWithBar())).toMatchObject({ credit: { value: 12345, reliable: true }, pyroxene: { value: 678, reliable: true } });
    expect(network.calls()).toBe(6);
  });

  it('marks a number doubtful when a digit is missing for its width', async () => {
    const reading = await readTopBar(scriptedNetwork(['2', '345']), frameWithBar());
    expect(reading?.credit).toMatchObject({ value: 2345, reliable: false });
  });

  it('drops a number with a broken comma group', async () => {
    expect((await readTopBar(scriptedNetwork(['12', '34']), frameWithBar()))?.credit ?? null).toBeNull();
  });

  it('samples a scan sparsely and reads the bar rows only', async () => {
    const sampler = new TopBarSampler();
    expect(sampler.isEmpty).toBe(true);
    for (let frame = 0; frame < 50; frame++) sampler.push(frameWithBar(), frame / 10);
    const network = scriptedNetwork(['12', '345', '12', '345', '678', '678']);
    const reading = await sampler.read(network);
    expect(reading.credit).toMatchObject({ value: 12345, reliable: true, image: { width: 1800, height: 234 } });
    // The newest frame was enough, so the older ones were not read.
    expect(network.calls()).toBe(6);
  });

  it('reads only the still doubtful amount from an older frame', async () => {
    const sampler = new TopBarSampler();
    for (let second = 0; second < 2; second++) sampler.push(frameWithBar(), second);
    // Newest frame: credits agree, pyroxenes give four different numbers. Older frame: pyroxenes agree.
    const network = scriptedNetwork(['12', '345', '12', '345', '671', '672', '673', '674', '678', '678']);
    const reading = await sampler.read(network);
    expect(reading).toMatchObject({ credit: { value: 12345, reliable: true }, pyroxene: { value: 678, reliable: true } });
    expect(network.calls()).toBe(10);
  });
});
