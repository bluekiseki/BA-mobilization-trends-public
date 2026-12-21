import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { localeLink } from '~/utils/localeLink';
import type { RaidInfo } from '~/types/data';
import type { ReportStudentData } from '~/types/raidReport';
import { NotesTip } from '~/components/common/NotesTip';
import { VideoPageView } from '~/features/raid-stats/common/video/VideoPageView';
import { isTotalAssault } from '~/utils/raid/report';
import { getLocaleShortName, type Locale } from '~/utils/i18n/config';
import { type_translation_tab } from '~/components/raid/raidToString';
import { BossTabButton, tabTrackClass } from './bossTabs';

export function LiveVideoSection({ raidInfos, studentData }: { raidInfos: RaidInfo[]; studentData: ReportStudentData }) {
  const { i18n } = useTranslation('liveDashboard');
  const { t: t_d } = useTranslation('dashboard');
  const { t: t_ui } = useTranslation('ui');
  const locale = i18n.language as Locale;
  const localeShort = getLocaleShortName(locale);
  const isEraid = !isTotalAssault(raidInfos[0]);
  const eraidTypes = useMemo(() => raidInfos.map((info) => info.Type).filter((type): type is NonNullable<RaidInfo['Type']> => type !== undefined), [raidInfos]);
  const [selectedType, setSelectedType] = useState<string>(isEraid ? (eraidTypes[0] ?? 'All') : 'All');

  useEffect(() => {
    if (!isEraid) {
      setSelectedType('All');
      return;
    }

    if (eraidTypes.length === 0) {
      setSelectedType('All');
      return;
    }

    if (!eraidTypes.includes(selectedType as NonNullable<RaidInfo['Type']>)) {
      setSelectedType(eraidTypes[0]);
    }
  }, [eraidTypes, isEraid, selectedType]);

  const activeTab = isEraid ? selectedType : 'All';
  const selectedRaidInfo = isEraid && selectedType !== 'All' ? (raidInfos.find((info) => info.Type === selectedType) ?? raidInfos[0]) : raidInfos[0];

  return (
    <section className="border-t border-neutral-200 dark:border-neutral-700 pt-8 space-y-4">
      <h2 className="text-base font-bold">
        <Link to={localeLink(locale, '/dashboard/jp/videos')} className="hover:underline">
          {t_ui('clearVideos')}
        </Link>
        <span className="ml-2 text-sm font-normal text-neutral-500 dark:text-neutral-400">(Experimental)</span>
        <span className="ml-1.5">
          <NotesTip label={t_ui('clearVideos')} notes={[t_d('videos_missing_note'), t_d('video_extraction_note')]} />
        </span>
      </h2>

      {isEraid && eraidTypes.length > 0 && (
        <nav className={tabTrackClass}>
          {eraidTypes.map((type) => {
            const index = raidInfos.findIndex((info) => info.Type === type);
            return (
              <BossTabButton
                key={type}
                active={selectedType === type}
                raidInfos={raidInfos}
                id={`boss${index + 1}`}
                name={type_translation_tab[type][localeShort]}
                onClick={() => setSelectedType(type)}
              />
            );
          })}
        </nav>
      )}

      <VideoPageView raidInfo={selectedRaidInfo} server="jp" studentData={studentData} isGrandAssault={isEraid} activeTab={activeTab} />
    </section>
  );
}
