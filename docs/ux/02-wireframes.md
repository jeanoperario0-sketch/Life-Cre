# UX 02 — Low-Fidelity Wireframes

| Field | Value |
|---|---|
| Phase | 02 |
| Version | 1.0 (draft for owner review) |
| Date | 2026-12-01 |
| Covers | Onboarding, Today dashboard, Planner, Self-care, Journal, Finance |

Wireframes describe structure, content, states, and copy. They do not set visual style; the visual baseline is the prototype, pending UX-D3. Sketches use mobile width first (≈ 360 px) and note desktop changes.

Every screen has these shared states unless stated otherwise:

| State | Treatment |
|---|---|
| Loading | Skeleton rows in the final layout; no spinners longer than 300 ms without a skeleton |
| Error (server) | Inline panel: what failed + "Try again" button; uses `error.message` |
| Offline | Top banner "You're offline. Changes can't be saved until you reconnect." Write buttons disabled; typed text stays (OFF-001..003) |
| Conflict | `ConflictDialog` (J-08) |
| Hidden area | Not reachable from nav; direct URL shows "This area is hidden" with "Show in Settings" |

Copy rules: buttons say exactly what happens ("Save entry", "Add expense"); confirmations reuse the verb ("Entry saved", "Expense added"); errors say what to fix with an example; empty states invite one action.

---

## 1. Onboarding (FR-CORE-016, 017, FR-NOT-003)

Four steps, progress shown as "Step n of 4". "Skip setup" on every step goes to Today with defaults. Back button on steps 2–4.

### 1.1 Step 1 — About Life OS

```text
┌──────────────────────────────────┐
│ Step 1 of 4              Skip setup│
│                                    │
│ Welcome, Sam                       │
│ Life OS keeps your routines, mood, │
│ journal and money in one private   │
│ place.                             │
│                                    │
│ ┌────────────────────────────────┐ │
│ │ ⓘ Life OS is a personal        │ │
│ │ tracking tool. It isn't medical│ │
│ │ or mental-health care.         │ │
│ │ Get support →                  │ │
│ └────────────────────────────────┘ │
│                                    │
│ Only you can see what you write.   │
│                                    │
│            [ Continue ]            │
└──────────────────────────────────┘
```

### 1.2 Step 2 — Choose your areas (FR-CORE-011)

```text
┌──────────────────────────────────┐
│ Step 2 of 4              Skip setup│
│ What do you want to track?         │
│ You can change this any time in    │
│ Settings.                          │
│                                    │
│ [✓] Self-care   water, sleep, mood │
│ [✓] Habits      daily routines     │
│ [✓] Journal     entries, gratitude │
│ [ ] Money       expenses           │
│                                    │
│ ‹ Back               [ Continue ]  │
└──────────────────────────────────┘
```

Checkbox list with descriptions as part of each label. At least one area required; error: "Choose at least one area."

### 1.3 Step 3 — Starter habits (COULD; content OQ-13)

```text
┌──────────────────────────────────┐
│ Step 3 of 4              Skip setup│
│ Start with a few habits            │
│                                    │
│ [✓] Morning stretch     every day  │
│ [ ] Drink water         every day  │
│ [✓] Read 20 pages   Mon · Wed · Fri│
│ [ ] Phone away by 22:00  every day │
│ + Write your own                   │
│                                    │
│ ‹ Back       [ Add 2 habits ]      │
└──────────────────────────────────┘
```

Primary button text counts selections ("Add 2 habits"; "Continue without habits" when none).

### 1.4 Step 4 — Reminders (FR-NOT-003; channels OQ-04)

```text
┌──────────────────────────────────┐
│ Step 4 of 4                        │
│ When should we remind you?         │
│                                    │
│ Habit reminders          [ On  ●] │
│ Quiet hours   22:00 ─ 07:00  Edit  │
│                                    │
│ Reminders never show what you      │
│ wrote, how you feel, or amounts.   │
│                                    │
│ ‹ Back          [ Go to Today ]    │
└──────────────────────────────────┘
```

---

## 2. Today dashboard (FR-CORE-012)

R1 layout without the day dial (UX-D1 recommendation). Order reflects a morning check-in: habits, mood, water, journal, money.

