import type { EncodedPacket, EncodedPacketSink } from 'mediabunny';

export interface KeyframePacketRange {
  startSeconds: number;
  endSeconds?: number;
}

/** Resolve an interval to key packets. `packets` includes the start and excludes the end packet. */
export async function packetsForKeyframeRange(sink: EncodedPacketSink, range?: KeyframePacketRange): Promise<AsyncGenerator<EncodedPacket, void, unknown>> {
  if (!range) return sink.packets();
  if (!Number.isFinite(range.startSeconds) || range.startSeconds < 0) {
    throw new RangeError('Keyframe range start must be a non-negative finite timestamp.');
  }
  if (range.endSeconds !== undefined && (!Number.isFinite(range.endSeconds) || range.endSeconds <= range.startSeconds)) {
    throw new RangeError('Keyframe range end must be greater than its start.');
  }
  const startPacket = await sink.getKeyPacket(range.startSeconds);
  let endPacket = range.endSeconds === undefined ? null : await sink.getKeyPacket(range.endSeconds);
  // Both bounds inside one GOP resolve to the same key packet; extend to the next key packet so the range is not empty.
  if (startPacket && endPacket && endPacket.timestamp <= startPacket.timestamp) endPacket = await sink.getNextKeyPacket(startPacket);
  return sink.packets(startPacket ?? undefined, endPacket ?? undefined);
}
