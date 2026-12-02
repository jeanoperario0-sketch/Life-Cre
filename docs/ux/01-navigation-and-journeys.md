# UX 01 — Navigation Map and Key User Journeys

| Field | Value |
|---|---|
| Phase | 02 |
| Version | 1.0 (draft for owner review) |
| Date | 2026-12-01 |
| Baseline | SRS v1.0, `prototype/index.html` (visual reference only) |

**[OWNER]** marks UX decisions that need owner approval. They are collected in §5.

---

## 1. Navigation principles

1. **Today first.** Signed-in members land on Today. Everything due today is reachable from there in one tap (FR-CORE-012).
2. **Name things by what members recognize.** "Money", not "Finance module"; "Habits", not "Habit tracker".
3. **Navigation follows visibility.** Hidden modules disappear from every menu (FR-CORE-011); the bar re-flows.
4. **Same structure on every size.** Desktop left rail and mobile bottom bar hold the same destinations in the same order.
5. **Help is never far.** "Get support" is reachable in at most two interactions from mood, journal, and settings (FR-EMO-004).

---

## 2. Navigation map

```mermaid
flowchart TB
    subgraph public["Public (guest)"]
        welcome["/welcome"]
        signin["/sign-in"]
        register["/register<br/>(invite link: /register?invite=…)"]
        verify["/verify-email"]
        forgot["/forgot-password"]
        reset["/reset-password"]
        support_pub["/support<br/>(public support resources)"]
    end

    subgraph onboarding["Onboarding (first sign-in)"]
        ob1["/start/about — disclaimer"]
        ob2["/start/areas — choose areas"]
        ob3["/start/habits — starter habits (COULD)"]
        ob4["/start/reminders — reminder preferences"]
    end

    subgraph app["Signed in"]
        today["/today"]
        subgraph care["Self-care"]
            care_hub["/self-care"]
            water["/self-care/water"]
            sleep["/self-care/sleep"]
            mood["/self-care/mood"]
            gratitude["/self-care/gratitude"]
            activity["/self-care/activity (R2)"]
            routines["/self-care/routines (R2)"]
            meals["/self-care/meals (R2)"]
            focus["/self-care/focus (R2)"]
            wellbeing["/self-care/activities (R2)"]
        end
        subgraph plan["Habits → Plan (R2)"]
            habits["/habits"]
            habit_d["/habits/:id"]
            goals["/plan/goals (R2)"]
            planner["/plan/day (R2)"]
            calendar["/plan/calendar (R2)"]
        end
        subgraph journal["Journal"]
            j_list["/journal"]
            j_new["/journal/new"]
            j_entry["/journal/:id"]
            notes["/journal/notes (R2)"]
            growth["/journal/growth (R3)<br/>skills, courses, library"]
        end
        subgraph money["Money"]
            m_month["/money"]
            m_add["/money/add"]
            m_cat["/money/categories"]
            m_budget["/money/budgets (R2)"]
            m_income["/money/income (R2)"]
            m_save["/money/savings (R2)"]
        end
        insights["/insights (R2)"]
        inbox["/notifications"]
        subgraph settings["Settings"]
            s_profile["/settings/profile"]
            s_pref["/settings/preferences"]
            s_areas["/settings/areas"]
            s_notif["/settings/notifications"]
            s_sec["/settings/security<br/>password, two-step, sessions"]
            s_priv["/settings/privacy<br/>export, delete account"]
            s_about["/settings/about<br/>disclaimer, terms, privacy"]
        end
        support["/support"]
    end

    welcome --> signin
    welcome --> register
    register --> verify --> ob1 --> ob2 --> ob3 --> ob4 --> today
    signin --> today
    signin --> forgot --> reset --> signin
    today --> care_hub
    today --> habits
    today --> j_new
    today --> m_add
    mood --> support
    j_list --> support
    s_about --> support
```

### 2.1 Primary navigation

| Order | Label | Route | Icon (Lucide) | R1 | R2 | R3 |
|---|---|---|---|---|---|---|
| 1 | Today | `/today` | `sun` | ✓ | ✓ | ✓ |
| 2 | Self-care | `/self-care` | `heart` | ✓ | ✓ | ✓ |
| 3 | Habits → Plan | `/habits` → `/plan` | `calendar-check` | "Habits" | "Plan" (Habits, Goals, Day, Calendar) | "Plan" |
| 4 | Journal | `/journal` | `book-open` | ✓ | ✓ (+ Notes) | ✓ (+ Growth) |
| 5 | Money | `/money` | `wallet` | ✓ | ✓ | ✓ |
| 6 | Insights | `/insights` | `chart-line` | — | ✓ | ✓ |

Secondary (header on all sizes): notifications bell with unread count (`/notifications`), account menu (Settings, Get support, Sign out).

### 2.2 Layout per size

| Width | Pattern |
|---|---|
| ≥ 1024 px | Left rail with labels (items 1–6), header with bell and account menu |
| 640–1023 px | Collapsed rail (icons + tooltips), same header |
| < 640 px | Bottom bar with up to 5 items; header with bell and account menu. **[OWNER UX-D2]** When 6 destinations exist (R2), Insights moves into the Today screen ("Your week" card) and the account menu. |

---

## 3. Route guards

