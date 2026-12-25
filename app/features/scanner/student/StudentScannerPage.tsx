import { useReducer, useRef, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams, Link } from 'react-router';
import { RiUserSearchLine } from 'react-icons/ri';
import { HiOutlineComputerDesktop } from 'react-icons/hi2';
import { FaArrowLeft, FaCheck } from 'react-icons/fa';
import { PageHeader } from '~/components/ui/PageHeader';
import { ScanProgressPanel } from '~/components/common/ScanProgressPanel';
import { LogPanel } from '~/features/scanner/core/LogPanel';
import { DataCollectionBanner } from '~/features/scanner/core/DataCollectionBanner';
import { DesktopNotice } from '~/features/scanner/core/DesktopNotice';
import { DropZone } from '~/features/scanner/core/DropZone';
import { shouldAutoLoadModels } from '~/features/scanner/core/deviceDetect.client';
import { canShareScreen, useStreamVideo } from '~/features/scanner/core/screenShare';
import type { ModelLoadPhase, ScanPhase, LogEntry } from '~/features/scanner/core/types';
import type { Locale } from '~/utils/i18n/config';
import { getLocaleShortName } from '~/utils/i18n/config';
import { cdn } from '~/utils/cdn';
import type { StudentData } from '~/types/plannerData';
import { loadAllModels, isModelsLoaded } from '~/features/scanner/student/extractClient';
import { processImages, processVideoBatch, processLiveStream, type BatchScanRunner, type LiveCapture, type LiveStatus, type StudentScanCallbacks } from '~/features/scanner/student/pipeline.client';
import type { DecoderMode } from '~/features/scanner/student/pipeline/video';
import { toStudentRecords } from '~/features/scanner/student/studentDatabase';
import { mergeReviewRow } from '~/features/scanner/student/buildReviewRows';
import { applyReviewRows } from '~/features/scanner/student/applyReviewRows';
import { runAsync } from '~/utils/runAsync';
import type { StudentResult, StudentCurrent } from '~/features/scanner/student/types';
import type { StudentReviewRow } from '~/features/scanner/student/reviewTypes';
import { ResultsReviewTable } from './ResultsReviewTable';
import { ApplySuccessDialog } from '~/features/scanner/core/ApplySuccessDialog';
import { uploadScannerSource } from '~/features/scanner/core/r2Upload.client';
import { Button } from '~/components/ui/Button';

const STUDENT_SCANNER_MODEL_VERSION = 'student-v1';
// Total download size in MB (uncompressed): icons 6.7 + portrait histograms 4.4 + embed model 9.9 + OCR model 21.2
// + embeddings 5.8 + misc 0.1 + ORT wasm 28.3. The libav fallback (~3.1) and lazy student_collection.json (6.2) are excluded.
const TOTAL_SIZE_MB = 76;

interface State {
  loadPhase: ModelLoadPhase;
  loadStep: string;
  loadPercent: number;
  scanPhase: ScanPhase;
  scanStep: string;
  scanPercent: number;
  videoFile: File | null;
  results: StudentResult[];
  reviewRows: StudentReviewRow[];
  logEntries: LogEntry[];
  logVisible: boolean;
  allowDataCollection: boolean;
  consentDismissed: boolean;
  startTime: number;
}

