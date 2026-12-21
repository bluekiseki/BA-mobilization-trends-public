export type VideoTimingStage =
  | 'metadata-demux'
  | 'model-initialization'
  | 'frame-extraction'
  | 'grid-detection'
  | 'row-tracking'
  | 'recognition-ingest'
  | 'decoder-wait'
  | 'icon-recognition'
  | 'quantity-ocr'
  | 'result-assembly'
  | 'result-rendering';

export type VideoTimingEntry = { stage: VideoTimingStage | 'unattributed'; totalMs: number; calls: number; averageMs: number; share: number };
export type VideoTimingSummary = { totalMs: number; stages: VideoTimingEntry[] };

export class VideoTimingCollector {
  private readonly values = new Map<VideoTimingStage, { totalMs: number; calls: number }>();

  add(stage: VideoTimingStage, elapsedMs: number): void {
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return;
    const current = this.values.get(stage) ?? { totalMs: 0, calls: 0 };
    current.totalMs += elapsedMs;
    current.calls++;
    this.values.set(stage, current);
  }

  measureSync<T>(stage: VideoTimingStage, action: () => T): T {
    const started = performance.now();
    try {
      return action();
    } finally {
      this.add(stage, performance.now() - started);
    }
  }

  async measureAsync<T>(stage: VideoTimingStage, action: () => Promise<T>): Promise<T> {
    const started = performance.now();
    try {
      return await action();
    } finally {
      this.add(stage, performance.now() - started);
    }
  }

  totalOf(stages: readonly VideoTimingStage[]): number {
    return stages.reduce((sum, stage) => sum + (this.values.get(stage)?.totalMs ?? 0), 0);
  }

  snapshot(totalMs: number): VideoTimingSummary {
    const total = Math.max(0, totalMs);
    const entries: VideoTimingEntry[] = [...this.values.entries()].map(([stage, value]) => ({
      stage,
      totalMs: value.totalMs,
      calls: value.calls,
      averageMs: value.calls ? value.totalMs / value.calls : 0,
      share: total ? value.totalMs / total : 0,
    }));
    const measured = entries.reduce((sum, entry) => sum + entry.totalMs, 0);
    const unattributed = Math.max(0, total - measured);
    if (unattributed > 0.05) entries.push({ stage: 'unattributed', totalMs: unattributed, calls: 1, averageMs: unattributed, share: total ? unattributed / total : 0 });
    return { totalMs: total, stages: entries.sort((a, b) => b.totalMs - a.totalMs) };
  }
}

export function measured<T>(timings: VideoTimingCollector | undefined, stage: VideoTimingStage, action: () => T): T {
  return timings ? timings.measureSync(stage, action) : action();
}
