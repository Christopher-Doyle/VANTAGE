# Contributing

Thanks for taking an interest in VANTAGE. It is a single-maintainer portfolio project,
so issues and small pull requests are the best way to help.

## Before you start

- Read `docs/architecture.md` and `docs/accounting-rules.md`. Money is always a signed
  integer number of minor units (cents); floating-point arithmetic on money is a bug.
- Never commit real bank statements, account numbers or any personal financial data.
  Fixtures must be synthetic.

## Workflow

1. `npm ci`, then `npm run env:init` to create a local `.env`.
2. `docker compose up -d db` and `npm run db:migrate`.
3. Make your change with tests. Every behaviour change references a requirement ID
   (for example `VA-F03`) in its test name.
4. Run `npm run lint`, `npm run typecheck`, `npm test` and, for UI changes,
   `npm run test:e2e`.
5. Use [Conventional Commits](https://www.conventionalcommits.org/) such as
   `fix(import): reject files with mixed encodings`.

## Pull requests

Describe the problem, the change, how it was tested and any security or privacy
impact. Keep each pull request focused on one change.
