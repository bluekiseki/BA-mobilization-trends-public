import { describe, expect, it } from 'vitest';
import { calcEngraveEleph, calcEngraveNeeds, engraveMaxOf, engraveStatGain, engraveStatNames, exMaxLevelOf, exSkillAtLevel, exSkillMaterials } from './engrave';

describe('deep consultation', () => {
  it('sums the materials of all 45 levels in the color of the attack type', () => {
    expect(calcEngraveNeeds(0, 45, 'Sonic')).toEqual({ Currency_1: 31148000, Item_10010004: 2943, Item_10010104: 1950, Item_10010204: 1317, Item_10010304: 442 });
    expect(calcEngraveNeeds(9, 10, 'Explosion')).toEqual({ Currency_1: 108000, Item_10010001: 115, Item_10010101: 37 });
    expect(calcEngraveNeeds(20, 10, 'Explosion')).toEqual({});
  });

  it('charges the EX cap step once', () => {
    expect(calcEngraveNeeds(45, 46, 'Mystic')).toEqual({ Currency_1: 5000000 });
    expect(calcEngraveEleph(0, 46)).toBe(120);
    expect(calcEngraveEleph(46, 46)).toBe(0);
    expect(calcEngraveEleph(0, 45)).toBe(0);
  });

  it('raises the EX cap only for listed students', () => {
    expect([exMaxLevelOf(10010), engraveMaxOf(10010)]).toEqual([6, 46]);
    expect([exMaxLevelOf(10000), engraveMaxOf(10000), exMaxLevelOf(null)]).toEqual([5, 45, 5]);
    const student = { SkillExMaterial: [[1], [2], [3], [4]], SkillExMaterialAmount: [[1], [1], [1], [1]] };
    expect(exSkillMaterials(10010, student).amount[4]).toEqual([12, 16, 10]);
    expect(exSkillMaterials(10000, student).material).toHaveLength(4);
  });

  it('splits stat gains by level range', () => {
    expect(engraveStatGain(10000, 0, 2)).toEqual({ MaxHP_Base: 32, AttackPower_Coefficient: 29 });
    const all = engraveStatGain(10000, 0, 45);
    expect(all.AttackPower_Coefficient).toBe(500);
    expect(all.AddStreetTerrainFactor_Base).toBe(1000);
    expect(engraveStatGain(10000, 45, 46)).toEqual({});
  });

  it('lists each raised stat once, whether flat or a percentage', () => {
    const gained = Object.keys(engraveStatGain(10000, 0, 45)).map((stat) => stat.split('_')[0]);
    expect([...engraveStatNames(10000)].sort()).toEqual([...new Set(gained)].sort());
    expect(engraveStatNames(1)).toEqual([]);
  });
});

describe('exSkillAtLevel', () => {
  const skill = { Desc: 'base <?1>', Parameters: [['1', '2', '3', '4', '5']], Cost: [4, 4, 4, 4, 3] };

  it('replaces the text only past the normal cap', () => {
    expect(exSkillAtLevel(10002, skill, 5, 'ko')).toBe(skill);
    const raised = exSkillAtLevel(10002, skill, 6, 'ko');
    expect(raised.Parameters[0][5]).toBe('895%');
    expect(raised.Cost[5]).toBe(3);
    expect(raised.Desc).toContain('<?2>');
  });

  it('leaves a catalog that already has the level alone', () => {
    const full = { ...skill, Parameters: [['1', '2', '3', '4', '5', '6']] };
    expect(exSkillAtLevel(10002, full, 6, 'ko')).toBe(full);
  });
});
