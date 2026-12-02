# 12 — Optional AI Assistant: Proposal and Privacy Review (Phase 12)

| Field | Value |
|---|---|
| Version | 0.1 (proposal for owner review) |
| Date | 2026-12-02 |
| Status | **Proposal. Nothing in this document is built.** No provider is connected, no SDK is installed, no member data leaves Life OS. |
| Blocked by | OQ-07 and the owner decisions in §12 |
| Decision record | ADR-0023 (Proposed) |
| Requirements | FR-AI-001..006, US-130..132, FR-EMO-004, FR-EMO-005, NFR-PRV-002, RSK-09, DEP-11 |

Implementation starts only after the owner approves the provider, use cases, data categories, retention, and consent text (§12). Until then, two guard tests fail the build if an AI SDK is added (§10.1).

---

## 1. Summary

The assistant would be an optional helper for three tasks the member starts:

| Feature key | What the member gets | Data it needs |
|---|---|---|
| `goal_steps` | Suggested steps (milestones) for one goal the member picks | That goal's title, optional description, target date, existing milestone titles |
| `habit_summary` | A short plain-language summary of progress for habits the member picks, over one week | Per picked habit: name, schedule type, done and expected counts for the week |
| `routine_draft` | A draft care routine (name, time of day, steps) from a short request the member types | The typed request; optionally the names of the member's existing routines |

Design rules, each enforced on the server:

1. **Off by default.** A new account has no consent and no categories (FR-AI-001, US-130 AC1).
2. **Narrow categories.** First release offers only `goals`, `habits` and `routines`. Journal, mood, emotions, gratitude, sleep, water, activity, meals, health and finance are **not offered at all**, not just off by default.
3. **Review before every send.** The member sees the exact data that will be sent and confirms it. The server sends only what the member saw (§5.3).
4. **Suggestions, not actions.** The model has no tools and cannot change anything. Suggestions show in a labelled panel. The member adds each item through the normal create endpoints, with normal validation and authorization.
5. **Bounded cost.** Per-member limits, a global monthly budget, payload and output caps, and a kill switch (§8).
6. **Private audit.** Life OS records that a request happened, which categories were sent, token counts and cost. It never stores or logs the prompt or the reply (§9).

## 2. Scope and non-goals

In scope for the first AI release, if approved: the three features above, Settings → AI, consent and revocation, the review sheet, the suggestion panel, the member's AI activity list, export and deletion of AI records.

Not in scope:

- Chat or free conversation. No conversation history is stored, so FR-AI-006 conversation deletion has nothing to act on; the activity list is exported and deletable instead.
- AI weekly review over mood or journal (FR-AI-005 with those categories). Needs a separate decision.
- Any AI processing of journal content (ADR-0008, OQ-11), mood, health or finance data.
- Model tools, web search, file upload, agents, batch jobs, background or scheduled AI runs. Every call is started by the member (FR-AI-003).
- Training, fine-tuning, embeddings or vector stores of member data.
- Browser-to-provider calls. The API key and all calls stay on the server.

## 3. Requirements check and conflicts

| Requirement | How this proposal meets it | Note |
|---|---|---|
| FR-AI-001 off by default, consent names provider and categories, revocable | §6 consent screen; `ai_consents` row only after confirm; revoke deletes the grant | — |
| FR-AI-002 only member-selected categories, default none | Server checks category per feature on every request | **Conflict:** FR-AI-002 lists journal, mood, habits, sleep, finance. This proposal offers goals, habits, routines. Owner to amend FR-AI-002 (AI-D4). |
| FR-AI-003 member-started only; contract prohibits training; opted-out = zero calls | No scheduled or background calls; contract item in §11; tests §10 | — |
| FR-AI-004 label, no diagnosis or advice, crisis → support page | Label on every output; output filter; crisis check before send and on output | Crisis phrase list needs owner approval (AI-D9) |
| FR-AI-005 weekly review summary (COULD) | `habit_summary` covers habits only | Mood or journal review not proposed |
| FR-AI-006 export and delete AI history | No conversations stored; `ai_consents` and `ai_requests` are exported and deleted | — |
| FR-EMO-005 no clinical labels anywhere | System prompt, output filter, content review checklist | — |
| NFR-PRV-002 no C3 in analytics or training | No analytics; provider contract | — |

## 4. Data categories and minimization

