# ADR 0007 — Content Security Policy with nonces and inline style attributes

- Status: accepted
- Date: 2026-12-15

## Context

The app is local-first and makes no third-party requests, so a strict policy is possible.
Next.js injects inline scripts for hydration, and the dialog, popover and chart libraries
position elements with inline `style` attributes.

## Decision

`proxy.ts` sends a fresh nonce on every request and the policy:

- `default-src 'self'`; `connect-src` and `font-src` limited to `'self'` (fonts are
  self-hosted); `img-src 'self' data: blob:` for images generated in the
  browser; `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`,
  `object-src 'none'`.
- `script-src 'self' 'nonce-…' 'strict-dynamic'`. Development adds `'unsafe-eval'` for
  hot reload only.
- `style-src 'self' 'nonce-…'` in production, so injected `<style>` elements are refused.
- `style-src-attr 'unsafe-inline'`, which allows inline style _attributes_ but not style
  elements. Attributes cannot load resources or run script in current browsers, and they
  are needed for library positioning and for data-driven values such as a chart bar's width
  or a category colour.

## Consequences

User text is never written into a style attribute; only computed numbers and design
tokens are. If a future browser or library allows nonce-based style attributes, this
exception should be removed.