### 2.1 Mobile (R1)

```text
┌──────────────────────────────────┐
│ Tue, 1 Dec                🔔2  ◯ │
│ Good morning                       │
│ ┌────────────────────────────────┐ │
│ │ 2 of 5 habits done   ▓▓▓▓░░░░  │ │
│ └────────────────────────────────┘ │
│ Habits                     See all │
│ [✓] Morning stretch          07:12 │
│ [✓] Take vitamins            08:05 │
│ [ ] Midday walk              12:30 │
│ [ ] Read 20 pages            19:00 │
│ [ ] Skincare routine         21:30 │
│                                    │
│ How do you feel?        not logged │
│ ( Low )( Meh )(Okay)(Good)(Great)  │
│ Need support? See resources        │
│                                    │
│ Water            750 of 2,000 ml   │
│ ▮▮▮▯▯▯▯▯     [ − ] [ Add a glass ] │
│                                    │
│ Journal                            │
│ "What gave you energy today?"      │
│ [ Write entry ]                    │
│                                    │
│ Money this month          $128.30  │
│ [ Add expense ]                    │
├──────────────────────────────────┤
│ Today Self-care Habits Journal Money│
└──────────────────────────────────┘
```

| Element | Behavior | Trace |
|---|---|---|
| Header date | Member's local date; greeting by local time | NFR-L10N-002 |
| Progress header | Count + bar with text; no score (OQ-23) | FR-CORE-012 |
| Habit rows | Whole row is the toggle (`aria-pressed`); time shows completion time or scheduled time; `count` habits show "3 of 8" with +1 button | FR-HAB-002 |
| Mood | Radio group with text labels; arrow-key navigation; support link always visible | FR-EMO-001, 004 |
| Water | Glass icons are decorative; text carries the value | FR-PHY-001 |
| Journal card | Shows prompt, or "Entry written · Open" if one exists | FR-JRN-002 |
| Money card | Month total; hidden if Money area hidden | FR-FIN-006 |
| Empty (no habits) | "No habits yet. [ Create a habit ]" | — |

### 2.2 Desktop (R1)

```text
┌────────────┬──────────────────────────────────────────────────────────┐
│ ◐ Life OS  │ Tuesday, 1 December 2026                    🔔2   Sam ▾ │
│            │ Good morning                                             │
│ ☀ Today    │ ┌────────────────────────────────┐ ┌───────────────────┐ │
│ ♡ Self-care│ │ Habits            2 of 5 done  │ │ How do you feel?  │ │
│ ✓ Habits   │ │ [✓] Morning stretch     07:12  │ │ (Low)(Meh)(Okay)  │ │
│ ▤ Journal  │ │ [✓] Take vitamins       08:05  │ │ (Good)(Great)     │ │
│ ◫ Money    │ │ [ ] Midday walk         12:30  │ │ Need support? →   │ │
│            │ │ [ ] Read 20 pages       19:00  │ ├───────────────────┤ │
│            │ │ [ ] Skincare routine    21:30  │ │ Water 750/2,000 ml│ │
│            │ └────────────────────────────────┘ │ [−] [Add a glass] │ │
│            │ ┌────────────────────────────────┐ └───────────────────┘ │
│            │ │ Journal                        │ ┌───────────────────┐ │
│            │ │ What gave you energy today?    │ │ Money this month  │ │
│            │ │ [ text area ............... ]  │ │ $128.30           │ │
│            │ │                  [ Save entry ]│ │ [ Add expense ]   │ │
│            │ └────────────────────────────────┘ └───────────────────┘ │
└────────────┴──────────────────────────────────────────────────────────┘
```

Desktop allows quick journal writing inline (draft autosave applies, FR-JRN-006).

### 2.3 R2 additions

Day dial card (if UX-D1 = b) above habits, showing routine blocks and the "now" hand as in the prototype; "Coming up" list of next three blocks and tasks; "Your week" card linking to Insights.

---

## 3. Planner (R2; FR-PLAN-001..004)

### 3.1 Day view — mobile

