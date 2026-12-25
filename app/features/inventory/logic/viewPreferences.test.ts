import { expect, it } from 'vitest';
import { readInventoryPreferences } from './viewPreferences';

it('restores a saved view and valid filters while filling missing settings', () => {
  const restored = readInventoryPreferences({
    view: 'outlook',
    sortBy: 'deficit',
    neededOnly: false,
    planDays: 365,
    filters: { types: ['TacticalBD', 'invalid'], schools: ['Trinity', 'Trinity'] },
  });
  expect(restored).toMatchObject({
    view: 'outlook',
    sortBy: 'deficit',
    neededOnly: false,
    planDays: 365,
    showTarget: true,
    filters: { types: ['TacticalBD'], schools: ['Trinity'], roles: [] },
  });
});

it('falls back for invalid settings and normalizes conflicting views', () => {
  expect(readInventoryPreferences({ view: 'matrix', sortBy: 99, showTarget: false, groupByStudent: true, displayMode: 'diff', filters: { types: ['Gem'] } })).toMatchObject({
    view: 'grid',
    sortBy: 'type',
    showTarget: false,
    groupByStudent: false,
    displayMode: 'owned',
  });
  expect(readInventoryPreferences({ view: 'matrix', groupByStudent: true, filters: { types: ['TechNote'] } })).toMatchObject({
    view: 'matrix',
    groupByStudent: false,
  });
  // One matrix-capable type among the selected ones is enough
  expect(readInventoryPreferences({ view: 'matrix', filters: { types: ['Gem', 'TechNote', 'Equipment'] } }).view).toBe('matrix');
});
