import { expect, test } from 'vitest';
import { getScheduledRaidInfo } from './liveRaid';

test('localizes scheduled terrain and retains total assault armor', () => {
  const raids = getScheduledRaidInfo('en', 'jp');
  expect(raids.find((r) => r.Id === 'R96')).toMatchObject({ Location: 'Indoor', ArmorTypes: ['LightArmor'] });
  expect(raids.find((r) => r.Id === 'E41')?.Location).toBe('Street');
});
