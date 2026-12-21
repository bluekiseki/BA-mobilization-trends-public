import { useEffect, useState, Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { type VideoEntry } from './types';
import type { ReportStudentData } from '../../../../types/raidReport';
import { Link } from 'react-router';
import { MdTranslate } from 'react-icons/md';
import { localeLink } from '~/utils/localeLink';
import type { Locale } from '~/utils/i18n/config';
import { useTitleDictionary } from './VideoTitle';
import type { JpPartyIndex, JpRankContext } from './useJpRankStats';
import { VideoCard } from './VideoCard';
import type { GameServer, RaidInfo } from '~/types/data';

const EXTERNAL_SITES = [
  { name: 'BA Torment', url: 'https://bluearchive-torment.netlify.app/video-analysis', langs: 'en · ko · zh' },
  { name: 'そうりきボーダー/souriki border', url: 'https://www.souriki-border.com/', langs: 'en · ja' },
  { name: 'きなこもち/kina_ko_m_ochi_', url: 'https://kina-ko-m-ochi.net/tlsearch/', langs: 'ja' },
];

export const VideoMatchSection: React.FC<{
  videos: VideoEntry[];
  studentData: ReportStudentData;
  // Path (without locale) of the full video list for this season
  viewAllPath: string;
  raidInfo: RaidInfo;
  server: GameServer;
  // Approximate JP rank per video; null when the season has no JP data
  rankContext: JpRankContext | null;
  rankParties: JpPartyIndex;
}> = ({ videos, studentData, viewAllPath, raidInfo, server, rankContext, rankParties }) => {
  const { t, i18n } = useTranslation('dashboard');
  const locale = i18n.language as Locale;
  const titleDict = useTitleDictionary(studentData, locale);
  const [translateTitle, setTranslateTitle] = useState(true);
  const [sites, setSites] = useState(EXTERNAL_SITES);
  useEffect(() => {
    const arr = [...EXTERNAL_SITES];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    setSites(arr);
  }, []);

  return (
    <div data-component-name="VideoMatchSection">
      {titleDict && (
        <label className="mb-1 flex min-h-9 sm:min-h-7 w-fit cursor-pointer items-center gap-2 text-sm text-neutral-600 dark:text-neutral-300">
          <input type="checkbox" className="h-4 w-4" checked={translateTitle} onChange={(event) => setTranslateTitle(event.target.checked)} />
          <span className="flex items-center gap-1">
            <MdTranslate size={14} aria-hidden="true" />
            {t('videos_translate_title')}
          </span>
        </label>
      )}
      <div className="flex gap-3 overflow-x-auto pb-2 custom-scrollbar">
        {[...videos]
          .sort((a, b) => (a.score == null || b.score == null ? Number(a.score == null) - Number(b.score == null) : b.score - a.score))
          .map((video) => (
            <div key={video.url} className="w-70 shrink-0">
              <VideoCard
                video={video}
                studentData={studentData}
                locale={locale}
                raidInfo={raidInfo}
                server={server}
                titleDict={translateTitle ? titleDict : null}
                descriptionDict={titleDict}
                rankContext={rankContext}
                rankParties={rankParties}
                layout="card"
                compositionTabs={false}
              />
            </div>
          ))}
      </div>
      <div className="mt-1.5 text-[10px] text-neutral-400 dark:text-neutral-600 leading-relaxed">
        {t('videos_missing_note')}{' '}
        <Link to={localeLink(locale, viewAllPath)} className="text-blue-500 dark:text-blue-400 hover:underline">
          {t('videos_view_all')}
        </Link>{' '}
        <span className="text-neutral-300 dark:text-neutral-700">·</span> {t('videos_external_sites')}
        {sites.map((site) => (
          <Fragment key={site.name}>
            {' '}
            <a href={site.url} target="_blank" rel="noopener noreferrer" className="text-blue-500 dark:text-blue-400 hover:underline">
              {site.name}
            </a>
            <span className="text-neutral-300 dark:text-neutral-700"> ({site.langs})</span>
          </Fragment>
        ))}
      </div>
    </div>
  );
};
