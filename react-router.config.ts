import type { Config } from '@react-router/dev/config';
import 'react-router';

declare module 'react-router' {
  interface Future {
    // unstable_middleware: true;
  }
}

export default {
  ssr: true,
  splitRouteModules: true,
  // Ship the full route manifest up front so no /__manifest requests are made
  routeDiscovery: { mode: 'initial' },
  future: {},
} satisfies Config;
