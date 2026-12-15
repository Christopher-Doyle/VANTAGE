# ADR 0002 — Technology stack and version pinning

- Status: accepted
- Date: 2026-12-15

## Context

The specification approves Next.js (App Router), TypeScript, PostgreSQL 16 with Prisma,
Recharts, Zod, Vitest and Playwright, and requires major versions to be pinned after
checking the installed environment.

## Decision

| Concern          | Choice                                              | Pinned major |
| ---------------- | --------------------------------------------------- | ------------ |
| Runtime          | Node.js LTS                                         | 24           |
| Web framework    | Next.js App Router, React                           | 16, 19       |
| Language         | TypeScript, `strict` + `noUncheckedIndexedAccess`   | 6.0          |
| Validation       | Zod                                                 | 4            |
| Database         | PostgreSQL (official Docker image)                  | 16           |
| ORM / migrations | Prisma ORM with the `pg` driver adapter             | 7            |
| Charts           | Recharts with tabular alternatives                  | 3            |
| Password hashing | `@node-rs/argon2` (Argon2id, prebuilt)              | 2            |
| UI primitives    | Radix UI, Lucide icons                              | 1            |
| Fonts            | Fraunces and Inter via `@fontsource-variable` (OFL) | 5            |
| Unit / property  | Vitest, fast-check                                  | 5, 4         |
| End to end       | Playwright, axe-core                                | 1, 4         |
| Lint / format    | ESLint (flat config), Prettier                      | 9, 3         |

- TypeScript is held at 6.0 because `typescript-eslint` and `eslint-config-next`
  support `<6.1`.
- ESLint is held at 9 because the React and import plugins used by
  `eslint-config-next` do not yet declare ESLint 10 support.
- Prisma is held at the 7.x stable line. At the time of writing the npm `latest` tag
  points at an 8.0 release candidate, which is not used.
- CSV parsing uses a small in-house RFC 4180 parser rather than a dependency, so the
  parser is fully covered by tests and has no backtracking regular expressions.

Dependencies are installed from the npm registry only, with the lockfile committed.
Each new dependency's licence and maintenance status is reviewed before it is added.

## Consequences

Upgrades across majors are deliberate changes with their own ADR. Dependabot proposes
minor and patch updates weekly.
