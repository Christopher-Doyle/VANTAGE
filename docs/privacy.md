# Privacy

Vantage is a single-owner app that runs on your own computer. This document lists what it
stores, why, for how long, and how to get it out or remove it. It describes version 1.0.

## Where data lives

- Everything is stored in a PostgreSQL 16 database on this computer (by default the
  `vantage-postgres` Docker container, listening on `127.0.0.1:54329`).
- The app listens on `127.0.0.1:4310` only. Nothing is reachable from other machines unless
  you change that yourself.
- The app makes no network calls of its own: no analytics, no error reporting service, no
  update checks, and fonts and scripts are served from the app itself.

## What is stored, and why

| Data                   | What it holds                                                                                  | Why                                        |
| ---------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Owner profile          | Email address, an Argon2id password hash, creation time                                        | To sign you in                             |
| Sessions               | A SHA-256 hash of the session token, a CSRF token, times                                       | To keep you signed in safely               |
| Accounts               | Label, currency, opening balance                                                               | To group transactions and compute balances |
| Transactions           | Date, amount in cents, description as imported, a cleaned description, optional bank reference | Your ledger                                |
| Splits                 | Category, amount and optional note for each part of a transaction                              | Categorisation and budgets                 |
| Duplicate fingerprints | SHA-256 of account, date, amount, cleaned description, bank reference and position in the file | To recognise a transaction imported twice  |
| Import records         | SHA-256 of the file, the column mapping, counts and status                                     | Idempotent imports and an import history   |
| Categories, rules      | Names, types, matching rules and their order                                                   | Automatic categorisation                   |
| Budgets                | Category, month, limit, rollover setting                                                       | Budget tracking                            |
| Recurring items        | Label, amount, schedule, category                                                              | Forecast scheduling                        |
| Saved projections      | A forecast you chose to save, with every assumption it used                                    | A record you can trace and export          |
| Activity log           | Action names, times, record ids and counts                                                     | Security and troubleshooting               |
| Login throttle         | Hashed keys and failure counts                                                                 | Slowing down password guessing             |

Statement files themselves are never stored. They are read in memory during an import,
and only the SHA-256 hash of the file is kept with the import record.

## What is never stored or logged

- Your password in any readable form, or session tokens in plain text.
- Uploaded files.
- In the activity log: amounts, balances, descriptions, notes or passwords. Entries hold
  counts and record ids only.
- In server logs: values under keys that look like passwords, tokens, cookies, sessions,
  descriptions, notes, amounts, balances, emails or account and card numbers are replaced
  with `[redacted]` before anything is written.

## Retention

- Your data stays until you delete it.
- Sessions end after 12 hours without activity, 7 days after sign-in at the latest, and
  immediately when you sign out. Expired sessions are removed on the next sign-in.
- A login failure count starts again 24 hours after the last failure, and the count for
  your email is cleared when you sign in successfully.

## Cookies

One session cookie, `vantage_session` for the owner or `vantage_demo` for the demo. Both are
`HttpOnly` and `SameSite=Strict`, and `Secure` when the app is served over HTTPS. There are
no tracking or third-party cookies. Your theme choice and selected account are remembered
in non-sensitive preference cookies.

## Export

Settings and privacy offers two downloads, available at any time:

- **Everything (JSON):** accounts, transactions with splits, categories, budgets, rules,
  recurring items, saved projections, import records and your activity log. Amounts are
  whole cents written as strings, so nothing is rounded. Password hashes, session tokens and
  duplicate fingerprints are left out: they protect your data rather than being part of it.
- **Transactions (CSV):** one row per split. Any text cell a spreadsheet could run as a
  formula is prefixed with an apostrophe; numeric amounts stay numeric.

## Deletion

Delete everything (Settings and privacy) removes the owner profile and every record listed
above in one database transaction, after you type `delete my data` and enter your password;
both are checked on the server. The screen then shows what was removed. A single
anonymous activity entry, `owner.deleted`, remains with the counts and no other detail.

Things deletion cannot reach:

- Copies you made yourself, such as exports or backups of the Docker volume.
- PostgreSQL may keep the bytes of deleted rows on disk until it reuses the space during
  routine vacuuming. To remove every trace from the disk, stop the app and delete the
  database volume (`docker compose down -v`).

## Backups

Vantage does not make backups. If you want them, back up the PostgreSQL volume or keep the
JSON export somewhere safe. Treat both as sensitive: they contain your full ledger.

## The public demo

The demo uses a separate database (`vantage_demo`) filled with synthetic data generated
from a fixed seed. A demo session can never open the owner database. The demo shares one
synthetic profile between visitors, so anything that would save a change is turned off;
it can compute projections and export its own synthetic data.
