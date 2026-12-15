# Threat review

Review of Vantage 1.0 carried out on 15 December 2026: a read-through of the code, schema
and configuration against the threat model below, followed by fixes and regression tests.
Each finding records what was done about it.

## Scope

`proxy.ts`, `lib/server/**`, the domain modules that parse or emit untrusted text
(`lib/domain/csv.ts`, `statement.ts`, `rules.ts`, `text.ts`, `dates.ts`, `money.ts`,
`import-plan.ts`, `forecast.ts`), every route under `app/api`, `app/demo` and `app/health`,
the server-rendered pages, `prisma/schema.prisma` and its migrations, the demo seed,
`next.config.ts`, `package.json`, `docker-compose.yml`, the CI workflows and ADRs 0006 and 0007.

## Threat model

Vantage runs for one owner on `127.0.0.1:4310`. The attackers considered are:

1. Web pages open in the owner's browser, cross-site or same-site. Pages on other
   `localhost` ports count as same-site, so `SameSite=Strict` alone does not separate them.
2. Pages that use DNS rebinding to point their own host name at `127.0.0.1`.
3. Other local users or processes that can reach the loopback port.
4. Text the attacker controls inside an imported statement, such as a payment reference.
5. Anonymous visitors, when the synthetic demo is hosted publicly.

Out of scope: an attacker with the owner's operating-system account, physical access, or
control of the PostgreSQL container.

## Findings

| ID  | Severity                  | Finding                                                   | Status                 |
| --- | ------------------------- | --------------------------------------------------------- | ---------------------- |
| F1  | Medium                    | No Host allowlist, so DNS rebinding reached public routes | Fixed                  |
| F2  | Medium                    | Login throttle could be raced; owner could be locked out  | Fixed                  |
| F3  | Medium (misconfiguration) | Demo database identity was never checked                  | Fixed                  |
| F4  | Low                       | `GET /demo` signed the owner out                          | Fixed                  |
| F5  | Low                       | CSV formulas after an in-cell separator were not handled  | Fixed                  |
| F6  | Low (Medium if public)    | Public demo had no resource controls                      | Partly fixed, see note |
| F7  | Low                       | Secure cookies and HSTS depended on the request protocol  | Fixed                  |
| F8  | Low                       | Deletion did not normalise the password                   | Fixed                  |
| F9  | Low                       | Racing writes could overwrite an edit or return 500       | Fixed                  |
| F10 | Info                      | Deletion left anonymous traces; retention setting unused  | Fixed                  |
| F11 | Info                      | Next.js telemetry was not switched off                    | Fixed                  |
| F12 | Info                      | Readiness check ran `git` at request time                 | Fixed                  |
| F13 | Info                      | npm install scripts of dependencies run on install        | Accepted               |
| F14 | Info                      | `GET /api/export` writes an activity entry                | Accepted               |

### F1: DNS rebinding

The Origin check compared the Origin header with the request's own Host header. A rebinding
page controls both, so it could create the owner profile on a fresh install, guess
passwords, or trigger the lockout in F2.

**Fix.** `proxy.ts` answers `421` to any Host that is not `127.0.0.1`, `localhost`,
`[::1]`, `APP_HOST` or the host of `PUBLIC_ORIGIN` (`lib/server/origin.ts`). Binding to
`0.0.0.0` does not widen the list. **Tests:** `tests/unit/origin.test.ts`,
`tests/integration/auth.spec.ts` (host checks).

### F2: Login throttle

The lock was checked before the password and the failure written afterwards, so parallel
guesses all got through. The read-then-write was not atomic, and the shared global counter
was never cleared, so repeated bad attempts could keep the owner locked out.

**Fix.** `beginAttempt` counts each attempt under a transaction-scoped advisory lock
before the password is verified, and refuses it if a key is locked. A correct password
clears both counters (`lib/server/auth/throttle.ts`). Account deletion uses the same path.
**Test:** twelve parallel wrong guesses produce at most five `401`s; the rest are `429`.

### F3: Demo database identity

`/demo` issued a session for the oldest user in whatever database `DEMO_DATABASE_URL`
named. The seed's guard compared URL strings, so `localhost` and `127.0.0.1` counted as
different, and it then emptied every table. One mistake in `.env` could have exposed or
wiped the owner's ledger.

**Fix.**

- Configuration refuses a demo URL that addresses the owner database, treating loopback
  spellings and default ports as the same (`lib/server/db-identity.ts`).
- The seed refuses to run if the target holds any account other than
  `demo@vantage.invalid`.
- `/demo` only ever signs in as that account.

**Tests:** `tests/unit/config.test.ts`, `tests/unit/origin.test.ts`.

### F4: Demo link signed the owner out

Any page could link to `/demo` and end the owner's browser session, though not the session
row on the server.

**Fix.** A signed-in owner who follows the link sees a confirmation page. The switch is a
same-origin `POST` that ends the owner session on the server. **Test:**
`tests/integration/auth.spec.ts` (demo session).

### F5: CSV formula injection after a separator

Only a cell's first character was checked. Spreadsheets that split on `;` (the list
separator in comma-decimal locales such as en-ZA) could start a new cell at
`X;=HYPERLINK(…)`.

**Fix.** Text cells also get an apostrophe before any `=`, `+`, `-` or `@` that follows
`;`, `,`, `|`, a tab or a line break. Plain signed numbers are untouched and stay numeric.
**Tests:** `tests/unit/csv.test.ts`, `tests/integration/data.spec.ts`.

### F6: Public demo resources

Every demo visit created a session row that was never purged. Previews accepted 10 MB
files, and nothing limited request rates.

**Fixed:** expired and idle sessions are purged on each demo entry, and demo previews are
limited to 1 MB.

