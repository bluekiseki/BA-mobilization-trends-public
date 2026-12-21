import type { FC } from 'react';
import type { ReportEntry, ReportEntryRank, ReportStudentData } from '../../../types/raidReport';
import type { GameServer, RaidInfo } from '~/types/data';
import { CompactRankRow } from './CompactRankRow';
import { RankCard } from '../common/rankingsTableComponent';

interface RankingListProps {
  title: string;
  data: ReportEntry[];
  studentData: ReportStudentData;
  raidInfo: RaidInfo;
  server: GameServer;
  /** Flat rows without per-entry card chrome, for use inside another card. */
  flat?: boolean;
}

export const RankingList: FC<RankingListProps> = ({ title, data, studentData, raidInfo, server, flat }) => {
  return (
    <>
      {!flat && <h3 className="font-semibold text-lg mb-4">{title}</h3>}
      <div className={flat ? 'divide-y divide-neutral-200 dark:divide-neutral-700' : 'space-y-4'}>
        {data.length > 0 ? (
          data.map((entry) =>
            flat ? (
              <CompactRankRow key={entry.r} entry={entry as ReportEntryRank} studentData={studentData} raid={raidInfo} server={server} />
            ) : (
              <RankCard key={entry.r} entry={entry as ReportEntryRank} studentData={studentData} raid={raidInfo} server={server} />
            ),
          )
        ) : (
          <p className="text-center text-neutral-500">No Data</p>
        )}
      </div>
    </>
  );
};
