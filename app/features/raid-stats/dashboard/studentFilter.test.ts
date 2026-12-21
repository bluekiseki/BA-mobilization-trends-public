import { describe, expect, it } from 'vitest';
import { createStudentFilter, hasStudentFilter, matchesStudentFilter, type PartyMember, type StudentFilterState } from './studentFilter';

const member = (id: number, star = 5): PartyMember => ({ id, star });
const allStars = (id: number) => ({ id, starValues: [] });
const filterOf = (patch: Partial<StudentFilterState>): StudentFilterState => ({ ...createStudentFilter(), ...patch });

describe('matchesStudentFilter', () => {
  it('rejects any excluded student when assists are disabled', () => {
    expect(matchesStudentFilter([[member(1), member(2)], [member(3)]], filterOf({ exclude: [allStars(3)] }))).toBe(false);
  });

  it('allows one excluded student per party, rather than per video', () => {
    const filter = filterOf({ exclude: [allStars(1), allStars(2)], allowAssist: true });
    expect(
      matchesStudentFilter(
        [
          [member(1), member(3)],
          [member(2), member(4)],
        ],
        filter,
      ),
    ).toBe(true);
    expect(
      matchesStudentFilter(
        [
          [member(1), member(2)],
          [member(3), member(4)],
        ],
        filter,
      ),
    ).toBe(false);
  });

  it('requires all included students across the combined parties', () => {
    const filter = filterOf({ exclude: [allStars(1)], include: [allStars(3), allStars(4)], allowAssist: true });
    expect(matchesStudentFilter([[member(1), member(3)], [member(4)]], filter)).toBe(true);
    expect(matchesStudentFilter([[member(1), member(3)], [member(5)]], filter)).toBe(false);
  });

  it('counts duplicate student IDs only once per party', () => {
    expect(matchesStudentFilter([[member(1, 4), member(1, 5)]], filterOf({ exclude: [allStars(1)], allowAssist: true }))).toBe(true);
  });

  it('keeps unknown parties unless an inclusion requires known students', () => {
    expect(matchesStudentFilter([[]], createStudentFilter())).toBe(true);
    expect(matchesStudentFilter([], filterOf({ include: [allStars(1)] }))).toBe(false);
  });

  it('includes a student only at the selected star levels', () => {
    const filter = filterOf({ include: [{ id: 1, starValues: [4] }] });
    expect(matchesStudentFilter([[member(1, 4)]], filter)).toBe(true);
    expect(matchesStudentFilter([[member(1, 5)]], filter)).toBe(false);
  });

  it('excludes a student only at the selected star levels', () => {
    const filter = filterOf({ exclude: [{ id: 1, starValues: [10] }] });
    expect(matchesStudentFilter([[member(1, 10)]], filter)).toBe(false);
    expect(matchesStudentFilter([[member(1, 9)]], filter)).toBe(true);
  });

  it('treats the unknown star as its own selectable value', () => {
    const include = filterOf({ include: [{ id: 1, starValues: [0] }] });
    expect(matchesStudentFilter([[member(1, 0)]], include)).toBe(true);
    expect(matchesStudentFilter([[member(1, 3)]], include)).toBe(false);
    const exclude = filterOf({ exclude: [{ id: 1, starValues: [0] }] });
    expect(matchesStudentFilter([[member(1, 0)]], exclude)).toBe(false);
    expect(matchesStudentFilter([[member(1, 3)]], exclude)).toBe(true);
  });

  it('supports several conditions for the same student', () => {
    const filter = filterOf({ include: [{ id: 1, starValues: [4, 5] }], exclude: [{ id: 1, starValues: [1] }] });
    expect(matchesStudentFilter([[member(1, 5)]], filter)).toBe(true);
    expect(matchesStudentFilter([[member(1, 5), member(1, 1)]], filter)).toBe(false);
  });

  it('creates independent default states', () => {
    const first = createStudentFilter();
    first.exclude.push(allStars(1));
    expect(createStudentFilter()).toEqual({ exclude: [], include: [], allowAssist: false });
    expect(hasStudentFilter(first)).toBe(true);
    expect(hasStudentFilter(createStudentFilter())).toBe(false);
  });
});