```text
┌──────────────────────────────────┐
│ ‹  Wed, 2 Dec  ›          [Today] │
│ Day  Week  Month                   │
│                                    │
│ Overdue (1)                        │
│ [ ] Renew passport   due 30 Nov  ! │
│                                    │
│ Tasks (2)                          │
│ [ ] Call landlord          10:00   │
│ [ ] Buy birthday card              │
│                                    │
│ Routine                            │
│ 09:00–12:00  Deep work             │
│ 12:30–13:15  Midday walk           │
│                                    │
│ Habits due (3)          Open habits│
│                                    │
│ Events                             │
│ 18:00–19:00  Dentist               │
│                                    │
│               [ + Add task ]       │
└──────────────────────────────────┘
```

Groups match FR-PLAN-002 order. Overdue shown only when viewing today. Priority shown with icon + text ("High"), not colour alone. Empty date: "Nothing planned. [ Add task ]".

### 3.2 Week view — desktop

```text
┌──────────────────────────────────────────────────────────────────┐
│ ‹ 30 Nov – 6 Dec 2026 ›     Day  [Week]  Month     [ + Add ]      │
├─────────┬─────────┬─────────┬─────────┬─────────┬────────┬────────┤
│ Mon 30  │ Tue 1   │ Wed 2   │ Thu 3   │ Fri 4   │ Sat 5  │ Sun 6  │
│ ▒ Deep  │ ▒ Deep  │ ▒ Deep  │ ▒ Deep  │ ▒ Deep  │        │        │
│   work  │   work  │   work  │   work  │   work  │        │        │
│ • Renew │         │ • Call  │         │         │ Dentist│        │
│ passport│         │ landlord│         │         │ 18:00  │        │
└─────────┴─────────┴─────────┴─────────┴─────────┴────────┴────────┘
```

Recurring event edit asks: "Change only this event" / "Change this and following events" (FR-PLAN-004).

---

## 4. Self-care hub (R1; FR-PHY-001, 002, FR-EMO-001, 002, 004)

```text
┌──────────────────────────────────┐
│ Self-care                          │
│                                    │
│ Body                               │
│ ┌────────────────────────────────┐ │
│ │ Water   750 of 2,000 ml   [ + ]│ │
│ │ Sleep   7 h 10 m · quality 4/5 │ │
│ │         last night      [ Log ]│ │
│ └────────────────────────────────┘ │
│ Mind & feelings                    │
│ ┌────────────────────────────────┐ │
│ │ Mood    Okay · 08:14   [ Log ] │ │
│ │ Gratitude  not written [ Add ] │ │
│ └────────────────────────────────┘ │
│ Coming in a later release          │
│ Activity · Routines · Meals · Focus│
│                                    │
│ Need support? See resources        │
└──────────────────────────────────┘
```

### 4.1 Log sleep sheet

```text
┌──────────────────────────────────┐
│ Log sleep                    Close │
│ Went to bed   [ 1 Dec ] [ 23:30 ]  │
│ Woke up       [ 2 Dec ] [ 07:00 ]  │
│ Duration      7 h 30 m             │
│ How well did you sleep?            │
│ (1)(2)(3)(4)(5)   1 = poorly       │
│ Note (optional)                    │
│ [ .............................. ] │
│                  [ Save sleep ]    │
└──────────────────────────────────┘
```

Overlap error: "This overlaps sleep you already logged (22:45–06:30). Change the times or edit that entry." (`sleep_overlap`).

### 4.2 Mood check-in sheet

Scale with labels Low, Meh, Okay, Good, Great; emotion tags as toggle chips with "+ Add your own"; note with character count (P-09); "Save mood" → toast "Mood saved". Support link stays visible at the bottom. No interpretation text.

### 4.3 Gratitude sheet

Three numbered fields ("1.", "2.", "3." — a true list of up to three); "Save" enabled when at least one is filled; saves a journal entry of type gratitude.

---

## 5. Journal (R1; FR-JRN-001..006)

### 5.1 List

```text
┌──────────────────────────────────┐
│ Journal                  [ Write ] │
│ Entries   Notes (R2)               │
│ Filter: All types ▾  Any date ▾    │
│                                    │
│ ┌ Draft ─────────────────────────┐ │
│ │ Continue your draft · 2 min ago│ │
│ └────────────────────────────────┘ │
│ Today                              │
│ ▍ What gave me energy              │
│ ▍ The walk at lunch helped more…   │
│ Mon 30 Nov · Gratitude             │
│ ▍ Sun after rain; call with Mum; … │
│ Sun 29 Nov                         │
│ ▍ Reflection on the week           │
│                                    │
│          [ Load older entries ]    │
│ Need support? See resources        │
└──────────────────────────────────┘
```

