# Life OS — Open Questions and Owner Decisions

| Field | Value |
|---|---|
| Document ID | LIFEOS-OQ-01 |
| Version | 0.1 |
| Date | 2026-12-01 |
| Parent | `01-SRS.md` |

## How to use this file

- Each question needs a decision from the product owner (or the person they name).
- "Recommendation" is the analyst's suggestion to speed up the decision. **It is not a decision.** No requirement treats it as decided.
- "Blocks R1" = **Yes** means the MVP cannot be built or released correctly until the question is closed (SRS §8.3).
- When a question is closed: record the answer, date, and decider here; update the affected SRS requirements, parameters, and stories; write an ADR in `docs/decisions/` if the answer changes the architecture.

## Summary

| ID | Question | Blocks R1 | Needed by | Status |
|---|---|---|---|---|
| OQ-01 | Single-person deployment or multi-user service? | Yes | Phase 02 | Decided 2026-12-10 |
| OQ-02 | Open registration or invite-only for R1? Who issues invitations? | Yes | Phase 02 | Open |
| OQ-03 | What works offline, and how are sync conflicts resolved? | No | Before any offline work | Decided 2026-12-10 |
| OQ-04 | Which notification channels, and which defaults? | Yes | Phase 02 | Open |
| OQ-05 | Will records ever be shared with other people? Which export formats? | No | Before R2 planning | Open |
| OQ-06 | Hosting provider, region, budget, availability, backup targets | Yes | Phase 03 | Open |
| OQ-07 | Is AI in scope, when, and with which provider? | No | Before Later planning | Open |
| OQ-08 | Is there an operator role, and what can it do? | Yes | Phase 02 | Open |
| OQ-09 | Minimum user age and age checks | Yes | Phase 02 | Open |
| OQ-10 | Which laws apply? Who writes the privacy notice and terms? | Yes | Phase 02 | Open |
| OQ-11 | Application-level encryption for journal and notes? | Yes | Phase 02 (ADR) | Decided 2026-12-02 |
| OQ-12 | Account deletion: cancellation window and completion time | Yes | Phase 02 | Open |
| OQ-13 | Who provides and approves wellness content and support resources? | Yes | Phase 05 | Open |
| OQ-14 | Scope of health records | No | Before Later planning | Open |
| OQ-15 | Business model, billing, success metrics, user research | No | Before R2 planning | Open |
| OQ-16 | Confirm MVP (R1) scope | Yes | Phase 02 | Open |
| OQ-17 | Languages beyond English | No | Before R2 planning | Open |
| OQ-18 | Product analytics: allowed, which tool, consent model? | No | Phase 03 | Open |
| OQ-19 | Multi-currency support | No | Before R2 planning | Open |
| OQ-20 | Social sign-in or passkeys | No | Before R2 planning | Open |
| OQ-21 | Is MFA optional or mandatory? | No | Phase 04 | Open |
| OQ-22 | Session lifetime and "remember me" | Yes | Phase 04 | Open |
| OQ-23 | Adopt the prototype's daily score? Formula? | No | Before R2 planning | Open |
| OQ-24 | Policy for inactive accounts | No | Before R1 release | Open |
| OQ-25 | Minimum Android and iOS versions | No | Before R3 planning | Decided 2026-12-02 |
| OQ-26 | Health platform, wearable, and calendar integrations | No | Before Later planning | Open |
| OQ-27 | Confirm numeric parameters P-01 to P-40 | Yes | Phase 02 | Open |
| OQ-28 | Final product name ("Life OS" vs folder name "Life-Care") | No | Before public launch | Open |

---

## Questions

### OQ-01 — Single-person deployment or multi-user service?
- **Question:** Is Life OS for one person (the owner) or a service anyone (or invited people) can use?
- **Context:** ARCH §13 Q1. The SRS already resolves the engineering side: one account per person, strict per-account isolation, no shared accounts (SRS §2.1). What remains is the product and operating model.
- **Affects:** FR-CORE-002 default, OQ-02, OQ-08, OQ-10, OQ-06 sizing, NFR-REL-001, NFR-PERF-001 load baseline (P-29).
- **Options:** (a) Private deployment for the owner and maybe family, each with their own account. (b) Public consumer service. (c) Private beta first, public later.
- **Recommendation:** (c). It fits the isolation design, keeps legal and support load small at R1, and keeps (b) open.
- **Blocks R1:** Yes.
- **Decision (owner, 2026-12-10):** None of the options as written: Life OS runs on one device for one member, with no accounts, no server and no sync. Each person uses their own device; nothing is shared. Recorded in ADR-0027 item 1.