| Category | Offered | Fields sent | Never sent |
|---|---|---|---|
| Goals | Yes | One picked goal: title, description (member can untick it in review), target date as "in N weeks", milestone titles | Goal id, status history, numeric values, links, other goals |
| Habits | Yes | Picked habits only: name, "daily" / "some weekdays" / "N times a week", done and expected counts for one week | Habit ids, exact dates, times, notes, streak history, other habits |
| Routines | Yes | The member's typed request (max 300 characters); existing routine names if the member ticks "Use my routine names" | Routine ids, check history, reminder times |
| Journal, notes, reflections, gratitude | **No** | — | Everything |
| Mood, emotions | **No** | — | Everything |
| Sleep, water, activity, meals, focus | **No** | — | Everything |
| Finance | **No** | — | Everything |
| Account | **No** | — | Name, email, ids, time zone, locale, IP, device |

Rules:

- Each feature has one payload builder with an allow-list of fields. Anything not listed cannot be sent.
- Dates are relative ("week of 7 days", "in 6 weeks"). No absolute dates, no time zone.
- No identifiers. The provider sees only a random request id.
- Free text written by the member (goal description, routine request) can still contain sensitive details. The review sheet shows it and lets the member remove it before sending. This is a residual risk (§7, AI-T3).
- Payload cap: 16,000 characters of member data (about 4,000 tokens). Over the cap, the request is refused with "Too much is selected. Pick fewer habits and try again." Nothing is silently cut.

## 5. Data flow

### 5.1 Diagram

```mermaid
flowchart LR
    subgraph device["Member device"]
        ui["Life OS app"]
    end
    subgraph server["Life OS server (trust boundary)"]
        api["Assistant controller<br/>auth, owner scope, validation"]
        guard["AssistantGuard<br/>consent, category, limits,<br/>budget, crisis check"]
        build["Payload builder<br/>(allow-list per feature)"]
        prov["AssistantProvider<br/>(Disabled | Fake | approved provider)"]
        val["Output validator<br/>schema, filter, number guard"]
        audit[("ai_requests<br/>metadata only")]
        consent[("ai_consents")]
        spend[("ai_spend<br/>monthly cost, no owner")]
        pg[("Member records<br/>goals, habits, routines")]
        logs["Logs / error monitoring"]
    end
    ext["AI provider<br/>(not chosen; AI-D2)"]

    ui -->|"[TLS] 1 POST /ai/previews"| api --> guard --> build -->|"read (owner scope)"| pg
    build -->|"exact payload + hash"| api -->|"[TLS] 2 shown to member"| ui
    ui -->|"[TLS] 3 POST /ai/suggestions + hash"| api --> guard
    guard -->|"check"| consent
    guard -->|"check, reserve"| spend
    guard --> build -->|"recompute, compare hash"| prov
    prov -->|"[TLS] 4 payload, no ids"| ext
    ext -->|"5 JSON"| prov --> val -->|"suggestions (not stored)"| api -->|"[TLS] 6 labelled panel"| ui
    guard -->|"metadata"| audit
    ui -->|"7 member adds item:<br/>normal endpoint, normal validation"| pg

    build -.->|"NEVER journal, mood, health, finance"| ext
    prov -.->|"NEVER prompt or reply text"| logs
    ui -.->|"NEVER direct call, NEVER API key"| ext
```

### 5.2 Steps

| Step | What happens | Control |
|---|---|---|
| 1 Preview | Member picks a feature and its inputs (a goal, some habits, or typed text) | Owner scope on every id; another member's id returns 404; consent and category checked; nothing sent |
| 2 Review | Server returns the exact member-data JSON and its hash | The JSON shown is the JSON sent |
| 3 Confirm | Member presses "Send to <Provider>" | Same checks again; idempotency key; hash must match a fresh rebuild, else `409 ai_preview_stale` and a new preview |
| 4 Send | Server calls the provider with a fixed, versioned system prompt and the payload | No tools; output schema; max output tokens; timeout |
| 5 Reply | Provider returns JSON | Treated as untrusted input (§7) |
| 6 Show | Validated suggestions go to the client, labelled "AI suggestion" | Not stored on the server |
| 7 Add | Member adds an item, maybe after editing it | Normal endpoint (`POST /goals/{id}/milestones`, `POST /care-routines`); normal Form Request, Policy, transaction |

### 5.3 Why preview and send are separate calls

The brief requires the member to review exactly what is shared. The server rebuilds the payload at send time and compares its SHA-256 hash with the hash the member saw. If the member edited the goal in another tab between preview and send, the hashes differ and nothing is sent. The payload is never stored between the two calls, so no extra copy of C3 data exists.

## 6. Consent UX (low-fidelity)

Conventions follow `docs/ux/02-wireframes.md` and `docs/ux/03-design-system.md`; wireframes set structure and copy, not visual style. No new tokens.

