// app/components/dashboard/RaidHeader.tsx

import { useScheduleDay } from '~/hooks/useDisplayTime';
import { useTranslation } from 'react-i18next';
import type { GameServer, RaidInfo } from '~/types/data';
import type { ReportEntry } from '../../../types/raidReport';
import { TerrainIconGameStyle, type Terrain } from '../../../components/raid/teran';
import { getMostDifficultLevel, type_translation, typecolor } from '../../../components/raid/raidToString';
import { getLocaleShortName, type Locale } from '~/utils/i18n/config';
import { DownloadButton } from './DownloadButton';
import { YouTubeSearchGenerator } from '../common/YouTubeSearchGenerator';
import { toLocations } from '~/utils/raidLocation';
import { Link } from 'react-router';
import { localeLink } from '~/utils/localeLink';

interface RaidHeaderProps {
  raidInfo: RaidInfo;
  server: GameServer;
  isGrandAssault: boolean;
  allData?: ReportEntry[]; // Data to be passed to DownloadButton
  showType?: boolean;
}
export default function RaidHeader({ raidInfo, server, isGrandAssault, allData, showType }: RaidHeaderProps) {
  const day = useScheduleDay();
  const { i18n } = useTranslation('common');
  const { t: t_g } = useTranslation('game');
  const { t: t_ui } = useTranslation('ui');
  const locale = i18n.language as Locale;
  const raidTypeLabel = isGrandAssault ? t_g('eraid') : t_g('raid');

  return (
    <header className="w-full">
      <div className=" rounded-xl p-6 text-center">
        <div className="flex justify-center items-center gap-2 mb-6">
          <span className="inline-flex h-8 items-center px-3 text-s font-semibold text-black bg-ba-btn-blue rounded-full">{raidTypeLabel.replace(/Assault/gi, '').trim()}</span>
          <span className="inline-flex h-8 items-center px-3 text-s font-semibold text-neutral-800 dark:text-neutral-200 bg-neutral-200 dark:bg-neutral-700 rounded-full">
            <span className="inline-flex gap-1">
              {toLocations(raidInfo.Location).map((terrain) => (
                <TerrainIconGameStyle key={terrain} terrain={terrain as Terrain} size={'1.5em'} />
              ))}
            </span>
          </span>
          <span className="inline-flex h-8 items-center px-3 text-s font-semibold text-neutral-800 dark:text-neutral-200 bg-neutral-200 dark:bg-neutral-700 rounded-full">
            {getMostDifficultLevel(raidInfo)}
          </span>
          {/* <span className="inline-block px-3 py-1 text-s font-semibold text-neutral-800 dark:text-neutral-200 bg-neutral-200 dark:bg-neutral-700 rounded-full">
                        {server.toUpperCase()}
                    </span> */}
          {allData && (
            <span className="hidden sm:inline-flex h-8 items-center px-3 text-s font-semibold text-neutral-800 dark:text-neutral-200 bg-neutral-200 dark:bg-neutral-700 rounded-full">
              <DownloadButton data={allData} filename={`${raidInfo.Id}-${raidInfo.Boss}-${raidInfo.Type || 'Total'}.csv`} />
            </span>
          )}

          <YouTubeSearchGenerator raidInfo={raidInfo} server={server} showType={showType || false} size="md" />
        </div>

        <h1 className="text-4xl font-extrabold text-neutral-900 dark:text-white">
          {/* <span className='text-sm font-medium -mr-1 relative -top-4 text-neutral-400'>S{raidInfo.Id.slice(1)}</span>  */}
          {raidInfo.Boss}
        </h1>

        {showType && raidInfo.Type && (
          <p className="text-2xl font-bold mt-2" style={{ color: typecolor[raidInfo.Type] }}>
            {type_translation[raidInfo.Type][getLocaleShortName(locale)]}
          </p>
        )}

        <p className="text-sm mt-4 font-medium text-neutral-500 dark:text-neutral-400">
          {server.toUpperCase()} / S{raidInfo.Id.slice(1)} / <time dateTime={raidInfo.Date}>{day(raidInfo.Date)}</time>
          {' · '}
          {/* Open the video page on this season, and on the boss type when one is selected */}
          <Link
            to={localeLink(locale, `/dashboard/${server}/videos?raid=${raidInfo.Id}${showType && raidInfo.Type ? `&type=${raidInfo.Type}` : ''}`)}
            className="underline underline-offset-2 decoration-neutral-300 dark:decoration-neutral-600 hover:text-neutral-800 dark:hover:text-neutral-200 hover:decoration-current"
          >
            {t_ui('clearVideos')}
          </Link>
        </p>
      </div>
    </header>
  );
}
