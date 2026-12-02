# 09 — Journal, Notes and Growth: Privacy Behavior (Phase 09)

| Field | Value |
|---|---|
| Version | 1.0 |
| Date | 2026-12-02 |
| Code | `backend/app/Domain/Journal`, `Domain/Files`, `Domain/PersonalDevelopment`, `Domain/Shared/Crypto`; `frontend/src/modules/journal`, `modules/personal-development` |
| Decisions | ADR-0008 (accepted 2026-12-02, OQ-11), ADR-0012, ADR-0013, ADR-0020 |
| Contract | `docs/api/openapi.yaml`, tags Journal and Growth |

Journal text is the most sensitive data in Life OS. This document states what the code does with it. Each rule names the test that proves it.

## 1. Scope

Built in Phase 09:

- Journal entries of three types: free writing (rich_text_v1, P-10 limit of 20,000 characters), gratitude (1–3 items) and reflection (questions and answers).
- Autosaved drafts (P-11).
- Tags, filters and search.
- Image attachments.
- Notes.
- Member-made reflection templates (ADR-0020).
- Growth: skills, courses, library items and learning sessions.

Not built:

- Learning goals (CR-03, not approved). Skills keep a target level (FR-DEV-001).
- Shipped prompts or reflection content (OQ-13 is open).
- Any AI or external processing of journal content. Sending journal content to an AI or another external service needs a separate, explicitly approved consent feature. No such feature exists.

## 2. Privacy rules

### 2.1 Owner-only access

| Rule | Implementation | Test |
|---|---|---|
| Every query runs inside the owner scope. An id from another account returns 404, the same answer as a missing record. | `OwnedModel` owner scope; `OwnedRecordPolicy` for entries, drafts, tags, notes, templates, file objects, skills, courses, library items and sessions | `JournalTest` "keeps member A's entries, tags, drafts and templates away from member B", `GrowthTest` "keeps member A's growth records away from member B" |
| References are checked inside the owner scope: a mood check-in link, tags, a learning session target. A database composite key `(id, owner_id)` is a second guard. | `SaveJournalEntry::moodLink`, `JournalTags::resolve`, `ManageGrowth::logSession`; migration FKs | `JournalTest`, `GrowthTest` |
| Search only reads the member's own rows. Words from member A never match member B's entries. | `DecryptingSearch` runs on an owner-scoped query | `JournalTest` "finds every word… only among the caller's entries" |
| Attachments download only through `GET /journal-attachments/{fileId}`, which checks the owner and that the file still belongs to an entry. Another member gets 404. | `JournalExtrasController::download`, `JournalAttachments::find` | `JournalPrivacyTest` "serves attachments only to their owner…" |

### 2.2 Encryption at rest (ADR-0008, option b)

- These columns are encrypted by the application with AES-256-GCM:
  - `journal_entries.title` and `.body` (gratitude items and reflection answers are stored in `body`);
  - `journal_drafts.title` and `.body`;
  - `notes.title` and `.body`;
  - `reflection_templates.name` and `.questions`.
- Stored form: `v1.{key id}.{base64url(iv | tag | ciphertext)}`. The column name (`table.column`) is bound as associated data. Ciphertext copied into another column fails its integrity check and does not decrypt.
- Keys:
  - `LIFEOS_DATA_KEYS` holds `kid:base64key` pairs, current key first. It is a dedicated key, never `APP_KEY`.
  - Production refuses to start journal work without it.
  - Local and CI derive a development key from `APP_KEY` with HKDF (key id `dev`), so no extra secret is needed there.
- Key rotation:
  1. Put the new key first and keep the old one after it.
  2. Run `php artisan lifeos:reencrypt`. Rows are rewritten directly, so `version` and `updated_at` do not change.
  3. Remove the old key after P-35 (24 hours), when idempotency replay bodies made with it have expired.
- **Not encrypted, by design** (ADR-0008 §5):
  - entry dates, entry type and flags;
  - tag names (needed for filters; the editor tells the member);
  - growth records (skills, courses, library, sessions), which are titles and counts, not journal text;
  - image bytes. Images rely on storage encryption (disk or bucket) and the private, owner-checked path. Encrypting file bytes is not part of ADR-0008. **Open question for the owner if wanted.**
- Existing journal rows from earlier phases were encrypted by the Phase 09 migration.

Tests: `JournalPrivacyTest` "stores titles, bodies, drafts, notes and templates only as ciphertext…"; `DataCipherTest`; `KeyRotationTest` (rotation, and a check that every `Encrypted` cast is in the rotation list).

### 2.3 Search (FR-JRN-004, ADR-0008 §4)