The one distinctive element is how an AI suggestion looks. It must never look like saved data. Suggestions sit in a panel with a **dashed `--input` border** (3:1 against the card) and a text label "AI suggestion · not saved". The label carries the meaning, so it does not depend on colour or border alone. Saved records never use a dashed border elsewhere in the app, except the "not built yet" Settings rows, which have no actions.

### 6.1 Settings → AI, before consent

```text
┌──────────────────────────────────┐
│ ‹ Settings                         │
│ AI suggestions                     │
│                                    │
│ Off. Life OS sends nothing to an   │
│ AI service.                        │
│                                    │
│ If you turn this on, you choose    │
│ what it can use. Each time, you    │
│ see exactly what will be sent      │
│ before anything leaves Life OS.    │
│                                    │
│ [ Set up AI suggestions ]          │
└──────────────────────────────────┘
```

### 6.2 Consent screen (FR-AI-001, US-130 AC2)

```text
┌──────────────────────────────────┐
│ Set up AI suggestions              │
│                                    │
│ Provider: <Provider name>          │
│ Sent to: <region>. Not used to     │
│ train AI models. Deleted by the    │
│ provider after <N days | at once>. │
│ Read the provider's terms ↗        │
│                                    │
│ What it can use                    │
│ [ ] Goals                          │
│     A goal you pick: title,        │
│     description, milestones        │
│ [ ] Habits                         │
│     Habits you pick: name and how  │
│     many days you did them         │
│ [ ] Routines                       │
│     What you type, and your        │
│     routine names if you choose    │
│                                    │
│ Never used: journal, mood, sleep,  │
│ health, meals, money.              │
│                                    │
│ Suggestions can be wrong. They     │
│ aren't medical, money or legal     │
│ advice.                            │
│                                    │
│ [ Turn on AI suggestions ]         │
│ Cancel                             │
└──────────────────────────────────┘
```

- All boxes start unticked. The button stays disabled until at least one box is ticked.
- Toast: "AI suggestions turned on".
- If the provider, region, retention terms or consent text change, the grant is no longer valid and this screen shows again (consent is versioned).

### 6.3 Settings → AI, after consent

```text
┌──────────────────────────────────┐
│ AI suggestions          On         │
│ Provider: <Provider name>          │
│ Can use: Goals, Habits             │
│ [ Change what it can use ]         │
│                                    │
│ Your AI activity                   │
│ 2 Dec  Goal steps · Goals sent     │
│ 1 Dec  Habit summary · Habits sent │
│ Show all                           │
│                                    │
│ [ Turn off AI suggestions ]        │
└──────────────────────────────────┘
```

Turn off (US-130 AC4) asks once:

```text
┌──────────────────────────────────┐
│ Turn off AI suggestions?           │
│ Life OS stops sending anything     │
│ right away. Data already sent      │
│ can't be recalled from the         │
│ provider; it's kept there for      │
│ <N days | not kept>.               │
│ Your activity list stays until     │
│ you delete it.                     │
│ [ Turn off ]   Cancel              │
└──────────────────────────────────┘
```

Toast: "AI suggestions turned off". Activity list has "Delete activity" (all) with the same confirm pattern.

### 6.4 Entry point (goal detail)

```text
│ Milestones                         │
│ ○ Pick a course                    │
│ [ Suggest steps with AI ]          │   ← shown only if Goals is allowed
```

If AI is off, the button is not shown. There is no upsell in core screens.

### 6.5 Review sheet ("Review what will be sent")

```text
┌──────────────────────────────────┐
│ Review what will be sent           │
│ To: <Provider name>                │
│                                    │
│ Goal       Learn conversational    │
│            Spanish                 │
│ Description                        │
│ [✓] "Talk with my grandmother      │
│      by summer"                    │
│ Target     in 26 weeks             │
│ Milestones Pick a course           │
│                                    │
│ Nothing else is sent: no name,     │
│ email or dates.                    │
│ Show exactly what's sent ▾         │   ← expands the raw JSON
│                                    │
│ [ Send to <Provider name> ]        │
│ Cancel                             │
└──────────────────────────────────┘
```

- Unticking "Description" asks the server for a new preview; the hash changes.
- "Show exactly what's sent" shows the same JSON the server will send, in a monospace block.
- Sending state: "Sending… you can keep using Life OS." Cancel stays available.

### 6.6 Suggestion panel

