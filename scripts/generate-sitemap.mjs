import { writeFile } from 'node:fs/promises';
import siteConfig from '../app/data/livedataServer.json' with { type: 'json' };
import changelog from '../app/data/changelog.json' with { type: 'json' };
import { loadSiteEntries } from './siteEntries.mjs';

import { DEFAULT_LOCALE, SUPORTED_LOCALES as hreflangs } from '../app/utils/i18n/config.ts';
const locales = hreflangs.map((locale) => (locale === DEFAULT_LOCALE ? '' : '/' + locale));
const baseUrl = siteConfig.productionUrl;

const newerOf = (a, b) => (!a ? b : !b ? a : a > b ? a : b);

// Changelog entries are newest-first and each lists the (locale-agnostic) paths it touched,
// so the first date we see for a path is its most recent real content update.
const changelogLastmod = new Map();
for (const entry of changelog) {
  for (const path of entry.to ?? []) {
    if (!changelogLastmod.has(path)) changelogLastmod.set(path, entry.date);
  }
}

// Which static pages are listed is decided in app/data/sitePages.json (the `sitemap` field).
// Keep it in sync with robots.txt's Allow rules — a sitemap entry blocked by
// robots.txt is a well-known Search Console warning.
const pages = (await loadSiteEntries()).filter((entry) => entry.sitemap).map((entry) => ({ path: entry.path, ...entry.sitemap }));

const escapeXml = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');

// Locale homes are /ko, not /ko/, matching createLocalizedUrl in app/components/shell/head.tsx (the root stays /).
const localizedUrl = (localePrefix, path) => `${baseUrl}${localePrefix}${localePrefix && path === '/' ? '' : path}`;

const entries = pages.flatMap((page) =>
  locales.map((localePrefix) => {
    const lastmod = newerOf(page.lastmod, changelogLastmod.get(page.path));
    const lastmodTag = lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : '';

    const alternates = hreflangs
      .map((hreflang, index) => `    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${escapeXml(localizedUrl(locales[index], page.path))}" />`)
      .concat(`    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(localizedUrl('', page.path))}" />`)
      .join('\n');

    return `  <url>\n    <loc>${escapeXml(localizedUrl(localePrefix, page.path))}</loc>${lastmodTag}\n    <changefreq>${page.changefreq}</changefreq>\n    <priority>${page.priority}</priority>\n${alternates}\n  </url>`;
  }),
);

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join('\n')}
</urlset>
`;

await writeFile(new URL('../public/sitemap.xml', import.meta.url), sitemap, 'utf8');
console.log(`Generated sitemap.xml with ${entries.length} localized URLs (${pages.length} pages x ${locales.length} locales).`);
