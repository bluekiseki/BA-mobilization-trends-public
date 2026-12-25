// Student level-up data (1-90)
export const levelGrowthData: Record<number, { xp: number; credit: number }> = {
  1: { xp: 0, credit: 0 },
  2: { xp: 10, credit: 70 },
  3: { xp: 25, credit: 175 },
  4: { xp: 40, credit: 280 },
  5: { xp: 55, credit: 385 },
  6: { xp: 70, credit: 490 },
  7: { xp: 75, credit: 525 },
  8: { xp: 80, credit: 560 },
  9: { xp: 90, credit: 630 },
  10: { xp: 95, credit: 665 },
  11: { xp: 105, credit: 735 },
  12: { xp: 115, credit: 805 },
  13: { xp: 130, credit: 910 },
  14: { xp: 145, credit: 1015 },
  15: { xp: 160, credit: 1120 },
  16: { xp: 175, credit: 1225 },
  17: { xp: 185, credit: 1295 },
  18: { xp: 200, credit: 1400 },
  19: { xp: 215, credit: 1505 },
  20: { xp: 230, credit: 1610 },
  21: { xp: 385, credit: 2695 },
  22: { xp: 425, credit: 2975 },
  23: { xp: 480, credit: 3360 },
  24: { xp: 535, credit: 3745 },
  25: { xp: 580, credit: 4060 },
  26: { xp: 635, credit: 4445 },
  27: { xp: 785, credit: 5495 },
  28: { xp: 845, credit: 5915 },
  29: { xp: 895, credit: 6265 },
  30: { xp: 925, credit: 6475 },
  31: { xp: 975, credit: 6825 },
  32: { xp: 1010, credit: 7070 },
  33: { xp: 1095, credit: 7665 },
  34: { xp: 1165, credit: 8155 },
  35: { xp: 1250, credit: 8750 },
  36: { xp: 1335, credit: 9345 },
  37: { xp: 1425, credit: 9975 },
  38: { xp: 1545, credit: 10815 },
  39: { xp: 1625, credit: 11375 },
  40: { xp: 1685, credit: 11795 },
  41: { xp: 1735, credit: 12145 },
  42: { xp: 1800, credit: 12600 },
  43: { xp: 1975, credit: 13825 },
  44: { xp: 2165, credit: 15155 },
  45: { xp: 2370, credit: 16590 },
  46: { xp: 2585, credit: 18095 },
  47: { xp: 2815, credit: 19705 },
  48: { xp: 3065, credit: 21455 },
  49: { xp: 3340, credit: 23380 },
  50: { xp: 3645, credit: 25515 },
  51: { xp: 3985, credit: 27895 },
  52: { xp: 4365, credit: 30555 },
  53: { xp: 4790, credit: 33530 },
  54: { xp: 5265, credit: 36855 },
  55: { xp: 5795, credit: 40565 },
  56: { xp: 6385, credit: 44695 },
  57: { xp: 7040, credit: 49280 },
  58: { xp: 7765, credit: 54355 },
  59: { xp: 8565, credit: 59955 },
  60: { xp: 9445, credit: 66115 },
  61: { xp: 10410, credit: 72870 },
  62: { xp: 11465, credit: 80255 },
  63: { xp: 12615, credit: 88305 },
  64: { xp: 13865, credit: 97055 },
  65: { xp: 15220, credit: 106540 },
  66: { xp: 16685, credit: 116795 },
  67: { xp: 18265, credit: 127855 },
  68: { xp: 19965, credit: 139755 },
  69: { xp: 21790, credit: 152530 },
  70: { xp: 23745, credit: 166215 },
  71: { xp: 25700, credit: 179900 },
  72: { xp: 27655, credit: 193585 },
  73: { xp: 29610, credit: 207270 },
  74: { xp: 31565, credit: 220955 },
  75: { xp: 33520, credit: 234640 },
  76: { xp: 35475, credit: 248325 },
  77: { xp: 37430, credit: 262010 },
  78: { xp: 39385, credit: 275695 },
  79: { xp: 39385, credit: 275695 },
  80: { xp: 39385, credit: 275695 },
  81: { xp: 39385, credit: 275695 },
  82: { xp: 39385, credit: 275695 },
  83: { xp: 39385, credit: 275695 },
  84: { xp: 39385, credit: 275695 },
  85: { xp: 43295, credit: 303065 },
  86: { xp: 52265, credit: 365855 },
  87: { xp: 69200, credit: 484400 },
  88: { xp: 84420, credit: 590940 },
  89: { xp: 102990, credit: 720930 },
  90: { xp: 125645, credit: 879515 },
};
// Report EXP amounts
export const reportExp = { 1: 50, 2: 500, 3: 2000, 4: 10000 };
// Report item IDs
export const reportItemIds = { 1: 10, 2: 11, 3: 12, 4: 13 };

