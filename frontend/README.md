# Life OS — Frontend

React + TypeScript + Vite, Tailwind CSS v4, shadcn/ui (Radix), TanStack Query, React Router, React Hook Form + Zod.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server at `/`. No proxy: the app talks only to its own on-device database |
| `npm run typecheck` | TypeScript project build (app + tests) |
| `npm run lint` | oxlint |
| `npm test` | Vitest component and contract tests |
| `npm run test:offline` | Playwright on the built app: builds with `LIFEOS_BASE=/life-os-app/` (set by the config, not the shell) and serves `dist` on port 4391. Real on-device storage, PIN setup and unlock, offline open, backup download, erase and restore, a second tab, no outside requests, no console errors or CSP violations. Chromium, one worker. First run: `npx playwright install chromium` |
| `npm run build` | Type check + production build + `check:precache`. For the published sub-path: `LIFEOS_BASE=/life-os-app/ npm run build` (in Git Bash prefix `MSYS_NO_PATHCONV=1`, or the path is rewritten and the build refuses it) |
| `npm run check:precache` | Checks `dist/`: every JS, CSS, wasm, font, icon and page is in the service worker's precache, and no precache or manifest path is absolute |
| `npm run icons` | Render PWA icons, native icons and splash screens from `scripts/brand-icon*.svg` |
| `npm run cap:sync`, `cap:android`, `cap:ios` | Build and copy into the Capacitor projects, then open Android Studio or Xcode. Scaffold only; see `docs/operations/mobile.md` |

## Backend

The Laravel API lives in `../backend`. The end-to-end suites that signed in to it (`e2e/` with a mocked API, `e2e-real/` against the live API, `e2e-smoke/` against a deployed server) were retired with the offline foundation; `e2e-offline/` replaced them.

## Structure

See `../docs/ux/03-design-system.md` and `../docs/architecture/02-module-dependencies.md` §5.

```text
src/
├── app/                router, providers, guards, layouts, navigation, static pages
├── components/ui/      shadcn/ui primitives (generated, then adjusted for size/contrast)
├── components/shared/  states, form field, form dialog, page header, chrome, reminder times, Plan and Journal tabs
├── lib/                formatting, app version, safe redirects
├── modules/            auth, dashboard (Today, Self-care hub), notifications,
│                       physical-care (water, sleep, activity, meals, routines + reminders),
│                       mental-care (focus sessions), emotional-care (mood), journal (entries, drafts, search, notes,
│                       reflection templates, images, safe rich text; gratitude),
│                       habits, planner (day plan, week/month calendar, tasks, routine blocks, events),
│                       goals (milestones, progress, links), personal-development (Growth: skills, courses, library),
│                       finance (Money: month view, expenses, income, categories, budgets, savings; string-only amounts),
│                       reports (Insights: weekly and monthly report), notifications (inbox, Settings → Notifications)
├── services/           api-client.ts, query-client.ts
└── test/               setup, MSW server, contract loader
```

## PWA

Production builds generate `dist/sw.js` from `src/pwa/sw-template.js` and `dist/version.json` (`{ version, build }`). The worker precaches every file the app needs to open offline (pages, JS including lazy routes and the database worker, CSS, `sqlite3.wasm`, fonts, icons, manifest) with paths relative to itself, so one build works at `/` or under `LIFEOS_BASE` (e.g. `/life-os-app/`). It handles only the app's own files under that base; every page opens from this version's cached `index.html` (cache-first), and new versions arrive only through the worker update (Reload in the banner or Settings → App). The precache is filled with `cache: 'reload'`. The build writes the manifest `id` as the base path. The built `index.html` carries a Content Security Policy (`src/pwa/vite-plugin.ts`, build only: the dev server uses inline scripts) that limits the page to its own files. Settings → App installs the app and checks `version.json` for updates. Development and tests never register the worker, and the mocked Playwright config blocks service workers. Background: `docs/operations/pwa.md` (written for the earlier server deployment).
