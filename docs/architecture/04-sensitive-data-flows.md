# 04 — Sensitive Data Flows

| Field | Value |
|---|---|
| Phase | 02 |
| Version | 1.0 (draft for owner review) |
| Date | 2026-12-01 |
| Classification | SRS §6.3 (C0–C4) |

These diagrams show where journal, wellness, and finance records (all class C3) travel, and where they must never go. Dotted arrows labelled **NEVER** are forbidden flows; each has a control and a test.

Legend: solid arrow = allowed flow; dotted arrow = forbidden flow; `[TLS]` = encrypted in transit; `[AT-REST]` = provider encryption; `[APP-ENC]` = application-level encryption (ADR-0008, pending OQ-11).

---

## 1. Journal entries, drafts, notes

```mermaid
flowchart LR
    subgraph device["Member device"]
        ui["Journal editor<br/>(text in memory only)"]
    end
    subgraph server["Life OS backend"]
        mw["Middleware<br/>auth, owner context,<br/>idempotency"]
        act["Journal actions<br/>validate, sanitize allow-list"]
        enc["Encrypter<br/>[APP-ENC] OQ-11"]
        exp["Privacy export job"]
        del["Privacy deletion job"]
    end
    pg[("PostgreSQL<br/>journal_entries, journal_drafts, notes<br/>[AT-REST]")]
    bak[("Backups<br/>[AT-REST], separate region")]
    s3[("Export archive<br/>private bucket [AT-REST]")]

    logs["Application logs"]
    sentry["Error monitoring"]
    redis["Redis (queues, cache)"]
    notif["Email / push text"]
    ls["Browser storage<br/>localStorage, IndexedDB,<br/>Cache Storage"]
    ops["Operator tools"]
    ai["AI provider"]

    ui -->|"[TLS] POST/PATCH"| mw --> act --> enc --> pg
    pg -->|"read (owner scope)"| enc -->|"decrypt"| act -->|"[TLS] response"| ui
    pg --> bak
    exp -->|"read via UserDataExporter"| pg
    exp -->|"zip"| s3
    del -->|"UserDataEraser"| pg

    ui -.->|"NEVER (OFF-002)"| ls
    act -.->|"NEVER (NFR-PRV-003)"| logs
    act -.->|"NEVER (scrubber)"| sentry
    act -.->|"NEVER (IDs only, ADR-0010)"| redis
    act -.->|"NEVER (FR-NOT-006)"| notif
    pg -.->|"NEVER (NFR-PRV-004)"| ops
    pg -.->|"NEVER unless opt-in (FR-AI-002)"| ai
```

| Step | Control | Verified by |
|---|---|---|
| Draft autosave every P-11 | Server-side draft row; client keeps text in memory only | US-085, US-141 AC5 |
| Formatted text | Sanitized against allow-list before storage and on render | US-080 AC3 |
| Storage | `[AT-REST]`; `[APP-ENC]` for title, body, draft body, note body if ADR-0008 is approved | ADR-0008 tests |
| Search (R2) | Design depends on ADR-0008: if encrypted, search runs on decrypted data in the worker or client; no plaintext index stored | US-083 |
| Export | Owner-only download; link expiry P-15 | US-014 |
| Delete item | Hard delete from primary; backups expire after P-23 | US-084 |
| Delete account | Erasers + cascade + ledger | US-015 |

---

## 2. Wellness records (mood, sleep, water, habits, activities, routines)

```mermaid
flowchart LR
    subgraph device["Member device"]
        today["Today / self-care screens"]
    end
    subgraph server["Backend"]
        dom["Domain actions<br/>EmotionalCare, PhysicalCare, Habits"]
        dash["Dashboard / Reports<br/>(aggregate in memory per request)"]
        rem["Reminder worker"]
    end
    pg[("PostgreSQL [AT-REST]")]
    push["Push / email provider"]
    q["Redis queue"]

    today -->|"[TLS] log mood, water, sleep, habit"| dom --> pg
    pg -->|"owner-scoped queries"| dash -->|"[TLS]"| today
    pg -->|"rule id, time, tz"| rem
    rem -->|"delivery_id only"| q
    rem -->|"generic text: 'Time for your evening habits'"| push

    dom -.->|"NEVER: mood value, emotion tags, sleep data"| push
    dash -.->|"NEVER: cache aggregates in Redis"| q
    dom -.->|"NEVER: diagnosis, risk score (FR-EMO-005)"| today
```

Notes:

