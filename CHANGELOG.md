# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.0] - 2026-12-15

First release.

### Added

- Local owner profile with Argon2id passwords, throttled sign-in, cookie sessions with
  idle and absolute expiry, and CSRF protection.
- CSV import wizard:
  - column, date-format and decimal-mark detection;
  - a full preview with row errors by line number;
  - duplicate review by fingerprint;
  - an idempotent, all-or-nothing commit;
  - remembered column mappings;
  - keyboard-only operation.
- Transactions ledger with search, filters and cursor paging. A drawer recategorises and
  splits transactions exactly to the cent, with conflict recovery.
- Ordered categorisation rules that run on import and can be applied to existing
  transactions without overriding manual choices.
- Overview:
  - net cash flow with the change from last month;
  - six months of money in and out;
  - spending ranked by category;
  - the budgets most at risk;
  - a 30-day projection;
  - alerts.
- Monthly budgets per spending category with warning and over-budget states, carry-over
  of unspent money, copying last month's limits and optimistic concurrency.
- Forecast:
  - a 30, 60 or 90-day fan chart from the median of recent complete months;
  - recurring items on their due dates;
  - what-if scenarios;
  - every assumption listed with its source;
  - saved runs;
  - designed screens for missing or short history.
- Export of everything as JSON, and of the ledger as formula-safe CSV.
- Deletion of every record after a typed phrase and the password, followed by a summary of
  what was removed.
- Synthetic demo in a separate database, served with `npm run demo`, marked on every
  screen and read-mostly.
- Dark and light themes using OKLCH tokens and self-hosted Fraunces and Inter. Every chart
  has a data table, and the layout adapts to phones.
- Host allowlist against DNS rebinding, a nonce-based Content Security Policy, an optional
  `PUBLIC_ORIGIN` for TLS-terminating proxies, and Next.js telemetry switched off.
- Tests:
  - unit and property tests;
  - HTTP integration tests against PostgreSQL;
  - browser tests with axe in both themes at desktop and phone sizes;
  - an opt-in benchmark.
- Documentation:
  - architecture, accounting rules, privacy, threat review, benchmark and demo script;
  - OpenAPI description, decision records and requirements traceability.

[Unreleased]: https://github.com/Christopher-Doyle/VANTAGE/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/Christopher-Doyle/VANTAGE/releases/tag/v1.0.0
