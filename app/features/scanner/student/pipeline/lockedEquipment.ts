// A gear slot the student's level cannot reach yet shows the item dimmed under a grey scrim, with a
// padlock and "Lv.N" drawn on top. Measured against the reference icons (22 slots, ~500 samples)
// the scrim is a fixed per-channel affine map, observed = GAIN * original + OFFSET, so it can be
// inverted. Padlock and text are masked out first because they are not part of the item.
const SCRIM_GAIN = [0.178, 0.184, 0.189] as const; // R, G, B
const SCRIM_OFFSET = [44.8, 45.9, 46.2] as const;

// Dimmed slots measured luma 69-119, normal and faded-but-unlocked slots 141+, blank frames < 50.
const LOCKED_LUMA_MIN = 50;
const LOCKED_LUMA_MAX = 135;
// Padlock + level text are the only near-white pixels on a dimmed slot (9-20% of it).
const OVERLAY_LUMA = 190;
const OVERLAY_MIN_FRACTION = 0.03;
const MASK_RADIUS = 2;
const FILL_PASSES = 40;

const luma = (data: Uint8ClampedArray, offset: number) => 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2];

export const isEquipmentLocked = (icon: ImageData): boolean => {
  const pixels = icon.width * icon.height;
  if (!pixels) return false;
  let sum = 0;
  let overlay = 0;
  for (let i = 0; i < pixels; i += 1) {
    const value = luma(icon.data, i * 4);
    sum += value;
    if (value > OVERLAY_LUMA) overlay += 1;
  }
  const mean = sum / pixels;
  return mean >= LOCKED_LUMA_MIN && mean < LOCKED_LUMA_MAX && overlay / pixels >= OVERLAY_MIN_FRACTION;
};

const overlayMask = (icon: ImageData): Uint8Array => {
  const { width, height } = icon;
  const bright = new Uint8Array(width * height);
  for (let p = 0; p < bright.length; p += 1) bright[p] = luma(icon.data, p * 4) > OVERLAY_LUMA ? 1 : 0;
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      if (!bright[y * width + x]) continue;
      for (let dy = -MASK_RADIUS; dy <= MASK_RADIUS; dy += 1)
        for (let dx = -MASK_RADIUS; dx <= MASK_RADIUS; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < width && ny < height) mask[ny * width + nx] = 1;
        }
    }
  return mask;
};

// Browsers have no inpaint; averaging the known 5x5 neighbours inward, pass by pass, scored the same
// as OpenCV's Telea fill on the 730 dimmed slots we measured (85% vs 86% confident).
const fillMasked = (icon: ImageData, mask: Uint8Array): Float32Array => {
  const { width, height } = icon;
  const values = new Float32Array(width * height * 3);
  const known = new Uint8Array(width * height);
  for (let p = 0; p < known.length; p += 1) {
    known[p] = mask[p] ? 0 : 1;
    if (known[p]) for (let c = 0; c < 3; c += 1) values[p * 3 + c] = icon.data[p * 4 + c];
  }
  for (let pass = 0; pass < FILL_PASSES; pass += 1) {
    const filled: number[] = [];
    const next = new Float32Array(3);
    for (let y = 0; y < height; y += 1)
      for (let x = 0; x < width; x += 1) {
        const p = y * width + x;
        if (known[p]) continue;
        let count = 0;
        next.fill(0);
        for (let dy = -2; dy <= 2; dy += 1)
          for (let dx = -2; dx <= 2; dx += 1) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height || !known[ny * width + nx]) continue;
            count += 1;
            for (let c = 0; c < 3; c += 1) next[c] += values[(ny * width + nx) * 3 + c];
          }
        if (!count) continue;
        for (let c = 0; c < 3; c += 1) values[p * 3 + c] = next[c] / count;
        filled.push(p);
      }
    if (!filled.length) break;
    for (const p of filled) known[p] = 1;
  }
  return values;
};

export const undimLockedEquipment = (icon: ImageData): ImageData => {
  const out = new ImageData(icon.width, icon.height);
  const values = fillMasked(icon, overlayMask(icon));
  for (let p = 0; p < icon.width * icon.height; p += 1) {
    for (let c = 0; c < 3; c += 1) out.data[p * 4 + c] = Math.min(255, Math.max(0, (values[p * 3 + c] - SCRIM_OFFSET[c]) / SCRIM_GAIN[c]));
    out.data[p * 4 + 3] = 255;
  }
  return out;
};