type Action =
  | { type: 'LOAD_START' }
  | { type: 'LOAD_PROGRESS'; step: string; percent: number }
  | { type: 'MODELS_READY' }
  | { type: 'MODELS_ERROR'; msg: string }
  | { type: 'SCAN_START'; file: File | null }
  | { type: 'SCAN_PROGRESS'; step: string; percent: number }
  | { type: 'SCAN_RESULT'; result: StudentResult; rows: StudentReviewRow[] }
  | { type: 'SCAN_COMPLETE' }
  | { type: 'SCAN_ERROR'; msg: string }
  | { type: 'SCAN_RESET'; prevUrls: string[] }
  | { type: 'UPDATE_REVIEW_ROWS'; rows: StudentReviewRow[] }
  | { type: 'LOG'; message: string; level?: LogEntry['level'] }
  | { type: 'TOGGLE_LOG' }
  | { type: 'SET_CONSENT'; allow: boolean }
  | { type: 'DISMISS_CONSENT' };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'LOAD_START':
      return { ...state, loadPhase: 'loading' };
    case 'LOAD_PROGRESS':
      return { ...state, loadPhase: 'loading', loadStep: action.step, loadPercent: action.percent };
    case 'MODELS_READY':
      return { ...state, loadPhase: 'ready', loadPercent: 100 };
    case 'MODELS_ERROR':
      return { ...state, loadPhase: 'error', logEntries: [...state.logEntries, { time: Date.now(), level: 'error', message: action.msg }] };
    case 'SCAN_START':
      return { ...state, scanPhase: 'scanning', videoFile: action.file, results: [], reviewRows: [] };
    case 'SCAN_PROGRESS':
      return { ...state, scanPhase: 'scanning', scanStep: action.step, scanPercent: action.percent };
    case 'SCAN_RESULT':
      return { ...state, results: [...state.results, action.result], reviewRows: action.rows };
    case 'SCAN_COMPLETE':
      return { ...state, scanPhase: 'done' };
    case 'SCAN_ERROR':
      return { ...state, scanPhase: 'error', logEntries: [...state.logEntries, { time: Date.now(), level: 'error', message: action.msg }] };
    case 'SCAN_RESET':
      for (const url of action.prevUrls) URL.revokeObjectURL(url);
      return { ...state, scanPhase: 'idle', videoFile: null, results: [], reviewRows: [] };
    case 'UPDATE_REVIEW_ROWS':
      return { ...state, reviewRows: action.rows };
    case 'LOG':
      return { ...state, logEntries: [...state.logEntries, { time: Date.now(), level: action.level ?? 'info', message: action.message }] };
    case 'TOGGLE_LOG':
      return { ...state, logVisible: !state.logVisible };
    case 'SET_CONSENT':
      return { ...state, allowDataCollection: action.allow, consentDismissed: true };
    case 'DISMISS_CONSENT':
      return { ...state, consentDismissed: true };
    default:
      return state;
  }
}

const INITIAL: State = {
  loadPhase: 'idle',
  loadStep: '',
  loadPercent: 0,
  scanPhase: 'idle',
  scanStep: '',
  scanPercent: 0,
  videoFile: null,
  results: [],
  reviewRows: [],
  logEntries: [],
  logVisible: true,
  allowDataCollection: false,
  consentDismissed: false,
  startTime: Date.now(),
};