Previews show the first line only. Empty: "Your journal is empty. Write two lines about today. [ Write entry ]". Page size P-31.

### 5.2 Editor

```text
┌──────────────────────────────────┐
│ ‹ Journal          Saved · 10:42  │
│ Date [ Tue 1 Dec ▾ ]  Type [Free▾]│
│ Prompt: What gave you energy      │
│ today?           [ Another prompt ]│
│ Title (optional)                   │
│ [ ............................. ]  │
│ B  I  • list  🔗                   │
│ ┌────────────────────────────────┐ │
│ │                                │ │
│ │  (body)                        │ │
│ │                                │ │
│ └────────────────────────────────┘ │
│ 1,240 / 20,000                     │
│ Link today's mood: Okay 08:14 [✓]  │
│ Tags: + add                        │
│ [ Delete ]          [ Save entry ] │
└──────────────────────────────────┘
```

| Element | Behavior |
|---|---|
| Status text | "Saving…", "Draft saved · 10:42", "Saved · 10:42", "Not saved — you're offline" |
| Character count | Live; over limit turns into "−35 over the limit" with text, Save disabled (EC-07) |
| Delete | Confirm dialog "Delete this entry? This can't be undone." [Cancel] [Delete entry] |
| Leaving with unsaved changes | Draft already autosaved; no blocking prompt unless offline |

---

## 6. Finance — Money (R1; FR-FIN-001, 002, 006, 007)

### 6.1 Month view

```text
┌──────────────────────────────────┐
│ Money                [ Add expense]│
│ ‹  December 2026  ›                │
│ Spent this month       $128.30     │
│                                    │
│ By category                        │
│ Food         $82.40  ▓▓▓▓▓▓▓░░ 64% │
│ Transport    $30.00  ▓▓▓░░░░░░ 23% │
│ Other        $15.90  ▓▓░░░░░░░ 13% │
│                                    │
│ Recent                             │
│ Tue 1 Dec  Coffee          $4.50   │
│ Tue 1 Dec  Groceries      $23.80   │
│ Mon 30 Nov Bus pass       $30.00   │
│              [ See all expenses ]  │
│ Manage categories                  │
└──────────────────────────────────┘
```

Percentages are printed next to bars (not colour alone). Empty month: "No expenses this month. [ Add expense ]".

### 6.2 Add expense sheet

```text
┌──────────────────────────────────┐
│ Add expense                  Close │
│ Amount                             │
│ [ $ 12.50                      ]   │
│ Category                           │
│ (Food)(Transport)(Home)(Health)    │
│ (Other) + New category             │
│ Date   [ Today ▾ ]                 │
│ Note (optional)                    │
│ [ ............................. ]  │
│                 [ Add expense ]    │
└──────────────────────────────────┘
```

Numeric keypad on mobile (`inputmode="decimal"`). Validation: "Enter an amount greater than 0, like 12.50." Currency symbol from profile; JPY shows no decimals.

### 6.3 Categories

List with rename and delete. Delete with entries opens: "Move 5 expenses to: [ Other ▾ ]  [ Move and delete ]" (FR-FIN-002).

### 6.4 R2 additions

Budgets: each category row gains "of $300 · $60 left" or "⚠ $20 over" (icon + text). Income tab and savings goals with progress percentage.

---

## 7. Accessibility notes for all wireframes

1. Each screen has one `h1`; cards use `h2`.
2. All toggles expose `aria-pressed` or are native checkboxes; mood is a `radiogroup`.
3. Sheets are modal dialogs with focus trap and return focus to the trigger.
4. Touch targets ≥ 44 × 44 px on mobile for primary actions (NFR-A11Y-008).
5. Toasts use `role="status"`; errors use `role="alert"` and are linked to fields with `aria-describedby`.
6. Charts and bars always have the number printed beside them (NFR-A11Y-004).