// Student star promotion costs
export const starGrowthCost: Record<number, { eleph: number; credit: number }> = {
  2: { eleph: 30, credit: 10_000 },
  3: { eleph: 80, credit: 40_000 },
  4: { eleph: 100, credit: 200_000 },
  5: { eleph: 120, credit: 1_000_000 },
};

// Unique Weapon star promotion costs
export const uwGrowthCost: Record<number, { eleph: number; credit: number }> = {
  2: { eleph: 120, credit: 1_000_000 },
  3: { eleph: 180, credit: 1_500_000 },
  4: { eleph: 200, credit: 2_000_000 },
};
// Data for 3->4 stars, 4->5 stars is not provided and omitted, add if necessary

// Eligma exchange costs
export const eligmaExchangeCost = [
  { maxEleph: 20, costPer: 1 },
  { maxEleph: 40, costPer: 2 },
  { maxEleph: 60, costPer: 3 },
  { maxEleph: 80, costPer: 4 },
  { maxEleph: Infinity, costPer: 5 },
];
// Eligma item ID
export const ELIGMA_ID = 23;

// Credit item ID
export const CREDIT_ID = 1;

export const SECRET_TECH_NOTE_ID = 9999;

export const WB_HP_ID = 2000;
export const WB_ATK_ID = 2001;
export const WB_HEAL_ID = 2002;

// Skill level-up credit costs (Normal/Enhanced/Sub)
// Index 0 = cost for Lvl 1->2, Index 8 = cost for Lvl 9->10
export const skillLevelUpCredit = [5000, 8000, 60000, 90000, 300000, 450000, 1500000, 2400000, 4000000];

// EX Skill level-up credit costs
// Index 0 = cost for Lvl 1->2, Index 3 = cost for Lvl 4->5
// The last entry (Lv.5 -> 6) applies only to students whose EX skill cap can be raised
export const exSkillLevelUpCredit = [80000, 500000, 3000000, 10000000, 15000000];

export const uwLevelGrowthData: Record<number, { xp: number }> = {
  1: { xp: 0 },
  2: { xp: 25 },
  3: { xp: 30 },
  4: { xp: 35 },
  5: { xp: 40 },
  6: { xp: 45 },
  7: { xp: 50 },
  8: { xp: 55 },
  9: { xp: 60 },
  10: { xp: 65 },
  11: { xp: 70 },
  12: { xp: 80 },
  13: { xp: 90 },
  14: { xp: 100 },
  15: { xp: 110 },
  16: { xp: 120 },
  17: { xp: 130 },
  18: { xp: 140 },
  19: { xp: 150 },
  20: { xp: 160 },
  21: { xp: 170 },
  22: { xp: 190 },
  23: { xp: 210 },
  24: { xp: 230 },
  25: { xp: 250 },
  26: { xp: 270 },
  27: { xp: 310 },
  28: { xp: 350 },
  29: { xp: 390 },
  30: { xp: 430 },
  31: { xp: 470 },
  32: { xp: 530 },
  33: { xp: 590 },
  34: { xp: 650 },
  35: { xp: 710 },
  36: { xp: 770 },
  37: { xp: 830 },
  38: { xp: 890 },
  39: { xp: 950 },
  40: { xp: 1010 },
  41: { xp: 1070 },
  42: { xp: 1155 },
  43: { xp: 1240 },
  44: { xp: 1325 },
  45: { xp: 1410 },
  46: { xp: 1495 },
  47: { xp: 1580 },
  48: { xp: 1665 },
  49: { xp: 1750 },
  50: { xp: 1835 },
  51: { xp: 1920 },
  52: { xp: 2005 },
  53: { xp: 2090 },
  54: { xp: 2175 },
  55: { xp: 2260 },
  56: { xp: 2345 },
  57: { xp: 2460 },
  58: { xp: 2575 },
  59: { xp: 2690 },
  60: { xp: 2805 },
  61: { xp: 2920 },
  62: { xp: 3035 },
  63: { xp: 3150 },
  64: { xp: 3265 },
  65: { xp: 3380 },
  66: { xp: 3495 },
  67: { xp: 3610 },
  68: { xp: 3725 },
  69: { xp: 3840 },
  70: { xp: 3955 },
};

