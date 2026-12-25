import { describe, expect, it } from 'vitest';
import { ProfileDataSchemas } from '~/schemas/profileDataValidation';
import { teamsFromVideoParties } from './partyPlanTeams';
import type { VideoStudent } from './video/types';

const student = (id: number | null, grade: string) => ({ id, grade, name_ja: '', name_en: '' }) as VideoStudent;

describe('teamsFromVideoParties', () => {
  it('leaves an unrecognized student empty and drops misread grades, so the plan can still sync', () => {
    const teams = teamsFromVideoParties([[student(10001, 'ue4'), student(null, 'ue2'), student(10002, 'ue5'), student(10003, '7★'), student(20039, 'uex')]]);
    expect(teams[0].m).toEqual([{ id: 10001, star: 5, hasWeapon: true, weaponStar: 4 }, null, { id: 10002, star: 5, hasWeapon: true }, { id: 10003 }]);
    expect(teams[0].s).toEqual([{ id: 20039, star: 5, hasWeapon: true }, null]);
    const plans = [{ id: 'a', server: 'jp', raidId: 'R89', parties: [{ id: 'b', included: true, teams }] }];
    expect(ProfileDataSchemas.raidPlans.safeParse({ plans }).success).toBe(true);
  });
});
