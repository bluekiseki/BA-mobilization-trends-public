import {
  buildAutoIncomeModel,
  computeAutoIncome,
  summarizeItemSources,
  type AutoIncomeJob,
  type AutoIncomeModel,
  type AutoIncomeResult,
  type ItemSourceSummary,
} from '../features/event-planner/logic/eventAutoIncome';
import { fetchEventWithCatalog } from '../features/event-planner/logic/fetchEventData';
import type { SimBundle } from '../features/event-planner/sim/simDefs';
import type { EventData } from '../types/plannerData';
import { cdn } from '../utils/cdn';

export interface EventIncomeWorkerJob {
  /** Cache key of the job (its inputs serialized), echoed back with the result. */
  key: string;
  job: AutoIncomeJob;
}

/** Where one event yields an item, under the same model as the estimate. */
export interface EventItemSourcesJob {
  key: string;
  job: AutoIncomeJob;
  itemKey: string;
}

export type EventIncomeWorkerRequest = { type: 'run'; jobs: EventIncomeWorkerJob[] } | { type: 'sources'; jobs: EventItemSourcesJob[] };

export type EventIncomeWorkerResponse =
  { key: string; status: 'done'; result: AutoIncomeResult } | { key: string; status: 'sources'; result: ItemSourceSummary } | { key: string; status: 'error'; error: string };

const eventCache = new Map<number, Promise<EventData>>();
const simCache = new Map<number, Promise<SimBundle | null>>();

function loadEvent(eventId: number): Promise<EventData> {
  let request = eventCache.get(eventId);
  if (!request) {
    request = fetchEventWithCatalog(eventId);
    // A failed fetch is retried on the next request instead of being cached.
    request.catch(() => eventCache.delete(eventId));
    eventCache.set(eventId, request);
  }
  return request;
}

function loadSimBundle(eventId: number): Promise<SimBundle | null> {
  let request = simCache.get(eventId);
  if (!request) {
    // A missing bundle (404) is cached as none; a network error is retried on the next request.
    request = fetch(cdn(`/sim/${eventId}.json`))
      .then((response) => (response.ok ? response.json<SimBundle>() : null))
      .catch(() => {
        simCache.delete(eventId);
        return null;
      });
    simCache.set(eventId, request);
  }
  return request;
}

// Models by the job inputs they depend on, so the estimate and every item looked up in the same event share one build.
const MODEL_CACHE_SIZE = 24;
const modelCache = new Map<string, Promise<AutoIncomeModel>>();

function modelKey({ eventId, window, settings, bonusStudentIds, progress }: AutoIncomeJob): string {
  return JSON.stringify([eventId, window, settings.shopTypes, settings.highAreaFirst, bonusStudentIds, progress ?? null]);
}

function loadModel(job: AutoIncomeJob, eventData: EventData, bundle: SimBundle | null): Promise<AutoIncomeModel> {
  const key = modelKey(job);
  let model = modelCache.get(key);
  if (model) {
    // Refresh the entry's place so the least recently used model is dropped first.
    modelCache.delete(key);
  } else {
    model = Promise.resolve().then(() => buildAutoIncomeModel(eventData, bundle, job));
    model.catch(() => modelCache.delete(key));
  }
  modelCache.set(key, model);
  if (modelCache.size > MODEL_CACHE_SIZE) {
    const oldest = modelCache.keys().next().value;
    if (oldest !== undefined) modelCache.delete(oldest);
  }
  return model;
}

type QueuedJob = { kind: 'run'; entry: EventIncomeWorkerJob } | { kind: 'sources'; entry: EventItemSourcesJob };

// Only the newest job list of each kind matters: settings changed meanwhile make the older jobs stale. The page posts
// the jobs of every hook instance together (useAutoEventIncome), so a newer list never drops another view's jobs.
// Item lookups go first, since the item sheet waits on them.
let runQueue: EventIncomeWorkerJob[] = [];
let sourcesQueue: EventItemSourcesJob[] = [];
let running = false;
/** Key of the job being computed, so a list posted meanwhile does not queue it again. */
let current: string | null = null;

function nextJob(): QueuedJob | null {
  const sources = sourcesQueue.shift();
  if (sources) return { kind: 'sources', entry: sources };
  const run = runQueue.shift();
  return run ? { kind: 'run', entry: run } : null;
}

async function compute(next: QueuedJob): Promise<EventIncomeWorkerResponse> {
  const { job } = next.entry;
  const [eventData, bundle] = await Promise.all([loadEvent(job.eventId), loadSimBundle(job.eventId)]);
  const model = await loadModel(job, eventData, bundle);
  if (next.kind === 'sources') return { key: next.entry.key, status: 'sources', result: summarizeItemSources(model, job, next.entry.itemKey) };
  return { key: next.entry.key, status: 'done', result: computeAutoIncome(eventData, bundle, job, model) };
}

async function drain() {
  if (running) return;
  running = true;
  for (let next = nextJob(); next; next = nextJob()) {
    current = next.entry.key;
    try {
      self.postMessage((await compute(next)) satisfies EventIncomeWorkerResponse);
    } catch (error) {
      self.postMessage({ key: next.entry.key, status: 'error', error: error instanceof Error ? error.message : 'event-income-error' } satisfies EventIncomeWorkerResponse);
    }
  }
  current = null;
  running = false;
}

self.onmessage = ({ data }: MessageEvent<EventIncomeWorkerRequest>) => {
  if (data.type === 'sources') sourcesQueue = data.jobs.filter((job) => job.key !== current);
  else runQueue = data.jobs.filter((job) => job.key !== current);
  void drain();
};