### OQ-02 — Registration mode and invitations
- **Question:** Is R1 registration `open` or `invite_only`? If invite-only, who creates invitations and how?
- **Context:** ARCH §13 Q2. FR-CORE-002 builds both modes; only the default is undecided.
- **Affects:** FR-CORE-002, US-003, OQ-08, P-03.
- **Options:** (a) Open. (b) Invite-only, invitations created by an operator. (c) Invite-only, each member can invite N people.
- **Recommendation:** (b) for R1 if OQ-01 = (c).
- **Blocks R1:** Yes.

### OQ-03 — Offline behavior and sync conflicts
- **Question:** Which modules must be readable offline? Which must accept new entries offline? How are conflicts resolved? May sensitive data be stored on the device?
- **Context:** ARCH §13 Q3. R1 is online-first (OFF-001..005). Offline writes add encrypted local storage, a sync queue, and conflict handling.
- **Affects:** OFF-002, OFF-006, NFR-REL-003, NFR-SEC-006, RSK-06.
- **Options for conflict strategy:** (a) Last write wins per record. (b) Last write wins per field. (c) Server wins and the member is shown the discarded copy. (d) Manual merge for journal and notes, (b) for other records. (e) Append-only for logs (water, mood, habit completions) so they never conflict, with (d) for editable documents.
- **Recommendation:** Keep R1 online-first. When offline is needed, start with (e) for quick logs only.
- **Blocks R1:** No.
- **Decision (owner, 2026-12-10):** Every module works offline, and all member data is stored on the device (on-device SQLite; the journal encrypted under a PIN-protected key). One device only, no sync, so no conflict strategy is needed. The internet is used only to receive new versions of the app. Recorded in ADR-0027 items 1, 2, 5 and 8.

### OQ-04 — Notification channels and defaults
- **Question:** Beyond in-app and transactional email (both resolved), which channels deliver reminders: reminder email, web push, mobile push, SMS? What is on by default for each category?
- **Context:** ARCH §13 Q4. SRS §7.2–7.3.
- **Affects:** FR-NOT-002, FR-NOT-003, FR-NOT-005, FR-NOT-008, DEP-02, DEP-06, US-111, US-112, US-114, RSK-05, RSK-07.
- **Options:** (a) In-app only for reminders in R1. (b) In-app plus optional reminder email. (c) In-app plus web push in R1.
- **Recommendation:** (b) for R1, because web push is limited on iOS (RSK-05); add push in R2 and with native apps in R3. Habit reminders on in-app by default; email reminders off by default.
- **Blocks R1:** Yes (defaults must be set).

### OQ-05 — Sharing and export formats
- **Question:** Will members ever share records (for example finance with a partner, mood with a clinician)? Are export formats beyond JSON and CSV (for example PDF) needed?
- **Context:** ARCH §13 Q5. Sharing is excluded now (EX-07). Bank connections are excluded (EX-03).
- **Affects:** EX-03, EX-07, FR-CORE-013, §2 roles.
- **Options:** (a) Never share. (b) Read-only share links later. (c) Invite another account with per-module permissions later.
- **Recommendation:** (a) for R1–R3. Revisit with a threat model if user research asks for it.
- **Blocks R1:** No.

### OQ-06 — Hosting, region, budget, availability, backups
- **Question:** Which hosting provider and region? What monthly budget? Confirm availability (P-26), RPO (P-24), RTO (P-25), backup retention (P-23), restore test frequency (P-38). Which email and object storage providers?
- **Context:** ARCH §13 Q6. Data residency may be set by OQ-10.
- **Affects:** NFR-REL-001, NFR-BAK-001..006, DEP-01..05, P-23..26, P-38.
- **Options:** Provider choices depend on budget and jurisdiction; no recommendation without budget.
- **Recommendation:** Choose a region in or near the owner's and users' jurisdiction; managed PostgreSQL with point-in-time recovery.
- **Blocks R1:** Yes.

