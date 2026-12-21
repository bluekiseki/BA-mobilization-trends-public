import { redirect, useLoaderData, useRevalidator } from 'react-router';
import type { Route } from './+types/index';
import { localeLink } from '~/utils/localeLink';
import { getInstance } from '~/middleware/i18next';
import { createMetaDescriptor, createLinkHreflang } from '~/components/shell/head';
import { env } from 'cloudflare:workers';
import { mapRawProfile, type RawProfileRow } from '~/store/authStore';
import { createInternalSessionRequest } from '~/utils/internalSessionRequest';
import { AccountSettingsPanel } from '~/features/account/components/AccountSettingsPanel';

interface SessionData {
  user: { id: string; email?: string; username?: string | null };
  profiles: RawProfileRow[];
}

export async function loader({ context, request, params }: Route.LoaderArgs) {
  const i18n = getInstance(context);
  const pageTitle = `${i18n.t('auth:settings.header.title')} - Yuzu Trends`;
  const pageDesc = i18n.t('auth:settings.header.subtitle');

  try {
    const headers = request.headers;
    const base = new URL(request.url);

    const sessionResp = await env.AUTH_WORKER.fetch(createInternalSessionRequest(request, params.locale));
    if (sessionResp.status !== 200) return redirect(localeLink(params.locale, '/login'));
    const session: SessionData = await sessionResp.json();
    if (!session?.user) return redirect(localeLink(params.locale, '/login'));

    const [accountsResp, passkeysResp] = await Promise.all([
      env.AUTH_WORKER.fetch(new Request(new URL('/api/auth/list-accounts', base), { headers })),
      env.AUTH_WORKER.fetch(new Request(new URL('/api/auth/passkey/list-user-passkeys', base), { headers })),
    ]);

    type RawAccount = { providerId: string };
    const rawAccounts: RawAccount[] = accountsResp.ok ? await accountsResp.json() : [];
    const linkedProviders: string[] = rawAccounts.map((a) => a.providerId);

    type RawPasskey = { id: string; name?: string | null; createdAt: string };
    const rawPasskeys: RawPasskey[] = passkeysResp.ok ? await passkeysResp.json() : [];
    const passkeys = rawPasskeys.map(({ id, name, createdAt }) => ({ id, name: name ?? null, createdAt }));

    return {
      user: session.user,
      // SSR fallback so the Planner Profiles panel isn't empty on first paint, before
      // the client authStore hydrates from the same session data (see root.tsx).
      profiles: session.profiles.map(mapRawProfile),
      linkedProviders,
      passkeys,
      pageTitle,
      pageDesc,
    };
  } catch (err) {
    console.error('Session check failed:', err);
    return redirect(localeLink(params.locale, '/login'));
  }
}

export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData) return [{ title: 'Account Settings - Yuzu Trends' }];
  return createMetaDescriptor(loaderData.pageTitle, loaderData.pageDesc);
}

export function links() {
  return createLinkHreflang('/settings');
}

// This route always renders per-user data (session, linked accounts, passkeys, profiles),
// so it must never be cached or shared across users.
export function headers() {
  return { 'Cache-Control': 'private, no-cache, no-store, must-revalidate' };
}

export default function SettingsPage() {
  const { user, linkedProviders, passkeys, profiles } = useLoaderData<typeof loader>();
  const revalidator = useRevalidator();
  return <AccountSettingsPanel user={user} linkedProviders={linkedProviders} passkeys={passkeys} profiles={profiles} onRefresh={() => void revalidator.revalidate()} />;
}
