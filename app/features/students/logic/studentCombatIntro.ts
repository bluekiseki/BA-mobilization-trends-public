import { gameDataFor, type LocaleShortName, type Locale } from '~/utils/i18n/config';
import { skillDescriptionParts, type PublicSkill, type PublicStudent, type PublicSummon } from '~/utils/students/publicStudent';
import { skillStatName, type SkillTargetKey } from '../skillFilter/skillFilter';

type IntroStudent = Pick<PublicStudent, 'Skills' | 'Summons'>;
type Effect = NonNullable<PublicSkill['Effects']>[number];
type Direction = 'increase' | 'decrease';

export type IntroEffect = {
  key: string;
  direction?: Direction;
  target?: 'enemy' | 'special';
  duringEx?: boolean;
};

const textPatterns: Record<LocaleShortName, { multiTarget: RegExp; duringEx: RegExp; cardCopy: RegExp; move: RegExp }> = {
  ko: { multiTarget: /적 최대 [2-9]\d*인|튕기면서 추가 대미지/, duringEx: /EX 스킬이 지속되는 동안/, cardCopy: /EX 스킬 카드 복제/, move: /지정한 위치로 이동|자신의 위치로 이동/ },
  en: {
    multiTarget: /up to [2-9]\d* different enemies|bounces?.*damage/i,
    duringEx: /for the duration of .*EX Skill/i,
    cardCopy: /cop(?:y|ies|ying) the target ally's EX Skill/i,
    move: /mov(?:e|es|ing) .* to (?:the designated|a designated|a selected|the selected) (?:location|position)/i,
  },
  ja: { multiTarget: /最大で?敵[2-9]\d*人/, duringEx: /EXスキルが持続される間/, cardCopy: /EXスキルカードを複製/, move: /指定した位置に移動/ },
  zh_Hant: { multiTarget: /最多[2-9]\d*名敵方/, duringEx: /EX技能效果持續期間/, cardCopy: /技能牌複製為/, move: /移動至指定位置/ },
};

function summonSkills(student: IntroStudent, summons: readonly PublicSummon[], source: string): PublicSkill[] {
  const ids = new Set(student.Summons.filter((summon) => summon.SourceSkill === source).map((summon) => summon.Id));
  return summons.flatMap((summon) => (ids.has(summon.Id) ? (summon.combatSkills ?? summon.skills) : []));
}

function exSkills(student: IntroStudent, summons: readonly PublicSummon[]): PublicSkill[] {
  const ex = student.Skills.Ex;
  return ex ? [ex, ...(ex.ExtraSkills ?? []), ...summonSkills(student, summons, 'Ex')] : [];
}

export function dealerExTarget(student: IntroStudent, summons: readonly PublicSummon[], locale: Locale): SkillTargetKey | null {
  const attacks = exSkills(student, summons).filter((skill) => skill.Effects?.some(({ Type }) => Type === 'Damage'));
  if (attacks.some((skill) => skill.Radius?.length || textPatterns[gameDataFor(locale).textKey].multiTarget.test(skill.Desc))) return 'aoe';
  return attacks.length ? 'single' : null;
}

function statDirection(values: readonly unknown[]): Direction | undefined {
  const value = values.find((entry): entry is number => typeof entry === 'number' && entry !== 0);
  if (value !== undefined) return value < 0 ? 'decrease' : 'increase';
}

function describeEffect(effect: Effect, duringEx: boolean): IntroEffect | undefined {
  const targets = Array.isArray(effect.Target) ? effect.Target : [effect.Target];
  const enemy = targets.includes('Enemy');
  const ally = targets.some((target) => target === 'Ally' || target === 'AllyMain' || target === 'Any');
  const special = targets.includes('AllySupport') && !ally;
  const target = enemy ? 'enemy' : special ? 'special' : undefined;

  switch (effect.Type) {
    case 'Buff': {
      const name = skillStatName(effect.Stat);
      if (!name || (!enemy && !ally && !special && name !== 'CostRegen')) return;
      const direction = statDirection(effect.Value?.flat() ?? []);
      if (!direction) return;
      return { key: `${enemy ? 'Debuff' : 'Buff'}_${name}`, direction, target, duringEx: duringEx && name === 'CostRegen' };
    }
    case 'CostChange':
      if (statDirection(effect.Scale ?? []) === 'decrease' && (ally || special)) return { key: 'Buff_CostChange', target };
      return;
    case 'Shield':
      if (ally || special) return { key: 'Buff_Shield', target };
      return;
    case 'Heal':
      if (ally || special) return { key: 'heal', target };
      return;
    case 'Regen':
      if (ally || special) return { key: 'Buff_DotHeal', target };
      return;
    case 'Dispel':
      if (ally || special) return { key: 'dispel', target };
      return;
    case 'CrowdControl':
      if (effect.Icon) return { key: `CC_${effect.Icon}` };
      return;
    case 'ConcentratedTarget':
      return { key: 'Debuff_ConcentratedTarget' };
    case 'DamageDebuff':
      if (effect.Icon) return { key: `Debuff_${effect.Icon}` };
      return;
  }
}

export function supporterIntroEffects(student: IntroStudent, summons: readonly PublicSummon[], locale: Locale): IntroEffect[] {
  const { ExtraPassive } = student.Skills;
  const skills = [...exSkills(student, summons), ...(ExtraPassive ? [ExtraPassive] : []), ...summonSkills(student, summons, 'ExtraPassive')];
  const patterns = textPatterns[gameDataFor(locale).textKey];
  const effects = new Map<string, IntroEffect>();
  const add = (effect: IntroEffect) => {
    const id = `${effect.key}/${effect.direction ?? ''}/${effect.target ?? ''}`;
    const previous = effects.get(id);
    if (!previous || (previous.duringEx && !effect.duringEx)) effects.set(id, effect);
  };
  for (const skill of skills) {
    const duringEx = patterns.duringEx.test(skill.Desc);
    const level = Math.max(1, ...skill.Parameters.map((values) => values.length));
    const parts = skillDescriptionParts(skill, level);
    if (patterns.cardCopy.test(skill.Desc)) add({ key: 'cardCopy' });
    if (patterns.move.test(skill.Desc)) add({ key: 'move' });
    for (const part of parts) {
      if (part.kind === 'tag' && part.statKey === 'Buff_CostOverload') add({ key: part.statKey });
    }
    for (const effect of skill.Effects ?? []) {
      const result = describeEffect(effect, duringEx);
      if (result) add(result);
    }
  }
  return [...effects.values()];
}