1. Habit names are C3 (they can reveal health or emotional details). Reminder text uses a category message key, never the habit name (FR-NOT-006).
2. Aggregates are computed per request and are not stored or cached (ADR-0010). Weekly reports in R2 are computed on demand or by a job that writes results only to PostgreSQL, owner-scoped.
3. Mood and journal screens link to the support resources page (FR-EMO-004). No automatic analysis of mood or text triggers any action.

---

## 3. Finance records (expenses, categories, income, budgets, savings)

```mermaid
flowchart LR
    form["Expense form<br/>parse to minor units"] -->|"[TLS] amount_minor, currency, category_id, local_date, note"| fin["Finance actions<br/>validate precision for currency,<br/>owner-scoped category check"]
    fin --> pg[("PostgreSQL [AT-REST]<br/>bigint amount_minor + char(3) currency")]
    pg --> sum["Monthly summary query"] -->|"[TLS]"| form
    pg --> exp["Export: JSON + CSV"] --> s3[("Private bucket")]

    fin -.->|"NEVER: amounts in logs or error events"| logs["Logs / monitoring"]
    fin -.->|"NEVER: bank or card credentials (EX-03)"| bank["Banks / payment providers"]
    sum -.->|"NEVER: amounts in notification text"| notif["Email / push"]
```

Notes:

1. No bank connections or card data exist in scope (EX-03). There is no PCI scope.
2. Currency is fixed per account while records exist (FR-FIN-007).
3. Notes on expenses are C3 and follow journal rules for logging and notifications.

---

## 4. Export and deletion

```mermaid
sequenceDiagram
    autonumber
    participant M as Member
    participant API as API
    participant J as Privacy job (exports / maintenance queue)
    participant D as Domain exporters / erasers
    participant DB as PostgreSQL
    participant S3 as Private bucket
    participant E as Email provider

    rect rgb(235,245,240)
    note over M,E: Export (FR-CORE-013)
    M->>API: POST /api/v1/exports (re-authenticated)
    API->>DB: data_exports row (queued), security_event export_requested
    API->>J: BuildExport(export_id)
    J->>D: each UserDataExporter → JSON/CSV streams
    J->>S3: upload zip to exports/{owner}/{export}.zip
    J->>DB: mark ready, expires_at = now + P-15
    J->>E: "Your export is ready" (no content)
    M->>API: GET /api/v1/exports/{id}/download (owner check)
    API-->>M: 302 to signed URL (P-13)
    end

    rect rgb(245,238,238)
    note over M,E: Account deletion (FR-CORE-014)
    M->>API: POST /api/v1/account/deletion (re-authenticated + phrase)
    API->>DB: state = pending_deletion, revoke sessions/tokens, security_event
    API->>E: "Deletion requested"
    note over J: after P-17 window (OQ-12), within P-16
    J->>D: each UserDataEraser (files first, then rows)
    J->>S3: delete files/{owner}/* and exports/{owner}/*
    J->>DB: delete users row (cascade), strip email from security_events
    J->>DB: insert deletion_ledger(account_uuid, deleted_at)
    J->>E: "Deletion completed" to address captured before erase
    end
```

After any backup restore, the runbook runs `privacy:reapply-deletions`, which deletes every account in `deletion_ledger` whose `deleted_at` is later than the backup time, before traffic is allowed (NFR-BAK-007).

---

## 5. Data inventory by store

| Store | C2 | C3 | C4 | Encryption | Retention |
|---|---|---|---|---|---|
| PostgreSQL | Yes | Yes | Hashes and encrypted secrets only | At rest; app-level for journal/notes (OQ-11) | Per DATA-001..014 |
| Backups | Yes | Yes | As above | At rest, separate region | P-23 |
| Object storage | No | Exports, attachments | No | At rest (SSE) | P-15 (exports); with record (files) |
| Redis | Hashed rate-limit keys only | No | No | Provider at rest + private network | Ephemeral |
| Application logs | Account UUID, IP | No | No | Provider | P-21 |
| Audit table | Yes | No | No | At rest | P-20 |
| Error monitoring | Account UUID | No | No | Provider | P-22 |
| Email provider | Email address | No | Single-use links (reset, verify) | Provider | Provider policy (OQ-06) |
| Push provider | Device token | No | No | Provider | Provider policy |
| Browser / device | Session cookie or token (C4) in secure store | No (in memory only) | Token in Keychain/Keystore (R3) | Platform | Until sign-out |
