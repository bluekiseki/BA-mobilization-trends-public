import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';
import { authWorker } from './auth.config.ts';

// Builds only the auth Worker (`pnpm deploy:auth`), replacing the main Worker from cloudflare.config.ts.
export default defineConfig(({ mode }) => ({
  publicDir: false,
  plugins: [
    cloudflare({
      config: (loaded) => ({ ...loaded, worker: authWorker(mode) }),
      persistState: { path: '.wrangler/state' },
      types: { generate: false },
    }),
  ],
  resolve: { tsconfigPaths: true },
  environments: { ssr: { build: { minify: true } } },
}));
