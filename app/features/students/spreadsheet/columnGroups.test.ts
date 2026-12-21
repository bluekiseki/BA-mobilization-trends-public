import { describe, expect, it } from 'vitest';
import { cleanColumnGroups, shownColumnSpan, toggleColumnGroup } from './columnGroups';

describe('column groups', () => {
  it('keeps the known groups of a saved value in table order', () => {
    expect(cleanColumnGroups(['etc', 'nope', 'skillsCurrent'])).toEqual(['skillsCurrent', 'etc']);
    expect(cleanColumnGroups(null)).toEqual([]);
    expect(cleanColumnGroups('etc')).toEqual([]);
  });
  it('spans every column when nothing is hidden and fewer when groups are', () => {
    expect(shownColumnSpan([])).toBe(31);
    expect(shownColumnSpan(['basicCurrent', 'etc'])).toBe(20);
  });
  it('toggles a group and keeps table order', () => {
    const hidden = toggleColumnGroup(toggleColumnGroup([], 'etc'), 'basicCurrent');
    expect(hidden).toEqual(['basicCurrent', 'etc']);
    expect(toggleColumnGroup(hidden, 'etc')).toEqual(['basicCurrent']);
  });
});
