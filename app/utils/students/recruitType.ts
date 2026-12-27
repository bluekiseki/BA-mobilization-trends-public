/** SchaleDB `IsLimited` code -> label key in the `game` namespace. */
export const RECRUIT_TYPE_LABEL_KEYS = {
  '0': 'recruitNormal',
  '1': 'limited',
  '2': 'recruitWelfare',
  '3': 'fest',
  '4': 'recruitArchive',
} as const;

export type RecruitType = keyof typeof RECRUIT_TYPE_LABEL_KEYS;

/** The student's recruit type on the JP server (SchaleDB `IsLimited[0]`); JP and Global agree for every student today. */
export function recruitTypeOf(isLimited: readonly number[] | undefined): RecruitType {
  const code = String(isLimited?.[0] ?? 0);
  return code in RECRUIT_TYPE_LABEL_KEYS ? (code as RecruitType) : '0';
}

type RecruitLabelKey = (typeof RECRUIT_TYPE_LABEL_KEYS)[RecruitType];

/** Label shown for a student's recruit type. An archive student is also a permanent one, so both are named. */
export function recruitTypeLabel(type: RecruitType, label: (key: RecruitLabelKey) => string): string {
  return type === '4' ? `${label('recruitArchive')}/${label('recruitNormal')}` : label(RECRUIT_TYPE_LABEL_KEYS[type]);
}
