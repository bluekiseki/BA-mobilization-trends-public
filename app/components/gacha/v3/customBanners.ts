import { virtualIdStart } from '~/schemas/customBanners';
import type { BannerPeriod, Student } from '~/utils/gachaData';
import type { BannerStrategy, StudentStrategyConfig } from '~/types/gacha';
import type { CustomBanner } from '~/schemas/customBanners';

export function customId(server: 'GL' | 'JP', id: string) {
  return 'custom:' + server + ':' + id;
}

export function addDays(day: string, days: number) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function virtualRecruitType(isFes: boolean, recruitType: 'normal' | 'limited' | 'fes') {
  return isFes ? 'fes' : recruitType === 'fes' ? 'limited' : recruitType;
}

export function customPeriod(def: CustomBanner, server: 'GL' | 'JP', roster: Map<number, Student>, scheduled: BannerPeriod[]): BannerPeriod {
  const pickupStudents = def.pickups.map((p): Student => {
    if (p.kind === 'existing') {
      const student = roster.get(p.id);
      return { id: p.id, name: String(p.id), starGrade: 3, ...student, isLimited: !!(student?.isLimited || student?.isFes), isFes: !!student?.isFes, isRerun: true, isRecall: false };
    }
    const recruitType = virtualRecruitType(def.isFes, p.recruitType);
    return { id: p.id, name: p.name, starGrade: 3, isLimited: recruitType !== 'normal', isFes: recruitType === 'fes', isRerun: false, isRecall: false };
  });
  const startTime = def.startDate + ' 11:00';
  const endTime = addDays(def.startDate, def.durationDays) + ' 10:59';
  return {
    id: customId(server, def.id),
    customName: def.name,
    startTime,
    endTime,
    bannerType: '',
    isFes: def.isFes,
    isLimitedBanner: pickupStudents.some((s) => s.isLimited),
    isRerunBanner: pickupStudents.every((s) => s.isRerun),
    isRecall: false,
    freePulls: def.freePulls,
    useChargeSystem: scheduled.some((b) => b.useChargeSystem && b.startTime.slice(0, 16) <= startTime),
    pickupStudents,
  };
}

export function overlaps(period: BannerPeriod, others: BannerPeriod[]) {
  return others.some((b) => b.id !== period.id && b.startTime.slice(0, 16) <= period.endTime.slice(0, 16) && b.endTime.slice(0, 16) >= period.startTime.slice(0, 16));
}

export function customStrategy(banner: BannerPeriod, server: 'KR' | 'JP', saved?: BannerStrategy): BannerStrategy {
  const studentConfigs: Record<number, StudentStrategyConfig> = {};
  let priority = Math.max(0, ...Object.values(saved?.studentConfigs ?? {}).map((c) => c.priority));
  for (const student of banner.pickupStudents) {
    studentConfigs[student.id] = saved?.studentConfigs?.[student.id] ?? {
      studentId: student.id,
      priority: ++priority,
      mode: 'skip',
      opportunisticThreshold: 50,
      intentionalSpark: false,
      intentionalSparkThreshold: 20,
    };
  }
  return {
    isActive: false,
    minPulls: 0,
    claimRecruitBonus: false,
    recruitBonusThreshold: 10,
    ...saved,
    bannerId: banner.id,
    server,
    studentConfigs,
    isFes: banner.isFes,
    freePulls: banner.freePulls,
    maxPull: saved?.maxPull ?? Math.max(200, banner.freePulls),
  };
}

export function virtualStudentPortrait(student: { id: number; name: string }) {
  if (student.id < virtualIdStart) return undefined;
  // Step around the color wheel so adjacent virtual IDs are visually distinct.
  const hue = ((student.id - virtualIdStart) * 137.508) % 360;
  return { color: `hsl(${hue} 55% 34%)`, initials: Array.from(student.name.trim()).slice(0, 2).join('') };
}
