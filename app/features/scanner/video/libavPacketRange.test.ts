import { describe, expect, it, vi } from 'vitest';
import { packetsForKeyframeRange } from './libavPacketRange';
import { calculateFrameQueueLimit } from './libavQueue';
import type { EncodedPacket, EncodedPacketSink } from 'mediabunny';

function packet(timestamp: number): EncodedPacket {
  return { timestamp } as unknown as EncodedPacket;
}

function createSink() {
  const packets = vi.fn((..._bounds: (EncodedPacket | undefined)[]) => (async function* () {})());
  const getKeyPacket = vi.fn((timestamp: number) => Promise.resolve(packet(timestamp)));
  const sink = { packets, getKeyPacket } as unknown as EncodedPacketSink;
  return { sink, packets, getKeyPacket };
}

describe('packetsForKeyframeRange', () => {
  it('resolves both keyframe boundaries and passes the end as exclusive', async () => {
    const { sink, packets, getKeyPacket } = createSink();
    const iterator = await packetsForKeyframeRange(sink, { startSeconds: 10, endSeconds: 20 });
    expect(iterator).toBeDefined();
    expect(getKeyPacket.mock.calls.map(([timestamp]) => timestamp)).toEqual([10, 20]);
    expect(packets).toHaveBeenCalledWith(packet(10), packet(20));
  });

  it('extends the end to the next key packet when both bounds share one GOP', async () => {
    const { packets } = createSink();
    const getKeyPacket = vi.fn(() => Promise.resolve(packet(4)));
    const getNextKeyPacket = vi.fn(() => Promise.resolve(packet(12)));
    const sink = { packets, getKeyPacket, getNextKeyPacket } as unknown as EncodedPacketSink;
    await packetsForKeyframeRange(sink, { startSeconds: 4.25, endSeconds: 9.5 });
    expect(packets).toHaveBeenCalledWith(packet(4), packet(12));
  });

  it('decodes through EOF when the range has no end boundary', async () => {
    const { sink, packets, getKeyPacket } = createSink();
    await packetsForKeyframeRange(sink, { startSeconds: 12 });
    expect(getKeyPacket).toHaveBeenCalledOnce();
    expect(packets).toHaveBeenCalledWith(packet(12), undefined);
  });

  it('keeps the original whole-file packet path when range is omitted', async () => {
    const { sink, packets, getKeyPacket } = createSink();
    await packetsForKeyframeRange(sink);
    expect(getKeyPacket).not.toHaveBeenCalled();
    expect(packets).toHaveBeenCalledWith();
  });

  it('rejects invalid intervals before reading packets', async () => {
    const { sink, getKeyPacket } = createSink();
    await expect(packetsForKeyframeRange(sink, { startSeconds: 20, endSeconds: 10 })).rejects.toThrow(RangeError);
    expect(getKeyPacket).not.toHaveBeenCalled();
  });
});

describe('calculateFrameQueueLimit', () => {
  it('respects queue sizes of one and two despite a larger minimum hint', () => {
    expect(calculateFrameQueueLimit(384 * 1024 * 1024, 8, 1, 1024)).toBe(1);
    expect(calculateFrameQueueLimit(384 * 1024 * 1024, 8, 2, 1024)).toBe(2);
  });

  it('does not exceed the byte limit when it allows fewer than the minimum hint', () => {
    expect(calculateFrameQueueLimit(250, 8, 10, 100)).toBe(2);
  });

  it('allows one frame when the byte budget is smaller than one frame', () => {
    expect(calculateFrameQueueLimit(10, 8, 10, 100)).toBe(1);
  });
});
