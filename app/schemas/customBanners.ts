import { z } from 'zod';

export const virtualIdStart = 900000;
export const customBannerMinDate = '2020-01-01';
export const customBannerMaxDate = '2040-12-31';
export const maxCustomBannersPerRegion = 50;
const pickup = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('existing'), id: z.int().positive().lt(virtualIdStart) }),
  z.object({ kind: z.literal('virtual'), id: z.int().min(virtualIdStart).lt(1000000), name: z.string().trim().min(1).max(60), recruitType: z.enum(['normal', 'limited', 'fes']) }),
]);
export const customBannerSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(80),
  // Bounded window: an out-of-range date would stretch the simulation to millions of days.
  startDate: z.iso.date().refine((date) => date >= customBannerMinDate && date <= customBannerMaxDate),
  durationDays: z.int().min(1).max(365),
  isFes: z.boolean(),
  freePulls: z.int().min(0).max(10000).multipleOf(10),
  pickups: z
    .array(pickup)
    .min(1)
    .refine((items) => new Set(items.map((p) => p.id)).size === items.length),
});
export type CustomBanner = z.infer<typeof customBannerSchema>;
export const customBannersSchema = z.object({ GL: z.array(customBannerSchema).max(maxCustomBannersPerRegion).optional(), JP: z.array(customBannerSchema).max(maxCustomBannersPerRegion).optional() });
export type CustomBanners = z.infer<typeof customBannersSchema>;
