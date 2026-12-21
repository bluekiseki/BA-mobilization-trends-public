import { describe, expect, it } from 'vitest';
import { normalizeBluprintToEquipment } from './blueprintUtils';

describe('normalizeBluprintToEquipment', () => {
  it('keeps universal blueprints as their own items', () => {
    // Hard stages drop them; mapped, they would count as tier-1 equipment.
    expect(normalizeBluprintToEquipment(501000)).toBe(501000);
    expect(normalizeBluprintToEquipment(509000)).toBe(509000);
  });
});
