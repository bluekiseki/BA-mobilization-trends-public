// Play history of the jukebox: drives both the previous/next buttons and the 'unique' playback mode.
export interface PlayHistory {
  /** Played track ids in play order. */
  ids: string[];
  /** Position of the current track in `ids`; -1 before anything plays. */
  index: number;
  /** Start of the current 'unique' round: tracks from here on are not picked again until the round ends. */
  roundStart: number;
}

export const EMPTY_HISTORY: PlayHistory = { ids: [], index: -1, roundStart: 0 };

/**
 * Plays a new track. Nothing is ever dropped, so played tracks stay in the round.
 * When stepped back, the current track is appended again first, so previous returns to it before older tracks.
 */
export function pushTrack(history: PlayHistory, id: string): PlayHistory {
  const current = history.ids[history.index];
  if (current === id) return history;
  const isSteppedBack = history.index < history.ids.length - 1;
  const ids = isSteppedBack && current !== undefined ? [...history.ids, current, id] : [...history.ids, id];
  return { ...history, ids, index: ids.length - 1 };
}

export function previousId(history: PlayHistory): string | undefined {
  return history.index > 0 ? history.ids[history.index - 1] : undefined;
}

export function nextId(history: PlayHistory): string | undefined {
  return history.ids[history.index + 1];
}

export function stepBack(history: PlayHistory): PlayHistory {
  return history.index > 0 ? { ...history, index: history.index - 1 } : history;
}

export function stepForward(history: PlayHistory): PlayHistory {
  return history.index < history.ids.length - 1 ? { ...history, index: history.index + 1 } : history;
}

/**
 * Starts a new 'unique' round from the current track. When stepped back, the tracks ahead of the cursor
 * belong to the old round, so the round starts at the end where the next push appends the current track.
 */
export function startRound(history: PlayHistory): PlayHistory {
  const isAtEnd = history.index === history.ids.length - 1;
  return { ...history, roundStart: isAtEnd ? Math.max(history.index, 0) : history.ids.length };
}

/** Tracks played in the current round; the current track always counts. */
export function roundPlayedIds(history: PlayHistory): Set<string> {
  const played = new Set(history.ids.slice(history.roundStart));
  const current = history.ids[history.index];
  if (current !== undefined) played.add(current);
  return played;
}
