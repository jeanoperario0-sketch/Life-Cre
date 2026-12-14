# UX 03 — Design System

| Field | Value |
|---|---|
| Phase | 06 — UI foundation |
| Version | 1.0 |
| Date | 2026-12-01 |
| Code | `frontend/src/index.css` (tokens), `frontend/src/components/ui/` (shadcn/ui), `frontend/src/components/shared/` |
| Visual baseline | UX-D3 — prototype palette and type |
| Live reference | `/design-system` route, development builds only |

Change a token here first, then in `index.css`. Every colour pair used for text or controls has its contrast ratio recorded below.

---

## 1. Tokens

### 1.1 Colour

Semantic tokens follow the shadcn/ui contract, so every shadcn component picks them up without overrides.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--background` | `#e6ece8` fog | `#0f1714` | Page |
| `--foreground` | `#1b2a25` pine ink | `#e4ece7` | Body text |
| `--card` / `--popover` | `#f7faf8` | `#17221e` | Cards, menus, dialogs |
| `--primary` | `#1b2a25` | `#e4ece7` | Primary buttons, avatar, badges |
| `--secondary` / `--muted` | `#dce4df` | `#22302b` | Secondary buttons, tab list, skeletons |
| `--muted-foreground` | `#55675f` | `#98aaa2` | Secondary text |
| `--accent` | `#d5e2db` | `#22302b` | Hover rows |
| `--destructive` | `#a3402e` | `#e07a63` | Errors, delete |
| `--border` | `#cbd6d0` | `#2a3833` | Dividers (decorative) |
| `--input` | `#718279` | `#5c6f67` | Input and checkbox borders |
| `--ring` | `#a86a12` | `#f0b456` | Focus outline |
| `--lagoon` | `#2f7471` | `#5db0aa` | Movement, water, progress fills |
| `--sun` | `#d9922a` | `#f0b456` | Unread dot, "now" accent (decorative only in light) |
| `--plum` | `#7b4f82` | `#b68abc` | Mood, journal, wind-down |
| `--night` | `#3a4a6b` | `#8193bd` | Sleep, money icon |
| `--track` | `#dce4df` | `#22302b` | Progress track |

Chart colours `--chart-1..5` = lagoon, sun, plum, night, muted.

### 1.2 Contrast (WCAG 2.2)

Measured with the WCAG relative-luminance formula. AA needs 4.5:1 for text and 3:1 for UI components and focus indicators.

| Pair | Light | Dark | Requirement |
|---|---|---|---|
| foreground on card | 14.2 | 13.6 | Text ✓ |
| foreground on background | 12.5 | 15.1 | Text ✓ |
| muted-foreground on card | 5.7 | 6.7 | Text ✓ |
| muted-foreground on background | 5.0 | 7.5 | Text ✓ |
| muted-foreground on muted (inactive tab) | 4.6 | 5.6 | Text ✓ |
| lagoon on card | 5.2 | 6.4 | Text ✓ |
| plum on card | 6.1 | 5.7 | Text ✓ |
| night on card | 8.4 | 5.3 | Text ✓ |
| destructive on card | 6.0 | 5.6 | Text ✓ |
| input border on card | 3.3 | 3.1 | Non-text ✓ |
| ring on card | 4.2 | 8.9 | Focus ✓ |
| sun on card (light) | 2.5 | — | **Decorative only.** Never text, never the only signal |

Playwright runs axe (WCAG 2.0/2.1/2.2 A and AA) on every primary page in light and dark mode at three viewports (§6).

### 1.3 Typography

| Role | Family | Weights | Token / class |
|---|---|---|---|
| Display and headings | Bricolage Grotesque (variable) | 600–800 | `--font-heading`, `font-heading` |
| Body and UI | Atkinson Hyperlegible | 400, 700 | `--font-sans` (default) |
| Data, times, amounts | IBM Plex Mono | 400, 500 | `--font-mono`, `.tabular` (tabular numerals) |

