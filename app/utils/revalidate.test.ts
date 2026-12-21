import { describe, expect, it } from 'vitest';
import type { ShouldRevalidateFunctionArgs } from 'react-router';
import { shouldRevalidateOnPathOrLang } from './revalidate';

const args = (from: string, to: string, formMethod?: string) =>
  ({ currentUrl: new URL(from, 'http://x.test'), nextUrl: new URL(to, 'http://x.test'), formMethod, defaultShouldRevalidate: true }) as ShouldRevalidateFunctionArgs;

describe('shouldRevalidateOnPathOrLang', () => {
  it('skips the root loaders between pages of the same locale', () => {
    expect(shouldRevalidateOnPathOrLang(args('/ko/students', '/ko/students/10000'))).toBe(false);
    expect(shouldRevalidateOnPathOrLang(args('/students/10000', '/charts'))).toBe(false);
    expect(shouldRevalidateOnPathOrLang(args('/ko/students?q=a', '/ko/students?q=b'))).toBe(false);
  });
  it('reloads them when the locale changes', () => {
    expect(shouldRevalidateOnPathOrLang(args('/ko/students', '/ja/students'))).toBe(true);
    expect(shouldRevalidateOnPathOrLang(args('/ko/students', '/students'))).toBe(true);
    expect(shouldRevalidateOnPathOrLang(args('/students', '/students?lang=ko'))).toBe(true);
    // Unsupported prefixes still reach the loaders, which redirect or reject them
    expect(shouldRevalidateOnPathOrLang(args('/students', '/zh-TW/students'))).toBe(true);
  });
  it('keeps the default after a form submission', () => {
    expect(shouldRevalidateOnPathOrLang(args('/ko/a', '/ko/a', 'POST'))).toBe(true);
  });
});
