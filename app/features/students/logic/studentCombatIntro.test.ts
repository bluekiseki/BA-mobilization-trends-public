import { describe, expect, it } from 'vitest';
import { summonDisplay, summonSchema, type PublicSkill } from '~/utils/students/publicStudent';
import { dealerExTarget, supporterIntroEffects } from './studentCombatIntro';

const skill = (fields: Partial<PublicSkill> = {}): PublicSkill => ({ Name: 'Skill', Desc: '', Parameters: [], ...fields });

describe('student combat intro', () => {
  it('checks follow-up EX attacks and ignores the range of an ally-only buff', () => {
    const buff = skill({ Radius: [{ Type: 'Circle' }], Effects: [{ Type: 'Buff', Target: 'Ally' }] });
    const single = skill({ Effects: [{ Type: 'Damage' }] });
    const area = skill({ Radius: [{ Type: 'Fan' }], Effects: [{ Type: 'Damage' }] });

    expect(dealerExTarget({ Skills: { Ex: buff }, Summons: [] }, [], 'ko')).toBeNull();
    expect(dealerExTarget({ Skills: { Ex: { ...buff, ExtraSkills: [single] } }, Summons: [] }, [], 'ko')).toBe('single');
    expect(dealerExTarget({ Skills: { Ex: { ...buff, ExtraSkills: [single, area] } }, Summons: [] }, [], 'ko')).toBe('aoe');
  });

  it('includes an EX summon’s taunt and a sub skill’s cost recovery while excluding basic and self-only stat effects', () => {
    const summons = [summonDisplay(summonSchema.parse({ Id: 1, Name: 'Dummy', Skills: [{ Type: 'Passive', Effects: [{ Type: 'CrowdControl', Icon: 'Provoke' }] }] }))];
    const student = {
      Summons: [{ Id: 1, SourceSkill: 'Ex' }],
      Skills: {
        Ex: skill({ Effects: [{ Type: 'Summon' }] }),
        Public: skill({ Effects: [{ Type: 'Heal', Target: 'Ally' }] }),
        ExtraPassive: skill({
          Desc: 'EX 스킬이 지속되는 동안',
          Effects: [
            { Type: 'Buff', Stat: 'RegenCost_Base', Target: 'Self', Value: [[500]] },
            { Type: 'Buff', Stat: 'AttackPower_Base', Target: 'Self', Value: [[500]] },
          ],
        }),
      },
    };

    expect(supporterIntroEffects(student, summons, 'ko')).toMatchObject([{ key: 'CC_Provoke' }, { key: 'Buff_CostRegen', direction: 'increase', duringEx: true }]);
  });

  it('keeps all distinct effects and preserves debuff direction and Special targets', () => {
    const defenseDown = { Type: 'Buff', Stat: 'DefensePower_Coefficient', Target: 'Enemy', Value: [[-500]] };
    const supportAtk = { Type: 'Buff', Stat: 'AttackPower_Coefficient', Target: ['Self', 'AllySupport'], Value: [[500]] };
    const cost = { Type: 'CostChange', Target: 'Ally', Scale: [-500] };
    const shield = { Type: 'Shield', Target: 'Ally' };
    const student = {
      Summons: [],
      Skills: { Ex: skill({ Effects: [defenseDown, cost, shield] }), ExtraPassive: skill({ Effects: [defenseDown, supportAtk] }) },
    };

    expect(supporterIntroEffects(student, [], 'ko')).toMatchObject([
      { key: 'Debuff_DEF', direction: 'decrease', target: 'enemy' },
      { key: 'Buff_CostChange' },
      { key: 'Buff_Shield' },
      { key: 'Buff_ATK', direction: 'increase', target: 'special' },
    ]);
  });
});