**Remaining:** there is no per-client rate limit in the app. Without a trusted proxy the
client address cannot be trusted. A publicly hosted demo must sit behind a reverse proxy
that rate-limits by client address and caps request bodies; `docs/DEMO.md` says so.

### F7: Secure cookies behind a proxy

Behind a TLS-terminating proxy the app sees `http`, so cookies were not `Secure` and no
HSTS header was sent.

**Fix.** The optional `PUBLIC_ORIGIN` setting names the public address. When it is
`https`, cookies are `Secure`, HSTS is sent, and that origin is accepted by the
same-origin check. The `__Host-` cookie prefix was not adopted: it would break plain-http
use on `127.0.0.1`, which is the default.

### F8: Password normalisation on deletion

Setup and sign-in hash the NFKC-normalised password, but deletion compared the raw input.
An owner whose password changes under NFKC could never delete their data.

**Fix.** The deletion schema applies the same normalisation.

### F9: Concurrency

Applying rules could overwrite a manual recategorisation saved at the same moment. Two
simultaneous budget creations, or a record removed mid-request, returned `500`.

**Fix.** Rule application only changes a transaction whose version is unchanged since it
was read. Unique-constraint races now return `409` and missing records `404`
(`lib/server/http.ts`).

### F10: Traces after deletion; unused retention setting

Failed sign-in entries (which carry no user id) and throttle rows survived deletion, and
`RETENTION_DAYS` was never applied.

**Fix.** Deletion removes those records too, keeping only earlier `owner.deleted` entries.
Each sign-in prunes activity older than `RETENTION_DAYS` and throttle rows idle for a day.

### F11: Next.js telemetry

The Next.js CLI sends anonymous usage data unless told not to, which contradicted the
"nothing leaves your computer" promise.

**Fix.** `NEXT_TELEMETRY_DISABLED=1` is set by every script that runs Next.js (`dev`,
`build`, `start`, `demo`, tests) and in CI.

### F12: Runtime `git` call

`/health/ready` ran `git rev-parse` on the first request.

**Fix.** The commit is read once at build time (`next.config.ts`). The version and SHA
remain visible: they identify the build and are not secrets.

### F13: Dependency install scripts (accepted)

`npm install` runs the install scripts of dependencies. The `allowScripts` list in
`package.json` documents the expected set (`prisma`, `@prisma/engines`, `esbuild`); it is
not certain that npm enforces it.

Turning scripts off with `ignore-scripts` would also stop Prisma client generation and make
setup fragile. Mitigations:

- The lockfile is committed and CI installs with `npm ci`.
- `npm audit` runs in CI and fails on high or critical advisories.
- Dependabot and CodeQL are enabled.

### F14: Export writes an activity entry (accepted)

A cross-site request carries no session cookie (`SameSite=Strict`). A page on another
local port could trigger an export but cannot read the response, because there is no CORS
and responses are `Cross-Origin-Resource-Policy: same-origin`. The only effect is one
`data.exported` entry.

## Controls verified

- **Access levels.** Every endpoint's access level matches ADR 0006: writes are
  owner-only, and the demo receives `403` from the central route wrapper.
- **Request and session protection.**
  - Every mutation needs a same-origin `Origin` (or `Sec-Fetch-Site: same-origin`).
  - Session routes also need the CSRF token, compared in constant time.
  - Responses are `no-store`.
- **Ownership.**
  - Every query is scoped to the signed-in user.
  - Ids in request bodies (categories, accounts, scenario categories, rules, budgets,
    recurring items, transactions) are checked for ownership before use.
  - Missing and foreign records both return the same `404`.
  - Malformed ids return `400`/`404` before reaching the database.
- **Demo isolation.**
  - Each cookie is looked up only in its own database.
  - In demo mode the owner database cannot be opened, and setup and sign-in return `403`.
  - Owner and demo cookies never coexist.
- **Sessions.**
  - 256-bit random tokens are stored only as SHA-256 hashes and rotated on sign-in.
  - Sessions expire after 12 hours idle and 7 days absolute.
  - Cookies are `HttpOnly` and `SameSite=Strict`.
  - Sign-out and deletion remove the session rows.
- **Passwords.**
  - Argon2id (19 MiB, t=2, p=1), with input limits applied before hashing.
  - Unknown emails still cost a full verification.
  - Setup is serialised by an advisory lock.
- **Input.**
  - JSON bodies are size-limited and typed; multipart bodies are read as capped streams.
  - Uploads must be valid text, and control characters are rejected.
  - The CSV parser is linear, capped at 20 000 rows, 64 fields and 2 000 characters per
    field.
  - There are no user-supplied regular expressions.
  - Amounts are bounded and parsed to BigInt; dates must be real calendar dates.
  - Every schema is strict.
- **Output.**
  - There is no raw HTML injection.
  - The nonce-based CSP uses `strict-dynamic` and sets `frame-ancestors 'none'`,
    `object-src 'none'`, `base-uri 'self'` and `form-action 'self'`.
  - nosniff, `no-referrer`, COOP, CORP and Permissions-Policy headers are set.
  - Download file names are built by the server.
  - Exports leave out hashes and tokens.
- **Logs and activity.** Sensitive keys are redacted before writing. Activity metadata
  holds counts and field names only.
- **Integrity.**
  - `If-Match` is required on transaction and budget edits.
  - Advisory locks guard owner creation, rules, recurring-item limits and imports.
  - Imports are idempotent by key and request hash.
  - Database triggers and CHECK constraints enforce split sums.
- **Configuration.**
  - The app binds to `127.0.0.1` by default and warns before binding wider.
  - PostgreSQL is published on `127.0.0.1` only.
  - Fonts and assets are self-hosted.
  - CI actions are pinned to commit SHAs with read-only permissions.
