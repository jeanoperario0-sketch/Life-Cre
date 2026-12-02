# Life OS — Investor Demo Pitch

**Format:** 10-minute pitch with a 3-minute live demo
**Demo asset:** `prototype/index.html` (open in any browser, works offline)
**Date:** 2026-12-01

> Figures in `[brackets]` are placeholders. Replace each one with a sourced, verified number before presenting. Do not present an unsourced market figure.

---

## Slide 1 — Title (0:00–0:20)

**On screen:** Life OS logo, the day dial from the prototype, one line: *"Your whole day, in one place."*

**Say:**
"Life OS is one app for the things people already try to manage in six different apps: their routines, their mood, their habits, their goals, their journal, and their money."

---

## Slide 2 — The problem (0:20–1:20)

**On screen:** A phone home screen crowded with separate apps — water tracker, habit app, notes, budgeting app, meditation app, calendar.

**Say:**
- "Most people who try to look after themselves end up with a stack of single-purpose apps."
- "Each app holds one slice of the day. None of them can tell you that you sleep worse in weeks you overspend, or that you skip your evening walk when your calendar is full."
- "So people stop opening them. The data is scattered, and the habit dies."

**Key point:** The problem is fragmentation, not lack of features.

---

## Slide 3 — The solution (1:20–2:00)

**On screen:** Six module icons orbiting one dial: Self-care, Habits, Goals, Planner, Journal, Money.

**Say:**
"Life OS puts the whole day on one screen. You see your routine as a 24-hour dial, check off habits, log how you feel, note what you spent, and write two lines in your journal — in under a minute. Because it all lives together, Life OS can show you the patterns between them."

---

## Slide 4 — Live demo (2:00–5:00)

Open `prototype/index.html` full screen. Follow this script exactly.

| Time | Action | What to say |
|---|---|---|
| 2:00 | Show the **Today** screen | "This is the first thing you see each morning. The dial is your day: sleep, routines, focus time. The gold hand is *now*." |
| 2:30 | Tick two habits | "Tick a habit. The dial and the day score update instantly. No separate app." |
| 3:00 | Pick a mood, add a glass of water | "Mood and water in two taps. We ask how you feel, not for a clinical score." |
| 3:30 | Type a journal line and save it | "One prompt a day. Short on purpose, so people actually write." |
| 4:00 | Add a small expense | "Money sits next to wellness. Spend shows against today's budget." |
| 4:30 | Resize the window to phone width | "Same product on phone, tablet, and desktop. One codebase ships to web, Android, and iOS." |

**Fallback:** If the projector fails, show screenshots in the appendix. The prototype needs no internet connection.

---

## Slide 5 — Why now (5:00–5:40)

**Say:**
- "People are paying for wellness and productivity apps, but they are tired of managing many subscriptions: `[source: survey or report on app fatigue / subscription consolidation]`."
- "Cross-platform tooling now lets a small team ship one product to web, Android, and iOS from a single codebase. Our cost to build and maintain is a fraction of a native-per-platform team."

---

## Slide 6 — Market (5:40–6:20)

| Layer | Definition | Figure |
|---|---|---|
| TAM | Global spend on self-improvement, wellness, and personal-finance apps | `[$X B — source]` |
| SAM | Smartphone users aged 20–40 in launch markets who pay for at least one such app | `[$X M — source]` |
| SOM | Realistic 3-year capture | `[$X M — method: users × conversion × price]` |

**Say:** "We start with people who already pay for one or more of these apps. They have the habit and the budget. We give them a reason to consolidate."

---

## Slide 7 — Business model (6:20–7:00)

| Tier | Price | Includes |
|---|---|---|
| Free | $0 | Today dashboard, 5 habits, mood, water, journal, basic expenses |
| Plus | `[$X / month]` | Unlimited habits and goals, budgets and savings, reports, reminders on all devices, data export |
| Later: Plus + AI | `[$X / month]` | Optional assistant for weekly reviews and pattern summaries |