### OQ-07 — AI assistant
- **Question:** Is an AI assistant wanted? In which release? Which provider and under which data terms?
- **Context:** ARCH §13 Q7. SRS places AI in Later with strict constraints (FR-AI-001..006).
- **Affects:** FR-AI-001..006, US-130..132, RSK-09, DEP-11.
- **Options:** (a) Not planned. (b) Later, opt-in, with the FR-AI constraints. (c) R2.
- **Recommendation:** (b). The core product must work without AI.
- **Phase 12 proposal (2026-12-02):** `docs/architecture/12-ai-assistant-proposal.md` and ADR-0023 (Proposed) set out use cases, categories, consent, threats, tests and cost. The owner decisions AI-D1..AI-D11 there answer this question. The proposal narrows FR-AI-002's category list to goals, habits and routines (AI-D4).
- **Blocks R1:** No.

### OQ-08 — Operator role
- **Question:** Does R1 need an operator role and admin interface? Which actions may it perform? How are support cases handled (for example a member who lost both password access and MFA recovery codes)?
- **Context:** SRS §2.3 proposes a minimal operator with no access to C3 content.
- **Affects:** §2.3, §2.4, FR-CORE-002, FR-CORE-014, NFR-PRV-004, NFR-SEC-012, EC-18.
- **Options:** (a) No admin UI; operators use scripted, audited commands. (b) Minimal admin UI per SRS §2.3. (c) Broader support tooling.
- **Recommendation:** (a) for R1. Lost-MFA recovery: none beyond recovery codes, stated clearly at MFA setup.
- **Blocks R1:** Yes.

### OQ-09 — Minimum age
- **Question:** What is the minimum age to use Life OS? How is it checked?
- **Context:** Mood, journal, and finance data from minors can trigger extra legal duties depending on jurisdiction (OQ-10).
- **Affects:** P-37, FR-CORE-001, NFR-PRV-007.
- **Options:** (a) Adults only (age set by law in target markets), self-declared at registration. (b) Lower age with guardian consent flows.
- **Recommendation:** None without OQ-10. Option (b) needs its own requirements.
- **Blocks R1:** Yes.

### OQ-10 — Legal regimes, privacy notice, terms
- **Question:** In which countries will Life OS be offered? Which data protection and consumer laws apply? Who writes and reviews the privacy notice and terms? Must IP addresses in audit records be removed when an account is deleted?
- **Context:** Life OS processes health-related and financial data, which many laws treat as sensitive. The SRS does not assume a jurisdiction.
- **Affects:** NFR-PRV-005, NFR-PRV-007, FR-CORE-018, DATA-009, P-20, OQ-06, OQ-09, RSK-03.
- **Options:** Depends on target markets.
- **Recommendation:** Name launch countries first, then get legal review before R1 release.
- **Blocks R1:** Yes.

### OQ-11 — Application-level encryption for journal and notes
- **Question:** Should journal bodies and notes be encrypted by the application (beyond storage encryption)? If yes, server-managed keys or member-held keys (end-to-end)?
- **Context:** NFR-SEC-014. Stronger protection limits server-side search (FR-JRN-004), AI features, and support. Member-held keys mean a forgotten passphrase loses data permanently.
- **Affects:** NFR-SEC-014, FR-JRN-004, FR-AI-*, US-083, RSK-11, ADR topic 3.
- **Options:** (a) Storage encryption only. (b) Application-level encryption with server-managed keys (protects against database dump leaks; search via decrypted processing or client-side). (c) End-to-end encryption with member-held keys.
- **Recommendation:** (b) for R1, with search designed in the ADR.
- **Blocks R1:** Yes (decision needed before the journal schema).
- **Decision (2026-12-02):** (b). See the decision log and ADR-0008.

### OQ-12 — Account deletion timing
- **Question:** After a member confirms deletion, can they cancel within a window (P-17)? What is the maximum time to complete deletion (P-16)?
- **Context:** FR-CORE-014, W-09. A window protects against mistakes and account takeover; immediate deletion is simpler and clearer.
- **Affects:** FR-CORE-014, US-015, P-16, P-17.
- **Options:** (a) No window; delete within 24 hours. (b) 7-day cancellation window, then delete within P-16. (c) 30-day window.
- **Recommendation:** (b). Must also satisfy app store and legal rules (OQ-10).
- **Blocks R1:** Yes.

