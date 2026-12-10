# ADR-0008: Application-level encryption for journal entries, drafts, and notes

- **Status:** Accepted — owner chose option (b) on 2026-12-02 (OQ-11). **Amended by ADR-0027** (owner, 2026-12-10): the same fields are encrypted with a key kept on the device and unwrapped by the PIN.
- **Date:** 2026-12-01
- **Deciders:** Owner (decision), Architect (proposal)
- **Related:** NFR-SEC-014, FR-JRN-004, T-14, T-15, RSK-11, PB-11

## Context

Journal text is the most sensitive data in Life OS. Storage-level encryption protects against stolen disks but not against a leaked database dump, an over-privileged query, or casual insider access. Stronger protection limits server-side search, support, and future AI features.

## Decision

The owner approved option (b), app-level encryption with server-managed keys, on 2026-12-02. The items below are the decision. Implementation and its limits are in `docs/architecture/09-journal-and-growth.md`:

- key ring `LIFEOS_DATA_KEYS`;
- `lifeos:reencrypt` for rotation;
- a search scan limit of 2,000 entries per request;
- reflection templates and drafts' titles are encrypted too.

### Items

1. Encrypt `journal_entries.title`, `journal_entries.body`, `journal_drafts.body`, `notes.title`, `notes.body` at the application level with AES-256-GCM (authenticated encryption) through a custom Eloquent cast.
2. Use a dedicated data-encryption key per environment (not the framework `APP_KEY`), held in the secret manager. Each ciphertext stores a key ID so keys can rotate; a re-encryption job migrates old ciphertext.
3. Server-managed keys (option b below). The server decrypts for the owner's own requests, export, and (R2) search.
4. R2 search: decrypt-and-match within the owner's entries in a worker or in the client; no plaintext search index is stored. Performance is re-evaluated against NFR-PERF targets with realistic data sizes.
5. Tags and entry dates remain plaintext (needed for filters); they must not contain body text.

## Options

| Option | Protects against | Costs |
|---|---|---|
| (a) Storage encryption only | Stolen disks, provider media | No protection for DB dumps or insider queries |
| **(b) App-level, server-managed keys (proposed)** | DB dumps, backups leaked without the key, casual insider SQL | Key management; no SQL full-text search; slight CPU cost |
| (c) End-to-end, member-held keys | Also a full server compromise | Forgotten passphrase loses data permanently; no server search, export must decrypt on device, AI features impossible server-side; complex multi-device key sharing |

## Consequences if approved

- **Positive:** Database or backup leak without the key does not reveal journal text; satisfies PB-11.
- **Negative:** Search is slower and more complex; key loss makes journal data unreadable, so key backup and rotation runbooks are mandatory.
- **If rejected (option a):** NFR-SEC-014 is deferred by recorded owner decision; T-14 and T-15 residual risk stays Medium.
- **If option c is chosen:** a new ADR and SRS changes are needed (FR-JRN-004, FR-CORE-013, FR-AI-*).
