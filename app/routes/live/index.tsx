import { useState, useEffect, useMemo } from 'react';
import { data, useLoaderData, type LoaderFunctionArgs } from 'react-router';
import type { LastData, TimelineData } from '~/features/raid-stats/live/livetype';
import type { Student } from '~/types/data';
import { isTotalAssault } from '~/utils/raid/report';
import { useDataCacheJson } from '~/hooks/useDataCacheJson';
import RankScatterChart, { ScatterHeaderActions, type PredictionData } from '~/features/raid-stats/live/RankScatterChart';
import type { EliminationScoreModels, ScoreModel } from '~/features/raid-stats/live/scorePredictor';
import ScoreTimelineChart, { CutoffTitle } from '~/features/raid-stats/live/ScoreTimelineChart';
import TierAnalysisDashboard from '~/features/raid-stats/live/TierAnalysisDashboard';
import Top10Rankings from '~/features/raid-stats/live/Top10Rankings';
import MaxScoreTimelineChart, { MaxAxisToggle, MaxScoreTitle } from '~/features/raid-stats/live/MaxScoreTimelineChart';
import { useTranslation } from 'react-i18next';
import { formatDateToDayString } from '~/features/raid-stats/live/formatDateToDayString';
import { getLiveRaidInfo, getRaidSeasonPeriods } from '~/data/liveRaid';

import { getLocaleShortName, type Locale } from '~/utils/i18n/config';
import { createLinkHreflang, createMetaDescriptor } from '~/components/shell/head';
import { getMostDifficultLevel } from '~/components/raid/raidToString';
import { TerrainIconGameStyle, type Terrain } from '~/components/raid/teran';
import { lastdataURL, timelineURL, issuesURL } from '~/data/livedataServer.json';
import { LIVE_CACHE_CONTROL } from '~/utils/cacheControl';
import { getInstance } from '~/middleware/i18next';
import type { Route } from './+types';
import { cdn } from '~/utils/cdn';
import { env } from 'cloudflare:workers';
import { YouTubeSearchGenerator } from '~/features/raid-stats/common/YouTubeSearchGenerator';
import type { AppHandle } from '~/types/link';
import ContactButton from '~/components/shell/ContactButton';
import BugReportModal from '~/components/common/BugReportModal';
import { ExpandCard } from '~/features/raid-stats/live/ExpandCard';
import { NotesTip } from '~/components/common/NotesTip';
import { LiveVideoSection } from '~/features/raid-stats/live/LiveVideoSection';
import { PlatinumCutWidget } from '~/features/raid-stats/live/PlatinumCutWidget';
import { ScoreTimeConverter } from '~/features/raid-stats/live/ScoreTimeConverter';
import { countAbnormalRecords, filterAbnormalRecords } from '~/features/raid-stats/live/abnormalRecords';
import { toLocations } from '~/utils/raidLocation';

const RANKS_TO_PLOT = [
  1,
  ...Array(20)
    .fill(0)
    .map((_, i) => (1 + i) * 1000),
];

export function meta({ loaderData }: Route.MetaArgs) {
  const raidInfo = loaderData.raidInfos[0];
  const { pageTitle, siteTitle, description, raidType } = loaderData;

  if (raidInfo) {
    const raid = raidInfo;
    // const bosaType = raid.Type ? type_translation[raid.Type][locale] : undefined
    // const isRaid = isTotalAssault(raidInfo)
    return createMetaDescriptor(
      // ${raid.Id.replace(/\w/, 'S')}
      // `${raid.Boss} ${bosaType ? ' ' + bosaType : ''} - ${raidType} ${pageTitle}` + ' | ' + siteTitle,
      `${raid.Id.replace(/\w/, 'S')} ${raid.Boss} ${raidType} -  ${pageTitle}` + ' | ' + siteTitle,
      description,
      '/img/3.webp',
    );
  }

  const title = pageTitle + ' | ' + siteTitle;
  return [{ title }, { property: 'og:title', content: title }, { property: 'twitter:title', content: title }];
}

