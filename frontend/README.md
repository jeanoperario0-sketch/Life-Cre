# Life OS — Frontend

React + TypeScript + Vite, Tailwind CSS v4, shadcn/ui (Radix), TanStack Query, React Router, React Hook Form + Zod.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server. Proxies `/api` and `/sanctum` to `LIFEOS_API_ORIGIN` (default `http://localhost:8000`) |
| `npm run typecheck` | TypeScript project build (app + tests) |
| `npm run lint` | oxlint |
| `npm test` | Vitest component and contract tests |
| `npm run test:e2e` | Playwright smoke tests on phone, tablet, desktop (builds and serves on port 4319). First run: `npx playwright install chromium` |
| `npm run build` | Type check + production build |
| `npx playwright test -c playwright.browsers.config.ts --workers=2` | Same mocked suite on Firefox, WebKit (desktop and iPhone 13) and Chromium at 320 px. First run: `npx playwright install firefox webkit`. Known tooling failures: see D-32 and D-33 in `docs/architecture/13-release-qa-report.md` |
| `npx playwright test -c playwright.real.config.ts` | Full stack, no mocks: Vite (port 5199) → Laravel API → PostgreSQL. Needs `docker compose --profile serve up -d api` and a fictional member `e2e@example.test` / `correct-horse-battery` (see below) |

## Backend

The Laravel API lives in `../backend`. Component tests and `npm run test:e2e` stub it with the documented examples in `../docs/api/openapi.yaml`; the real-stack run uses the live API.

Seed the fictional end-to-end member (local database only):

```sh
docker compose run --rm php php artisan tinker --execute="Database\Factories\UserFactory::new()->create(['email'=>'e2e@example.test','display_name'=>'Rin'])"
```

## Structure

See `../docs/ux/03-design-system.md` and `../docs/architecture/02-module-dependencies.md` §5.

```text
src/
├── app/                router, providers, guards, layouts, navigation, static pages
├── components/ui/      shadcn/ui primitives (generated, then adjusted for size/contrast)
├── components/shared/  states, form field, form dialog, page header, chrome, reminder times, Plan and Journal tabs
├── lib/                formatting, online status, safe redirects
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