### OQ-13 — Wellness content and support resources
- **Question:** Who writes and approves journal prompts, reflection prompts, well-being activities, and the support resources page? Which regional emergency and helpline information is shown?
- **Context:** FR-JRN-002, FR-MEN-002, FR-EMO-003, FR-EMO-004, FR-AI-004. Content touches mental health; wording must stay non-clinical (FR-EMO-005).
- **Affects:** Those requirements, DEP-10, RSK-04.
- **Options:** (a) Owner writes, with a qualified reviewer. (b) Licensed content from a reputable provider. (c) Owner writes support page only; prompts later.
- **Recommendation:** (a) with review by a qualified mental-health professional before R1.
- **Blocks R1:** Yes (FR-EMO-004 is MUST).

### OQ-14 — Health records scope
- **Question:** What does "health records" (ARCH §4) include: medications, appointments, symptoms, measurements, documents?
- **Context:** FR-PHY-006. Some categories can make the product subject to health-specific regulation.
- **Affects:** FR-PHY-006, RSK-03, OQ-10.
- **Options:** (a) Exclude. (b) Measurements only (weight, etc.). (c) Full records after legal review.
- **Recommendation:** (a) until legal review.
- **Blocks R1:** No.

### OQ-15 — Business model, billing, metrics, research
- **Question:** Free, paid, or freemium? Is billing in any planned release (and through app stores)? What are the success metrics (activation, retention)? Will user research validate the personas in SRS §1.6?
- **Context:** PITCH proposes Free and Plus tiers. SRS assumes no billing in R1 (A-10).
- **Affects:** A-10, §1.2, §1.6, RSK-13, entitlement design.
- **Options:** (a) Free private beta, decide later. (b) Freemium from launch.
- **Recommendation:** (a), with at least 5 user interviews per persona before R2 planning.
- **Blocks R1:** No.

### OQ-16 — Confirm MVP scope
- **Question:** Do you approve R1 as listed in SRS §8.2 (core platform, Today, water, sleep, mood, gratitude, habits, journal, expenses, notifications)?
- **Context:** ARCH §11 orders phases by module; PITCH proposes a cross-module launch slice. The SRS follows PITCH for R1. Also confirms A-07 (web + PWA first) and A-08.
- **Affects:** §8, every Release column, A-07, A-08.
- **Options:** (a) Approve. (b) Smaller R1 (for example drop sleep and finance). (c) Larger R1 (for example add goals and tasks).
- **Recommendation:** (a).
- **Blocks R1:** Yes.

### OQ-17 — Languages
- **Question:** Which languages besides English, and when?
- **Context:** A-03, NFR-L10N-001.
- **Affects:** NFR-L10N-001, OQ-13 content translation.
- **Recommendation:** English only for R1; strings externalized.
- **Blocks R1:** No.

### OQ-18 — Product analytics
- **Question:** May the product collect usage analytics? Which tool? Opt-in or opt-out?
- **Context:** NFR-PRV-002 forbids C3 data in analytics in all cases.
- **Affects:** NFR-PRV-002, OQ-10.
- **Options:** (a) None. (b) Self-hosted, privacy-preserving, aggregate only. (c) Third-party analytics.
- **Recommendation:** (a) or (b).
- **Blocks R1:** No (default is none).

### OQ-19 — Multi-currency
- **Question:** Must a member record amounts in more than one currency?
- **Context:** A-05, FR-FIN-007.
- **Options:** (a) One currency per account. (b) Per-record currency without conversion. (c) Per-record currency with conversion (needs exchange-rate source).
- **Recommendation:** (a) for R1–R2.
- **Blocks R1:** No.

### OQ-20 — Social sign-in or passkeys
- **Question:** Add Google or Apple sign-in, or passkeys?
- **Context:** A-02. Apple may require Sign in with Apple if other social sign-in is offered in the iOS app.
- **Recommendation:** Passkeys in R2 or R3; no social sign-in in R1.
- **Blocks R1:** No.

### OQ-21 — MFA optional or mandatory
- **Question:** Is MFA optional (default) or required for all members?
- **Context:** FR-CORE-008.
- **Recommendation:** Optional, strongly encouraged after first journal entry.
- **Blocks R1:** No.