// Unique weapon growth material EXP, per rarity tier (1 = Rusty … 4 = Titanium).
// Base is what a material grants with no weapon-type bonus; a matching material grants base * 1.5.
export const weaponEnhancementExpBase = { 1: 10, 2: 50, 3: 200, 4: 1000 };
// Bonus-applied EXP. Firing pins (Equipment_40~43) always grant this, whatever the weapon type,
// which is why the planner has historically used these numbers as if they were the base values.
export const weaponEnhancementExp = { 1: 15, 2: 75, 3: 300, 4: 1500 };
export const UW_BONUS_MULTIPLIER = 1.5;
// Firing pin item IDs — the denomination calcUWLevelNeeds expresses requirements in.
export const weaponEnhancementItemIds = { 1: 40, 2: 41, 3: 42, 4: 43 };

/** Total unique weapon growth XP needed for a level range — the single source of truth other calculations should match. */
export const calcUwRequiredXp = (currentUWLevel: number, targetUWLevel: number): number => {
  let neededXp = 0;
  for (let i = currentUWLevel + 1; i <= targetUWLevel; i++) {
    const cost = uwLevelGrowthData[i];
    if (cost) neededXp += cost.xp;
  }
  return neededXp;
};

// Unique weapon material series that only grant the bonus to some weapon types.
// Item keys are `Equipment_${baseId + tier - 1}`. The weapon type -> series mapping lives in
// ~/utils/uwMaterialXp so it can be exhaustively typed against Student['WeaponType'].
export const UW_MATERIAL_SERIES = {
  spring: { baseId: 10 },
  hammer: { baseId: 20 },
  barrel: { baseId: 30 },
} as const;

// Firing pins grant the bonus on every weapon type, so they are not tied to a series.
export const UW_FIRING_PIN_BASE_ID = 40;

// Favor (Bond)
export const affectionExpToNextLevel: Record<number, number> = {
  1: 15,
  2: 30,
  3: 30,
  4: 35,
  5: 35,
  6: 35,
  7: 40,
  8: 40,
  9: 40,
  10: 60,
  11: 90,
  12: 105,
  13: 120,
  14: 140,
  15: 160,
  16: 180,
  17: 205,
  18: 230,
  19: 255,
  20: 285,
  21: 315,
  22: 345,
  23: 375,
  24: 410,
  25: 445,
  26: 480,
  27: 520,
  28: 560,
  29: 600,
  30: 645,
  31: 690,
  32: 735,
  33: 780,
  34: 830,
  35: 880,
  36: 930,
  37: 985,
  38: 1040,
  39: 1095,
  40: 1155,
  41: 1215,
  42: 1275,
  43: 1335,
  44: 1400,
  45: 1465,
  46: 1530,
  47: 1600,
  48: 1670,
  49: 1740,
  50: 1815,
  51: 1890,
  52: 1965,
  53: 2040,
  54: 2120,
  55: 2200,
  56: 2280,
  57: 2365,
  58: 2450,
  59: 2535,
  60: 2625,
  61: 2715,
  62: 2805,
  63: 2895,
  64: 2990,
  65: 3085,
  66: 3180,
  67: 3280,
  68: 3380,
  69: 3480,
  70: 3585,
  71: 3690,
  72: 3795,
  73: 3900,
  74: 4010,
  75: 4120,
  76: 4230,
  77: 4345,
  78: 4460,
  79: 4575,
  80: 4695,
  81: 4815,
  82: 4935,
  83: 5055,
  84: 5180,
  85: 5305,
  86: 5430,
  87: 5560,
  88: 5690,
  89: 5820,
  90: 5955,
  91: 6090,
  92: 6225,
  93: 6360,
  94: 6500,
  95: 6640,
  96: 6780,
  97: 6925,
  98: 7070,
  99: 7215,
  // 100: 7365, // datamined
};

