import { describe, expect, it } from 'vitest';
import { skillDescriptionParts, skillDescription, type PublicSkill } from '~/utils/students/publicStudent';

const skill = (Desc: string, Parameters: string[][]): PublicSkill => ({ Name: 'Skill', Desc, Parameters });

// Abydos Hoshino's EX skill: a knockback distance tag and a second parameter that carries its own tag and line break
const hoshino = skill('부채꼴범위 내의 적에게 공격력 <?1> 대미지, 1타마다 적을 <kb:1>씩 넉백<?2>', [
  ['435%', '501%', '566%', '632%', '697%'],
  ['', '', '/\n<c:Stunned>(1초간)', '/\n<c:Stunned>(1초간)', '/\n<c:Stunned>(1.4초간)'],
]);

describe('skillDescriptionParts', () => {
  it('keeps the knockback distance and resolves tags inside a parameter value', () => {
    const parts = skillDescriptionParts(hoshino, 5);
    expect(parts).toContainEqual({ kind: 'value', text: '697%' });
    expect(parts).toContainEqual({ kind: 'value', text: '1' });
    expect(parts).toContainEqual({ kind: 'tag', statKey: 'CC_Stunned', name: 'Stunned' });
    expect(parts.some((part) => part.kind === 'text' && part.text.includes('<'))).toBe(false);
  });

  it('shows nothing for an empty parameter at a level without the effect', () => {
    const text = skillDescriptionParts(hoshino, 1)
      .map((part) => (part.kind === 'tag' ? `[${part.name}]` : part.text))
      .join('');
    expect(text).toBe('부채꼴범위 내의 적에게 공격력 435% 대미지, 1타마다 적을 1씩 넉백');
  });

  it('reads sentence-like values as text, not as highlighted numbers', () => {
    const parts = skillDescriptionParts(skill('Hits<?1>', [[' and inflicts <c:Stunned> for 1s.']]), 1);
    expect(parts.filter((part) => part.kind === 'value')).toEqual([]);
    expect(parts).toContainEqual({ kind: 'tag', statKey: 'CC_Stunned', name: 'Stunned' });
  });
});

describe('tags with their own label', () => {
  const dive = skill("<b:EnhanceExDamageRate> <?1> /\n<s:FormChange='잠수'> 상태가 되어", [['69.2%']]);

  it('keeps the label instead of dropping or printing the raw tag', () => {
    const parts = skillDescriptionParts(dive, 1);
    expect(parts).toContainEqual({ kind: 'tag', statKey: 'Special_FormChange', name: 'FormChange', label: '잠수' });
    expect(parts.some((part) => part.kind === 'text' && part.text.includes('<'))).toBe(false);
  });

  it('prints the label in plain text', () => {
    expect(skillDescription(dive, 1, (key) => key)).toBe('Buff_EnhanceExDamageRate 69.2% /\n잠수 상태가 되어');
  });
});

describe('tag label edge cases', () => {
  it('keeps a label that contains an apostrophe', () => {
    const apostrophe = skill("Enters <s:FormChange='Hina's form'> state", []);
    expect(skillDescription(apostrophe, 1, (key) => key)).toBe("Enters Hina's form state");
    expect(skillDescriptionParts(apostrophe, 1)).toContainEqual({ kind: 'tag', statKey: 'Special_FormChange', name: 'FormChange', label: "Hina's form" });
  });

  it('treats an empty label like a missing one in both renderers', () => {
    const empty = skill("Enters <s:FormChange=''> state", []);
    expect(skillDescription(empty, 1, (key) => key)).toBe('Enters Special_FormChange state');
    expect(skillDescriptionParts(empty, 1)).toContainEqual({ kind: 'tag', statKey: 'Special_FormChange', name: 'FormChange' });
  });
});

describe('skillDescription', () => {
  it('prints the knockback distance as a number', () => {
    expect(skillDescription(hoshino, 1, () => 'x')).toBe('부채꼴범위 내의 적에게 공격력 435% 대미지, 1타마다 적을 1씩 넉백');
  });
});
