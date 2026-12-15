# Security policy

VANTAGE is a local-first application that handles personal financial data. Security
reports are taken seriously.

## Supported versions

| Version | Supported |
| ------- | --------- |
| 1.x     | yes       |
| < 1.0   | no        |

## Reporting a vulnerability

Please **do not** open a public issue. Use GitHub's private vulnerability reporting
("Report a vulnerability" under the repository's Security tab). Include:

- the affected version or commit,
- steps to reproduce and the impact you observed,
- any suggested mitigation.

You can expect an acknowledgement within seven days. Please allow time for a fix
before public disclosure.

## Scope notes

- The application binds to `127.0.0.1` by default and is not designed to be exposed to
  the public internet without a hardened reverse proxy.
- The public demo mode serves synthetic data from a separate database only.
- The threat review is in `docs/security/threat-review.md`.
