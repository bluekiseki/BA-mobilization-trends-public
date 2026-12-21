import type { FC } from 'react';
import { StudentIcon } from '~/components/student/studentIcon';
import { getCombatStyleFormId } from '~/utils/combatStyle';
import { formatTimeToTimestamp } from '~/utils/time';
import { calculateTimeFromScore } from '~/utils/calculateTimeFromScore';
import { getDifficultyFromScoreAndBoss } from '~/components/raid/Difficulty';
import { isTotalAssault } from '~/utils/raid/report';
import type { GameServer, RaidInfo } from '~/types/data';
import type { ReportEntryRank, ReportStudentData } from '~/types/raidReport';

/** Flat ranking row for use inside a card: no border, background or padding of its own. */
export const CompactRankRow: FC<{ entry: ReportEntryRank; studentData: ReportStudentData; raid: RaidInfo; server: GameServer }> = ({ entry, studentData, raid, server }) => (
  <div className="flex flex-col gap-1.5 py-2 first:pt-0 last:pb-0">
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
      <span className="text-lg font-bold text-neutral-900 dark:text-white">{entry.typeRanking}</span>
      <span className="text-xs text-neutral-500 dark:text-neutral-400">
        {getDifficultyFromScoreAndBoss(entry.s, server, raid.Id).toUpperCase()}
        {isTotalAssault(raid) ? '' : ` #${entry.r}`}
      </span>
      <span className="ml-auto text-sm font-semibold text-blue-600 dark:text-blue-400">{entry.s.toLocaleString()}</span>
      <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">{formatTimeToTimestamp(calculateTimeFromScore(entry.s, raid.Boss, server, raid.Id) || 0)}</span>
    </div>
    <div className="flex w-full flex-col items-center gap-y-1.5">
      {entry.t?.map((team, i) => (
        <div key={i} className="flex w-full flex-row items-center justify-center gap-x-1">
          {team.m.map((c, j) => (
            <StudentIcon key={`${i}-m-${c?.id}-${j}`} character={c} student={studentData[getCombatStyleFormId(c?.id, c?.CombatStyleIndex)]} size="responsive" />
          ))}
          <div className="mx-0.5 shrink-0 text-lg text-neutral-400 dark:text-neutral-500">|</div>
          {team.s.map((c, j) => (
            <StudentIcon key={`${i}-s-${c?.id}-${j}`} character={c} student={studentData[getCombatStyleFormId(c?.id, c?.CombatStyleIndex)]} size="responsive" />
          ))}
        </div>
      ))}
    </div>
  </div>
);