export function StudentScannerPage() {
  const { t, i18n } = useTranslation('planner', { keyPrefix: 'studentScanner' });
  const { t: tPlanner } = useTranslation('planner');
  const { t: tItemScanner } = useTranslation('planner', { keyPrefix: 'itemScanner' });
  const { t: t_ui } = useTranslation('ui');
  const { t: tShare } = useTranslation('planner', { keyPrefix: 'itemScannerV2' });
  // Screen sharing is desktop-only; decided after mount so server and first client render match.
  const [canShare, setCanShare] = useState(false);
  const [liveStream, setLiveStream] = useState<MediaStream | null>(null);
  const [liveStatus, setLiveStatus] = useState<LiveStatus | null>(null);
  useEffect(() => {
    setCanShare(canShareScreen());
  }, []);
  // Decoder reported by the pipeline once a video scan has picked one; null before that.
  const [decoderMode, setDecoderMode] = useState<DecoderMode | null>(null);
  const decoderLabel = decoderMode === 'webcodecs' ? 'WebCodecs' : decoderMode === 'libav' ? 'libav.js' : decoderMode === 'compat' ? '<video>' : '-';
  const [state, dispatch] = useReducer(reducer, {
    ...INITIAL,
    loadPhase: isModelsLoaded() ? 'ready' : 'idle',
    startTime: Date.now(),
  });

  const [searchParams] = useSearchParams();
  const [appliedCount, setAppliedCount] = useState<number | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  // Only accept an internal relative path — this comes from the URL, so guard against an
  // open-redirect-style value (e.g. a protocol-relative "//evil.com").
  const returnToRaw = searchParams.get('returnTo');
  const returnTo = returnToRaw && returnToRaw.startsWith('/') && !returnToRaw.startsWith('//') ? returnToRaw : null;

  const [allStudents, setAllStudents] = useState<StudentData | null>(null);
  const scanningRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  // Mirrors state.reviewRows/results synchronously so the per-frame onResult callback merges against latest rows, not a stale closure; also fixes unmount cleanup only seeing initial state.
  const reviewRowsRef = useRef<StudentReviewRow[]>([]);
  const resultsRef = useRef<StudentResult[]>([]);

  useEffect(() => {
    const locale = i18n.language as Locale;
    void (async () => {
      const studentsRes = await fetch(cdn(`/schaledb.com/${getLocaleShortName(locale)}.students.min.json`));
      const students: StudentData = await studentsRes.json();
      setAllStudents(students);
    })();
  }, [i18n.language]);

  useEffect(() => {
    if (!isModelsLoaded() && shouldAutoLoadModels()) void startLoading();
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      for (const r of resultsRef.current) URL.revokeObjectURL(r.previewUrl);
    };
  }, []);

  useEffect(() => {
    if (state.scanPhase !== 'scanning') return;
    const handler = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [state.scanPhase]);

  function log(message: string, level: LogEntry['level'] = 'info') {
    dispatch({ type: 'LOG', message, level });
  }

  async function startLoading() {
    dispatch({ type: 'LOAD_START' });
    try {
      await loadAllModels(
        (step, percent) => dispatch({ type: 'LOAD_PROGRESS', step, percent }),
        (msg) => log(msg),
        {
          loadingData: t_ui('loadingModelData'),
          loadingClassifier: t('loadingEquipmentClassifier'),
          loadingOcr: t('loadingTextRecognitionModel'),
          ready: t_ui('loadReady'),
        },
      );
      dispatch({ type: 'MODELS_READY' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // Also to the console, so the page smoke test (scripts/smoke-pages.mjs) sees a failure shown only on screen.
      console.error(err);
      dispatch({ type: 'MODELS_ERROR', msg });
      log(msg, 'error');
    }
  }

  // Called once per recognized frame, live as the scan runs — merges into the review table
  // immediately instead of waiting for the whole video to finish.
  function handleResult(result: StudentResult) {
    resultsRef.current = [...resultsRef.current, result];
    const { rows, duplicate } = mergeReviewRow(reviewRowsRef.current, result, allStudents ?? {});
    reviewRowsRef.current = rows;
    dispatch({ type: 'SCAN_RESULT', result, rows });
    if (duplicate) log(`Merged duplicate detection${result.student ? ` for ${result.student.name}` : ''}`);
  }

  function handleFiles(fileList: File[]) {
    const first = fileList[0];
    if (!first) return;
    // Empty file.type = unknown container (e.g. .mkv from a drag-drop) → treat as video.
    // A video is scanned on its own; screenshots are batched.
    const isVideo = first.type.startsWith('video/') || first.type === '';
    const files = isVideo ? [first] : fileList.filter((f) => f.type.startsWith('image/'));
    void runScan(files, isVideo ? processVideoBatch : processImages);
  }

  function scanCallbacks(): StudentScanCallbacks {
    return {
      onLog: log,
      onProgress: (step, percent) => dispatch({ type: 'SCAN_PROGRESS', step, percent }),
      onResult: handleResult,
      onDecoderMode: setDecoderMode,
      onLiveStatus: setLiveStatus,
      progressMessages: {
        fastDecode: (current, duration, candidates) => t('progressFastDecode', { current, duration, candidates }),
        softwareDecode: (current, duration, candidates) => t('progressSoftwareDecode', { current, duration, candidates }),
        softwareFallback: t('progressSoftwareFallback'),
        compatDecode: (current, duration, candidates) => t('progressCompatDecode', { current, duration, candidates }),
        compatFallback: t('progressCompatFallback'),
        layoutSample: (current, total) => t('progressLayoutSample', { current, total }),
        deduplicate: (current, total) => t('progressDeduplicate', { current, total }),
        deduplicateRejected: (rejected, current, total) => t('progressDeduplicateRejected', { rejected, current, total }),
        analyzingFrame: (current, total) => t('progressAnalyzingFrame', { current, total }),
        analyzingImage: (current, total) => t('progressAnalyzingImage', { current, total }),
      },
    };
  }

  async function runScan(files: File[], runner: BatchScanRunner) {
    if (scanningRef.current || files.length === 0) return;
    if (!allStudents) {
      log('Student roster is still loading — try again in a moment.', 'warn');
      return;
    }
    scanningRef.current = true;
    reviewRowsRef.current = [];
    resultsRef.current = [];
    dispatch({ type: 'SCAN_START', file: files[0] });

    if (import.meta.env.DEV && new URLSearchParams(location.search).has('mock')) {
      for (const result of MOCK_RESULTS) handleResult(result);
      dispatch({ type: 'SCAN_COMPLETE' });
      scanningRef.current = false;
      return;
    }

    if (state.allowDataCollection) {
      for (const file of files) {
        void uploadScannerSource(file, { source: 'student', modelVersion: STUDENT_SCANNER_MODEL_VERSION }).then((uploaded) => {
          log(uploaded ? `Shared ${file.name} for scanner improvement.` : `Could not share ${file.name}.`, uploaded ? 'info' : 'warn');
        });
      }
    }

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const database = toStudentRecords(allStudents);
      await runner(files, database, scanCallbacks(), controller.signal);
      dispatch({ type: 'SCAN_COMPLETE' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      dispatch({ type: 'SCAN_ERROR', msg });
      log(msg, 'error');
    } finally {
      abortRef.current = null;
      scanningRef.current = false;
    }
  }

  async function handleShare() {
    if (scanningRef.current) return;
    if (!allStudents) {
      log('Student roster is still loading — try again in a moment.', 'warn');
      return;
    }
    let stream: MediaStream;
    try {
      // Ask for the screen's native pixels: without a size some browsers (Firefox) capture scaled down,
      // which leaves the student UI badges too small to locate.
      const width = Math.round(window.screen.width * window.devicePixelRatio);
      const height = Math.round(window.screen.height * window.devicePixelRatio);
      stream = await navigator.mediaDevices.getDisplayMedia({ video: { width: { ideal: width }, height: { ideal: height } }, audio: false });
    } catch (cause) {
      // Dismissing the picker is not an error.
      const dismissed = cause instanceof DOMException && (cause.name === 'AbortError' || cause.name === 'NotAllowedError');
      if (!dismissed) log(cause instanceof Error ? cause.message : String(cause), 'warn');
      return;
    }
    scanningRef.current = true;
    reviewRowsRef.current = [];
    resultsRef.current = [];
    dispatch({ type: 'SCAN_START', file: null });
    const controller = new AbortController();
    abortRef.current = controller;
    // Ending the share from the browser UI stops the capture the same way as the stop button.
    stream.getVideoTracks().forEach((track) => track.addEventListener('ended', () => controller.abort(), { once: true }));
    // Release the capture right away on stop; queued frames are still processed afterwards.
    controller.signal.addEventListener('abort', () => stream.getTracks().forEach((track) => track.stop()), { once: true });
    setLiveStatus(null);
    setLiveStream(stream);
    try {
      await processLiveStream(stream, toStudentRecords(allStudents), scanCallbacks(), controller.signal);
      dispatch({ type: 'SCAN_COMPLETE' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      dispatch({ type: 'SCAN_ERROR', msg });
      log(msg, 'error');
    } finally {
      stream.getTracks().forEach((track) => track.stop());
      setLiveStream(null);
      setLiveStatus(null);
      abortRef.current = null;
      scanningRef.current = false;
    }
  }

  function handleCancel() {
    abortRef.current?.abort();
  }

  function updateRow(index: number, patch: Partial<StudentReviewRow>) {
    const rows = state.reviewRows.map((row, i) => (i === index ? { ...row, ...patch } : row));
    reviewRowsRef.current = rows;
    dispatch({ type: 'UPDATE_REVIEW_ROWS', rows });
  }

  function handleEditField(index: number, field: keyof Omit<StudentCurrent, 'equipment' | 'potential' | 'affectionExp' | 'eleph'>, value: number) {
    const row = state.reviewRows[index];
    updateRow(index, { recognized: { ...row.recognized, [field]: value }, edited: true });
  }

  function handleEditStarUw(index: number, star: number, uw: number) {
    const row = state.reviewRows[index];
    updateRow(index, {
      recognized: {
        ...row.recognized,
        star,
        uw,
        uwLevel: uw === 0 ? 1 : row.recognized.uwLevel,
      },
      edited: true,
    });
  }

  function handleEditEquipment(index: number, slot: number, value: number) {
    const row = state.reviewRows[index];
    const equipment = [...row.recognized.equipment] as [number | null, number | null, number | null];
    equipment[slot] = value;
    updateRow(index, { recognized: { ...row.recognized, equipment }, edited: true });
  }

  function handleEditPotential(index: number, key: keyof StudentCurrent['potential'], value: number) {
    const row = state.reviewRows[index];
    updateRow(index, { recognized: { ...row.recognized, potential: { ...row.recognized.potential, [key]: value } }, edited: true });
  }

  function handleResetReview(index: number) {
    const row = state.reviewRows[index];
    updateRow(index, { recognized: structuredClone(row.detected), edited: false });
  }

  async function handleApply() {
    setIsApplying(true);
    try {
      // Deferred to the next tick so React can paint the spinner before the sync,
      // store-heavy applyReviewRows work blocks the main thread.
      const count = await runAsync(() => applyReviewRows(state.reviewRows));
      if (count === 0) return;
      // The review table reads plan state straight from the store, so the applied changes
      // collapse the before/after diff on their own — no need to rewrite the rows here.
      log(tPlanner('dataExchange.msgAppliedOwn', { count }));
      setAppliedCount(count);
    } finally {
      setIsApplying(false);
    }
  }

  const { loadPhase, loadStep, loadPercent, scanPhase, scanStep, scanPercent } = state;
  const hasReviewRows = state.reviewRows.length > 0;

  return (
    <div className="p-2 sm:p-3">
      {returnTo && (
        <Link to={returnTo} className="inline-flex items-center gap-1.5 text-sm text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 mb-2">
          <FaArrowLeft className="text-xs" />
          {tItemScanner('backButton')}
        </Link>
      )}
      <PageHeader icon={<RiUserSearchLine />} title={t('title')} badge={tItemScanner('beta')} description={t('description')} />

      <DesktopNotice />

      <LogPanel entries={state.logEntries} visible={state.logVisible} onToggle={() => dispatch({ type: 'TOGGLE_LOG' })} startTime={state.startTime} translationKeyPrefix="itemScanner" />

      <DataCollectionBanner allowDataCollection={state.allowDataCollection} onToggle={(allow) => dispatch({ type: 'SET_CONSENT', allow })} translationKeyPrefix="studentScanner" />

      {loadPhase === 'loading' && <ScanProgressPanel step={loadStep} percent={loadPercent} />}
      {scanPhase === 'scanning' && liveStream && <LiveScanPanel stream={liveStream} status={liveStatus} rows={state.reviewRows} onStop={handleCancel} stopLabel={tShare('stopShare')} />}
      {scanPhase === 'scanning' && !liveStream && (
        <div className="mb-3 space-y-1">
          <ScanProgressPanel step={scanStep} percent={Math.round(scanPercent)} />
          <Button onClick={handleCancel}>{t_ui('cancel')}</Button>
        </div>
      )}

      {loadPhase !== 'ready' && loadPhase !== 'loading' && (
        <div className="mb-3 rounded border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/50 p-3 sm:p-4 space-y-3">
          <div className="space-y-2">
            <button
              onClick={() => void startLoading()}
              className="rounded px-4 py-1.5 text-sm font-semibold text-neutral-900 transition-colors hover:opacity-90"
              style={{ backgroundColor: 'var(--color-ba-btn-blue)' }}
            >
              {tItemScanner('loadModels')} {tItemScanner('loadModelsSize', { size: TOTAL_SIZE_MB })}
            </button>
            {loadPhase === 'error' && <p className="text-xs text-red-400">{tItemScanner('loadError')}</p>}
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-600">{t('modelInfo', { size: TOTAL_SIZE_MB })}</p>
          <p className="text-xs text-neutral-500 dark:text-neutral-600">
            {t('technicalInfo', { decoder: decoderLabel })}{' '}
            <a href="https://github.com/microsoft/onnxruntime" target="_blank" rel="noopener noreferrer" className="underline hover:text-neutral-600 dark:hover:text-neutral-500">
              {tItemScanner('onnxRuntime')}
            </a>
          </p>
        </div>
      )}

      {loadPhase !== 'loading' && scanPhase !== 'scanning' && (
        <DropZone
          disabled={loadPhase !== 'ready' || !allStudents}
          disabledLabel={loadPhase === 'ready' && !allStudents ? t('loadingRosterLabel') : tItemScanner('dropZoneDisabled')}
          accept="image/*,video/*"
          multiple
          translationKeyPrefix="studentScanner"
          exampleSrc={cdn('/student-scanner/example-scan.mp4')}
          onFiles={handleFiles}
          onRejected={() => log(t('unsupportedFile'), 'warn')}
          // Once ready, files and screen share are two buttons of one input, as in the item scanner.
          compact={
            loadPhase === 'ready' && allStudents
              ? {
                  title: t('uploadTitle'),
                  hint: t('exampleCaption'),
                  label: tShare('files'),
                  rejected: t('unsupportedFile'),
                  caption: canShare ? t('shareHint') : undefined,
                  secondaryAction: canShare ? (
                    <Button onClick={() => void handleShare()} size="md">
                      <HiOutlineComputerDesktop className="size-4" aria-hidden />
                      {tShare('share')}
                    </Button>
                  ) : undefined,
                }
              : undefined
          }
        />
      )}

      {hasReviewRows && (
        <div className="mt-2 sm:mt-4">
          <h2 className="text-base font-semibold text-neutral-800 dark:text-neutral-200 mb-2 sm:mb-3">
            {t('resultsTitle')}
            <span className="ml-2 text-sm font-normal text-neutral-500">{t('resultsCount', { count: state.reviewRows.length })}</span>
          </h2>
          <ResultsReviewTable
            rows={state.reviewRows}
            onToggleApply={(index) => updateRow(index, { apply: !state.reviewRows[index].apply })}
            onEditField={handleEditField}
            onEditStarUw={handleEditStarUw}
            onEditEquipment={handleEditEquipment}
            onEditPotential={handleEditPotential}
            onReset={handleResetReview}
            onApply={() => void handleApply()}
            isApplying={isApplying}
          />
        </div>
      )}
      {appliedCount !== null && (
        <ApplySuccessDialog
          title={tPlanner('dataExchange.applyData')}
          description={tPlanner('dataExchange.msgAppliedOwn', { count: appliedCount })}
          stayLabel={tPlanner('common.continueReview')}
          doneLabel={t_ui('done')}
          returnTo={returnTo}
          onClose={() => setAppliedCount(null)}
        />
      )}
    </div>
  );
}

// Below this capture width the student UI badges get too small to locate reliably (seen with
// Firefox, which captures a Retina screen at half the pixels).
const LIVE_MIN_CAPTURE_WIDTH = 1200;

type LiveTone = 'neutral' | 'info' | 'warn' | 'success' | 'danger';
// Text colour per state, so the state reads at a glance from beside the game window.
const LIVE_TONE_CLASS: Record<LiveTone, { dot: string; text: string }> = {
  neutral: { dot: 'bg-neutral-400', text: 'text-neutral-600 dark:text-neutral-300' },
  info: { dot: 'bg-blue-500', text: 'text-blue-600 dark:text-blue-400' },
  warn: { dot: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400' },
  success: { dot: 'bg-green-500', text: 'text-green-600 dark:text-green-400' },
  danger: { dot: 'bg-red-500', text: 'text-red-600 dark:text-red-400' },
};

// One message telling the user what to do now. A capture is the cue to swipe on; recognition
// runs behind it and is shown per capture in the strip.
type LiveMessageKey = 'liveWaiting' | 'liveMoving' | 'liveSettling' | 'liveCaptured';
function liveMessage(status: LiveStatus | null): { tone: LiveTone; key: LiveMessageKey; done?: boolean } {
  if (status?.capture === 'moving') return { tone: 'neutral', key: 'liveMoving' };
  if (status?.capture === 'settling') return { tone: 'warn', key: 'liveSettling' };
  if (status?.capture === 'held') return { tone: 'success', key: 'liveCaptured', done: true };
  return { tone: 'neutral', key: 'liveWaiting' };
}

function CaptureTile({ capture }: { capture: LiveCapture }) {
  const { t } = useTranslation('planner', { keyPrefix: 'studentScanner' });
  const { outcome } = capture;
  const label =
    capture.state === 'queued'
      ? { tone: 'neutral' as const, text: t('liveQueued') }
      : capture.state === 'recognizing' || !outcome
        ? { tone: 'info' as const, text: t('liveRecognizing') }
        : outcome.kind === 'recognized'
          ? { tone: 'success' as const, text: outcome.name }
          : outcome.kind === 'unmatched'
            ? { tone: 'danger' as const, text: t('liveUnmatched') }
            : { tone: 'warn' as const, text: t('liveNotStudent') };
  return (
    <li className="flex w-28 shrink-0 flex-col gap-0.5">
      <img src={capture.url} alt="" className="h-16 w-28 rounded bg-neutral-900 object-cover" />
      <span className={`flex h-4 items-center gap-1 text-xs ${LIVE_TONE_CLASS[label.tone].text}`}>
        {capture.state === 'recognizing' && <span className="inline-block size-3 shrink-0 animate-spin rounded-full border-2 border-current/30 border-t-current" aria-hidden />}
        <span className="truncate" title={label.text}>
          {label.text}
        </span>
      </span>
    </li>
  );
}

// Preview at half width beside the current state, so the review table below stays close.
function LiveScanPanel({ stream, status, rows, onStop, stopLabel }: { stream: MediaStream; status: LiveStatus | null; rows: StudentReviewRow[]; onStop: () => void; stopLabel: string }) {
  // Counted from the review rows (duplicates already merged) so it adds up to the table header.
  const recognized = rows.filter((row) => row.studentId !== null).length;
  const { t } = useTranslation('planner', { keyPrefix: 'studentScanner' });
  const message = liveMessage(status);
  const tone = LIVE_TONE_CLASS[message.tone];
  const text = t(message.key);
  const video = useStreamVideo(stream);
  return (
    <div className="mb-3 flex flex-col gap-3 rounded border border-neutral-200 dark:border-neutral-700 p-3 sm:flex-row sm:items-center">
      <video ref={video} autoPlay muted playsInline className="aspect-video w-full shrink-0 rounded bg-neutral-900 object-contain sm:w-1/2" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div role="status" aria-live="polite" className={`flex h-7 items-center gap-2 text-lg font-semibold ${tone.text}`}>
          {message.done && <FaCheck className="size-4 shrink-0" aria-hidden />}
          {!message.done && <span className={`size-2.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden />}
          <span className="truncate" title={text}>
            {text}
          </span>
        </div>
        <p className="text-sm tabular-nums text-neutral-700 dark:text-neutral-300">{t('liveCount', { recognized, unmatched: rows.length - recognized, queued: status?.pending ?? 0 })}</p>
        {status?.size && status.size.width < LIVE_MIN_CAPTURE_WIDTH && (
          <p className="text-sm text-amber-600 dark:text-amber-400">{t('liveLowResolution', { width: status.size.width, height: status.size.height })}</p>
        )}
        {/* Height reserved even when empty so the panel does not jump on the first capture. */}
        <ul className="mt-1 flex h-21 gap-2 overflow-hidden">
          {status?.captures.map((capture) => (
            <CaptureTile key={capture.id} capture={capture} />
          ))}
        </ul>
      </div>
      <Button onClick={onStop} size="md" className="shrink-0 self-start sm:self-center">
        {stopLabel}
      </Button>
    </div>
  );
}

const MOCK_RESULTS: StudentResult[] = [
  {
    frameIndex: 0,
    time: 1.2,
    previewUrl: '',
    sourceSize: { width: 1, height: 1 },
    reviewOverlay: [],
    student: { id: 10000, name: 'Mock Student', confidence: 0.92 },
    candidates: 1,
    Cover: false,
    current: {
      level: 87,
      star: 5,
      uw: 2,
      uwLevel: 30,
      ex: 5,
      normal: 8,
      passive: 10,
      sub: 8,
      affection: 30,
      affectionExp: 0,
      eleph: 0,
      equipment: [7, 7, 6],
      gear: 1,
      potential: { hp: 15, atk: 12, heal: 0 },
    },
    raw: {
      skills: {
        ex: { raw: 'MAX', max: true, level: null },
        normal: { raw: '8', max: false, level: 8 },
        passive: { raw: 'MAX', max: true, level: null },
        sub: { raw: '8', max: false, level: 8 },
      },
      equipment: [
        { type: 'Hat', tier: 7, raw: 'T7' },
        { type: 'Gloves', tier: 7, raw: 'T7' },
        { type: 'Watch', tier: 6, raw: 'T6' },
      ],
      gear: { equipped: true, raw: 'T1' },
      potential: { hp: '15', attack: '12', defense: '', heal: '0' },
    },
    debug: { bulletType: 'Explosion', armorType: 'LightArmor', position: 'Back', positionRaw: 'BACK', squadType: 'Main', terrain: ['A', 'B', 'D'], terrainConflict: false, layout: 'voted' },
  },
  {
    frameIndex: 1,
    time: 4.6,
    previewUrl: '',
    sourceSize: { width: 1, height: 1 },
    reviewOverlay: [],
    student: null,
    candidates: 0,
    Cover: false,
    current: {
      level: null,
      star: null,
      uw: null,
      uwLevel: null,
      ex: null,
      normal: null,
      passive: null,
      sub: null,
      affection: null,
      affectionExp: 0,
      eleph: 0,
      equipment: [null, null, null],
      gear: null,
      potential: { hp: null, atk: null, heal: null },
    },
    raw: {
      skills: {
        ex: { raw: '', max: false, level: null },
        normal: { raw: '', max: false, level: null },
        passive: { raw: '', max: false, level: null },
        sub: { raw: '', max: false, level: null },
      },
      equipment: [],
      gear: { equipped: null, raw: '' },
      potential: { hp: '', attack: '', defense: '', heal: '' },
    },
    debug: { terrainConflict: false, layout: 'per-frame' },
  },
];
