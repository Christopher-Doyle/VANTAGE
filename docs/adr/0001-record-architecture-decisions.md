# ADR 0001 — Record architecture decisions

- Status: accepted
- Date: 2026-12-15

## Context

The design specification requires every meaningful architectural choice and every
deviation from the specification to be recorded with its context and consequences.

## Decision

Keep lightweight ADRs in `docs/adr/`, numbered sequentially, each with Context, Decision
and Consequences. An ADR is never edited to reverse a decision; a new ADR supersedes it.

## Consequences

Reviewers can trace why the code looks the way it does. Changing a recorded decision
costs one short document.
