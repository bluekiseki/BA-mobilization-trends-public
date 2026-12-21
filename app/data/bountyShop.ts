import { parseCsvString } from '~/utils/calender.data';
import bountyShopStudentsCsvRaw from '~/data/bountyShopStudents.csv?raw';
import type { CoinShopItem } from '~/data/elephSources';

// Student eleph offers of the Bounty Shop (Item_61), one row per student.
// jp / kr columns: the KST date (YYYY-MM-DD) the offer first became purchasable on that server;
// empty = not sold there. krPrediction = true marks a kr date that is still a forecast (the planner uses it
// like a confirmed date). Add a row (or fill a date) whenever a server gets a new offer.
interface BountyShopStudentRow {
  studentId: number;
  name: string;
  gainAmount: number;
  cost: number;
  monthlyLimit: number;
  jp: string | null;
  kr: string | null;
  krPrediction?: boolean | null;
}

export const BOUNTY_STUDENT_OFFERS: CoinShopItem[] = parseCsvString<BountyShopStudentRow>(bountyShopStudentsCsvRaw)
  .filter((row) => typeof row.studentId === 'number')
  .map((row) => {
    const serverStart: NonNullable<CoinShopItem['serverStart']> = {};
    for (const server of ['jp', 'kr'] as const) {
      const date = row[server];
      if (typeof date === 'string' && date !== '') serverStart[server] = date.slice(0, 7);
    }
    return { gainItemKey: `Item_${row.studentId}`, gainAmount: row.gainAmount, costPerBundle: row.cost, monthlyLimit: row.monthlyLimit, serverStart };
  });
