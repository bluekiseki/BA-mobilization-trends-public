export interface VideoEstimate {
  videoSpeed: number | null;
  etaMs: number | null;
}

export function calculateVideoEstimate(isVideo: boolean, currentTimeSeconds: number | null, durationSeconds: number | null, elapsedMs: number): VideoEstimate {
  if (!isVideo || currentTimeSeconds === null || currentTimeSeconds <= 0 || elapsedMs <= 0) {
    return { videoSpeed: null, etaMs: null };
  }
  const videoSpeed = currentTimeSeconds / (elapsedMs / 1000);
  if (!Number.isFinite(videoSpeed) || videoSpeed <= 0) return { videoSpeed: null, etaMs: null };
  if (durationSeconds === null || durationSeconds <= 0 || currentTimeSeconds < 1) {
    return { videoSpeed, etaMs: null };
  }
  return {
    videoSpeed,
    etaMs: Math.max(0, ((durationSeconds - currentTimeSeconds) / videoSpeed) * 1000),
  };
}

export function cumulativeElapsedMs(previousMs: number, startedAt: number | null, now: number): number {
  return previousMs + (startedAt === null ? 0 : Math.max(0, now - startedAt));
}