```text
┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
  AI suggestion · not saved
  From <Provider>. Check before
  adding; it can be wrong.

  Join a weekly conversation    [Add]
  group
  Practise 15 minutes a day     [Add]
  Book one call with grandma    [Add]
  a month

  [ Add all 3 ]   Dismiss
└ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
```

- "Add" opens the normal milestone form, filled in, so the member can edit it. Saving uses the normal endpoint. Toast: "Milestone added".
- "Add all 3" confirms once ("Add 3 milestones to Learn conversational Spanish?") and then calls the normal endpoint three times; each item is validated on its own.
- Dismiss discards the suggestion. Nothing was stored.
- The habit summary shows the verified numbers from the weekly report above the AI text, so the AI text never replaces data:

```text
│ This week (from your records)      │
│ Walk 5 of 7 · Read 3 of 4          │
│ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐  │
│   AI suggestion · not saved        │
│   "Walking held steady most days.  │
│   Reading picked up after the      │
│   weekend."                        │
│ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘  │
```

### 6.7 Errors and limits (copy)

| Case | Message |
|---|---|
| Provider down, timeout | "AI suggestions aren't available right now. Nothing was sent or saved. Try again later." |
| Reply failed checks | "The suggestion couldn't be used. Nothing was added. Try again." |
| Data changed since review | "Your goal changed since you reviewed it. Check what will be sent and try again." |
| Daily limit | "You've used today's 10 AI suggestions. You can ask again tomorrow." |
| Global budget reached | "AI suggestions are paused for the rest of the month. Everything else works as usual." |
| Crisis phrases | Not an error: the support resources page (FR-EMO-004) opens instead, and nothing is sent. |
| Category not allowed | "AI can't use your habits. Change this in Settings → AI." with a link |

Accessibility: the review sheet and confirm dialogs trap focus and return it; the dashed panel has `role="region"` with the label "AI suggestion, not saved"; "Sending…" is announced through `aria-live="polite"`; all targets 44 px.

## 7. Threat model (STRIDE and LINDDUN)

Extends `06-threat-model-and-privacy.md` T-25. Likelihood and impact are before controls.

| ID | Category | Threat | L | I | Controls | Verified by (§10) |
|---|---|---|---|---|---|---|
| AI-T1 | Information disclosure | Data sent without consent, after revocation, or for an opted-out account | M | H | Default `DisabledProvider`; guard checks consent and category inside the send transaction; no scheduled calls | AT-01, AT-02, AT-03 |
| AI-T2 | Information disclosure | More data sent than shown | M | H | Allow-list builder per feature; hash binds review to send; payload snapshot tests | AT-05, AT-06, AT-07 |
| AI-T3 | Information disclosure | Member's free text contains health, mood or money details | H | M | Review shows the text; description can be unticked; copy says what is sent. Residual risk accepted by the member | AT-06, content review |
| AI-T4 | Information disclosure | Provider keeps, trains on, or leaks data | M | H | Contract: no training, short or zero retention, region, DPA, breach notice (§11). RSK-09 | Contract review, AI-D2 |
| AI-T5 | Tampering, elevation | Prompt injection in member text makes the model "act" | M | M | Model has no tools; output is data only; adding needs normal endpoint, policy and confirmation | AT-12, AT-13 |
| AI-T6 | Tampering | Reply contains HTML, script, links or markdown | M | M | Schema allows plain strings only; strip control characters and URLs; render as text (React escapes) | AT-10, AT-11 |
| AI-T7 | Safety | Reply diagnoses, gives medical, legal, tax or investment advice, or meets a crisis request | M | H | Versioned system prompt; output filter (term list); crisis check before send and on reply; label | AT-14, AT-15, AT-16 |
| AI-T8 | Integrity, repudiation | Summary invents numbers that look like data | M | M | Verified figures shown from the report; number guard rejects numbers not in the payload; label | AT-17 |
| AI-T9 | Denial of service, cost | One member or a bug runs up the bill | M | H | Per-member daily, monthly and per-minute limits; global monthly budget with reservation; caps on payload and output; idempotency key | AT-18..AT-22 |
| AI-T10 | Information disclosure | IDOR: preview another member's goal or habit | L | H | Owner scope; 404 before any build or send | AT-04 |
| AI-T11 | Information disclosure, elevation | API key leak | L | H | Server-only secret in secret manager; never in frontend bundle or logs; rotation runbook | AT-24, guard test G-2 |
| AI-T12 | Information disclosure | Prompt or reply text in logs, Sentry, queues or `failed_jobs` | M | H | Synchronous call, no queue; SDK debug logging off; Sentry scrubber drops provider request and response bodies; audit holds metadata only | AT-23, AT-25 |
| AI-T13 | Linkability, identifiability | Provider links requests to a person | M | M | No ids, names, email, dates or time zone; random request id per call. Provider still sees Life OS's account and server IP | AT-07 |
| AI-T14 | Unawareness | Member does not understand what is shared | M | M | Consent screen names provider and categories; review every time; activity list | Usability check before release |
| AI-T15 | Non-compliance | Provider, region or terms change without new consent | L | H | Consent row stores provider and consent version; mismatch voids the grant | AT-03 |
| AI-T16 | Detectability | Abusive partner sees AI activity | L | L | Activity shows feature and category only; member can delete it | AT-27 |
| AI-T17 | Availability | Provider outage affects core app | M | L | Feature isolated; circuit breaker; core flows never call the assistant | AT-19 |

