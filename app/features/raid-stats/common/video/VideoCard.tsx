import React from 'react';
import { useIsHydrated } from '~/hooks/useIsHydrated';
import { useAppPreferencesStore } from '~/store/useAppPreferencesStore';
import { useTranslation } from 'react-i18next';
import Tooltip from 'rc-tooltip';
import 'rc-tooltip/assets/bootstrap.css';
import { SheetIcon } from '~/components/common/SheetIcon';
import { StarRating } from '~/components/student/StarRating';
import { useIsUnrecruited } from '~/components/student/studentIcon';
import type { GameServer, RaidInfo } from '~/types/data';
import type { ReportStudentData } from '~/types/raidReport';
import { calculateTimeFromScore } from '~/utils/calculateTimeFromScore';
import type { Locale } from '~/utils/i18n/config';
import { formatTimeToTimestamp } from '~/utils/time';
import type { TitleDictionary } from './titleTranslation';
import type { VideoEntry, VideoStudent } from './types';
import type { JpPartyIndex, JpRankContext } from './useJpRankStats';
import { DescriptionButton, useVideoDescription } from './VideoDescription';
import { hasVideoPartyInfo } from './videoFilters';
import { AddToPartyPlanButton } from '~/components/raidPlan/AddToPartyPlanButton';
import { teamsFromVideoParties } from '../partyPlanTeams';
import { VideoRankStats } from './VideoRankStats';
import { VideoTitle } from './VideoTitle';
import { getVideoUploadTiming, type RaidPeriod } from './videoUploadTiming';
import { parseGrade } from './videoGrade';

/** One party member; dims when the "dim unrecruited students" preference is on and the student is not recruited. */
const VideoPartyStudent: React.FC<{ student: VideoStudent; name: string; card: boolean }> = ({ student, name, card }) => {
  const { num, isUE } = parseGrade(student.grade);
  const unrecruited = useIsUnrecruited(student.id);
  return (
    <Tooltip placement="top" overlay={<span className="text-xs">{name}</span>} mouseEnterDelay={0.05}>
      <div className={`flex flex-col items-center ${card ? 'w-10' : 'w-11 sm:w-10'}`}>
        <div className="relative aspect-square w-full rounded-sm overflow-hidden bg-neutral-200 dark:bg-neutral-700">
          <SheetIcon sheet="student" id={student.id} alt={name} />
          {unrecruited && <div aria-hidden className="pointer-events-none absolute inset-0 bg-black/50" />}
        </div>
        {student.grade ? <StarRating n={isUE ? num + 6 : num} /> : <span className="text-[8px] text-neutral-400">?</span>}
      </div>
    </Tooltip>
  );
};

/**
 * One clear video: thumbnail, score with clear time and JP rank estimate, title, channel and recognized parties.
 * `layout="responsive"` is a list row on phones and a card from `sm`; `"card"` is always a card (horizontal scrollers).
 */
