# ADR-0020: Member-made reflection templates, image attachment limits, and growth without learning goals

- **Status:** Accepted (owner decision, Phase 09, 2026-12-02)
- **Date:** 2026-12-02
- **Deciders:** Owner; Architect
- **Related:** FR-JRN-002, FR-JRN-008, FR-DEV-001..003, FR-MEN-003, OQ-13, CR-03, P-12, P-13, ADR-0008, ADR-0012, `docs/architecture/09-journal-and-growth.md`

## Context

Phase 09 builds the journal, notes and personal development. The SRS leaves three choices open:

1. Reflection needs questions to answer. FR-JRN-002 prompts depend on an approved prompt set, and OQ-13, which decides who writes and reviews wellness content, is open.
2. FR-JRN-008 allows image attachments. The ERD allows JPEG, PNG, WebP and HEIC, and P-12 sets the size limit. The per-entry count and the file checks were not decided.
3. CR-03 (learning goals) is not approved, but FR-DEV-001 asks for a skill target level.

The owner answered all three on 2026-12-02.

## Decision

1. **Reflection templates are made by the member.**
   - A template is a name and 1–20 questions of up to 300 characters each. Both are encrypted like journal text (ADR-0008).
   - A reflection entry copies the questions it was written with, so editing or deleting a template never changes past entries.
   - Life OS ships no prompts, templates or reflection content until OQ-13 is resolved. FR-JRN-002 (daily prompt) stays unbuilt.
2. **Image attachments.**
   - Allowed types are JPEG, PNG and WebP, checked by content. HEIC is not accepted, because the server cannot re-encode it with the bundled GD library.
   - Limits: at most 10 MB each (P-12), 40 megapixels, and 20 images per entry.
   - Every image is re-encoded to remove EXIF and location data.
   - Files live on a private `files` disk, under `files/{owner}/{uuid}`, with no original filename stored. The local driver is the default; S3-compatible storage is set with `FILES_DISK_DRIVER=s3`.
   - Downloads always go through an owner-checked endpoint: streamed with `no-store`, or redirected to a signed URL valid for P-13 on object storage.
3. **Growth has no learning goals.**
   - CR-03 stays not approved. Skills keep a current and a target level of 1–5 (FR-DEV-001). Courses and library items track progress by count or percent.
   - Learning sessions record time against exactly one skill, course or library item (FR-MEN-003).
   - A member who wants a learning goal uses the Goals module (FR-GOAL-*).

## Alternatives considered

- **Ship a starter set of reflection questions.** Rejected until OQ-13 names a writer and a qualified reviewer.
- **Accept HEIC by storing it unchanged.** Rejected: metadata could not be removed, and most browsers cannot show it.
- **Build learning goals inside Growth.** Rejected: CR-03 is not approved and would duplicate Goals.

## Consequences

- **Positive:** Reflection works now without unreviewed wellness content. Images carry no location data. Growth stays inside the approved SRS.
- **Negative:** Members must write their own questions before a template exists. iPhone photos in HEIC must be converted on the device; browsers usually send JPEG for camera uploads. Image bytes are protected by storage encryption and access control, not by ADR-0008 application encryption.
- **Follow-up:** When OQ-13 is answered, a new ADR decides how approved prompts and templates are shipped next to member templates.