## 8. Rate limits, cost controls and failure handling

### 8.1 Proposed parameters (owner to confirm, AI-D8)

| ID | Parameter | Proposed |
|---|---|---|
| AI-P1 | Requests per member per day (local date) | 10 |
| AI-P2 | Requests per member per calendar month | 60 |
| AI-P3 | Burst limit | 3 per minute (`throttle`) |
| AI-P4 | Global monthly budget | Owner sets; alert at 80 %, pause at 100 % |
| AI-P5 | Member-data cap per request | 16,000 characters |
| AI-P6 | Output cap | 3,000 tokens (`max_tokens`), includes model reasoning |
| AI-P7 | Provider timeout | 30 s, 1 retry on 429/5xx/connection error only |
| AI-P8 | Circuit breaker | Open for 5 min after 5 failures in 2 min |
| AI-P9 | Audit retention (`ai_requests`) | 12 months, then purged |

Only sent requests count toward AI-P1/P2. Previews, blocked requests and requests refused before sending do not.

### 8.2 Budget enforcement

Before sending, the guard reserves the worst-case cost of the request (input estimate plus AI-P6 at output price) in `ai_spend` with an atomic `UPDATE … WHERE cost + reserve <= budget`. After the reply, the reservation is replaced by the real cost from the provider's token counts. If the reservation fails, the request is refused with the paused message. A config flag `lifeos.ai.enabled` and per-feature flags switch the assistant off without a deploy.

### 8.3 Failure handling

| Failure | Behaviour | Member sees | Recorded |
|---|---|---|---|
| Timeout, connection error, 5xx, 429 | One retry with backoff, then stop | Unavailable message | `failed`, error code, no content |
| Provider refusal (`stop_reason` refusal) | No retry | "The suggestion couldn't be used…" | `refused` |
| Output cut off (`max_tokens`) | No retry, no partial use | Same | `failed: truncated` |
| Invalid JSON or schema, filter hit, number guard hit | Discard all of it | Same | `failed: invalid_output` or `blocked: filter` |
| Crisis phrases in input | Not sent | Support page | `blocked: crisis` (no text) |
| Same idempotency key retried by the client | Replays the first result's status; no second provider call | Same result | One row |
| Circuit open or budget paused | Not sent | Unavailable or paused message | `blocked` |

Because suggestions are only shown, never saved by the assistant, no failure can leave partial member data behind.

## 9. Storage, audit and retention

Revised from ERD §5.15 (that sketch assumed chat and the old category list). Not migrated until approved.

```sql
CREATE TABLE ai_consents (
  owner_id        uuid        PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  provider        text        NOT NULL,
  consent_version integer     NOT NULL,             -- text, provider terms, region
  categories      text[]      NOT NULL CHECK (cardinality(categories) >= 1
                  AND categories <@ ARRAY['goals','habits','routines']::text[]),
  consented_at    timestamptz NOT NULL,
  version         integer     NOT NULL DEFAULT 1
);                                                   -- revoke = DELETE; history lives in ai_requests and security_events

CREATE TABLE ai_requests (                           -- metadata only, never prompt or reply text
  «owned-append»,
  feature         text     NOT NULL CHECK (feature IN ('goal_steps','habit_summary','routine_draft')),
  categories      text[]   NOT NULL,
  provider        text     NOT NULL,
  model           text     NOT NULL,
  prompt_version  integer  NOT NULL,
  status          text     NOT NULL CHECK (status IN ('succeeded','failed','refused','blocked')),
  reason          text     NULL CHECK (char_length(reason) <= 40),   -- code, e.g. 'timeout', 'crisis'
  payload_hmac    bytea    NULL,                     -- HMAC-SHA256 with a server key; proves what was sent, reveals nothing
  input_tokens    integer  NULL,
  output_tokens   integer  NULL,
  cost_micro_usd  bigint   NULL CHECK (cost_micro_usd >= 0),
  latency_ms      integer  NULL
);
CREATE INDEX ai_requests_owner_idx ON ai_requests (owner_id, created_at DESC);

CREATE TABLE ai_spend (                              -- no owner, no member data
  month           date     PRIMARY KEY,              -- first day, UTC
  cost_micro_usd  bigint   NOT NULL DEFAULT 0,
  reserved_micro_usd bigint NOT NULL DEFAULT 0
);
```

