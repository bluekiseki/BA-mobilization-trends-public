import { describe, expect, it } from 'vitest';
import { archiveImageUrls, isArchivable, normalizeImageUrl } from './archiveImage';

const IMG = 'https://a.test/img/hero.jpg';

describe('archiveImageUrls', () => {
  it('hashes the normalized URL, first 16 bytes of sha256', async () => {
    expect(await archiveImageUrls(IMG)).toEqual([expect.stringMatching(/^https:\/\/[^/]+\/img\/eb28b3847ddd7d08a7fcbf169f2f8a47\.jpg$/)]);
  });

  it('treats a protocol-relative URL as https', async () => {
    expect(await archiveImageUrls('//a.test/img/hero.jpg')).toEqual(await archiveImageUrls(IMG));
  });

  it('trims surrounding whitespace', async () => {
    expect(await archiveImageUrls(`  ${IMG}\n`)).toEqual(await archiveImageUrls(IMG));
  });

  it('keeps http and https distinct', async () => {
    expect(await archiveImageUrls(IMG.replace('https', 'http'))).not.toEqual(await archiveImageUrls(IMG));
  });

  it('tries WebP before the original extension for PNG and GIF', async () => {
    expect(await archiveImageUrls('https://a.test/x/IMG.PNG')).toEqual([expect.stringMatching(/\.webp$/), expect.stringMatching(/\.png$/)]);
    expect(await archiveImageUrls('https://a.test/x/a.gif')).toEqual([expect.stringMatching(/\.webp$/), expect.stringMatching(/\.gif$/)]);
  });

  it('omits unknown extensions and ignores the query', async () => {
    expect(await archiveImageUrls('https://a.test/x/img.bmp')).toEqual([expect.stringMatching(/img\/[0-9a-f]{32}$/)]);
    expect(await archiveImageUrls('https://a.test/x/img?file=a.png')).toEqual([expect.stringMatching(/img\/[0-9a-f]{32}$/)]);
  });
});

describe('helpers', () => {
  it('normalizes', () => {
    expect(normalizeImageUrl(' //a.test/x.png ')).toBe('https://a.test/x.png');
  });
  it('detects archivable sources', () => {
    expect(isArchivable('data:image/png;base64,AAA')).toBe(false);
    expect(isArchivable('//a.test/x.png')).toBe(true);
  });
});
