# 06 — Threat Model and Privacy-by-Design Checklist

| Field | Value |
|---|---|
| Phase | 02 |
| Version | 1.0 (draft for owner review) |
| Date | 2026-12-01 |
| Method | STRIDE per element and data flow; privacy checklist based on LINDDUN categories |
| Review | Repeat before R1 release (NFR-SEC-016), at every new external integration, and before R2/R3 |

---

## 1. Scope and assets

| Asset | Class | Why it matters |
|---|---|---|
| Journal entries, drafts, notes, reflections, gratitude | C3 | Most intimate content; disclosure causes serious harm |
| Mood, emotion tags, sleep, water, activity, routines, habits, goals, tasks | C3 | Health-related and behavioral profile |
| Expenses, income, budgets, savings | C3 | Financial profile |
| Account identity (email, name), IPs, device data | C2 | Identification, phishing, account takeover |
| Password hashes, tokens, MFA secrets, recovery codes, reset links | C4 | Direct account takeover |
| Export archives | C3 bundle | Whole-account disclosure in one file |
| Backups | C2–C4 bundle | Whole-system disclosure |
| Service availability and integrity | — | Trust; habit streak correctness |

## 2. Actors

| Actor | Capability | Goal |
|---|---|---|
| A1 Anonymous internet attacker | Network access to public endpoints | Account takeover, data theft, abuse |
| A2 Malicious member | Valid account | Read or change other members' data (IDOR), abuse resources |
| A3 Person with physical access to a member's device | Unlocked or lost device | Read journal and finance |
| A4 Compromised dependency or CDN | Code execution in build or browser | Exfiltrate data, steal sessions |
| A5 Insider (operator, developer) | Infrastructure or database access | Curiosity, misuse |
| A6 Third-party processor (email, push, monitoring, hosting, AI later) | Receives data we send | Over-collection, breach on their side |
| A7 Abusive partner or family member | Knows the member, may coerce | Monitor journal, mood, spending |

## 3. Trust boundaries

```mermaid
flowchart LR
    subgraph TB1["TB1 — Member device (untrusted)"]
        spa["SPA / PWA / Capacitor"]
    end
    subgraph TB2["TB2 — Public internet"]
        net(("Internet"))
    end
    subgraph TB3["TB3 — Edge"]
        nginx["Nginx (TLS)"]
    end
    subgraph TB4["TB4 — Application network (trusted)"]
        api["API"]
        worker["Workers"]
        sched["Scheduler"]
    end
    subgraph TB5["TB5 — Data services (restricted)"]
        pg[("PostgreSQL")]
        redis[("Redis")]
        s3[("Object storage")]
        bak[("Backups")]
    end
    subgraph TB6["TB6 — Third-party processors"]
        mail["Email"]
        push["Push"]
        mon["Monitoring"]
    end

    spa <-->|"F1 HTTPS"| net <--> nginx <-->|"F2"| api
    api <-->|"F3"| pg
    api <-->|"F4 IDs only"| redis
    api <-->|"F5"| s3
    worker <--> pg
    worker <--> s3
    pg -->|"F6"| bak
    worker -->|"F7 generic text"| mail
    worker -->|"F8 generic text"| push
    api -->|"F9 scrubbed"| mon
```

## 4. STRIDE threat register

Likelihood (L) and impact (I): H / M / L. "Residual" is the risk after listed mitigations.