export async function loader({ context, request }: LoaderFunctionArgs) {
  const i18n = getInstance(context);
  const locale = i18n.language as Locale;
  const raidInfos = getLiveRaidInfo(locale);

  if (raidInfos.length == 0) {
    throw new Response('There is currently no raid in progress.', {
      status: 503,
    });
  }
  const isRaid = isTotalAssault(raidInfos[0]);

  // Extract Cloudflare environment variables (env) from context only once.
  // const env = (context as any).cloudflare?.env;

  // Check R2 first; if missing, request via fallbackUrl.
  // Not sure if it's actually faster. Existing ~600ms vs current 500~800ms range is similar.
  const fetchWithR2Fallback = async <T,>(filename: string, fallbackUrl: string) => {
    type R2Object = {
      json: () => Promise<T>;
    };
    type EnvWithBucket = {
      MY_BUCKET?: {
        get: (filename: string) => Promise<R2Object | null>;
      };
    };

    const typedEnv = env as EnvWithBucket;
    if (typedEnv.MY_BUCKET) {
      try {
        const r2Object = await typedEnv.MY_BUCKET.get(filename);
        if (r2Object !== null) {
          // console.log(`[HIT] Retrieved ${filename} from R2.`);
          return await r2Object.json();
        }
      } catch {
        // console.error(`[ERROR] Error querying R2 for ${filename}, falling back to original URL:`, error);
      }
    }

    // Call external URL only if the file is missing in R2 or an error occurred
    // console.log(`[MISS] Data not in R2. Fetching ${filename} from external URL.`);
    const res = await fetch(fallbackUrl);
    if (!res.ok) throw new Error(`Failed to fetch ${filename}`);
    return res.json() as unknown as T;
  };

  // Historical trajectory datasets for RankScatterChart/PlatinumCutWidget, synced to R2 via CI. Fetched
  // through the CDN_BUCKET binding, with a CDN URL fallback so it also works where the binding is empty
  // (e.g. local dev has no such R2 object). Non-critical: a miss just renders charts without the overlay.
  const fetchTrajectory = async (filename: string): Promise<unknown> => {
    try {
      const r2Object = await env.CDN_BUCKET?.get(`assets/data/jp/trajectory/${filename}`);
      if (r2Object) return await r2Object.json();
    } catch {
      // fall through to the CDN URL
    }
    try {
      // cdn() yields the CDN URL in production and a root-relative public/ path in dev (the leading slash keeps it from resolving under /ko/live).
      const res = await fetch(new URL(cdn(`/data/jp/trajectory/${filename}`), request.url));
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  };

  try {
    const [lastData, timelineData, totalAssaultTrajectories, eliminationRaidTrajectories, totalAssaultModel, eliminationRaidModel] = await Promise.all([
      fetchWithR2Fallback<LastData>('lastdata.json', lastdataURL),
      fetchWithR2Fallback<TimelineData>('timeline.json', timelineURL),
      fetchTrajectory('total_assault_trajectories.json'),
      fetchTrajectory('elimination_raid_trajectories.json'),
      fetchTrajectory('total_assault_model.json'),
      fetchTrajectory('elimination_raid_model.json'),
    ]);

    // lastData.time is GMT+0, but raidInfos[0].Date is a GMT+9 wall-clock string (see toGmt9DateString in data/liveRaid.ts).
    // Parse each with its own offset so both sides become correct Unix timestamps before comparing.
    const isDataStale = new Date(lastData.time.replace(' ', 'T') + 'Z') < new Date(raidInfos[0].Date.replace(' ', 'T') + '+09:00');

    // Pass data to components in JSON format.
    return data({
      locale,
      siteTitle: i18n.t('common:title'),
      pageTitle: i18n.t('dashboardIndex:liveBetaTitle'),
      description: i18n.t('liveDashboard:description'),
      raidType: isRaid ? i18n.t('game:raid') : i18n.t('game:eraid'),
      raidInfos,
      seasonPeriods: getRaidSeasonPeriods(isRaid ? 'raid' : 'eraid'),

      lastData,
      timelineData,
      totalAssaultTrajectories,
      eliminationRaidTrajectories,
      totalAssaultModel,
      eliminationRaidModel,
      dataAvailable: !isDataStale,
    });
  } catch (error) {
    console.error('Error in live dashboard loader:', error);
    throw new Response('Server error', { status: 500 });
  }
}

export function links() {
  return [...createLinkHreflang('/live')];
}

export function headers({}: Route.HeadersArgs) {
  if (process.env.NODE_ENV === 'production') return { 'Cache-Control': LIVE_CACHE_CONTROL };
}

export const handle: AppHandle = {
  preload: (data: unknown) => {
    // Create a link dynamically using the return value (data) of the root loader
    type LoaderData = { locale?: Locale };
    const SUPPORTED_LOCALES: Locale[] = ['en', 'ko', 'ja', 'zh-Hant'];
    const DEFAULT_LOCALE: Locale = 'en';
    const loaderData = data as LoaderData;
    const userLocale = loaderData?.locale;
    const locale: Locale = userLocale && SUPPORTED_LOCALES.includes(userLocale) ? userLocale : DEFAULT_LOCALE;
    // if (!data?.locale) return [];
    return [
      {
        rel: 'preload',
        href: cdn(`/w/v2/${getLocaleShortName(locale)}.students.bin`),
        as: 'fetch',
        crossOrigin: 'anonymous',
      },
      ...createLinkHreflang(`/live`),
    ];
  },
};

export default function LiveDashboardPage() {
  const {
    lastData: rawLastData,
    timelineData: rawTimelineData,
    raidInfos,
    seasonPeriods,
    dataAvailable,
    totalAssaultTrajectories,
    eliminationRaidTrajectories,
    totalAssaultModel,
    eliminationRaidModel,
  } = useLoaderData<typeof loader>();

  // Records the upstream provider flagged as suspected abnormal clears are hidden by default; users can opt in to show them.
  const [hideAbnormalRecords, setHideAbnormalRecords] = useState(true);
  const abnormalRecordCount = useMemo(() => countAbnormalRecords(rawLastData), [rawLastData]);
  const { lastData, timelineData } = useMemo(
    () => (hideAbnormalRecords ? filterAbnormalRecords(rawLastData, rawTimelineData) : { lastData: rawLastData, timelineData: rawTimelineData }),
    [hideAbnormalRecords, rawLastData, rawTimelineData],
  );
  // const [lastData, setLastData] = useState<LastData>(lastData_f as LastData);
  // const [timelineData, setTimelineData] = useState<TimelineData>(timelineData_f as any);

  const [studentData, setStudentData] = useState<Record<string, Student>>({});
  const fetchStudents = useDataCacheJson<Record<string, Student>>();
  const { t: t_d, i18n } = useTranslation('dashboardIndex');
  const { t } = useTranslation('liveDashboard');
  const { t: tg } = useTranslation('game');
  const { t: t_ui } = useTranslation('ui');
  const locale = i18n.language as Locale;
  const [isReady, setIsReady] = useState(false);
  const [isBugModalOpen, setIsBugModalOpen] = useState(false);

  useEffect(() => {
    console.log('useeffet');
    setIsReady(false);
    fetchStudents(cdn(`/w/v2/${getLocaleShortName(locale)}.students.bin`))
      .then((studentJson) => {
        setStudentData(studentJson);
        setIsReady(true);
      })
      .catch((err: unknown) => {
        console.error('Failed to load common data:', err);
        setIsReady(true);
      });
  }, [fetchStudents, locale]);

  const server = 'jp';
  // const raidInfos = LiveRaidInfos
  const isRaid = isTotalAssault(raidInfos[0]);

  if (!raidInfos) return <div className="p-8 text-center">Loading or Processing Data...</div>;

  const lastUpdateBlock = dataAvailable ? (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-neutral-500 dark:text-neutral-400">
      Last Update: <span className="font-medium text-neutral-800 dark:text-neutral-300">{formatDateToDayString(new Date(lastData.time.replace(' ', 'T') + 'Z'), raidInfos[0])}</span>
      <NotesTip label={t('service_discontinuation_notice')} notes={[t('service_discontinuation_notice'), t('irregular_update_notice')]} />
    </span>
  ) : null;
  const abnormalToggle =
    abnormalRecordCount > 0 ? (
      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
        <input type="checkbox" checked={hideAbnormalRecords} onChange={(e) => setHideAbnormalRecords(e.target.checked)} className="h-4 w-4 rounded accent-blue-500" />
        {t('hide_abnormal_records')}
        <span className="text-neutral-400 dark:text-neutral-500">({abnormalRecordCount})</span>
      </label>
    ) : null;

  return (
    <main className="px-4 py-2 sm:p-4 lg:p-8 space-y-4 bg-neutral-50 dark:bg-neutral-900">
      <header className="flex flex-col items-center gap-3 border-b border-neutral-200 pb-3 text-center dark:border-neutral-700 md:flex-row md:items-center md:justify-between md:gap-6 md:text-left">
        <div className="w-full min-w-0 md:w-auto md:justify-self-start">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">{t_d('liveBetaTitle')}</div>
          <div className="flex flex-col items-center gap-y-2 md:flex-row md:flex-wrap md:gap-x-3">
            <h1 className="text-3xl font-extrabold leading-tight text-neutral-900 dark:text-white">{raidInfos[0].Boss}</h1>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="inline-block rounded-full bg-ba-btn-blue px-2.5 py-0.5 text-xs font-semibold text-black">{(isRaid ? tg('raid') : tg('eraid')).replace(/Assault/gi, '').trim()}</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-neutral-200 px-2.5 py-0.5 text-xs font-semibold text-neutral-800 dark:bg-neutral-700 dark:text-neutral-200">
                {toLocations(raidInfos[0].Location).map((terrain) => (
                  <TerrainIconGameStyle key={terrain} terrain={terrain as Terrain} size={'1.2em'} />
                ))}
              </span>
              <span className="inline-block rounded-full bg-neutral-200 px-2.5 py-0.5 text-xs font-semibold text-neutral-800 dark:bg-neutral-700 dark:text-neutral-200">
                {getMostDifficultLevel(raidInfos[0])}
              </span>
              <YouTubeSearchGenerator raidInfo={raidInfos[0]} showType={raidInfos.every((v) => v.Type != undefined) ? raidInfos.map((v) => v.Type) : false} />
            </div>
          </div>
        </div>
        <div className="flex w-full flex-col gap-2 md:w-auto md:shrink-0">
          {dataAvailable && (
            <div className="flex flex-col items-center gap-1 md:items-end">
              {lastUpdateBlock}
              {abnormalToggle}
            </div>
          )}
          <div className={`text-left ${dataAvailable ? 'md:hidden' : 'md:w-80'}`}>
            <ScoreTimeConverter raidInfo={raidInfos[0]} server={server} />
          </div>
        </div>
      </header>

      {!dataAvailable && (
        <div className="py-4 text-center text-sm">
          <p className="font-medium text-neutral-700 dark:text-neutral-300">{t('data_unavailable_reason')}</p>
          <p className="mt-1 text-neutral-500 dark:text-neutral-400">{t('data_unavailable_status')}</p>
          <div className="mt-3 flex justify-center items-center gap-3">
            <ContactButton>
              <span className="px-3 py-1 text-xs border border-neutral-300 dark:border-neutral-600 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded cursor-pointer transition-colors whitespace-nowrap">
                {t('data_unavailable_contact_email')}
              </span>
            </ContactButton>
            <button
              onClick={() => setIsBugModalOpen(true)}
              className="px-3 py-1 text-xs border border-neutral-300 dark:border-neutral-600 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded transition-colors whitespace-nowrap"
            >
              {t('data_unavailable_contact_anon')}
            </button>
          </div>
        </div>
      )}
      {!dataAvailable && <PlatinumCutWidget raidInfos={raidInfos} isRaid={isRaid} totalAssaultTrajectories={totalAssaultTrajectories} eliminationRaidTrajectories={eliminationRaidTrajectories} />}

      {isBugModalOpen && <BugReportModal onClose={() => setIsBugModalOpen(false)} issuesURL={issuesURL} />}

      {dataAvailable && (
        <div className="divide-y divide-neutral-200 dark:divide-neutral-700">
          <ExpandCard
            title={t_ui('overview')}
            className="pt-0"
            actions={
              <div className="hidden w-72 md:block">
                <ScoreTimeConverter raidInfo={raidInfos[0]} server={server} inline />
              </div>
            }
          >
            {(expanded) => <TierAnalysisDashboard timelineData={timelineData} raidInfos={raidInfos} isRaid={isRaid} compact={!expanded} />}
          </ExpandCard>

          {isReady && (
            <>
              <div className="grid grid-cols-1 divide-y divide-neutral-200 dark:divide-neutral-700 lg:grid-cols-2 lg:divide-y-0">
                <ExpandCard title={t('platinum_tier_distribution')} className={isRaid ? 'lg:pr-4' : 'lg:col-span-2'} actions={<ScatterHeaderActions isRaid={isRaid} />}>
                  {(expanded) => (
                    <RankScatterChart
                      isRaid={isRaid}
                      lastData={lastData}
                      raidInfos={raidInfos}
                      seasonPeriods={seasonPeriods}
                      server={server}
                      totalAssaultTrajectories={totalAssaultTrajectories as PredictionData | null}
                      eliminationRaidTrajectories={eliminationRaidTrajectories as PredictionData | null}
                      totalAssaultModel={totalAssaultModel as ScoreModel | null}
                      eliminationRaidModel={eliminationRaidModel as EliminationScoreModels | null}
                      timelineData={timelineData}
                      compact={!expanded}
                    />
                  )}
                </ExpandCard>

                <ExpandCard
                  title={t_ui('ranking')}
                  className={isRaid ? 'lg:border-l lg:border-neutral-200 lg:pl-4 dark:lg:border-neutral-700' : 'lg:col-span-2 lg:border-t lg:border-neutral-200 dark:lg:border-neutral-700'}
                >
                  {(expanded) => <Top10Rankings isRaid={isRaid} lastData={lastData} raidInfos={raidInfos} server={server} studentData={studentData} compact={!expanded} />}
                </ExpandCard>

                <ExpandCard
                  title={<CutoffTitle title={t('ranking_cutoff_fluctuation')} isRaid={isRaid} raidInfos={raidInfos} />}
                  className="lg:border-t lg:border-neutral-200 lg:pr-4 dark:lg:border-neutral-700"
                >
                  {(expanded) => <ScoreTimelineChart isRaid={isRaid} timelineData={timelineData} ranksToPlot={RANKS_TO_PLOT} raidInfos={raidInfos} server={server} compact={!expanded} />}
                </ExpandCard>

                <ExpandCard
                  title={<MaxScoreTitle title={t('highscore_change_by_difficulty')} isRaid={isRaid} raidInfos={raidInfos} />}
                  actions={isRaid ? <MaxAxisToggle /> : undefined}
                  className="lg:border-l lg:border-t lg:border-neutral-200 lg:pl-4 dark:lg:border-neutral-700"
                >
                  {(expanded) => <MaxScoreTimelineChart isRaid={isRaid} timelineData={rawTimelineData} hideAbnormal={hideAbnormalRecords} raidInfos={raidInfos} server={server} compact={!expanded} />}
                </ExpandCard>
              </div>
            </>
          )}
        </div>
      )}

      <LiveVideoSection raidInfos={raidInfos} studentData={studentData} />
    </main>
  );
}
