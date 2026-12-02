# ADR-0012: Object storage layout and file handling

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** Architect (Phase 02)
- **Related:** FR-CORE-013, FR-CORE-015, NFR-SEC-015, NFR-BAK-006, DATA-008, T-13, T-18

## Context

Exports (R1) and attachments (R2) are C3 files. They must never be public, must expire or be deleted on time, and photos must not leak location.

## Decision

1. One private S3-compatible bucket per environment with server-side encryption, public access blocked, and prefixes `exports/{owner_uuid}/`, `files/{owner_uuid}/`, `tmp/`.
2. Object keys use server-generated UUIDs; member input never forms a key.
3. Downloads always pass through an owner-checked API endpoint. *Amended by ADR-0024 §6 (2026-12-02):* the endpoint streams the file itself instead of redirecting to a signed URL valid P-13, because the CSP allows images from the app origin only and the bucket stays on the private network.
4. Exports expire after P-15 (purge job) with a bucket lifecycle rule as a second guard.
5. Uploads (R2) go through the API: content sniffing, size limit P-12, allowed types, EXIF removal (re-encode images), then store. `tmp/` objects expire after one day.
6. `files/` has versioning or backup with retention P-23 (NFR-BAK-006).
7. Metadata (`file_objects`) lives in PostgreSQL, owned by the `Files` domain; feature domains reference it by ID.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Presigned direct uploads from client | Bypasses content checks and EXIF removal before storage |
| Store files in PostgreSQL | Bloats database and backups |
| Public bucket with unguessable names | Links can leak and cannot be revoked |

## Consequences

- **Positive:** Files follow the same ownership and deletion rules as rows.
- **Negative:** Upload bandwidth passes through the API; acceptable at expected sizes.
