# ADR 0006 — Demo isolation and a read-mostly demo

- Status: accepted
- Date: 2026-12-15

## Context

VA-N02 requires the public demo to use synthetic values only and never expose owner data.
The demo is meant to be safe to publish, which means many strangers may use it at once.

## Decision

- **Separate database.** Demo sessions, users and data live in `vantage_demo`, seeded
  deterministically from `lib/domain/synthetic.ts`. The owner database is never opened for a
  demo request: the session cookie decides which database a request uses, and the two
  cookies are never valid together in one browser.
- **One shared synthetic user.** Every visitor signs in as the same demo user through
  `GET /demo`; there is no sign-up and no password.
- **Read-mostly.** Because the demo data is shared, any saved change would be visible to the
  next visitor and could be used to publish arbitrary text. Endpoints that persist changes
  (import commit, recategorise and split, rules, budgets, recurring items, saved forecasts and account deletion) are marked
  owner-only and return 403 for a demo session. Endpoints that compute without saving, such
  as the import preview and forecast scenarios, stay open. Export is a read of the
  session’s own data, so the demo exports its synthetic data and never touches the owner
  database (amended 2026-12-15, when export was built).
- **Designed, not hidden.** Demo screens keep their controls where they help a visitor
  understand the product (the split drawer, the import preview) and show a notice that
  saving is turned off; controls that only edit settings are replaced by a read-only view.
  The "Synthetic demo data" badge is visible on every screen size.

## Consequences

Tests prove a demo session cannot read or change owner records (404) and cannot change its
own synthetic records (403). Reseeding the demo database restores it exactly.