Fonts are self-hosted via `@fontsource` packages (ADR-0014; no third-party requests).

| Style | Size | Notes |
|---|---|---|
| Page title (h1) | `clamp(2rem, 4.4vw, 3.25rem)`, weight 800, tracking −0.035em | One per page, `id="page-title"`, receives focus after navigation |
| Section / card title (h2) | 1.125rem, weight 600 | Real heading inside `CardTitle` |
| Body | 1rem / 1.5 | Never below 1rem for paragraphs |
| Secondary | 0.875rem | Metadata, hints |
| Bottom-bar label | 0.7rem | Paired with a 20 px icon; the link itself is ≥ 56 px tall |

Atkinson Hyperlegible has no 500 weight, so buttons and labels use **bold (700)**, not medium.

### 1.4 Spacing, radius, elevation, breakpoints

| Token | Value | Use |
|---|---|---|
| Spacing scale | Tailwind 0.25rem steps | Page gutter 1rem (phone) / 2rem (≥ 640 px); card padding 1.25rem; grid gap 1rem |
| `--radius` | 0.875rem | `rounded-lg` controls; `rounded-xl` (≈ 19.6 px) cards |
| `--elevation-raised` / `shadow-raised` | soft 1-layer + ambient | Cards, active nav item |
| `--elevation-overlay` / `shadow-overlay` | deeper | Dialogs, menus |
| Breakpoint `sm` | 640 px | Bottom bar → icon rail |
| Breakpoint `lg` | 1024 px | Icon rail → labelled rail; Today grid becomes 12 columns |

### 1.5 Sizes and touch targets (NFR-A11Y-008)

| Control | Height |
|---|---|
| Button default | 40 px |
| Button `lg` (primary actions on forms) | 44 px |
| Icon button | 40 px |
| Input | 40 px |
| Primary nav item | 44 px (rail), 56 px (bottom bar) |

shadcn's generated defaults (32 px) were raised in `button.tsx`, `input.tsx`, `tabs.tsx`.

---

## 2. Theme

Light, dark, and "match device" via `next-themes` (class strategy, `.dark` on `<html>`). Switch from the account menu → Theme. The choice is stored in `localStorage` (`lifeos-theme`) on this device only; it is not personal data. With one member per device and no accounts (ADR-0027), the theme no longer needs to follow an account across devices (FR-CORE-010).

Reduced motion: a global `prefers-reduced-motion` rule shortens all transitions and animations.

---

## 3. Components

All interactive primitives are shadcn/ui (`radix-nova` style, Radix base). Do not introduce another component library.

| Component | File | Notes |
|---|---|---|
| Button | `ui/button.tsx` | Variants: default, secondary, outline, ghost, destructive, link. Sizes raised (§1.5) |
| Input, Textarea, Label, Checkbox | `ui/*.tsx` | Use inside `FormField` |
| FormField | `shared/form-field.tsx` | Wires label, hint, error with `aria-describedby` and `aria-invalid`; error has `role="alert"` |
| Card | `ui/card.tsx` | Put a real `h2`/`h3` inside `CardTitle`; give region cards `role="region"` + `aria-labelledby` |
| Table | `ui/table.tsx` | `scope="col"` on headers; numbers right-aligned in `.tabular` |
| Tabs | `ui/tabs.tsx` | Arrow-key navigation; inactive text uses `muted-foreground` (contrast fix) |
| Dialog, AlertDialog | `ui/dialog.tsx`, `ui/alert-dialog.tsx` | Focus trap and focus return; AlertDialog for destructive confirmations |
| DropdownMenu | `ui/dropdown-menu.tsx` | Account menu; keyboard Enter/Escape/arrows |
| Tooltip | `ui/tooltip.tsx` | Only for the icon rail (640–1023 px); never the only label |
| Alert | `ui/alert.tsx` | Neutral and destructive |
| Badge, Separator, Skeleton | `ui/*.tsx` | |
| Toaster (sonner) | `ui/sonner.tsx` | Confirmations reuse the action verb ("PIN changed") |
| EmptyState, LoadingState, ErrorState, UnavailableNotice | `shared/states.tsx` | See §4 |
| PageHeader | `shared/page-header.tsx` | Eyebrow (mono), h1, description, actions |
| SkipLink, OfflineBanner, BrandMark, BrandName | `shared/chrome.tsx` | |