| ID | STRIDE | Element | Threat | L | I | Mitigations (requirements, ADRs) | Residual |
|---|---|---|---|---|---|---|---|
| T-01 | Spoofing | F1, auth | Credential stuffing and password guessing | H | H | Rate limits P-05 (NFR-SEC-004); breached-password check; optional MFA (FR-CORE-008); generic errors; audit `sign_in_failed` | M — MFA is optional (OQ-21) |
| T-02 | Spoofing | Reset flow | Reset link interception or reuse | M | H | Single-use, P-02 expiry, revoke all sessions after reset, "password changed" email (FR-CORE-005) | L |
| T-03 | Spoofing | Session | Session theft through XSS | M | H | HttpOnly cookies; CSP without `unsafe-inline`; sanitized journal HTML; React escaping (NFR-SEC-006, 008, 009) | L |
| T-04 | Spoofing | Native token | Token extraction from device storage | L | H | Keychain/Keystore only; revocable per device; app lock (ADR-0003, FR-JRN-009) | L |
| T-05 | Tampering | API | CSRF on cookie-authenticated writes | M | M | Sanctum CSRF, SameSite=Lax, CORS allow-list (NFR-SEC-007) | L |
| T-06 | Tampering | API | Mass assignment of `owner_id`, `version`, state fields | M | H | `owner_id` set from context only; guarded attributes; Form Requests (ADR-0004) | L |
| T-07 | Tampering | Data | Lost updates across devices | M | M | Optimistic concurrency, 409 flow (NFR-REL-003, ADR-0005) | L |
| T-08 | Tampering | Build | Malicious dependency in npm or Composer | M | H | Lockfiles; dependency scanning (NFR-SEC-011); minimal dependencies; CSP limits exfiltration; no third-party runtime scripts | M |
| T-09 | Repudiation | Security actions | Member or operator denies an action | L | M | Append-only `security_events` (NFR-SEC-012); operator actions audited | L |
| T-10 | Information disclosure | API | IDOR: reading another account's records by ID | H | H | Owner scope fail-closed + policies + 404 + per-endpoint cross-account tests (NFR-SEC-005, ADR-0004) | L |
| T-11 | Information disclosure | Logs, monitoring | C3 content in logs or error events | M | H | Redaction processor; no body logging; scrubber; marker test (NFR-PRV-003, ADR-0011) | L |
| T-12 | Information disclosure | Notifications | Journal, mood, or money shown on lock screen or in email | M | H | Generic text only (FR-NOT-006); template review | L |
| T-13 | Information disclosure | Export | Export link leaked or guessed | M | H | Owner-checked download endpoint, signed URL P-13, expiry P-15, audit (FR-CORE-013) | L |
| T-14 | Information disclosure | Database dump / backup leak | Attacker obtains a DB copy | L | H | At-rest encryption; backups in separate account; app-level encryption for journal (ADR-0008, OQ-11) | M until OQ-11 approved |
| T-15 | Information disclosure | Insider | Operator or developer reads content | L | H | No content endpoints for operators; restricted DB access; break-glass procedure; app-level encryption (NFR-PRV-004, ADR-0008) | M |
| T-16 | Information disclosure | Device | Person with device access reads content (A3, A7) | M | H | Sign-out, sessions list, app lock (R3), no C3 in device storage; consider "discreet notifications" | M — web has no app lock |
| T-17 | Information disclosure | Account enumeration | Learn whether an email has an account | M | L | Uniform responses for login, reset, email change (FR-CORE-003, 005, EC-17) | L — registration may still reveal; rate limited |
| T-18 | Information disclosure | Uploads (R2) | GPS in photo EXIF; public file URLs | M | M | EXIF strip; private bucket; signed URLs (NFR-SEC-015) | L |
| T-19 | Denial of service | API | Request floods, expensive report queries | M | M | Rate limits (P-36); pagination caps (P-31); report limits (NFR-PERF-005); edge protection from host | M |
| T-20 | Denial of service | Redis | Redis outage stops queues and limiter | M | M | DB sessions; outbox; limiter failover; reminders catch up (ADR-0010) | L |
| T-21 | Denial of service | Account | Attacker deletes a member's account after takeover | L | H | Re-authentication + MFA for deletion; deletion email; cancellation window if OQ-12 allows | M |
| T-22 | Elevation of privilege | Operator path | Member gains operator capabilities | L | H | No operator UI in R1 (proposed, OQ-08); role flag not mass-assignable; operator MFA | L |
| T-23 | Elevation of privilege | Queue jobs | Job runs without owner context and reads all data | L | H | Owner scope throws without context; maintenance scope named and audited (ADR-0004) | L |
| T-24 | Information disclosure | Restore | Restored backup revives deleted accounts | L | H | Deletion ledger re-applied before traffic (NFR-BAK-007) | L |
| T-25 | Information disclosure | AI (Later) | Data sent to AI provider without consent or retained | — | H | Out of scope until OQ-07; FR-AI-001..006 constraints. Detailed threats AI-T1..AI-T17 in `12-ai-assistant-proposal.md` §7 (Phase 12 proposal) | Guard tests G-1, G-2 (no AI SDK installed) |

