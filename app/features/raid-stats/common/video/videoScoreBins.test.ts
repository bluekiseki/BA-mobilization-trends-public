import { describe, expect, it } from 'vitest';
import { videoScoreBins } from './videoScoreBins';

describe('video score histogram', () => {
  const videos = [1000, 1062, 1063, 1063, 2499, 40000].map((score) => ({ score, difficulty: 'Insane' }));

  it('keeps empty children and all videos when repeatedly splitting sparse clusters', () => {
    let parent = videoScoreBins(videos, 390, 1);
    expect(parent.bins.map((bin) => bin.count)).toEqual([4, 0, 1, 1]);
    while (parent.canHalve) {
      const child = videoScoreBins(videos, 390, parent.scale / 2);
      expect(child.bins).toHaveLength(parent.bins.length * 2);
      for (const [index, bin] of parent.bins.entries()) {
        const left = child.bins[index * 2];
        const right = child.bins[index * 2 + 1];
        expect([left.x0, left.x1, right.x1, left.count + right.count]).toEqual([bin.x0, right.x0, bin.x1, bin.count]);
      }
      expect(videoScoreBins(videos, 390, child.scale * 2)).toEqual(parent);
      parent = child;
    }
    expect(parent.bins.reduce((sum, bin) => sum + bin.count, 0)).toBe(videos.length);
  });

  it('merges adjacent bins once and uses the majority difficulty', () => {
    const mixed = [...videos, { score: 1500, difficulty: 'Torment' }];
    expect(videoScoreBins(mixed, 390, 2).bins[0]).toEqual({ x0: 1000, x1: 2000, count: 5, difficulty: 'Insane' });
  });
});