// Equipment level-up cost table (1->2, 2->3, ...)
export const equipmentLevelUpCost: Record<number, { exp: number; credits: number }> = {
  1: { exp: 0, credits: 0 },
  2: { exp: 25, credits: 100 },
  3: { exp: 27, credits: 108 },
  4: { exp: 30, credits: 120 },
  5: { exp: 34, credits: 136 },
  6: { exp: 39, credits: 156 },
  7: { exp: 45, credits: 180 },
  8: { exp: 52, credits: 208 },
  9: { exp: 60, credits: 240 },
  10: { exp: 69, credits: 276 },
  11: { exp: 80, credits: 320 },
  12: { exp: 92, credits: 368 },
  13: { exp: 105, credits: 420 },
  14: { exp: 119, credits: 476 },
  15: { exp: 134, credits: 536 },
  16: { exp: 150, credits: 600 },
  17: { exp: 167, credits: 668 },
  18: { exp: 185, credits: 740 },
  19: { exp: 204, credits: 816 },
  20: { exp: 224, credits: 896 },
  21: { exp: 246, credits: 984 },
  22: { exp: 269, credits: 1076 },
  23: { exp: 293, credits: 1172 },
  24: { exp: 318, credits: 1272 },
  25: { exp: 344, credits: 1376 },
  26: { exp: 371, credits: 1484 },
  27: { exp: 399, credits: 1596 },
  28: { exp: 428, credits: 1712 },
  29: { exp: 458, credits: 1832 },
  30: { exp: 489, credits: 1956 },
  31: { exp: 522, credits: 2088 },
  32: { exp: 556, credits: 2224 },
  33: { exp: 591, credits: 2364 },
  34: { exp: 627, credits: 2508 },
  35: { exp: 664, credits: 2656 },
  36: { exp: 702, credits: 2808 },
  37: { exp: 741, credits: 2964 },
  38: { exp: 781, credits: 3124 },
  39: { exp: 822, credits: 3288 },
  40: { exp: 864, credits: 3456 },
  41: { exp: 908, credits: 3632 },
  42: { exp: 953, credits: 3812 },
  43: { exp: 999, credits: 3996 },
  44: { exp: 1046, credits: 4184 },
  45: { exp: 1094, credits: 4376 },
  46: { exp: 1143, credits: 4572 },
  47: { exp: 1193, credits: 4772 },
  48: { exp: 1244, credits: 4976 },
  49: { exp: 1296, credits: 5184 },
  50: { exp: 1349, credits: 5396 },
  51: { exp: 1404, credits: 5616 },
  52: { exp: 1460, credits: 5840 },
  53: { exp: 1517, credits: 6068 },
  54: { exp: 1575, credits: 6300 },
  55: { exp: 1634, credits: 6536 },
  56: { exp: 1694, credits: 6776 },
  57: { exp: 1755, credits: 7020 },
  58: { exp: 1817, credits: 7268 },
  59: { exp: 1880, credits: 7520 },
  60: { exp: 1944, credits: 7776 },
  61: { exp: 2010, credits: 8040 },
  62: { exp: 2077, credits: 8308 },
  63: { exp: 2145, credits: 8580 },
  64: { exp: 2214, credits: 8856 },
  65: { exp: 2284, credits: 9136 },
  66: { exp: 2355, credits: 9420 },
  67: { exp: 2427, credits: 9708 },
  68: { exp: 2500, credits: 10000 },
  69: { exp: 2574, credits: 10296 },
  70: { exp: 2649, credits: 10596 },
};
export const TIER_MAX_LEVEL: Record<number, number> = {
  1: 10,
  2: 20,
  3: 30,
  4: 40,
  5: 45,
  6: 50,
  7: 55,
  8: 60,
  9: 65,
  10: 70,
};
export const equipmentReinforcementExp = { 0: 90, 1: 360, 2: 1440, 3: 5760 }; // T1, T2, T3, T4 enhancement stones

