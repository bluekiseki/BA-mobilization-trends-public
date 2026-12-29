import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEPLOY_BOUND_CACHE_CONTROL } from '../app/utils/cacheControl';
import { servePrerendered } from './prerendered';

const files = new Set(['/students/', '/ko/students/10000/', '/ko/planner/event/854/', '/planner/event/854/', '/dashboard/jp/', '/ko/dashboard/kr/', '/dashboard/jp/R92/']);
const fetchAsset = vi.fn((url: URL) => Promise.resolve(files.has(url.pathname) ? new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }) : new Response('', { status: 404 })));
const env = { ASSETS: { fetch: fetchAsset } } as unknown as Env;
const serve = (path: string, preference?: Parameters<typeof servePrerendered>[2]) => servePrerendered(new Request(`https://example.com${path}`), env, preference);

describe('servePrerendered', () => {
  beforeEach(() => {
    vi.stubEnv('DEV', false);
    fetchAsset.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it('serves the files rendered at build time, with or without a trailing slash', async () => {
    for (const path of ['/students', '/ko/students/10000', '/ko/planner/event/854', '/ko/planner/event/854/', '/planner/event/854']) {
      const response = await serve(path);
      expect(response?.status).toBe(200);
      expect(response?.headers.get('Cache-Control')).toBe(DEPLOY_BOUND_CACHE_CONTROL);
    }
  });
  it('serves the JP dashboard list only until the next season change', async () => {
    const serveUntil = (path: string, expiresAt: number) => servePrerendered(new Request(`https://example.com${path}`), env, undefined, expiresAt);
    expect((await serveUntil('/dashboard/jp', Date.now() + 60_000))?.status).toBe(200);
    expect(await serveUntil('/dashboard/jp', Date.now() - 1)).toBeNull();
    for (const path of ['/ko/dashboard/kr', '/dashboard/jp/R92']) expect((await serveUntil(path, 0))?.status).toBe(200);
  });
  it('leaves a page without a file to the renderer', async () => {
    expect(await serve('/ko/planner/event/99999')).toBeNull();
    expect(fetchAsset).toHaveBeenCalledOnce();
  });
  it('does not look for a file for queries, data requests and other pages', async () => {
    for (const path of [
      '/students?q=a',
      '/ko/students/10000?tab=stats',
      '/ko/students/10000.data',
      '/ko/planner/event/854.data',
      '/ko/students/10000/usage-preview',
      '/students/10000/3d',
      '/planner/event',
      '/dashboard/jp/videos',
      '/pt-BR/planner/event/854',
      '/fr/students',
    ]) {
      expect(await serve(path)).toBeNull();
    }
    expect(fetchAsset).not.toHaveBeenCalled();
  });
  it('is skipped for a game language other than the default of the site language', async () => {
    expect(await serve('/ko/planner/event/854', 'ja')).toBeNull();
    expect((await serve('/ko/planner/event/854', 'ko'))?.status).toBe(200);
  });
});