**Say:** "Free proves value in the first week. Plus unlocks the insights that come from having everything in one place — that is the part single-purpose apps cannot copy."

---

## Slide 8 — Trust and privacy (7:00–7:40)

**Say:**
- "We hold journal entries, mood, and money. Trust is the product."
- "Every user sees only their own records, enforced on the server. Encrypted storage and backups. No passwords, tokens, or journal text in our logs."
- "Users can export or delete their account at any time."
- "We are a personal tracking tool. We do not diagnose, and we say so in the product."

---

## Slide 9 — Technology and roadmap (7:40–8:30)

**On screen:** Simple stack line + roadmap bar.

**Stack:** React + TypeScript frontend, Laravel API, PostgreSQL, Redis, Capacitor for Android and iOS, installable PWA. Modular monolith: simple to run now, split later only if scale demands it.

| Milestone | Scope | Target |
|---|---|---|
| M1 — Foundation | Requirements, design, auth, profile, CI | `[month]` |
| M2 — Private beta | Today dashboard, habits, mood, water, journal | `[month]` |
| M3 — Public web + PWA | Goals, planner, calendar, expenses, budgets | `[month]` |
| M4 — Mobile launch | Android and iOS store release, push reminders | `[month]` |
| M5 — Insights | Reports, cross-module patterns, optional AI | `[month]` |

---

## Slide 10 — Competition (8:30–9:00)

| | Single-purpose apps (habit, mood, budget) | General notes / planner tools | **Life OS** |
|---|---|---|---|
| Wellness + planning + money together | No | Manual setup | **Yes** |
| Ready-made routines, no setup | Partly | No | **Yes** |
| Patterns across areas of life | No | No | **Yes** |
| Web, Android, iOS | Varies | Yes | **Yes** |

**Say:** "Others own one slice. Our moat is the connected data — the longer someone uses Life OS, the more it knows about how their day fits together."

---

## Slide 11 — Team (9:00–9:20)

`[Founder names, roles, one relevant achievement each]`
`[Advisors, if any]`

---

## Slide 12 — The ask (9:20–10:00)

**Say:**
"We are raising `[$X]` `[pre-seed / seed]` to take Life OS from prototype to public launch in `[N]` months."

| Use of funds | Share |
|---|---|
| Product and engineering | `[X%]` |
| Design and research | `[X%]` |
| Security, infrastructure, compliance | `[X%]` |
| Growth and launch | `[X%]` |

**Milestones this round buys:** private beta with `[N]` users, public web and PWA launch, Android and iOS release, first paying subscribers.

**Close:** "Everyone already tries to run their life from their phone. We want to give them one place to do it well."

---

## Appendix — Likely investor questions

**Why will people switch from apps they already use?**
They do not need to switch everything at once. Life OS replaces the lightest apps first (water, mood, habits) and earns trust before asking for finance and journal data.

**Is this a medical product?**
No. Life OS is a personal tracking and planning tool. It does not diagnose or treat. Product copy and onboarding state this clearly.

**How do you keep costs low?**
One codebase for web, Android, and iOS. A modular monolith on a standard stack (Laravel, PostgreSQL, Redis) that any experienced team can run. No microservices until scale requires them.

**What about AI?**
AI is optional and later. The core product must be useful without it. When added, it summarizes the user's own data on request and never shares it.

**What is still undecided?**
Offline sync rules, notification channels, hosting region, and whether health and finance data can be shared. These are scheduled for the discovery phase.

## Before you present — checklist

- [ ] Replace every `[bracketed]` placeholder with a sourced figure.
- [ ] Open `prototype/index.html` once to confirm it loads, then reset it (Settings → *Reset demo data* in the prototype footer).
- [ ] Rehearse the demo to 3:00 or less.
- [ ] Take screenshots of each demo step for the fallback.
