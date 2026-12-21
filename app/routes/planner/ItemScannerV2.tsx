import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { data, Link, useLocation, useSearchParams, type LoaderFunctionArgs } from 'react-router';
import { PageHeader } from '~/components/common/PageHeader';
import { ClientOnly } from '~/components/common/ClientOnly';
import { createLinkHreflang, createMetaDescriptor } from '~/components/shell/head';
import { getInstance } from '~/middleware/i18next';
import { localeLink } from '~/utils/localeLink';
import type { Route } from './+types/ItemScannerV2';

const ScannerWorkspace = lazy(() => import('~/features/scanner/item/ScannerWorkspace'));

export function headers() {
  return {
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'credentialless',
  };
}

export function links() {
  return createLinkHreflang('/scanner/item');
}

export function loader({ context }: LoaderFunctionArgs) {
  const i18n = getInstance(context);
  return data({
    siteTitle: i18n.t('common:title'),
    title: i18n.t('planner:itemScanner.title'),
    description: i18n.t('planner:page.description.itemScanner'),
  });
}

export function meta({ loaderData }: Route.MetaArgs) {
  return createMetaDescriptor(`${loaderData.title} v2 | ${loaderData.siteTitle}`, loaderData.description, '/img/scanner.webp');
}

export default function ItemScannerV2() {
  const { t, i18n } = useTranslation('planner');
  const { search } = useLocation();
  const [params] = useSearchParams();
  const from = params.get('returnTo');
  const returnTo = from && /^\/(?![\\/])/.test(from) && !/[\t\r\n]/.test(from) ? from : null;
  const fallback = (
    <div role="status" className="grid min-h-64 place-items-center text-neutral-500 dark:text-neutral-400">
      {t('itemScannerV2.loading')}
    </div>
  );

  return (
    <div className="space-y-4 px-4 py-4 text-neutral-900 dark:text-neutral-100">
      <header className="space-y-2">
        {returnTo && (
          <Link reloadDocument to={returnTo} className="text-sm underline underline-offset-4">
            {t('itemScanner.backButton')}
          </Link>
        )}
        <div className="flex items-start justify-between gap-3">
          <PageHeader
            title={`${t('itemScanner.title')} v2`}
            badge="BETA"
            description={`${t('itemScannerV2.intro')} ${t('itemScannerV2.local')}`}
            className="mb-0! min-w-0 p-0! [&_p]:mt-2 [&_p]:text-neutral-600 dark:[&_p]:text-neutral-400"
          />
          <Link
            reloadDocument
            to={localeLink(i18n.language, '/scanner/item/legacy') + search}
            className="flex h-8 shrink-0 items-center rounded px-2.5 text-sm underline underline-offset-4 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            {t('itemScannerV2.legacy')}
          </Link>
        </div>
      </header>
      <ClientOnly fallback={fallback}>
        <Suspense fallback={fallback}>
          <ScannerWorkspace returnTo={returnTo} />
        </Suspense>
      </ClientOnly>
    </div>
  );
}