export const equipmentTierUpgradeCost = {
  1: { credits: 0, blueprints: [{ tier: 1, amount: 1 }] },
  2: { credits: 1500, blueprints: [{ tier: 2, amount: 15 }] },
  3: { credits: 10000, blueprints: [{ tier: 3, amount: 20 }] },
  4: {
    credits: 25000,
    blueprints: [
      { tier: 2, amount: 10 },
      { tier: 4, amount: 30 },
    ],
  },
  5: {
    credits: 50000,
    blueprints: [
      { tier: 2, amount: 15 },
      { tier: 3, amount: 20 },
      { tier: 5, amount: 35 },
    ],
  },
  6: {
    credits: 75000,
    blueprints: [
      { tier: 3, amount: 5 },
      { tier: 4, amount: 15 },
      { tier: 6, amount: 40 },
    ],
  },
  7: {
    credits: 100000,
    blueprints: [
      { tier: 4, amount: 5 },
      { tier: 5, amount: 15 },
      { tier: 7, amount: 40 },
    ],
  },
  8: {
    credits: 125000,
    blueprints: [
      { tier: 5, amount: 5 },
      { tier: 6, amount: 15 },
      { tier: 8, amount: 40 },
    ],
  },
  9: {
    credits: 150000,
    blueprints: [
      { tier: 6, amount: 10 },
      { tier: 7, amount: 15 },
      { tier: 9, amount: 50 },
    ],
  },
  10: {
    credits: 175000,
    blueprints: [
      { tier: 7, amount: 10 },
      { tier: 8, amount: 20 },
      { tier: 10, amount: 60 },
    ],
  },
};

// Potential (Stat) release cost table
export const potentialLevelCost = [
  { start: 1, end: 5, wb: 2, opartTier: 0, opartAmount: 10, credits: 100000 }, // opartTier 0: T1
  { start: 6, end: 10, wb: 2, opartTier: 0, opartAmount: 15, credits: 100000 }, // opartTier 0: T1
  { start: 11, end: 15, wb: 2, opartTier: 0, opartAmount: 20, credits: 100000 }, // opartTier 0: T1
  { start: 16, end: 20, wb: 4, opartTier: 1, opartAmount: 6, credits: 200000 }, // opartTier 1: T2
  { start: 21, end: 25, wb: 4, opartTier: 1, opartAmount: 8, credits: 200000 }, // opartTier 1: T2
];
// const opartTierToIdOffset = [0, 10000, 20000]; // T1(0), T2(10000), T3(20000) Opart ID offset (assumption)

export const equipmentBlueprintId = {
  Hat: [1000, 101001, 101002, 101003, 101004, 101005, 101006, 101007, 101008, 101009],
  Gloves: [2000, 102001, 102002, 102003, 102004, 102005, 102006, 102007, 102008, 102009],
  Shoes: [3000, 103001, 103002, 103003, 103004, 103005, 103006, 103007, 103008, 103009],
  Bag: [4000, 104001, 104002, 104003, 104004, 104005, 104006, 104007, 104008, 104009],
  Badge: [5000, 105001, 105002, 105003, 105004, 105005, 105006, 105007, 105008, 105009],
  Hairpin: [6000, 106001, 106002, 106003, 106004, 106005, 106006, 106007, 106008, 106009],
  Charm: [7000, 107001, 107002, 107003, 107004, 107005, 107006, 107007, 107008, 107009],
  Watch: [8000, 108001, 108002, 108003, 108004, 108005, 108006, 108007, 108008, 108009],
  Necklace: [9000, 109001, 109002, 109003, 109004, 109005, 109006, 109007, 109008, 109009],
};

export const equipmentId = {
  Hat: [1000, 1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008, 1009],
  Gloves: [2000, 2001, 2002, 2003, 2004, 2005, 2006, 2007, 2008, 2009],
  Shoes: [3000, 3001, 3002, 3003, 3004, 3005, 3006, 3007, 3008, 3009],
  Bag: [4000, 4001, 4002, 4003, 4004, 4005, 4006, 4007, 4008, 4009],
  Badge: [5000, 5001, 5002, 5003, 5004, 5005, 5006, 5007, 5008, 5009],
  Hairpin: [6000, 6001, 6002, 6003, 6004, 6005, 6006, 6007, 6008, 6009],
  Charm: [7000, 7001, 7002, 7003, 7004, 7005, 7006, 7007, 7008, 7009],
  Watch: [8000, 8001, 8002, 8003, 8004, 8005, 8006, 8007, 8008, 8009],
  Necklace: [9000, 9001, 9002, 9003, 9004, 9005, 9006, 9007, 9008, 9009],
};
