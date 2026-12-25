// app/routes.ts
import { type RouteConfig, route, index } from '@react-router/dev/routes';

export default [
  // 1. Routes that do not require a locale, such as APIs (placed at the top)
  route('/api/locales/:lng/:ns', 'routes/api/locales.ts'),
  route('/api/contact', 'routes/api/email.ts'),
  route('/api/calendar/v2', 'routes/api/calendar.v2.ts'),
  route('/api/notices', 'routes/api/notices.ts'),
  route('/api/text/notices', 'routes/api/text/notices.ts'), // public plain-text feed (see workers/textFeedGuard.ts)
  route('/api/graphql', 'routes/api/graphql.ts'),
  route('/api/auth/*', 'routes/api/auth.$.ts'),
  route('/api/auth-ext', 'routes/api/auth-ext.ts'),
  route('/api/scanner/upload', 'routes/api/scanner/upload.ts'),
  route('/api/scanner/contribution-count', 'routes/api/scanner/contribution-count.ts'),

  route('source', 'routes/licence.tsx'), // only english
  route('privacy', 'routes/privacy.tsx'), // only english
  route('terms', 'routes/terms.tsx'), // only english
  route('developers', 'routes/developers.tsx'), // only english

  // 2. Layout wrapping all routes that require locale processing
  // Set path to ':locale?' so all child routes can receive the locale parameter
  route(':locale?', 'routes/layout.tsx', [
    index('routes/home.tsx'), // -> / or /ko

    route('students', 'routes/students/index.tsx'),
    // `3d?`: the full-screen 3D view of the page's chart, on its own path so analytics counts it (see charts/view3d.ts)
    route('students/:studentId/3d?', 'routes/students/detail.tsx'),
    route('students/:studentId/usage-preview', 'routes/students/usage-preview.ts'),

    // Charts
    route('charts/:server/heatmap/3d?', 'routes/charts/heatmap.tsx'),
    route('charts/:server/ranking/3d?', 'routes/charts/ranking.tsx'),
    route('charts/:server/network/:param?', 'routes/charts/network.tsx'),
    route('charts/favor', 'routes/charts/favor.tsx'),

    // Dashboard
    route('dashboard/:server/', 'routes/dashboard/index.tsx'),
    route('dashboard/:server/:id/:type', 'routes/dashboard/$server.$id.$type.tsx'),
    route('dashboard/:server/:id', 'routes/dashboard/$server.$id.tsx'),
    route('dashboard/:server/videos', 'routes/dashboard/$server.videos.tsx'),

    // Planner — Planning & optimization tools
    route('planner/event', 'routes/planner/EventMainPage.tsx'), // Event planning & tracking
    route('planner/event/:eventId', 'routes/planner/EventPage.tsx'), // Individual event details
    route('planner/students', 'routes/planner/Student.tsx'), // Student growth & leveling planner
    route('planner/equipment', 'routes/planner/Equipment.tsx'), // Equipment farming optimizer
    route('planner/gacha/v2', 'routes/planner/Gacha_v2.tsx'), // Gacha budgeting (v2)
    route('planner/gacha', 'routes/planner/v3/GachaV3.tsx'),
    route('planner/gacha/guide', 'routes/planner/GachaGuide.tsx'), // Newbie strategy guide
    route('planner/gacha_old', 'routes/planner/Gacha_old.tsx'), // Legacy gacha planner
    route('planner/resources', 'routes/redirects/LegacyResources.tsx'), // Merged into planner/inventory
    route('planner/inventory', 'routes/planner/Inventory.tsx'), // Unified resource dashboard: catalog + balance projection + income/schedule setup
    route('planner/gacha-test', 'routes/debug-gacha.tsx'), // Debug gacha mechanics
    route('scanner/item', 'routes/planner/ItemScannerV2.tsx'), // Inventory scanner
    route('scanner/item/legacy', 'routes/planner/ItemScanner.tsx'), // Previous image and video scanner
    route('scanner/student', 'routes/planner/StudentScanner.tsx'), // Video-based student roster scanner
    route('planner/item-scanner', 'routes/redirects/LegacyItemScanner.tsx'),
    route('planner/student-scanner', 'routes/redirects/LegacyStudentScanner.tsx'),

    // My Page — Personal records & history
    route('my/raids', 'routes/my/raids.tsx'), // Raid clear records — track raid clears, team compositions, scores, and ranks across all servers (JP/KR/TW/etc)
    route('my/gacha', 'routes/my/gacha.tsx'),
    route('my/arena', 'routes/my/arena.tsx'), // Tactical Challenge records from Combat Report screenshots (unlisted: no nav link, noindex)
    route('utils/jukebox', 'routes/utils/jukebox.tsx'),
    route('utils/story', 'routes/utils/story.tsx'), // Story preview (unlisted: no nav link, noindex)
    route('utils/story/map', 'routes/utils/story.map.tsx'),
    route('utils/story/:series', 'routes/utils/story.series.tsx'),
    route('utils/story/:series/:story', 'routes/utils/story.episode.tsx'),
    route('utils/favor', 'routes/utils/favor.tsx'),
    route('live', 'routes/live/index.tsx'),
    route('calendar', 'routes/calendar.tsx'),
    route('calendar/:server', 'routes/calendarLegacy.tsx'),
    route('notices', 'routes/notices/index.tsx'),
    route('notices/:postId', 'routes/notices/detail.tsx'),
    route('changelog', 'routes/changelog.tsx'),

    // account
    route('login', 'routes/login.tsx'),
    route('signup', 'routes/signup.tsx'),
    route('signup-passkey', 'routes/signup-passkey.tsx'),
    route('magic-link-redirect', 'routes/magic-link-redirect.tsx'),
    route('settings', 'routes/settings/index.tsx'), // -> /settings or /ko/settings
  ]),

  // 3. All other requests that do not match the conditions above (404)
  route('*', 'routes/404.tsx'),
] satisfies RouteConfig;
