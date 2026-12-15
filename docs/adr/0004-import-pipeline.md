# ADR 0004 — Import pipeline: stateless preview, atomic idempotent commit

- Status: accepted
- Date: 2026-12-15

## Context

The specification requires CSV upload with preview before commit (VA-F02), deduplication by
a stable fingerprint scoped to the account (VA-F03), an `import_batch` state machine
(previewing on the client, then validated, committing, completed or failed), all-or-nothing
commits and an idempotency token whose retry returns the prior outcome. Uploads are limited to
10 MB, parsed as text only, and binary or malformed encodings are refused.

## Decision

- **Preview stores nothing.** `POST /api/import/preview` takes the file as multipart form
  data, decodes, parses and maps it, and returns a sample, per-line errors and the duplicate
  plan. The file stays in the browser and is sent again for the commit, so no upload is ever
  written to disk or the database. The batch record stores only the SHA-256 of the bytes.
- **Commit re-validates.** `POST /api/import/commit` repeats the parse with the confirmed
  mapping instead of trusting a client-side plan, then applies the user's keep/skip decisions
  by source line.
- **One transaction per commit, serialised per account.** A transaction-scoped advisory lock
  keyed on the account queues concurrent commits; rows, their single splits, rule
  categorisation and the completed batch record are written together. The deferred split-sum
  trigger checks every transaction at commit time.
- **Idempotency key scope.** The key is unique per account (`account_id, idempotency_key`)
  rather than globally, which is enough for one owner and keeps keys meaningless outside the
  account. A digest of the account, file hash, mapping and decisions is stored with the key: a
  retry with the same digest replays the outcome (HTTP 200); the same key with a different
  digest is a 409.
- **Failures.** If the transaction fails, nothing is kept. A `failed` batch row is then
  written outside the transaction so the attempt is visible, and a retry with the same key and
  content may try again.
- **Fault injection for tests.** With `APP_ENV=test` only, the header `x-test-fault:
after-insert` throws after rows are written and before completion, so the integration suite
  can prove the rollback. The check reads validated configuration and is inert in every other
  environment.
- **Duplicates.** Exact fingerprint matches default to skip; same-amount rows within three days
  and repeats inside one file default to keep but are shown for review. A kept duplicate takes
  the next free occurrence number, so it can never collide with the original.
- **Mapping templates.** Instead of a separate template table, each completed batch stores a
  fingerprint of the header layout with its mapping. A later file with the same layout reuses
  the most recent confirmed mapping and the wizard says so.
- **Proxy body buffer.** Next.js buffers proxied request bodies up to 10 MB by default and
  silently truncates the rest. The buffer is raised to 12 MB so the route handler always sees
  the full body and returns 413 itself.

## Consequences

- Very large statements are sent twice (preview and commit). At the 10 MB cap on a local
  connection this is acceptable and avoids storing raw uploads.
- Outcome details beyond the counted columns (rows skipped by the user, rule matches) live in
  `mapping_json.outcome`; they are informational only.
- Import commits are owner-only. The demo can preview any CSV against the synthetic account
  but cannot write.