Proposed provenance marker (AI-D10): `created_from text NULL CHECK (created_from = 'ai_suggestion')` on `goal_milestones`, `care_routines` and `care_routine_steps`. Shown as "Added from an AI suggestion" and included in the export.

| Data | Where | Kept | Export | Deletion |
|---|---|---|---|---|
| Consent | `ai_consents` | Until revoked | Yes (`assistant/`) | Revoke or account deletion |
| Activity (metadata) | `ai_requests` | AI-P9, 12 months | Yes | "Delete activity", purge, account deletion |
| Prompt and payload | Memory during the request only | Not stored | — | — |
| Reply and suggestions | Memory during the request; client memory until added or dismissed | Not stored on the server | — | — |
| Added items | Normal tables | Normal rules | Normal | Normal |
| Monthly spend | `ai_spend` | 24 months (no member data) | No | — |
| At the provider | Provider systems | Per contract (AI-D2); target zero retention | — | Contract |
| Logs, Sentry | — | Never prompt or reply text | — | — |

## 10. Tests

### 10.1 Added now (guard tests, no AI code)

| ID | Test | File |
|---|---|---|
| G-1 | No AI provider SDK is installed in the backend, and no AI config key exists, until ADR-0023 is accepted | `backend/tests/Feature/Assistant/NoProviderConnectedTest.php` |
| G-2 | No AI provider SDK is installed in the frontend; the browser must never call a provider | `frontend/src/test/no-ai-provider.test.ts` |

Changing either test is the signal that Phase 12 implementation started; that change needs ADR-0023 accepted.

### 10.2 Written first after approval (TDD), Pest unless noted

| ID | Test | Proves |
|---|---|---|
| AT-01 | A new account has no consent; preview and send return `403 ai_not_enabled`; fake provider records zero calls | US-130 AC1, AC3 |
| AT-02 | After revoking, send is refused and the provider records zero calls | US-130 AC4 |
| AT-03 | Consent for another provider or an older consent version is refused | AI-T15 |
| AT-04 | Another member's goal or habit id returns 404 and builds nothing | AI-T10 |
| AT-05 | Each builder's payload has exactly the allow-listed keys (snapshot per feature) | AI-T2 |
| AT-06 | Unticked description is absent from the payload; hash changes | AI-T2, AI-T3 |
| AT-07 | Payload contains no uuid, email, name, absolute date or time zone (pattern scan) | AI-T13 |
| AT-08 | Changing the goal between preview and send gives `409 ai_preview_stale` and zero calls | §5.3 |
| AT-09 | Category not allowed for a feature gives `403 ai_category_not_allowed` | FR-AI-002 |
| AT-10 | Reply with HTML, script, URL or control characters is rejected; nothing returned | AI-T6 |
| AT-11 | Vitest: suggestion text renders as text, never as HTML | AI-T6 |
| AT-12 | Reply asking to delete or create data has no effect; assistant code has no write path (arch test: `Assistant` never calls domain write actions) | AI-T5 |
| AT-13 | Adding a suggestion goes through the normal endpoint: invalid title gives `422`, another member's goal gives 404 | Brief: no bypass |
| AT-14 | Approved crisis phrases in input block sending, return the support link, record `blocked: crisis` | FR-AI-004, US-131 AC3 |
| AT-15 | Reply containing filtered diagnosis or advice terms is rejected | FR-EMO-005, US-131 AC4 |
| AT-16 | Every successful response carries `label: ai_generated`; Vitest checks the visible label | US-131 AC2 |
| AT-17 | Summary with a number not in the payload is rejected | AI-T8 |
| AT-18 | 11th sent request in a member's local day gives `429 ai_daily_limit`; previews don't count; limit resets at local midnight (Manila and New York) | AI-P1, time zones |
| AT-19 | Provider timeout: one retry, then `503 ai_unavailable`, `failed: timeout`; core endpoints still work; circuit opens after 5 failures | §8.3 |
| AT-20 | Same idempotency key twice makes one provider call and one audit row | §8.3 |
| AT-21 | Budget reservation: when the reserve would pass the budget, request is refused and zero calls happen; two parallel requests cannot both pass | AI-P4 |
| AT-22 | Payload over 16,000 characters is refused, not cut | AI-P5 |
| AT-23 | A send writes no prompt or reply text to logs (log spy), Sentry (scrubber unit test) or `ai_requests` | AI-T12 |
| AT-24 | The provider key is not in the frontend build output and not in any API response | AI-T11 |
| AT-25 | Provider exception messages that echo input are not logged or returned | AI-T12 |
| AT-26 | Export contains `ai_consents` and `ai_requests`; account deletion removes them; export coverage test passes | FR-AI-006 |
| AT-27 | "Delete activity" removes only the caller's rows | US-132, AI-T16 |
| AT-28 | Playwright (mocked): turn on with Goals only, preview, untick description, send, add one step, see "Milestone added"; axe has no serious issues on consent, review and panel | UX |

