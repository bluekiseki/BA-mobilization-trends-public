import { bindings, defineConfig } from 'cf/config';

// Main (SSR) Worker. Copy to cloudflare.config.ts and set your own names, IDs and keys.
// The auth Worker is configured by auth.config.ts.
export default defineConfig({
  worker: {
    name: 'your-worker-name',
    compatibilityDate: '2026-01-03',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: './workers/app.ts',
    workersDev: false,
    previewUrls: false,
    observability: {
      logs: { enabled: true, headSamplingRate: 1, invocationLogs: true, persist: true },
    },
    env: {
      VITE_TURNSTILE_SITE_KEY: bindings.text('your-turnstile-site-key'),
      VITE_PUBLIC_POSTHOG_KEY: bindings.text('your-posthog-public-key'),
      VITE_PUBLIC_POSTHOG_DIRECT_HOST: bindings.text('https://us.i.posthog.com'),
      VITE_PUBLIC_POSTHOG_UI_HOST: bindings.text('https://us.posthog.com'),
      VITE_PUBLIC_POSTHOG_HOST: bindings.text('https://your-posthog-proxy-host'),
      VITE_WEB3FORMS_ACCESS_KEY: bindings.text('your-web3forms-access-key'),
      GITHUB_CLIENT_ID: bindings.text('your-github-oauth-client-id'),
      // Widened so tests can pass other environment names.
      ENVIRONMENT: bindings.text('production' as string),
      DB: bindings.d1({ name: 'your-db-name', id: '00000000-0000-4000-8000-000000000001' }),
      ba_user: bindings.d1({ name: 'your-user-db-name', id: '00000000-0000-4000-8000-000000000002' }),
      MY_BUCKET: bindings.r2({ name: 'your-r2-bucket-name' }),
      AUTH_WORKER: bindings.worker({ worker: 'your-auth-worker-name' }),
      // Per-IP limit for the dynamic notices text feed (workers/textFeedGuard.ts); keep in sync with
      // TEXT_FEED_RATE_LIMIT (app/data/textFeeds.meta.ts). Static /txt feeds need no Worker.
      TEXT_NOTICES_LIMITER: bindings.rateLimit({ namespace: '1002', simple: { limit: 5, period: 60 } }),
      ASSETS: bindings.assets(),
    },
  },
});