**Pitfall found in this phase:** never put React Router `NavLink` (function `className`) inside a Radix `asChild` Slot such as `TooltipTrigger asChild`. Slot joins `className` as a string and renders the function source as classes. Use `Link` with a computed class and `aria-current` (see `PrimaryNavLink` in `app/layouts/app-layout.tsx`). A regression test covers this.

---

## 4. States

| State | Component | Behaviour |
|---|---|---|
| Loading | `LoadingState` | Skeleton rows in the final layout, `role="status"` with a hidden label |
| Empty | `EmptyState` | Title + one sentence + one action |
| Error | `ErrorState` | `role="alert"`; shows `ApiError.message` (written for display by the API); unknown errors show a generic sentence, never internals; "Try again" when retryable |
| Offline | `OfflineBanner` | `role="status"`; appears on the `offline` event; text, not colour, carries meaning |
| Unavailable | `UnavailableNotice` | `role="note"` labelled "… not available yet"; used for areas in navigation that are not built. **Never render a control that does nothing.** |

---

## 5. Layouts and navigation

| Layout | File | Contents |
|---|---|---|
| Public | `app/layouts/public-layout.tsx` | Skip link, offline banner, brand, single centred column (max 28 rem), footer (support, terms, privacy, disclaimer) |
| Unlocked | `app/layouts/app-layout.tsx` | Skip link; one `nav "Main"` landmark (bottom bar < 640 px, icon rail 640–1023 px, labelled rail ≥ 1024 px); sticky header with notifications bell (unread count in the accessible name) and account menu; `main#main`; focus moves to the page h1 after each client-side navigation |

Primary navigation order is fixed (UX 01 §2.1): Today, Self-care, Habits, Journal, Money. Hidden areas (FR-CORE-011, `visible_modules` from `GET /me`) are removed from navigation.

There is no sign-in (ADR-0027): the public layout holds the welcome, PIN setup, unlock and erase screens; a locked app opens on Unlock, a new one on PIN setup. Route guards (`app/guards.tsx`) only decide what to show. The on-device database worker enforces the lock: every route but the lock screens and erase answers `423 locked` until the PIN unlocks it.

---

## 6. Verification

| Check | Tool | Where |
|---|---|---|
| Component and page behaviour | Vitest + Testing Library + MSW (responses from `docs/api/openapi.yaml` examples) | `npm test` |
| Contract agreement | Every OpenAPI example parsed by the frontend Zod schemas | `src/test/contract.test.ts` |
| Accessibility (structure, names, ARIA) | axe-core in jsdom (contrast disabled there) | Shell, PIN setup and unlock, state components, module pages |
| Built app end to end: setup, unlock, offline open, backup, erase, second tab, no outside requests, no console errors or CSP violations | Playwright, Chromium desktop | `npm run test:offline` (`e2e-offline/`) |

The mocked-API Playwright suite that checked keyboard, contrast and reflow with `@axe-core/playwright` on phone, tablet and desktop (`e2e/navigation.spec.ts`) was retired with the offline foundation; those checks have no browser-level replacement yet.

## 7. Copy rules

- Buttons say what happens: "Unlock", "Download backup", "Mark all as read".
- Confirmations reuse the verb: "PIN changed", "All notifications marked as read".
- Errors say what to fix with an example: "Enter an amount greater than 0, like 12.50."
- Never diagnostic or clinical wording (FR-EMO-005). Notification text is generic (FR-NOT-006).