### Abuse and safety cases

| ID | Case | Response |
|---|---|---|
| AB-01 | Member in crisis uses mood or journal | Support resources reachable in two interactions (FR-EMO-004); no automated diagnosis (FR-EMO-005); content approval OQ-13 |
| AB-02 | Coercive partner (A7) demands access | No sharing feature (EX-07); sessions list shows unknown devices; consider a quick "hide app content" for web — **flagged for UX research, not in scope** |
| AB-03 | Spam account creation | Email verification; registration rate limit; invite-only mode (FR-CORE-002) |

## 5. Privacy-by-design checklist

Status: ☐ open, ☑ met by design (to be verified in implementation). Owner column: who closes it.

| # | Category | Check | Status | Evidence / owner |
|---|---|---|---|---|
| PB-01 | Minimization | Every stored field traces to an FR (data dictionary review) | ☐ | Data dictionary (ARCH §14 follow-up deliverable) — architect |
| PB-02 | Minimization | No optional profile fields beyond name, email, time zone, locale, currency, week start | ☑ | FR-CORE-009 |
| PB-03 | Minimization | No device fingerprinting, no advertising IDs | ☑ | NFR-PRV-002 |
| PB-04 | Minimization | Session location shown as approximate only, derived at display time, not stored beyond IP | ☑ | FR-CORE-007 |
| PB-05 | Purpose limitation | C3 never used for analytics, marketing, or model training | ☑ | NFR-PRV-002, FR-AI-003 |
| PB-06 | Defaults | Optional notifications off by default; AI off; analytics none | ☑ | FR-NOT-008, FR-AI-001, OQ-18 |
| PB-07 | Defaults | Notification text generic | ☑ | FR-NOT-006 |
| PB-08 | Access control | Owner-only, fail-closed scope, 404 for others | ☑ | ADR-0004 |
| PB-09 | Access control | Operators cannot read C3 | ☑ | NFR-PRV-004; OQ-08 — owner |
| PB-10 | Confidentiality | TLS, at-rest encryption, backups encrypted in separate region | ☑ | NFR-SEC-001, 013, NFR-BAK-002 |
| PB-11 | Confidentiality | App-level encryption for journal and notes | ☐ | ADR-0008 — **owner (OQ-11)** |
| PB-12 | Logging | No C3/C4 in logs, monitoring, queues, cache | ☑ | ADR-0010, ADR-0011 |
| PB-13 | Retention | Every DATA row has an automated purge and a test | ☐ | ADR-0009 scheduler table — implementation |
| PB-14 | Retention | Backup retention and deletion ledger | ☑ | NFR-BAK-003, 007 |
| PB-15 | Individual rights | View, edit, export, delete all data | ☑ | NFR-PRV-006 |
| PB-16 | Individual rights | Deletion timing and cancellation defined | ☐ | **Owner (OQ-12)** |
| PB-17 | Transparency | Privacy notice and terms, versioned acceptance | ☐ | **Owner (OQ-10)** |
| PB-18 | Transparency | Store privacy labels match SRS §6.3 | ☐ | R3 — owner |
| PB-19 | Third parties | Processor list with data sent: email (address), push (token), monitoring (scrubbed), hosting | ☐ | **Owner (OQ-06)** — DPA with each |
| PB-20 | Jurisdiction | Applicable law, minimum age, data residency | ☐ | **Owner (OQ-09, OQ-10)** |
| PB-21 | Safety | Non-clinical wording reviewed each release | ☐ | Content checklist — **owner (OQ-13)** |
| PB-22 | Test data | Non-production uses synthetic data only | ☑ | NFR-PRV-008 |
| PB-23 | Device | No C3 in browser storage | ☑ | OFF-002, ADR-0015 |
| PB-24 | Change control | New data field, processor, or integration requires privacy review and ADR | ☑ | NFR-MNT-006 |
