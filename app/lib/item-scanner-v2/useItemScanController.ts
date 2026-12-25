import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { scanItemMedia, type ItemScanOutput, type ItemScanProgress as EngineProgress, type LiveOverlay } from './index';
import type { ItemDecoderInfo } from './decoderInfo';
import { calculateVideoEstimate, cumulativeElapsedMs } from './scanMetrics';
import { emptyLiveGrid, mergeLiveGrid, type LiveCell, type LiveGrid } from './liveGrid';
import { uploadScannerSource } from '../../features/scanner/core/r2Upload.client';

export type { LiveCell } from './liveGrid';
export { liveCellKey } from './liveGrid';

export type ScanQueueStatus = 'queued' | 'scanning' | 'done' | 'error' | 'stopped';

export interface ScanQueueItem {
  id: string;
  name: string;
  status: ScanQueueStatus;
  error?: string;
  decoderInfo?: ItemDecoderInfo;
  thumbnailBlob?: Blob;
}

export interface ItemScanControllerProgress {
  current: number;
  total: number;
  fraction: number | null;
  elapsedMs: number;
  etaMs: number | null;
  mediaElapsedSeconds: number | null;
  mediaDurationSeconds: number | null;
  decoderInfo?: ItemDecoderInfo;
}

interface ScanSource {
  id: string;
  name: string;
  source: File | MediaStream;
  isVideo: boolean;
  allowContribution: boolean;
}

const initialProgress: ItemScanControllerProgress = {
  current: 0,
  total: 0,
  fraction: null,
  elapsedMs: 0,
  etaMs: null,
  mediaElapsedSeconds: null,
  mediaDurationSeconds: null,
};

function createId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function isMediaStream(source: File | MediaStream): source is MediaStream {
  return typeof MediaStream !== 'undefined' && source instanceof MediaStream;
}