All provider tests use `FakeProvider`. No test calls a real provider. The real provider is checked only in staging, with synthetic accounts, after approval.

## 11. Provider abstraction and provider review

### 11.1 Interface (sketch, PHP)

```php
namespace App\Domain\Assistant;

interface AssistantProvider
{
    /** Stable id stored with consent and audit, e.g. "anthropic". */
    public function id(): string;

    /**
     * One request, no tools, structured output.
     *
     * @throws ProviderUnavailable  timeout, connection, 429, 5xx (retryable once)
     * @throws ProviderRefused      the provider declined
     * @throws ProviderOutputInvalid  cut off or not valid JSON
     */
    public function generate(AssistantCall $call): AssistantReply;
}

final readonly class AssistantCall
{
    public function __construct(
        public string $feature,        // goal_steps | habit_summary | routine_draft
        public int $promptVersion,     // fixed system prompt per feature, in code review
        public array $payload,         // from the feature's allow-list builder
        public array $outputSchema,    // JSON schema, strings only
        public int $maxOutputTokens,   // AI-P6
        public string $requestId,      // random; the only id the provider sees
    ) {}
}

final readonly class AssistantReply
{
    public function __construct(
        public array $data,            // parsed JSON, still untrusted
        public string $model,
        public int $inputTokens,
        public int $outputTokens,
    ) {}
}
```

Implementations:

| Class | When | Network |
|---|---|---|
| `DisabledProvider` | Default in every environment | None; throws `ProviderUnavailable` |
| `FakeProvider` | Tests | None; scripted replies, records calls |
| `<Approved>Provider` | After AI-D2, behind `lifeos.ai.enabled` | Provider API, official SDK |

Only `AssistantGuard` calls a provider. It runs, in order: feature flag → consent and category → limits → crisis check → build and hash compare → budget reserve → provider → output validation → audit → budget settle. Controllers and other domains depend on the guard, never on a provider class (arch test). Swapping providers changes one binding and requires new consent (AI-T15).

### 11.2 Candidate: Anthropic Claude API (for comparison; not chosen)

Facts below come from Anthropic's API reference as cached on 2026-11-03. **Check them against the live pricing page and the contract before approval.**

- Official PHP SDK exists; structured outputs (`output_config.format`) return schema-valid JSON, which fits the "no tools, JSON only" design.
- Data residency control: `inference_geo` request parameter on current models.
- Zero data retention is an arrangement with Anthropic and does not cover every feature (for example message threads and Managed Agents are not eligible, and the top Fable model requires 30-day retention). The design uses plain Messages API calls only, which keeps that option open.
- Responses can stop with `stop_reason: "refusal"`; the design treats it as a failure (§8.3).
- Training on API inputs, retention days, subprocessors and breach terms must be confirmed in the signed contract or DPA, not assumed from this document.

The same checklist applies to any other provider:

| Item | Required answer |
|---|---|
| Training on inputs or outputs | Prohibited in contract (FR-AI-003) |
| Retention at provider | Zero, or the shortest available, stated in days |
| Processing region | Named; matches the hosting decision (OQ-06) |
| DPA and subprocessors | Signed DPA, list of subprocessors |
| Breach notification | Time limit in contract |
| Human review of content | None, or only for abuse with notice |
| Structured output | Supported |
| Deletion on request | Supported |

## 12. Owner decisions needed before any code

