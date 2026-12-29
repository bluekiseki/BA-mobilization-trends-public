import { readFile } from 'node:fs/promises';
import type { Config } from '@react-router/dev/config';
import 'react-router';

declare module 'react-router' {
  interface Future {
    // unstable_middleware: true;
  }
}

// Written by scripts/fetch-student-bundle.mjs before the build; without it every page is rendered per request.
async function prerenderPaths(): Promise<string[]> {
  try {
    return JSON.parse(await readFile(new URL('./app/data/studentBundle/prerender-paths.json', import.meta.url), 'utf8')) as string[];
  } catch {
    return [];
  }
}

export default {
  ssr: true,
  splitRouteModules: true,
  // Ship the full route manifest up front so no /__manifest requests are made
  routeDiscovery: { mode: 'initial' },
  // Student, event planner and dashboard pages; workers/prerendered.ts serves them
  prerender: { paths: prerenderPaths, concurrency: 4 },
  future: {},
} satisfies Config;
