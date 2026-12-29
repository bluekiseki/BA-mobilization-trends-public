import { DEPLOY_BOUND_CACHE_CONTROL } from '../app/utils/cacheControl';
import { defaultGameLocale, PRERENDERED_LOCALES, type GameLocale } from '../app/utils/i18n/config';

// Pages scripts/fetch-student-bundle.mjs lists for react-router.config.ts. vite.config.ts sends these paths to the
// Worker first (runWorkerFirst), so the asset server never answers them by itself, without the session or the query.
const PRERENDERED_PATH_RE = new RegExp(`^(?:/(${PRERENDERED_LOCALES.join('|')}))?/(?:students(?:/[1-9]\\d*)?|planner/event/[1-9]\\d*|dashboard/(?:jp|kr)(?:/[RE]\\d+)?)/?$`);

// Missing when the script could not write it; the list is then rendered per request.
const dashboardList = import.meta.glob<{ expiresAt: number }>('../app/data/studentBundle/dashboard-list.json', { eager: true, import: 'default' });
const DASHBOARD_LIST_EXPIRES_AT = Object.values(dashboardList)[0]?.expiresAt ?? 0;

/** The HTML rendered at build time, or null when the page has to be rendered for this request. */
export async function servePrerendered(request: Request, env: Env, preference: GameLocale | undefined, dashboardListExpiresAt = DASHBOARD_LIST_EXPIRES_AT): Promise<Response | null> {
  const url = new URL(request.url);
  // Rendered without a query (?tab=, filters) and in the default game language of the site language
  if (import.meta.env.DEV || url.search) return null;
  const match = PRERENDERED_PATH_RE.exec(url.pathname);
  if (!match || (preference && preference !== defaultGameLocale(match[1]))) return null;

  const path = url.pathname.replace(/\/$/, '');
  // The JP list shows which seasons are running, so its file is outdated once a season has started or ended
  if (path.endsWith('/dashboard/jp') && Date.now() >= dashboardListExpiresAt) return null;

  // The files are <path>/index.html, which the asset server answers at the path with a trailing slash
  const asset = await env.ASSETS.fetch(new URL(`${path}/`, url));
  if (asset.status !== 200) {
    await asset.body?.cancel();
    return null; // not rendered at build time, e.g. an older dashboard
  }
  const response = new Response(asset.body, asset);
  response.headers.set('Cache-Control', DEPLOY_BOUND_CACHE_CONTROL);
  response.headers.set('X-Custom-Cache', 'PRERENDER');
  return response;
}