- `POST /journal-entries/search` and `POST /notes/search`. Paging and the scan limit: `JournalTest` "pages through matches with a cursor and reports an incomplete scan…".
- The words travel in the request body, never the URL, so they do not reach access logs or browser history.
- The server reads the member's own rows newest first, in chunks of 100. It decrypts each row in memory and keeps the rows that contain every word (case-insensitive) in the title, text or tags. No plaintext index is stored.
- One request reads at most `search_scan_max` rows (2,000). `meta.complete` is false when older rows remain, and `next_cursor` continues from there. The interface says "among the entries searched so far" and offers to search older entries.
- Rate limit: 30 searches a minute per account.
- The search words are never logged and never echoed in error responses.

### 2.4 Logs, errors, replay storage and telemetry

| Rule | Implementation | Test |
|---|---|---|
| Journal text never appears in logs, including on validation errors, length errors, conflicts and search. | Redaction processor on every log channel; no request bodies logged | `JournalPrivacyTest` "keeps journal text out of logs, error responses and the idempotency replay store" |
| Error responses do not echo submitted text. The length error says how many characters are over the limit, not what they are. | `SaveJournalEntry` (`too_long`), `ErrorEnvelope` | same test |
| Idempotency replay bodies are stored encrypted, because they contain the created entry. Rows written before Phase 09 are still read until they expire (P-35). | `Idempotency` middleware | same test |
| No analytics or third-party telemetry receives journal content. The frontend has no analytics. Error monitoring is not yet chosen (OQ-06). When one is added, it must scrub request bodies for journal, notes and template routes. | — | — |
| Journal data is not kept in browser storage. Drafts autosave to the server, not to local storage. Query cache is in memory only. | `modules/journal/api.ts`, `services/query-client.ts` | Playwright offline check (Phase 06) |

### 2.5 Attachments (FR-JRN-008, ADR-0012)

- Allowed: JPEG, PNG and WebP. The type is checked by content (`getimagesize`), not by the name or the declared type.
- Limits:
  - 10 MB per image (P-12);
  - 40 megapixels;
  - 20 images per entry.
- Error codes: `unsupported_file`, `file_too_large`, `too_many_attachments`. Uploads are rate-limited to 20 a minute.
- Every image is decoded and re-encoded with GD after EXIF orientation is applied. This removes EXIF and location data. `file_objects.sha256` hashes the stored bytes.
- Storage:
  - The `files` disk is private (`storage/app/private/files-disk`).
  - Keys are `files/{owner}/{uuid}`. The original filename is not stored.
  - Set `FILES_DISK_DRIVER=s3` and the `AWS_*` values to use S3-compatible storage. Downloads still stream through the owner-checked API (ADR-0024 §6): the CSP allows images from the app origin only and the bucket stays private.
- The local disk streams the image through the API with `Cache-Control: no-store, private` and `X-Content-Type-Options: nosniff`.

Tests: `JournalPrivacyTest` "serves attachments only to their owner…", "drops EXIF metadata such as location…".

### 2.6 Drafts (FR-JRN-006, DATA-006)

- There is one draft per entry, plus one for an unsaved new entry. The editor autosaves P-11 (5 seconds) after typing stops, only while online.
- A draft is deleted when its entry is saved, when it is discarded, or after 30 days without change (`lifeos:purge`, hourly).
- A draft replaces the saved text only when it is newer than the entry. The editor says the draft was restored and offers "Discard draft".

Test: `JournalTest` "autosaves a new-entry draft, restores it, deletes it when the entry is saved, and purges stale drafts".

### 2.7 Export (FR-CORE-013, ADR-0013)

The account export includes:

- `journal/journal_entries.json` and `.csv`, decrypted, with tags and attachment file names;
- `journal/notes.json` and `.csv`;
- `journal/reflection_templates.json`;
- `journal/journal_drafts.json`;
- `journal/journal_tags.json`;
- `journal/attachments/{id}.{ext}` with the image bytes;
- `personal-development/*.json` with skills, courses, library items and learning sessions.

The export is re-authenticated and downloaded by its owner only. It expires after 24 hours. The export coverage test fails if an owned table is left out.

Tests: `JournalPrivacyTest` "exports readable journal text…", `ExportAndDeletionTest` coverage.

### 2.8 Deletion (DATA-005, FR-CORE-014)

- Deleting an entry deletes, at once and without undo:
  - its tag links;
  - its draft;
  - its attachment rows;
  - the stored files, after the transaction commits.
- Deleting one image deletes its file. Deleting a tag removes it from entries and notes; the entries and notes stay. Deleting a template does not change entries written from it, because entries copy the questions.
- Account deletion cascades every Phase 09 row. `FileObjectEraser` deletes the `files/{owner}` directory.

Tests: `JournalPrivacyTest` (entry delete removes files; account deletion removes every file and row), `JournalTest` "edits with optimistic versions… and deletes permanently", "removes a deleted tag from entries and notes but keeps them".

## 3. Wording

- Journal copy describes private writing only. It never claims diagnosis or treatment.
- The journal list links to the support resources page, which needs content (OQ-13).
- The editor tells the member that tags are stored without encryption and that location data is removed from images.
