# Life OS — Frontend

React + TypeScript + Vite, Tailwind CSS v4, shadcn/ui (Radix), TanStack Query, React Router, React Hook Form + Zod.

Life OS runs offline on one device (ADR-0027, `../docs/architecture/14-offline-local-first.md`). Member data lives in
on-device SQLite (WebAssembly, in a Web Worker) behind a PIN lock. Nothing talks to a server: the only network
requests are for the app's own files, and new versions arrive from GitHub Pages (once published) only when online.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server at `/`. No proxy: the app talks only to its own on-device database |
| `npm run typecheck` | TypeScript project build (app + tests) |
| `npm run lint` | oxlint |
| `npm test` | Vitest component and contract tests |
| `npm run test:offline` | Playwright on the built app: builds with `LIFEOS_BASE=/life-os-app/` (set by the config, not the shell) and serves `dist` on port 4391. Real on-device storage, PIN setup and unlock, offline open, backup download, erase and restore, a second tab, no outside requests, no console errors or CSP violations. Chromium, one worker. First run: `npx playwright install chromium` |
| `npm run build` | Type check + production build + `check:precache`. For the published sub-path: `LIFEOS_BASE=/life-os-app/ npm run build` (in Git Bash prefix `MSYS_NO_PATHCONV=1`, or the path is rewritten and the build refuses it) |
| `npm run publish:site` | Publish to the install link `https://jeanoperario0-sketch.github.io/life-os-app/`: refuses uncommitted changes, builds for `/life-os-app/` (set from Node), writes `404.html` and `.nojekyll`, clones the public repository `jeanoperario0-sketch/life-os-app` into a temporary folder, replaces its files and pushes one commit `Publish Life OS <version> (build <commit>)`, never force-pushing; pushes nothing when unchanged. Run by the owner only; the repository and Pages are not set up yet |
| `npm run publish:site -- --dry-run` | Same build and checks, lists the files and commit message that would be published, and stops before any network access |
| `npm run check:precache` | Checks `dist/`: every JS, CSS, wasm, font, icon and page is in the service worker's precache, and no precache or manifest path is absolute |
| `npm run icons` | Render PWA icons, native icons and splash screens from `scripts/brand-icon*.svg` |
| `npm run cap:sync`, `cap:android`, `cap:ios` | Build and copy into the Capacitor projects. Retired with the APK (ADR-0027); removed in a later plan |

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

Production builds generate `dist/sw.js` from `src/pwa/sw-template.js` and `dist/version.json` (`{ version, build }`). The worker precaches every file the app needs to open offline (pages, JS including lazy routes and the database worker, CSS, `sqlite3.wasm`, fonts, icons, manifest) with paths relative to itself, so one build works at `/` or under `LIFEOS_BASE` (e.g. `/life-os-app/`). It handles only the app's own files under that base; every page opens from this version's cached `index.html` (cache-first), and new versions arrive only through the worker update (Reload in the banner or Settings → App). The precache is filled with `cache: 'reload'`. The build writes the manifest `id` as the base path. The built `index.html` carries a Content Security Policy (`src/pwa/vite-plugin.ts`, build only: the dev server uses inline scripts) that limits the page to its own files. Settings → App installs the app and checks `version.json` for updates. Development and Vitest never register the worker; `npm run test:offline` tests the real one. Background: `../docs/operations/pwa.md`.
