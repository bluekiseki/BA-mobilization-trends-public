import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildStudentDetail, parseSummonCatalog } from '~/utils/students/studentDetail';
import { loadStudentDetail } from './student.server';

const student = {
  Id: 10000,
  Name: 'Aru',
  School: 'Gehenna',
  Club: 'Handyman68',
  SquadType: 'Main',
  TacticRole: 'DamageDealer',
  BulletType: 'Explosion',
  ArmorType: 'LightArmor',
  StarGrade: 3,
  StreetBattleAdaptation: 4,
  OutdoorBattleAdaptation: 1,
  IndoorBattleAdaptation: 3,
  Skills: {},
  FavorAlts: [],
  Summons: [{ Id: 40015, SourceSkill: 'Ex' }],
};
const catalog = { 10000: student };
const posters = { 10000: [{ lang: 'kr' as const, file: 'a.webp', date: null, w: 10, h: 20 }] };
const fullArt = { 10000: { w: 100, h: 200, anim: false } };
const summons = [{ Id: 40015, Name: 'Thermite', Skills: [{ Name: 'Punch', Desc: 'Hits for <?1>', Parameters: [['10%']], Type: 'Public' }] }];

afterEach(() => vi.unstubAllGlobals());

describe('buildStudentDetail', () => {
  it('gives the browser the same profile the server loader returns', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('students.min.json')) return Promise.resolve(Response.json(catalog));
        if (url.includes('summons.min.json')) return Promise.resolve(Response.json(summons));
        if (url.includes('poster/index.json')) return Promise.resolve(Response.json(posters));
        return Promise.resolve(Response.json(fullArt));
      }),
    );
    const server = await loadStudentDetail(new Request('http://same.test/students/10000'), 'en', '10000');
    const client = buildStudentDetail({ catalog, posterIndex: posters, fullArtIndex: fullArt, summons: parseSummonCatalog(summons) }, '10000');
    expect(client).toEqual(server);
    expect(client.posters).toHaveLength(1);
    expect(client.fullArt).toEqual({ w: 100, h: 200, anim: false });
  });
  it('leaves the art and summons out when their files are unavailable', () => {
    const detail = buildStudentDetail({ catalog, posterIndex: null, fullArtIndex: null, summons: null }, '10000');
    expect(detail.posters).toEqual([]);
    expect(detail.fullArt).toBeNull();
    expect(detail.summons).toEqual([]);
  });
  it('throws 404 for ids the catalog does not have or that are not positive integers', () => {
    for (const id of ['999', '01', 'abc', '']) {
      expect(() => buildStudentDetail({ catalog, posterIndex: null, fullArtIndex: null, summons: null }, id)).toThrow(expect.objectContaining({ status: 404 }));
    }
  });
  it('throws 503 for an entry that does not parse', () => {
    expect(() => buildStudentDetail({ catalog: { 10000: { ...student, Id: 'x' } }, posterIndex: null, fullArtIndex: null, summons: null }, '10000')).toThrow(expect.objectContaining({ status: 503 }));
  });
});