### OQ-22 — Session lifetime
- **Question:** How long does a session last without activity (P-06)? Is there "remember me"? Does the mobile app stay signed in indefinitely with app lock?
- **Context:** NFR-SEC-006. Short sessions protect shared devices; long sessions help daily check-ins.
- **Options:** (a) 2-hour idle on web, 30-day "remember me" option. (b) 14-day idle everywhere. (c) Web per (a), mobile long-lived with app lock (FR-JRN-009).
- **Recommendation:** (c).
- **Blocks R1:** Yes (P-06 has no value).

### OQ-23 — Daily score
- **Question:** Keep the "day score" shown in the prototype? If yes, what formula?
- **Context:** FR-RPT-004. A score can motivate but also feel judgmental for wellness data.
- **Recommendation:** Do not include in R1. Test with users first.
- **Blocks R1:** No.

### OQ-24 — Inactive accounts
- **Question:** Are accounts deleted after a long period of inactivity? After how long, with what warnings?
- **Context:** DATA-014. May be required by data minimization rules (OQ-10).
- **Recommendation:** Decide with legal review; if adopted, warn by email at least 30 days ahead.
- **Blocks R1:** No.

### OQ-25 — Mobile OS versions
- **Question:** Minimum supported Android and iOS versions and test devices?
- **Context:** NFR-CMP-003, R3.
- **Recommendation:** Decide at R3 planning based on Capacitor's supported range at that time.
- **Decision (owner, 2026-12-02):** Capacitor 9 defaults: Android 8.0 (API 26) and iOS 16.0. Recorded in ADR-0015 item 8. Test devices: `docs/operations/mobile.md`.
- **Blocks R1:** No.

### OQ-26 — Integrations
- **Question:** Which integrations, if any: Apple Health, Android Health Connect, wearables, Google or Apple or Outlook calendars?
- **Context:** FR-PHY-007, FR-PLAN-006, A-04, ARCH §1 objective 5.
- **Recommendation:** None before R3. Each integration needs its own privacy review.
- **Blocks R1:** No.

### OQ-27 — Numeric parameters
- **Question:** Confirm or change each proposed value in SRS §0.5 (P-01 to P-40).
- **Context:** Values are engineering baselines chosen so requirements are testable. P-06, P-17, and P-37 have no proposal and are covered by OQ-22, OQ-12, and OQ-09.
- **Affects:** Every requirement that cites a parameter.
- **Recommendation:** Accept as proposed, except values tied to other open questions.
- **Blocks R1:** Yes.

### OQ-28 — Product name
- **Question:** Is the product name "Life OS"? The project folder is named "Life-Care".
- **Context:** Affects domain, app store listings, legal documents, and email sender identity.
- **Recommendation:** Confirm the name and check trademark availability before public launch.
- **Blocks R1:** No.

---

## Change requests (not in approved SRS v1.0)

Raised during Phase 07 planning (2026-12-01). Owner decided: **do not build**; keep here for a later decision.

| ID | Request | Nearest SRS item | Status |
|---|---|---|---|
| CR-01 | Health appointments | FR-PHY-006 (Later, blocked by OQ-14) | Not approved |
| CR-02 | Stress self-ratings | None (FR-EMO-001 mood scale is the only rating) | Not approved |
| CR-03 | Learning goals | FR-DEV-001 skill target level (R3); FR-GOAL-* (R2) | Not approved |
| CR-04 | Bills and bill reminders (raised by the Phase 10 brief, "if approved") | None. FR-FIN-001..008 cover expenses, categories, income, budgets, savings, summary, currency and import only | Not approved; not built (Phase 10, 2026-12-02) |

---

## Decision log

| OQ | Decision | Decided by | Date | SRS updated |
|---|---|---|---|---|
| OQ-11 | Option (b): application-level encryption with server-managed keys (AES-256-GCM, dedicated key ring, decrypt-and-match search). ADR-0008 accepted. | Owner | 2026-12-02 | No (NFR-SEC-014 already allows it) |
| OQ-01 | One device, one member: no accounts, no server, no sync. ADR-0027 accepted. | Owner | 2026-12-10 | No |
| OQ-03 | Everything works offline with all data on the device; no sync, so no conflicts. ADR-0027 accepted. | Owner | 2026-12-10 | No |