| ID | Decision | Recommendation |
|---|---|---|
| AI-D1 | Is AI wanted, and in which release? (OQ-07) | Later, opt-in (OQ-07 option b) |
| AI-D2 | Provider and signed terms (§11.2 checklist) | Choose after the contract answers; ask for zero retention |
| AI-D3 | Use cases | Start with `goal_steps` only; add the other two after a review of real use |
| AI-D4 | Data categories; amend FR-AI-002 | Goals, habits, routines; others not offered |
| AI-D5 | Retention: audit 12 months; no prompt, reply or suggestion storage | As proposed |
| AI-D6 | Consent text and its version | Wording in §6.2, reviewed by whoever handles legal and privacy |
| AI-D7 | Model and monthly budget | Pick from §13 after an evaluation on synthetic data |
| AI-D8 | Limits AI-P1..P9 | As proposed |
| AI-D9 | Crisis phrase list and output term list | Owner plus a qualified mental-health reviewer approve the lists (shared with FR-EMO-004 work) |
| AI-D10 | Provenance marker on added items | Yes, `created_from = 'ai_suggestion'` |
| AI-D11 | Privacy impact assessment sign-off | Required before release (this document is the draft) |

## 13. Cost estimate

**Estimates, not measurements.** No tokens were counted against a provider, because that would mean connecting one. Before approval, measure with synthetic data in a sandbox account.

### 13.1 Tokens per request

| Feature | Input tokens (system prompt + schema + member data) | Output tokens (JSON + model reasoning) |
|---|---|---|
| `goal_steps` | ~2,000 | ~1,200 |
| `habit_summary` | ~2,500 | ~1,000 |
| `routine_draft` | ~1,800 | ~1,200 |
| Typical, used below | **2,100** | **1,150** |
| Worst case (caps AI-P5, AI-P6) | 6,000 | 3,000 |

Reasoning tokens are billed as output. Prompt caching is not counted: the fixed prefix (~1,200 tokens) may be below some models' minimum cacheable length.

### 13.2 Price per request (Anthropic list prices per million tokens, cached 2026-11-03; verify)

| Model | Input / output per MTok | Typical request | Worst-case request |
|---|---|---|---|
| Claude Opus 5.5 (`claude-opus-5-5`) | $4 / $20 | $0.031 | $0.084 |
| Claude Sonnet 5.5 (`claude-sonnet-5-5`) | $2 / $10 | $0.016 | $0.042 |
| Claude Haiku 5.5 (`claude-haiku-5-5`) | $0.10 / $0.50 | $0.0008 | $0.0021 |

Typical = 2,100 × input price + 1,150 × output price. Worst = 6,000 × input + 3,000 × output.

### 13.3 Per member and per month

Assumption: an opted-in member makes 15 requests a month; the cap is 60 (AI-P2).

| Model | Per AI member, typical | Per AI member, cap × worst case |
|---|---|---|
| Opus 5.5 | $0.47 | $5.04 |
| Sonnet 5.5 | $0.24 | $2.52 |
| Haiku 5.5 | $0.012 | $0.13 |

| Members with AI on | Opus 5.5 typical / ceiling | Sonnet 5.5 typical / ceiling | Haiku 5.5 typical / ceiling |
|---|---|---|---|
| 100 | $47 / $504 | $24 / $252 | $1.20 / $13 |
| 1,000 | $471 / $5,040 | $236 / $2,520 | $12 / $126 |
| 10,000 | $4,710 / $50,400 | $2,355 / $25,200 | $118 / $1,260 |

The ceiling assumes every member uses all 60 requests at the worst-case size. The global budget AI-P4 caps real spend below that.

Notes:

- The model choice is the owner's (AI-D7). Quality on these short tasks must be measured before choosing on price; a small evaluation set of synthetic goals, habits and routine requests is part of the first implementation step.
- Other costs: none from Life OS infrastructure beyond normal API traffic; no queue workers or storage are added.

## 14. Implementation plan after approval

Each step is small, tested, and shipped behind `lifeos.ai.enabled = false`.

1. ADR-0023 accepted; FR-AI-002 amended; migrations for `ai_consents`, `ai_requests`, `ai_spend`; export and deletion coverage.
2. `AssistantGuard`, `DisabledProvider`, `FakeProvider`, limits, budget, audit, circuit breaker. Tests AT-01..03, AT-18..23.
3. Consent API and Settings → AI screens. AT-26..28.
4. `goal_steps`: builder, preview, send, validator, suggestion panel, add-through-normal-endpoint. AT-04..17.
5. Approved provider class, staging only, synthetic accounts; evaluation; measured token counts replace §13 estimates.
6. Release review: content checklist (FR-EMO-005), privacy impact sign-off, threat model re-run (NFR-SEC-016).
7. `habit_summary` and `routine_draft`, one at a time, if AI-D3 allows.
