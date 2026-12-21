import { describe, expect, it } from 'vitest';
import { EMPTY_HISTORY, nextId, previousId, pushTrack, roundPlayedIds, startRound, stepBack, stepForward, type PlayHistory } from './playHistory';

const play = (...ids: string[]): PlayHistory => ids.reduce(pushTrack, EMPTY_HISTORY);
const back = (history: PlayHistory, steps: number): PlayHistory => Array.from({ length: steps }).reduce<PlayHistory>((h) => stepBack(h), history);

describe('playHistory', () => {
  it('walks back and forward through played tracks', () => {
    const history = play('a', 'b', 'c');
    expect(previousId(history)).toBe('b');
    expect(nextId(history)).toBeUndefined();

    const stepped = back(history, 2);
    expect(stepped.ids[stepped.index]).toBe('a');
    expect(previousId(stepped)).toBeUndefined();
    expect(nextId(stepped)).toBe('b');
    expect(stepForward(stepped).ids[1]).toBe('b');
  });

  it('keeps tracks ahead of the cursor and returns to the stepped-back track first', () => {
    const history = pushTrack(back(play('a', 'b', 'c'), 2), 'd');
    expect(history.ids).toEqual(['a', 'b', 'c', 'a', 'd']);
    expect(previousId(history)).toBe('a');
  });

  it('ignores replaying the current track', () => {
    const history = play('a', 'b');
    expect(pushTrack(history, 'b')).toBe(history);
  });

  it('starts a new round from the current track', () => {
    const history = play('a', 'b', 'c');
    expect(roundPlayedIds(history)).toEqual(new Set(['a', 'b', 'c']));

    const next = pushTrack(startRound(history), 'a');
    expect(roundPlayedIds(next)).toEqual(new Set(['c', 'a']));
  });

  it('keeps tracks played this round after stepping back and picking a new one', () => {
    const history = pushTrack(back(play('a', 'b', 'c', 'd'), 2), 'e');
    expect(roundPlayedIds(history)).toEqual(new Set(['a', 'b', 'c', 'd', 'e']));
  });

  it('does not count tracks ahead of the cursor when a round starts while stepped back', () => {
    const history = startRound(back(play('a', 'b', 'c', 'd'), 3));
    expect(roundPlayedIds(history)).toEqual(new Set(['a']));
    expect(roundPlayedIds(pushTrack(history, 'e'))).toEqual(new Set(['a', 'e']));
  });
});
