import { SERVERS, type Server } from './releaseDates';

// How thumbnails and summaries are shown: masked, masked until the pointer rests on them, or shown.
export const SPOILER_MODES = ['hide', 'hover', 'show'] as const;
export type SpoilerMode = (typeof SPOILER_MODES)[number];

export interface StorySettings {
  server: Server; // server whose release dates are shown first
  spoilers: SpoilerMode; // thumbnails and summaries
  episodeTotals: boolean; // show how many episodes a story has (ranges, totals); off by default because it hints at the plot's length
}

const KEY = 'story-settings';
const listeners = new Set<() => void>();
let cache: { raw: string | null; value: StorySettings | null } | null = null;

function read(): StorySettings | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    // Storage can be blocked; the choice then only lasts for this visit.
    return cache?.value ?? null;
  }
  if (cache && cache.raw === raw) return cache.value;
  let value: StorySettings | null = null;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (typeof parsed === 'object' && parsed !== null && 'server' in parsed && 'spoilers' in parsed) {
      const server = SERVERS.find((candidate) => candidate === parsed.server) ?? 'jp';
      // Saved before the hover mode existed, the choice was a boolean.
      const spoilers = typeof parsed.spoilers === 'boolean' ? (parsed.spoilers ? 'show' : 'hide') : SPOILER_MODES.find((mode) => mode === parsed.spoilers);
      if (spoilers) value = { server, spoilers, episodeTotals: 'episodeTotals' in parsed && parsed.episodeTotals === true };
    }
  } catch {
    value = null;
  }
  cache = { raw, value };
  return value;
}

function write(value: StorySettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    cache = { raw: null, value };
  }
  listeners.forEach((listener) => listener());
}

export const storySettingsStore = {
  read,
  write,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
