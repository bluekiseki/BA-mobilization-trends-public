## goal

- Helps to play for the game "Blue Archive"

## Requirements

- Vite 8 + React Router v8 + \*.tsx + Tailwind CSS + Rust (WebAssembly gacha engine). Deploying in a Cloudflare Workers environment
- Percentage of visitors: PC: 55%, mobile: 45%
- Do not use `any` type
- All code comments must be in English
- Do not use `eslint-disable-next-line` (or any `eslint-disable` directive). Fix the underlying issue instead.

## design

- support dark mode (neutral scale)
- Custom colors used in the game are available
- Use react-icon rather than emoji
- Use the shared components in `app/components/ui/` as much as possible; if a look is missing, add a variant there.
- Gray scale: use `neutral-*` only. Do not use `slate-*` or `gray-*`.\*\*
- No nested containers: if a parent already has background + padding + border, its children must not repeat the same. Use `gap-*` or `border-t` dividers instead.
- **Do not add `max-w-*` inside page components.** `root.tsx` already wraps `<main>` with `max-w-7xl mx-auto`. Adding another max-width inside a route creates unwanted double-centering.
- **Avoid `shadow-*` classes** — they look like AI slop. Prefer borders, background colors, or elevation without shadows for a cleaner design.
- **Icons: use sparingly.** Only add an icon when it aids recognition where text alone is insufficient (e.g. icon-only buttons, status indicators) or when it's a well-established convention (e.g. trash for delete). Do not add icons to section headings, labeled list items, or anywhere the text already communicates meaning. Decorative icons in headings are AI slop.
- **Truncate:** When using `truncate`, add `title={text}` for hover tooltip.
- **Layout Shift:** Prevent unexpected layout shifts during loading, hydration, and client-side updates. Reserve space for images and asynchronously loaded content, and keep navigation and control dimensions stable.
- **Color palette:**
  - Buttons: prefer `ba-btn-blue/yellow/gray` over generic `blue-*` — verify dark mode contrast manually.
  - Semantic UI only (non-button elements) — `blue-*` (info), `amber-*` (warning), `green-*` (success), `red-*` (danger)
  - Forbidden for UI: `sky-*`, `emerald-*`, `teal-*`, `rose-*`, `indigo-*`, `violet-*`, `purple-*`, `orange-*`, `yellow-*`, `pink-*`, `zinc-*`

These colors are **modeled on the in-game look of Blue Archive**. Always prefer these over generic Tailwind colors when theming game-related UI elements.

```
--color-ba-btn-blue: #77e0ff;      /* in-game blue button */
--color-ba-btn-blue-dark: #5bc4e0; /* darker variant for hover/active states */
--color-ba-btn-yellow: #f6e94b;    /* in-game yellow button */
--color-ba-btn-gray: #e0e0e0;      /* in-game gray button */
```

## Package Managers

- Always use `pnpm` instead of `npm`, and `pnpx` instead of `npx`
- If Python tooling is needed, use `uv` instead of `pip` or `pip3`

## Build & Deployment

### Architecture

- **Main Worker (SSR)**: `workers/app.ts` — SSR entry point.
- **Auth Worker**: `workers/auth/index.ts` — Separate Worker handling `/api/auth/*`, `/api/graphql`, `/__internal/session`.
- **Communication**: Service Binding (`AUTH_WORKER`) — Main Worker proxies auth requests to Auth Worker.

### Local Dev

- `pnpm dev`: Runs Main + Auth Worker simultaneously in Miniflare (`auxiliaryWorkers` in dev mode)
- `pnpm build`: React Router build (auxiliaryWorkers disabled at build time to prevent manifest errors)
- For UI/UX checks, prefer Playwright screenshots against the running dev server:
  - Desktop: `pnpx playwright screenshot --full-page --viewport-size=1440,1200 --wait-for-timeout=3000 http://localhost:5173/<route> tmp-ux/<name>-desktop.png`
  - Mobile: `pnpx playwright screenshot --full-page --viewport-size=390,1200 --wait-for-timeout=3000 http://localhost:5173/<route> tmp-ux/<name>-mobile.png`
  - Dark mode: add `--color-scheme=dark`
  - If the dev server is already running in another terminal, do not start another one; attach to `localhost:5173`.

### Deploy

- **Auth Worker** (on changes): `pnpm wrangler deploy --config wrangler.auth.jsonc`
- **Main Worker**: Deployed automatically via Cloudflare Pages CI

## Local instructions

Before starting work, read any `*.local.md` files in this directory and follow them.