export function useItemScanController() {
  const [queue, setQueue] = useState<ScanQueueItem[]>([]);
  const [results, setResults] = useState<ItemScanOutput[]>([]);
  const [progress, setProgress] = useState<ItemScanControllerProgress>(initialProgress);
  const [isSharing, setIsSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [videoSpeed, setVideoSpeed] = useState<number | null>(null);
  const [shareStream, setShareStream] = useState<MediaStream | null>(null);
  const [liveItems, setLiveItems] = useState<LiveCell[]>([]);
  /** Keys of the cells visible in the latest live frame, so the preview can follow the scroll. */
  const [liveVisibleKeys, setLiveVisibleKeys] = useState<readonly string[]>([]);
  const [liveOverlay, setLiveOverlay] = useState<LiveOverlay | null>(null);
  const liveGridRef = useRef<LiveGrid>(emptyLiveGrid);
  const queueRef = useRef<ScanQueueItem[]>([]);
  const sourcesRef = useRef<ScanSource[]>([]);
  const runningRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const runStartedAtRef = useRef<number | null>(null);
  const elapsedAccumulatedRef = useRef(0);
  const aliveRef = useRef(true);

  const updateQueue = useCallback((updater: (items: ScanQueueItem[]) => ScanQueueItem[]) => {
    const next = updater(queueRef.current);
    queueRef.current = next;
    if (aliveRef.current) setQueue(next);
  }, []);

  const stopScreenShare = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (aliveRef.current) setIsSharing(false);
    if (aliveRef.current) setShareStream(null);
    if (aliveRef.current) setLiveItems([]);
    liveGridRef.current = emptyLiveGrid;
    if (aliveRef.current) setLiveVisibleKeys([]);
    if (aliveRef.current) setLiveOverlay(null);
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    updateQueue((items) => items.map((item) => (item.status === 'queued' ? { ...item, status: 'stopped' } : item)));
    stopScreenShare();
  }, [stopScreenShare, updateQueue]);

  const processQueue = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    try {
      while (true) {
        const sourceItem = sourcesRef.current.find((item) => queueRef.current.find((q) => q.id === item.id)?.status === 'queued');
        if (!sourceItem) break;
        const controller = new AbortController();
        abortRef.current = controller;
        startedAtRef.current = Date.now();
        runStartedAtRef.current ??= startedAtRef.current;
        if (aliveRef.current) setVideoSpeed(null);
        if (aliveRef.current) {
          setError(null);
          setProgress((current) => ({
            ...current,
            current: queueRef.current.findIndex((item) => item.id === sourceItem.id) + 1,
            total: queueRef.current.length,
            fraction: null,
            etaMs: null,
            mediaElapsedSeconds: null,
            mediaDurationSeconds: null,
            decoderInfo: undefined,
            elapsedMs: cumulativeElapsedMs(elapsedAccumulatedRef.current, runStartedAtRef.current, Date.now()),
          }));
        }
        updateQueue((items) => items.map((item) => (item.id === sourceItem.id ? { ...item, status: 'scanning', error: undefined } : item)));
        const sampleStart = Date.now();
        let output: ItemScanOutput | null = null;
        try {
          output = await scanItemMedia(
            sourceItem.source,
            {},
            {
              signal: controller.signal,
              onLiveItems: isMediaStream(sourceItem.source)
                ? (items, overlay) => {
                    if (aliveRef.current) {
                      const merged = mergeLiveGrid(liveGridRef.current, items);
                      liveGridRef.current = merged.grid;
                      setLiveItems(merged.grid.cells);
                      if (items.length > 0) setLiveVisibleKeys(merged.visibleKeys);
                      setLiveOverlay(overlay);
                    }
                  }
                : undefined,
              onProgress: (detail: EngineProgress) => {
                const elapsedMs = Date.now() - sampleStart;
                const currentTime = detail.currentTimeSeconds ?? null;
                const duration = detail.durationSeconds ?? undefined;
                const estimate = calculateVideoEstimate(sourceItem.isVideo, currentTime, duration ?? null, elapsedMs);
                if (aliveRef.current) setVideoSpeed(estimate.videoSpeed);
                if (aliveRef.current)
                  setProgress({
                    current: queueRef.current.findIndex((item) => item.id === sourceItem.id) + 1,
                    total: queueRef.current.length,
                    fraction: detail.fraction,
                    elapsedMs: cumulativeElapsedMs(elapsedAccumulatedRef.current, runStartedAtRef.current, Date.now()),
                    etaMs: estimate.etaMs,
                    mediaElapsedSeconds: currentTime,
                    mediaDurationSeconds: duration ?? null,
                    decoderInfo: detail.decoderInfo,
                  });
                if (detail.decoderInfo) {
                  updateQueue((items) => items.map((item) => (item.id === sourceItem.id ? { ...item, decoderInfo: detail.decoderInfo } : item)));
                }
              },
            },
          );
          if (!controller.signal.aborted && output) {
            const scanOutput = output;
            if (aliveRef.current) setResults((items) => [...items, scanOutput]);
            updateQueue((items) =>
              items.map((item) =>
                item.id === sourceItem.id
                  ? {
                      ...item,
                      status: 'done',
                      decoderInfo: scanOutput.decoderInfo ?? item.decoderInfo,
                      ...(scanOutput.thumbnailBlob ? { thumbnailBlob: scanOutput.thumbnailBlob } : {}),
                    }
                  : item,
              ),
            );
            if (sourceItem.allowContribution && sourceItem.source instanceof File) {
              void uploadScannerSource(sourceItem.source, { source: 'item', modelVersion: 'item-v2' });
            }
          } else {
            updateQueue((items) => items.map((item) => (item.id === sourceItem.id ? { ...item, status: 'stopped' } : item)));
            break;
          }
        } catch (cause) {
          const message = cause instanceof Error ? cause.message : 'Scan failed';
          if (controller.signal.aborted) {
            updateQueue((items) => items.map((item) => (item.id === sourceItem.id ? { ...item, status: 'stopped' } : item)));
            break;
          }
          if (aliveRef.current) setError(message);
          updateQueue((items) => items.map((item) => (item.id === sourceItem.id ? { ...item, status: 'error', error: message } : item)));
        } finally {
          if (isMediaStream(sourceItem.source)) {
            sourceItem.source.getTracks().forEach((track) => track.stop());
            if (streamRef.current === sourceItem.source) streamRef.current = null;
            if (aliveRef.current) setIsSharing(false);
            if (aliveRef.current) {
              setShareStream(null);
              setLiveItems([]);
              liveGridRef.current = emptyLiveGrid;
              setLiveVisibleKeys([]);
              setLiveOverlay(null);
            }
          }
          abortRef.current = null;
        }
      }
    } finally {
      runningRef.current = false;
      if (runStartedAtRef.current !== null) {
        elapsedAccumulatedRef.current = cumulativeElapsedMs(elapsedAccumulatedRef.current, runStartedAtRef.current, Date.now());
        runStartedAtRef.current = null;
      }
      if (aliveRef.current) setProgress((current) => ({ ...current, elapsedMs: elapsedAccumulatedRef.current }));
      if (queueRef.current.some((item) => item.status === 'queued')) queueMicrotask(() => void processQueue());
    }
  }, [updateQueue]);

  const addFiles = useCallback(
    (files: FileList | File[], allowContribution = false) => {
      const incoming = Array.from(files);
      const additions = incoming.map((file) => ({ id: createId(), name: file.name, source: file, isVideo: file.type.startsWith('video/'), allowContribution }));
      if (additions.length === 0) return;
      sourcesRef.current = [...sourcesRef.current, ...additions];
      updateQueue((items) => [...items, ...additions.map(({ id, name }) => ({ id, name, status: 'queued' as const }))]);
      queueMicrotask(() => void processQueue());
    },
    [processQueue, updateQueue],
  );

  const startScreenShare = useCallback(
    async (displayName = 'Screen share') => {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        const message = 'Screen sharing is not available in this browser.';
        setError(message);
        return;
      }
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      } catch (cause) {
        const cancelled = cause instanceof DOMException && cause.name === 'AbortError';
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Screen sharing could not be started.');
        return;
      }
      if (!aliveRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setIsSharing(true);
      setShareStream(stream);
      setLiveItems([]);
      liveGridRef.current = emptyLiveGrid;
      setLiveVisibleKeys([]);
      setLiveOverlay(null);
      stream.getTracks().forEach((track) => {
        track.addEventListener(
          'ended',
          () => {
            if (stream.getTracks().every((entry) => entry.readyState === 'ended')) {
              if (streamRef.current === stream) streamRef.current = null;
              if (aliveRef.current) {
                setIsSharing(false);
                setShareStream(null);
                setLiveItems([]);
                liveGridRef.current = emptyLiveGrid;
                setLiveVisibleKeys([]);
                setLiveOverlay(null);
              }
            }
          },
          { once: true },
        );
      });
      const id = createId();
      const source = { id, name: displayName, source: stream, isVideo: true, allowContribution: false };
      sourcesRef.current = [...sourcesRef.current, source];
      updateQueue((items) => [...items, { id, name: source.name, status: 'queued' }]);
      queueMicrotask(() => void processQueue());
    },
    [processQueue, updateQueue],
  );

  const revokeContribution = useCallback(() => {
    sourcesRef.current.forEach((source) => {
      source.allowContribution = false;
    });
  }, []);

  const removeQueued = useCallback(
    (id: string) => {
      updateQueue((items) => items.filter((item) => item.id !== id || item.status !== 'queued'));
      sourcesRef.current = sourcesRef.current.filter((item) => item.id !== id);
    },
    [updateQueue],
  );

  const clearAll = useCallback(() => {
    stop();
    sourcesRef.current = [];
    runStartedAtRef.current = null;
    elapsedAccumulatedRef.current = 0;
    updateQueue(() => []);
    setResults([]);
    setProgress(initialProgress);
    setError(null);
    setVideoSpeed(null);
  }, [stop, updateQueue]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      abortRef.current?.abort();
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const status = useMemo(() => {
    if (queue.some((item) => item.status === 'scanning')) return 'scanning';
    if (queue.some((item) => item.status === 'queued')) return 'queued';
    if (queue.some((item) => item.status === 'error')) return 'error';
    if (results.length > 0) return 'done';
    return 'idle';
  }, [queue, results.length]);

  return {
    queue,
    results,
    status,
    progress,
    videoSpeed,
    isSharing,
    shareStream,
    liveItems,
    liveVisibleKeys,
    liveOverlay,
    error,
    addFiles,
    removeQueued,
    clearAll,
    stop,
    startScreenShare,
    stopScreenShare,
    revokeContribution,
  };
}
