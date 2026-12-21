// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isEquipmentLocked, undimLockedEquipment } from './lockedEquipment';

const fill = (width: number, height: number, rgb: [number, number, number]) => {
  const image = new ImageData(width, height);
  for (let i = 0; i < image.data.length; i += 4) image.data.set([...rgb, 255], i);
  return image;
};

const paintBlob = (image: ImageData, x0: number, y0: number, size: number) => {
  for (let y = y0; y < y0 + size; y += 1) for (let x = x0; x < x0 + size; x += 1) image.data.set([245, 245, 245, 255], (y * image.width + x) * 4);
};

describe('locked equipment slot detection', () => {
  it('flags a dimmed slot with a padlock overlay', () => {
    const slot = fill(60, 48, [95, 96, 98]);
    paintBlob(slot, 24, 10, 12);
    expect(isEquipmentLocked(slot)).toBe(true);
  });

  it('ignores bright slots, blank frames and dim frames without an overlay', () => {
    expect(isEquipmentLocked(fill(60, 48, [215, 215, 215]))).toBe(false);
    expect(isEquipmentLocked(fill(60, 48, [0, 0, 0]))).toBe(false);
    expect(isEquipmentLocked(fill(60, 48, [95, 96, 98]))).toBe(false);
  });
});

describe('locked equipment scrim removal', () => {
  it('inverts the scrim and fills the padlock from its surroundings', () => {
    // original tile is 200 everywhere; scrim maps it to 0.18 * 200 + 45.5 ~= 81.5
    const slot = fill(60, 48, [81, 82, 83]);
    paintBlob(slot, 24, 10, 8);
    const restored = undimLockedEquipment(slot);
    const centre = (14 * restored.width + 28) * 4;
    for (let c = 0; c < 3; c += 1) {
      expect(restored.data[centre + c]).toBeGreaterThan(185);
      expect(restored.data[centre + c]).toBeLessThan(215);
    }
    const corner = 4 * 3;
    expect(restored.data[corner]).toBeGreaterThan(185);
  });
});
