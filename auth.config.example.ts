import { bindings, triggers } from 'cf/config';

// Auth Worker (copy to auth.config.ts and set your own names and IDs). Used by vite.auth.config.ts (deploy) and vite.config.ts (auxiliary Worker in dev).
export function authWorker(mode: string | undefined) {
  // Dev reads these from .dev.vars. Production secrets are already stored on the Worker and are kept on deploy.
  const isDev = mode === 'development';

  return {
    name: 'your-auth-worker-name',
    compatibilityDate: '2026-01-03',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: './workers/auth/index.ts',
    workersDev: false,
    previewUrls: false,
    observability: {
      logs: { enabled: true, headSamplingRate: 1, invocationLogs: true, persist: true },
    },
    env: {
      ENVIRONMENT: isDev ? bindings.secret() : bindings.text('production'),
      AUTH_MAINTENANCE: bindings.text('false'),
      GITHUB_CLIENT_ID: isDev ? bindings.secret() : bindings.text('your-github-oauth-client-id'),
      ...(isDev
        ? {
            AUTH_SECRET: bindings.secret(),
            GITHUB_CLIENT_SECRET: bindings.secret(),
            RESEND_API_KEY: bindings.secret(),
            TURNSTILE_SECRET_KEY: bindings.secret(),
          }
        : {}),
      DB: bindings.d1({ name: 'your-db-name', id: '00000000-0000-4000-8000-000000000001' }),
      ba_user: bindings.d1({ name: 'your-user-db-name', id: '00000000-0000-4000-8000-000000000002' }),
      MY_BUCKET: bindings.r2({ name: 'your-r2-bucket-name' }),
    },
    // Daily cleanup of expired better-auth sessions/verifications and stale rate_limit rows
    // (see scheduled() in workers/auth/index.ts). 03:00 UTC.
    triggers: [triggers.scheduled({ schedule: '0 3 * * *' })],
  };
}
