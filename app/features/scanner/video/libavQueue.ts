export function calculateFrameQueueLimit(maxQueuedBytes: number, minQueuedFrames: number, maxQueuedFrames: number, frameBytes: number): number {
  const maxFrames = Number.isFinite(maxQueuedFrames) ? Math.max(1, Math.floor(maxQueuedFrames)) : 1;
  const minFrames = Number.isFinite(minQueuedFrames) ? Math.max(1, Math.min(maxFrames, Math.floor(minQueuedFrames))) : 1;
  const framesByBytes = Number.isFinite(maxQueuedBytes) && Number.isFinite(frameBytes) && frameBytes > 0 ? Math.max(1, Math.floor(Math.max(0, maxQueuedBytes) / frameBytes)) : 1;
  const hintedLimit = framesByBytes < minFrames ? framesByBytes : Math.max(minFrames, framesByBytes);
  return Math.min(maxFrames, hintedLimit);
}