export const VideoCard: React.FC<{
  video: VideoEntry;
  studentData: ReportStudentData;
  locale: Locale;
  raidPeriod?: RaidPeriod;
  raidInfo: RaidInfo;
  server: GameServer;
  titleDict: TitleDictionary | null;
  descriptionDict: TitleDictionary | null;
  rankContext: JpRankContext | null;
  rankParties: JpPartyIndex;
  layout?: 'responsive' | 'card';
  // Star and placement tabs of the rank dialog
  compositionTabs?: boolean;
}> = ({ video, studentData, locale, raidPeriod, raidInfo, server, titleDict, descriptionDict, rankContext, rankParties, layout = 'responsive', compositionTabs }) => {
  const card = layout === 'card';
  const { t } = useTranslation('dashboard');
  const clearTime = React.useMemo(() => {
    if (typeof video.score !== 'number') return null;
    // Score-to-time conversion follows the season the video was played in (JP reference videos use the JP season).
    const seconds = calculateTimeFromScore(video.score, raidInfo.Boss, video.origin?.server ?? server, video.origin?.raidId ?? raidInfo.Id);
    return seconds !== undefined && seconds >= 0 ? formatTimeToTimestamp(seconds) : null;
  }, [video.score, video.origin, raidInfo.Boss, raidInfo.Id, server]);

  // The server's HTML is cached and shared, so it and the first client render show UTC+9
  const hydrated = useIsHydrated();
  const forceGmt9 = useAppPreferencesStore((s) => s.forceGmt9) || !hydrated;
  const uploadDateTime = React.useMemo(() => {
    if (!video.timestamp) return '';

    const date = new Date(video.timestamp * 1000);
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      ...(forceGmt9 ? { timeZone: 'Asia/Tokyo' } : {}),
    }).format(date);
  }, [locale, video.timestamp, forceGmt9]);

  const getYouTubeId = (url: string) => url.match(/[?&]v=([^&]+)/)?.[1] ?? null;

  const uploadTiming = getVideoUploadTiming(video.timestamp, raidPeriod);
  const raidDayLabel = uploadTiming === 'before' ? t('videos_before_raid') : uploadTiming === 'after' ? t('videos_after_raid') : uploadTiming !== null ? `Day ${uploadTiming}` : null;

  const ytId = getYouTubeId(video.url);

  const renderStudent = (student: VideoStudent, sIdx: number) => <VideoPartyStudent key={sIdx} student={student} name={studentData[student.id]?.Name ?? student.name_en} card={card} />;

  // One dialog per card; the buttons below only open it.
  const description = useVideoDescription({ description: video.description, tactic: video.tactic, title: video.title, url: video.url, dict: descriptionDict });
  const descriptionButton = description.has ? <DescriptionButton onClick={description.open} hasTactic={description.hasTactic} /> : null;

  const planMenu = (
    <AddToPartyPlanButton
      teams={teamsFromVideoParties(video.parties, raidInfo.Id.startsWith('R') ? undefined : raidInfo.Type, raidInfo.Id.startsWith('R') ? undefined : video.score)}
      sourceType={raidInfo.Id.startsWith('R') ? 'raid' : 'eraid'}
      source={{ raidId: video.origin?.raidId ?? raidInfo.Id, server: video.origin?.server ?? server, armorType: raidInfo.Type, ...(video.origin ? {} : { boss: raidInfo.Boss }) }}
      meta={{ score: raidInfo.Id.startsWith('R') ? video.score : undefined, guideUrl: video.url }}
    />
  );

  // Left-aligned; wraps if party recognition returns more than a row's worth of students.
  const partyGrades = (
    <>
      {/* The source label, the narrow layout's description button and the plan menu share one row. */}
      <div className="flex items-center justify-between gap-2">
        {video.extraction_method ? (
          <span
            title={`Party data source: ${video.extraction_method}`}
            className="self-start text-[9px] px-1 py-0.5 rounded bg-neutral-200 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400 font-mono"
          >
            {video.extraction_method}
          </span>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-1">
          {!card && <div className="sm:hidden">{descriptionButton}</div>}
          {planMenu}
        </div>
      </div>
      {video.parties.map((party, pIdx) => (
        <div key={pIdx} className="flex flex-wrap items-start gap-0.5">
          {party.map(renderStudent)}
        </div>
      ))}
    </>
  );

  return (
    // Mobile: a flat list row (the grid supplies the divider). Desktop: a card in the grid.
    <div
      className={`flex h-full flex-col ${
        card
          ? 'overflow-hidden rounded-lg border border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900'
          : 'py-4 sm:overflow-hidden sm:rounded-lg sm:border sm:border-neutral-200 sm:bg-neutral-50 sm:py-0 sm:dark:border-neutral-700 sm:dark:bg-neutral-900'
      }`}
    >
      <div className={card ? 'block' : 'flex gap-2.5 sm:block sm:gap-0'}>
        {/* YouTube Thumbnail */}
        <a
          href={video.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={video.title}
          className={`relative block shrink-0 self-start transition-opacity hover:opacity-90 ${card ? 'w-full' : 'w-36 sm:w-full'}`}
        >
          {ytId ? (
            <div className="relative w-full aspect-video bg-neutral-200 dark:bg-neutral-800">
              <img src={`https://img.youtube.com/vi/${ytId}/mqdefault.jpg`} alt="" loading="lazy" className="w-full h-full object-cover" />
              {video.has_tl && <span className="absolute top-1 left-1 bg-blue-500 text-white text-[10px] px-1 py-0.5 rounded font-bold">TL</span>}
            </div>
          ) : (
            <div className="w-full aspect-video bg-neutral-200 dark:bg-neutral-800 flex items-center justify-center text-neutral-400 text-xs">No Thumbnail</div>
          )}
          {(video.origin?.server === 'kr' || raidDayLabel) && (
            <span className="absolute top-1 right-1 bg-black/60 text-white text-[10px] px-1 py-0.5 rounded font-mono">
              {[video.origin?.server === 'kr' ? 'GL' : null, raidDayLabel].filter(Boolean).join(' · ')}
            </span>
          )}
        </a>

        <div className={`flex min-w-0 flex-1 flex-col gap-0.5 ${card ? 'p-3' : 'sm:p-3'}`}>
          {/* Score + Difficulty + Upload Date */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {(video.remoteCandidate || video.basicAnalysis) && video.score != null && (
              <span className="text-[10px] bg-neutral-200 dark:bg-neutral-700 px-1.5 py-0.5 rounded text-neutral-600 dark:text-neutral-300" title={t('videos_basic_analysis_title')}>
                {t('videos_basic_analysis')}
              </span>
            )}
            {video.difficulty && <span className="text-[10px] bg-neutral-200 dark:bg-neutral-700 px-1.5 py-0.5 rounded font-mono text-neutral-600 dark:text-neutral-300">{video.difficulty}</span>}
            <span className="text-xs font-bold text-blue-600 dark:text-blue-400 font-mono">{video.score?.toLocaleString()}</span>
            {clearTime && <span className="text-[10px] text-neutral-500 dark:text-neutral-400 font-mono">@{clearTime}</span>}
            {rankContext && <VideoRankStats video={video} context={rankContext} parties={rankParties} studentData={studentData} compositionTabs={compositionTabs} />}
          </div>

          {/* Upload date · channel (muted) */}
          <div className="flex min-w-0 items-center">
            <p className="flex min-w-0 items-baseline gap-1.5 text-[10px] text-neutral-400 dark:text-neutral-500">
              {uploadDateTime && <span className="shrink-0 whitespace-nowrap">{uploadDateTime}</span>}
              {uploadDateTime && video.channel_name && <span aria-hidden="true">·</span>}
              <span className="truncate" title={video.channel_name}>
                {video.channel_name}
              </span>
            </p>
          </div>

          {/* Title; on wider layouts the description button floats right after the last word: at the right edge of the last line if it fits, else on the next line.
              The title keeps the full width and is not line-clamped there (a clamp would cut a floated button that wraps below the last line). Narrow layout: button is in the party strip. */}
          <div className={card ? 'flex-1' : 'sm:flex-1'}>
            <div className={card ? 'max-h-36 overflow-hidden' : 'line-clamp-3 sm:line-clamp-none sm:max-h-36 sm:overflow-hidden'}>
              <a href={video.url} target="_blank" rel="noopener noreferrer">
                <VideoTitle title={video.title} dict={titleDict} className="inline" />
              </a>
              <span className={`float-right ml-2 ${card ? '' : 'hidden sm:block'}`}>
                {description.has && <DescriptionButton onClick={description.open} hasTactic={description.hasTactic} inline />}
              </span>
            </div>
          </div>

          {/* Without a party strip the narrow layout puts the description button under the title */}
          {!card && !hasVideoPartyInfo(video) && description.has && <div className="flex justify-end sm:hidden">{descriptionButton}</div>}
        </div>
      </div>

      {/* Student grades — full-width strip (mobile: below thumbnail; desktop: right under the info, extra card height stays below it) */}
      {hasVideoPartyInfo(video) && (
        <div
          className={`flex flex-col gap-1.5 ${
            card ? 'border-t border-neutral-200 px-3 pt-2 pb-3 dark:border-neutral-700' : 'mt-2 sm:mt-0 sm:border-t sm:border-neutral-200 sm:px-3 sm:pt-2 sm:pb-3 sm:dark:border-neutral-700'
          }`}
        >
          {partyGrades}
        </div>
      )}
      {description.dialog}
    </div>
  );
};
