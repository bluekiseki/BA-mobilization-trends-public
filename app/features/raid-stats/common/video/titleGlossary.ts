import { SUPORTED_SHORT_LOCALES, type LocaleShortName } from '~/utils/i18n/config';
import enGlossary from '~/locales/en/videoGlossary.json';
import jaGlossary from '~/locales/ja/videoGlossary.json';
import koGlossary from '~/locales/ko/videoGlossary.json';
import zhHantGlossary from '~/locales/zh_Hant/videoGlossary.json';
import { bossNames } from '~/utils/i18n/bossLabels';
import { type_translation } from '~/components/raid/raidToString';
import { attack_type_translation, raid_translation } from '../YouTubeSearchGenerator';
import { terrain_translation } from '~/components/raid/teran';

export type TermLocale = LocaleShortName;

/**
 * A language-neutral concept. Any surface form in any locale (label or alias)
 * is rendered as `label[currentLocale]`.
 */
export interface GlossaryConcept {
  /** Display form per locale (the output). */
  label: Record<TermLocale, string>;
  /** Extra surface forms seen in titles, per locale (abbreviations, slang, variants). */
  aliases?: Partial<Record<TermLocale, string[]>>;
  /** Locales whose label is output only: it is not matched as a source form (too ambiguous, or shared with another concept). */
  outputOnlyLabels?: TermLocale[];
}

type TermKey = keyof typeof enGlossary;

interface LocalizedTerm {
  label?: string;
  aliases?: string[];
}

const localizedGlossaries: Record<TermLocale, Record<TermKey, LocalizedTerm>> = {
  en: enGlossary,
  ko: koGlossary,
  ja: jaGlossary,
  zh_Hant: zhHantGlossary,
};

const sharedLabels: Partial<Record<TermKey, GlossaryConcept['label']>> = {
  totalAssault: raid_translation.raid,
  grandAssault: raid_translation.eraid,
  street: terrain_translation.Street,
  outdoor: terrain_translation.Outdoor,
  indoor: terrain_translation.Indoor,
  lightArmor: type_translation.LightArmor,
  heavyArmor: type_translation.HeavyArmor,
  specialArmor: type_translation.Unarmed,
  elasticArmor: type_translation.ElasticArmor,
  compositeArmor: type_translation.CompositeArmor,
  explosive: attack_type_translation.LightArmor,
  piercing: attack_type_translation.HeavyArmor,
  mystic: attack_type_translation.Unarmed,
  sonic: attack_type_translation.ElasticArmor,
  chemical: attack_type_translation.CompositeArmor,
  drumbarka: bossNames.EN0022,
  shiroKuro: bossNames.ShiroKuro,
  kaitenger: bossNames.Kaitenger,
  hieronymus: bossNames.Hieronymus,
  perorozilla: bossNames.Perorozilla,
};

// Skill timeline wording. Only the Japanese forms are matched: the others are ordinary words elsewhere.
const timelineTerms = new Set<string>([
  'instant',
  'fastest',
  'charge',
  'cancel',
  'fireAll',
  'activation',
  'launch',
  'hitTiming',
  'normalAttack',
  'inRange',
  'afterNs',
  'afterAa',
  'phaseChange',
  'remaining',
  'restart',
  'manual',
  'pauseSpam',
  'giveUp',
  'finalShot',
  'controlSpeed',
  'immediateShot',
  'trigger',
  'applied',
  'timeSpecified',
  'movement',
  'nearby',
  'barrage',
  'bomb',
  'cover',
  'approx',
  'omit',
  'failure',
  'caution',
  'orAbove',
  'finally',
  'basicAttack',
  'bond',
  'deepConsultation',
  'notOwned',
  'owned',
  'recruitBanner',
  'damage',
  'buff',
  'gearItem',
  'skill',
  'squad',
  'mandatory',
  'substitute',
  'selfOwned',
  'borrowed',
  'luckyRoll',
  'solo',
  'farming',
  'training',
  'reference',
  'beginner',
  'attacker',
] satisfies TermKey[]);

/** Raid video matching needs labels and aliases from every supported locale. */
export const TITLE_GLOSSARY: Record<string, GlossaryConcept> = Object.fromEntries(
  (Object.keys(enGlossary) as TermKey[]).map((key) => {
    const sharedLabel = sharedLabels[key];
    const englishLabel = localizedGlossaries.en[key].label ?? sharedLabel?.en ?? key;
    const label = Object.fromEntries(SUPORTED_SHORT_LOCALES.map((locale) => [locale, localizedGlossaries[locale][key]?.label ?? sharedLabel?.[locale] ?? englishLabel])) as GlossaryConcept['label'];
    const aliases = Object.fromEntries(SUPORTED_SHORT_LOCALES.map((locale) => [locale, localizedGlossaries[locale][key]?.aliases ?? []]));

    // These labels are only used when rendering the result: they are ambiguous as inputs, or, like the English
    // AUTO of the battle button, are read as they are in every language.
    const outputOnlyLabels: TermLocale[] | undefined =
      key === 'blueArchiveShort' ? ['en', 'zh_Hant'] : key === 'auto' || key === 'fullAuto' ? ['en'] : timelineTerms.has(key) ? ['en', 'ko', 'zh_Hant'] : undefined;
    return [key, { label, aliases, outputOnlyLabels }];
  }),
);
