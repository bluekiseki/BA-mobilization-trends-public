import { z } from 'zod';

export const raidDifficultySchema = z.enum(['Normal', 'Hard', 'Veryhard', 'Hardcore', 'Extreme', 'Insane', 'Torment', 'Lunatic']);
export const raidTrophySchema = z.enum(['platinum', 'gold', 'silver', 'bronze']);
export const RAID_DIFFICULTIES = raidDifficultySchema.options;
export const RAID_TROPHIES = raidTrophySchema.options;

export const raidDetailConfigSchema = z.object({
  killDifficulty: raidDifficultySchema,
  trophy: raidTrophySchema,
  m360: z.boolean(),
  m400: z.boolean(),
});

export type RaidTrophy = z.infer<typeof raidTrophySchema>;
export type RaidDetailConfig = z.infer<typeof raidDetailConfigSchema>;

export const contentRefSchema = z.object({
  id: z.string(),
  timing: z.enum(['start', 'end']).optional(),
});

export type ContentRef = z.infer<typeof contentRefSchema>;

export const studentTargetGoalSchema = z.object({
  id: z.string(),
  targetStar: z.number(),
  targetUw: z.number(),
  date: z.string().optional(),
  contentRef: contentRefSchema.optional(),
});

export type StudentTargetGoal = z.infer<typeof studentTargetGoalSchema>;

export const stageFarmingPlanSchema = z.object({
  dailyRuns: z.record(z.string(), z.number()),
});

export type StageFarmingPlan = z.infer<typeof stageFarmingPlanSchema>;

export const resourcePlanEventSchema = z.object({
  id: z.string(),
  date: z.string(),
  spendItemKey: z.string().optional(),
  spendAmount: z.number().optional(),
  gainItemKey: z.string().optional(),
  gainAmount: z.number().optional(),
  sourceType: z.string(),
  label: z.string().optional(),
  purchaseUnits: z.number().optional(),
  refreshCost: z.number().optional(),
});

export type ResourcePlanEvent = z.infer<typeof resourcePlanEventSchema>;

const dungeonModeSchema = z.enum(['off', 'even', 'shortage']);

/**
 * Trial settings of the event income estimate (the lighter part; per-event and per-week overrides stay in memory).
 * Every field is optional, and a missing one reads as its default. A change that breaks this shape gets a new
 * `tempAutoEventIncomeV2` field instead of changing this one.
 */
export const tempAutoEventIncomeV1Schema = z.looseObject({
  mode: z.enum(['off', 'unplanned', 'all']).optional(),
  highAreaFirst: z.boolean().optional(),
  defaultLeftover: z.enum(['auto', 'none', 'normal', 'hard', 'credit', 'report']).optional(),
  bounty: dungeonModeSchema.optional(),
  scrimmage: dungeonModeSchema.optional(),
  /** Virtual Aptitude Test: how its runs split over the colors, the difficulty, and whether its boost goes before the others. */
  relay: dungeonModeSchema.optional(),
  relayDifficulty: z.number().optional(),
  relayFirst: z.boolean().optional(),
  ap: z
    .looseObject({
      cafeRank: z.number(),
      gemRefills: z.number(),
      pvpRefills: z.number(),
      hardStages: z.number(),
      miscDailySpend: z.number(),
      apPackage: z.boolean(),
    })
    .partial()
    .optional(),
  /** Events the user chose to estimate / to leave out; an event in neither follows the mode. */
  includedOn: z.array(z.number()).optional(),
  includedOff: z.array(z.number()).optional(),
});

export type TempAutoEventIncomeV1 = z.infer<typeof tempAutoEventIncomeV1Schema>;

export const resourcePlanDataSchema = z.object({
  gachaEligmaPercentile: z.number(),
  gachaEligmaUseMean: z.boolean(),
  purchaseEvents: z.array(resourcePlanEventSchema),
  dailySourceAmounts: z.record(z.string(), z.record(z.string(), z.number())),
  contentEventYields: z.record(z.string(), z.number()),
  targetGoals: z.record(z.string(), z.array(studentTargetGoalSchema)),
  stageFarmingPlans: z.record(z.string(), stageFarmingPlanSchema),
  pvpAverageRank: z.number(),
  pvpDailyDefenseWins: z.number(),
  pvpExtraWeeklyIncome: z.number(),
  raidGlobalConfig: raidDetailConfigSchema.nullable(),
  eraidGlobalConfig: raidDetailConfigSchema.nullable(),
  raidDetailConfigs: z.record(z.string(), raidDetailConfigSchema),
  jfdDefaultDailyCoins: z.number(),
  jfdPerPeriodCoins: z.record(z.string(), z.number()),
  multifloorDefaultMaxFloor: z.number(),
  multifloorMaxFloors: z.record(z.string(), z.number()),
  expertPermitMode: z.enum(['weekly_max', 'daily']),
  expertPermitWeeklyMax: z.number(),
  expertPermitDailyAmounts: z.record(z.string(), z.number()),
  /** Per income source id: assume its full reward is collected (overrides the source default). */
  /** Items bought at the monthly maximum from a coin shop, regardless of the coin balance. */
  autoBuyShopItems: z.record(z.string(), z.boolean()).optional(),
  /** `planner`: saved event plans; `all`: every shop good and mission reward, regardless of plans. */
  eventIncomeMode: z.enum(['planner', 'all']).optional(),
  assumeAllIncome: z.record(z.string(), z.boolean()).optional(),
  /** Bounty and scrimmage settings: the passes owned and the difficulty run. */
  monthlyPass: z.boolean().optional(),
  halfPass: z.boolean().optional(),
  bountyDifficulty: z.number().optional(),
  scrimmageDifficulty: z.number().optional(),
  tempAutoEventIncomeV1: tempAutoEventIncomeV1Schema.optional(),
  /** Gifts the inventory's affection goals may use, as the affection tab's rule: all, preferred only, or only to the students they suit most. */
  giftRule: z.enum(['all', 'preferred', 'maxOnly']).optional(),
});

export type ResourcePlanData = z.infer<typeof resourcePlanDataSchema>;
