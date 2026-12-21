import * as ort from 'onnxruntime-web';

// Fallback reader for the equipment tier badge ("T4"), used only when OCR returned nothing usable.
// The model is a small CNN over a 32x72 BGR crop of the badge, classes T1..T10 (no "no badge" class,
// no T11), so it must only run on slots whose badge is visible (see NO_BADGE_BLUE_FRACTION).
export const TIER_BADGE_WIDTH = 72;
export const TIER_BADGE_HEIGHT = 32;
export const TIER_CNN_CLASSES = 10;
// Below this share of blue pixels in the badge crop there is no tier badge: an unequipped slot. The
// CNN has no "none" output and would answer T1 with high confidence, so the slot must stay null.
export const NO_BADGE_BLUE_FRACTION = 0.05;
// Softmax confidence needed to trust the CNN. Measured on 67 videos: 0.5-0.7 gives the same result,
// 0.9 leaves ~6x more slots undecided with no gain in agreement.
export const TIER_CNN_MIN_CONFIDENCE = 0.7;

export type TierBadgeReading = { tier: number; confidence: number; blue: number };

// Area-weighted resize to BGR (same weighting as OpenCV INTER_AREA, which the model was trained with).
export const resizeBadgeBgr = (image: ImageData, width = TIER_BADGE_WIDTH, height = TIER_BADGE_HEIGHT): Uint8Array => {
  const out = new Uint8Array(width * height * 3);
  const scaleX = image.width / width;
  const scaleY = image.height / height;
  for (let y = 0; y < height; y += 1) {
    const y0 = y * scaleY;
    const y1 = (y + 1) * scaleY;
    for (let x = 0; x < width; x += 1) {
      const x0 = x * scaleX;
      const x1 = (x + 1) * scaleX;
      let b = 0;
      let g = 0;
      let r = 0;
      let weightSum = 0;
      for (let sy = Math.floor(y0); sy < Math.min(image.height, Math.ceil(y1)); sy += 1) {
        const wy = Math.min(sy + 1, y1) - Math.max(sy, y0);
        for (let sx = Math.floor(x0); sx < Math.min(image.width, Math.ceil(x1)); sx += 1) {
          const weight = wy * (Math.min(sx + 1, x1) - Math.max(sx, x0));
          const source = (sy * image.width + sx) * 4;
          r += image.data[source] * weight;
          g += image.data[source + 1] * weight;
          b += image.data[source + 2] * weight;
          weightSum += weight;
        }
      }
      const target = (y * width + x) * 3;
      if (weightSum > 0) {
        out[target] = Math.round(b / weightSum);
        out[target + 1] = Math.round(g / weightSum);
        out[target + 2] = Math.round(r / weightSum);
      }
    }
  }
  return out;
};

// Share of badge-blue pixels, using OpenCV's 8-bit HSV scale (H 0-179) so the 0.05 threshold carries over.
export const badgeBlueFraction = (bgr: Uint8Array): number => {
  let blue = 0;
  const pixels = bgr.length / 3;
  for (let p = 0; p < pixels; p += 1) {
    const b = bgr[p * 3];
    const g = bgr[p * 3 + 1];
    const r = bgr[p * 3 + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    if (!delta || max < 90) continue;
    const saturation = (255 * delta) / max;
    if (saturation < 70) continue;
    let hue: number;
    if (max === r) hue = (60 * (g - b)) / delta;
    else if (max === g) hue = 120 + (60 * (b - r)) / delta;
    else hue = 240 + (60 * (r - g)) / delta;
    if (hue < 0) hue += 360;
    const hue8 = hue / 2;
    if (hue8 >= 85 && hue8 <= 125) blue += 1;
  }
  return pixels ? blue / pixels : 0;
};

export const softmax = (logits: ArrayLike<number>): number[] => {
  let max = -Infinity;
  for (let i = 0; i < logits.length; i += 1) max = Math.max(max, logits[i]);
  const exps = Array.from({ length: logits.length }, (_, i) => Math.exp(logits[i] - max));
  const total = exps.reduce((sum, value) => sum + value, 0);
  return exps.map((value) => value / total);
};

let sessionPromise: Promise<ort.InferenceSession> | null = null;

// Same contract as initOCR: bytes are fetched up front by modelLoader.client.ts.
export const initTierCnn = (providers: string[], modelBytes: Uint8Array): Promise<ort.InferenceSession> => {
  sessionPromise ??= ort.InferenceSession.create(modelBytes, { executionProviders: providers, graphOptimizationLevel: 'all' });
  return sessionPromise;
};

export const readTierBadges = async (images: ImageData[]): Promise<TierBadgeReading[]> => {
  if (!images.length) return [];
  if (!sessionPromise) throw new Error('Tier CNN not initialized — call initTierCnn() first');
  const session = await sessionPromise;
  const plane = TIER_BADGE_WIDTH * TIER_BADGE_HEIGHT;
  const input = new Float32Array(images.length * 3 * plane);
  const blues = images.map((image, batch) => {
    const bgr = resizeBadgeBgr(image);
    for (let p = 0; p < plane; p += 1) for (let channel = 0; channel < 3; channel += 1) input[(batch * 3 + channel) * plane + p] = bgr[p * 3 + channel] / 255;
    return badgeBlueFraction(bgr);
  });
  const outputs = await session.run({ x: new ort.Tensor('float32', input, [images.length, 3, TIER_BADGE_HEIGHT, TIER_BADGE_WIDTH]) });
  const logits = outputs[session.outputNames[0]].data as Float32Array;
  return images.map((_, batch) => {
    const probabilities = softmax(logits.subarray(batch * TIER_CNN_CLASSES, (batch + 1) * TIER_CNN_CLASSES));
    const best = probabilities.indexOf(Math.max(...probabilities));
    return { tier: best + 1, confidence: probabilities[best], blue: blues[batch] };
  });
};
