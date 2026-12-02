# ADR-0023: Optional AI assistant — boundaries, consent and provider abstraction

- **Status:** Proposed — owner approval required. Code must not depend on it until approved.
- **Date:** 2026-12-02
- **Deciders:** Owner (pending), Architect
- **Related:** OQ-07, FR-AI-001..006, US-130..132, FR-EMO-004, FR-EMO-005, RSK-09, DEP-11, ADR-0008, `docs/architecture/12-ai-assistant-proposal.md`

## Context

Phase 12 asks for an optional AI assistant, delivered first as a proposal and privacy review. OQ-07 is open. Life OS holds C3 data (journal, wellness, finance). The SRS requires AI to be off by default, consent-based, member-started, labelled, and never diagnostic (FR-AI-001..004, FR-EMO-005).

## Decision (proposed)

1. **Three member-started features:** `goal_steps`, `habit_summary`, `routine_draft`. No chat, no background or scheduled AI calls, no model tools.
2. **Categories:** goals, habits, routines only. Journal, mood, emotions, sleep, water, activity, meals, health and finance are not offered. This amends the category list in FR-AI-002.
3. **Review every send:** the server returns the exact payload and its hash; the send is refused if a fresh rebuild has a different hash. The payload is never stored.
4. **Output is untrusted data:** schema-validated plain strings, filtered, shown in a labelled panel, never saved by the assistant. Members add items through the normal endpoints with normal validation, policies and confirmation.
5. **One guard, swappable providers:** `AssistantGuard` (consent, category, limits, crisis check, budget, audit) is the only caller of `AssistantProvider`. Default `DisabledProvider`; `FakeProvider` in tests; one approved provider after the contract review.
6. **Cost and limits:** per-member daily, monthly and per-minute limits; a global monthly budget enforced by reservation; payload and output caps; kill switch.
7. **Audit without content:** `ai_requests` stores feature, categories, model, status, token counts, cost and an HMAC of the payload. No prompt or reply text in the database, logs, queues or error monitoring.

## Alternatives considered

- **Chat assistant with stored conversations.** Rejected for the first release: more C3 copies, harder review-before-send, and open-ended output.
- **Send data without per-request review, relying on consent alone.** Rejected: the brief requires members to see exactly what is shared.
- **Let the model call tools to create milestones or routines.** Rejected: AI output would bypass normal confirmation.
- **Call the provider from the browser.** Rejected: exposes the key and bypasses server checks.
- **Queue AI requests.** Rejected: payloads would sit in queue storage and `failed_jobs`.

## Consequences

- **Positive:** No data can leave without consent, category permission and a matching review. Provider swap is one binding plus new consent. Costs have a hard ceiling.
- **Negative:** Two round trips per request (preview, send). Free text the member writes can still contain sensitive details (residual risk, shown in review). Summaries are limited to habits.
- **Follow-up:** Owner decisions AI-D1..AI-D11 in the proposal §12. Guard tests G-1 and G-2 must be changed when implementation starts.