| Guard | Applies to | Behavior |
|---|---|---|
| Guest only | `/welcome`, `/sign-in`, `/register`, `/forgot-password`, `/reset-password` | Signed-in members redirect to `/today` |
| Signed in | All app routes | Redirect to `/sign-in?next=…` |
| Verified | All app routes except `/verify-email`, `/settings/*`, `/support` | Redirect to `/verify-email` (API returns `email_unverified`) |
| Terms current | All app routes | Show acceptance screen first (FR-CORE-018) |
| Area visible | Module routes | Hidden area → "This area is hidden. Show it in Settings → Areas." with a button |
| Onboarding | First sign-in only | Skippable in one action (FR-CORE-017) |

---

## 4. Key user journeys

### J-01 First run (PER-1, PER-2) — W-01

```mermaid
flowchart LR
    a["Open invite or /register"] --> b["Enter name, email, password<br/>accept terms, read disclaimer"]
    b --> c["Check your inbox"]
    c --> d{"Link opened within P-01?"}
    d -- no --> e["Link expired → Send a new link"] --> c
    d -- yes --> f["Choose areas to show"]
    f --> g["Pick starter habits (or skip)"]
    g --> h["Reminder preferences"]
    h --> i["Today, with first habits listed"]
```

Success measure: a new member reaches Today with at least one habit in under 3 minutes (usability test target, not a system requirement).

### J-02 Morning check-in (PER-1) — W-03

```mermaid
journey
    title Morning check-in on phone (target: under 60 seconds)
    section Open
      Open app to Today: 5: Member
    section Log
      Tick "Morning stretch": 5: Member
      Add a glass of water: 5: Member
      Log mood "Okay": 4: Member
    section Leave
      See "2 of 5 habits done": 4: Member
```

### J-03 Evening wind-down (PER-2) — W-03, W-05

```mermaid
journey
    title Evening wind-down
    section Habits
      Reminder "Time for your evening habits": 3: Member
      Tick "Skincare routine": 5: Member
    section Reflect
      Open Journal from Today: 4: Member
      Read daily prompt: 4: Member
      Write two lines, Save entry: 5: Member
      Add three gratitude items: 4: Member
```

### J-04 Hard day (PER-2) — FR-EMO-004

```mermaid
flowchart LR
    a["Log mood: Low"] --> b["Saved. Optional: add a note"]
    b --> c["Quiet link under the mood control:<br/>'Need support? See resources'"]
    c --> d["/support<br/>Life OS can't help in an emergency.<br/>Contact local emergency services.<br/>Region resources (OQ-13)"]
```

No automatic pop-ups, scores, or interpretations follow a low mood (FR-EMO-005). The support link is always visible, not triggered by the value.

### J-05 Log an expense (PER-4) — W-06

```mermaid
flowchart LR
    a["Today: Money card → Add expense"] --> b["Amount (numeric keypad), category, date = today, note optional"]
    b --> c{"Valid?"}
    c -- no --> d["Inline message with example: 'Enter an amount greater than 0, like 12.50'"] --> b
    c -- yes --> e["Expense added: $12.50 · Food"] --> f["Today and month total update"]
```

### J-06 Act on a reminder — W-07

```mermaid
flowchart LR
    a["Push or inbox: 'Time for your evening habits'"] --> b["Tap → /today#habits"]
    b --> c["Tick habit"] --> d["Notification marked read"]
```

### J-07 Leave Life OS — W-08, W-09

```mermaid
flowchart LR
    a["Settings → Privacy"] --> b["Export my data"]
    b --> c["Confirm password (and code if two-step is on)"]
    c --> d["We're preparing your export. We'll notify you."]
    d --> e["Download export (expires in P-15)"]
    a --> f["Delete account"]
    f --> g["Confirm password + type DELETE"]
    g --> h["Account scheduled for deletion. Signed out everywhere."]
```

### J-08 Edit conflict — W-11

```mermaid
flowchart LR
    a["Save edited entry on laptop"] --> b{"409 version_conflict"}
    b --> c["Dialog: 'This entry changed on another device.'<br/>Show both versions"]
    c --> d["Keep mine"]
    c --> e["Keep the other version"]
    c --> f["Copy my text, then choose"]
```

---

## 5. UX decisions needing owner approval

| ID | Decision | Options | Recommendation |
|---|---|---|---|
| UX-D1 | Day dial on Today in R1 | (a) Ship dial in R1 with sleep and habit marks only. (b) Ship dial in R2 when routine blocks exist (FR-PLAN-003). | (b). In R1 the dial would be mostly empty; Today uses a simple progress header and lists. |
| UX-D2 | Mobile navigation when Insights arrives (R2) | (a) Five tabs, Insights via Today card and menu. (b) Five tabs with "More". (c) Six tabs. | (a). Validate in usability test. |
| UX-D3 | Visual direction | (a) Adopt prototype direction (sage, pine ink, marigold, plum; Bricolage Grotesque, Atkinson Hyperlegible, IBM Plex Mono). (b) New brand exploration. | (a) as baseline; Atkinson Hyperlegible supports readability. Confirm with OQ-28 naming. |
| UX-D4 | R1 label "Habits" becoming "Plan" in R2 | (a) Rename in R2. (b) Use "Plan" from R1. | (a). Specific labels beat placeholders. **Approved (a), 2026-12-02 (ADR-0019).** |
| UX-D5 | Starter habits list in onboarding | Content needs approval with other wellness content | Covered by OQ-13. |
