import { createInstance } from 'i18next';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import korean from '~/locales/ko';
import type { RaidInfo } from '~/types/data';
import { buildUsageSummary } from '~/utils/students/usageSummary';
import { StudentUsageSummary, type UsageSummaryStudent } from './StudentUsageSummary';

const i18n = createInstance();
const student: UsageSummaryStudent = { IsLimited: [0], BulletType: 'Sonic', TacticRole: 'Supporter', Skills: {}, Summons: [] };
const bosses = ['비나', '호드', '그레고리오', '악몽 열차', '드럼통 게'];

beforeAll(async () => {
  await i18n.init({ lng: 'ko', resources: { ko: korean }, interpolation: { escapeValue: false } });
});

function renderHighlights(size: number, withStandouts = false) {
  const raidInfo: RaidInfo[] = bosses.slice(0, size).map((Boss, index) => ({
    Id: `R${index + 1}`,
    Boss,
    Date: '2026-11-04',
    Location: '실내',
    ArmorTypes: ['LightArmor'],
    MaxLv: 90,
    Cnt: withStandouts && index >= 3 ? { All: 2_000, Lunatic: index === 3 ? 200 : 0, Torment: index === 3 ? 1_800 : 2_000, Insane: 0 } : { All: 1, Lunatic: 0, Torment: 1, Insane: 0 },
  }));
  const appearances = raidInfo.flatMap((raid, index) => {
    const uses = raid.Cnt.Lunatic ? 160 : raid.Cnt.All === 2_000 ? 800 : 1;
    return Array.from({ length: uses }, (_, rank) => ({ index, rank: rank + 1, difficulty: raid.Cnt.Lunatic ? 0 : 1 }));
  });
  const summary = buildUsageSummary({
    raidInfo,
    tables: [
      {
        rows: appearances.length,
        columns: {
          x: Uint8Array.from(appearances, ({ index }) => index),
          y: Uint16Array.from(appearances, ({ rank }) => rank),
          z: new Int8Array(appearances.length).fill(5),
          d: Uint8Array.from(appearances, ({ difficulty }) => difficulty),
        },
      },
    ],
  });
  if (!summary) throw new Error('Missing usage summary');
  const html = renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(StudentUsageSummary, { summary, student, summons: [], locale: 'ko' })));
  return { html, text: html.replace(/<[^>]+>/g, '') };
}

describe('usage summary introduction', () => {
  it('shows raid percentages when fewer than five raids are highlighted', () => {
    const { text } = renderHighlights(4);

    expect(text).toContain('악몽 열차(100%)');
    expect(text).toContain('통상 진동 서포터.');
    expect(text).not.toContain('만능');
  });

  it('lists all raid names without rates and qualifies a supporter as versatile', () => {
    const { html, text } = renderHighlights(5);

    for (const boss of bosses) {
      expect(html).toContain(`>${boss}</button>`);
      expect(text).not.toContain(`${boss}(100%)`);
    }
    expect(text).toContain('통상 진동 만능 서포터.');
    expect(html).toContain('서포터.<br/>최근');
    expect(text).not.toContain('최근 활약 레이드');
    expect(html.match(/data-raid-indicators/g)).toHaveLength(5);
  });

  it('keeps difficulty and top-rank labels when five raids are highlighted', () => {
    const { html } = renderHighlights(5, true);

    expect(html).toContain('악몽 열차 루나틱</button>');
    expect(html).toContain('드럼통 게 고점</button>');
    expect(html).toContain('비나</button>');
  });
});
