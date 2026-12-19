# Strike Pulse repository audit — 2026-12-20

## Repository snapshot

- Repository: `yashjotani007/strike-pulse-relay`
- Audited default branch: `main`
- Main commit at audit start: `23bafb2e87a0faad41c7caea27fa9590412417e1`
- Recursive tree root: `23bafb2e87a0faad41c7caea27fa9590412417e1`
- Tree entries: 101
- Blob entries: 82
- Tree truncated: false

## Confirmed application defect

The latest memory-bounded asset-catalogue change double-escaped regular expressions in `option-history-v2/relay/universal-asset-catalog.js`.

Affected behavior:
- F&O/CURRENCY/COMMODITY contract suffix stripping used literal `\\d` patterns instead of digit classes.
- whitespace normalization used literal `\\s` patterns instead of whitespace classes.
- NIFTY 50 and NIFTY BANK alias normalization used literal `\\s` patterns.

This prevents common derivative symbols from collapsing to their underlying symbol when `underSym` is absent and can leave index aliases unnormalized. This is an application regression, not an upstream FYERS delay.

## Isolated correction

The branch corrects only those regular-expression literals in the existing catalogue module. It does not change the catalogue's exchange coverage, grouping rules, sort order, limits, cache policy, upstream requests, database writes, UI, option-chain calculations or SENSEX override.

A non-destructive test was added under this directory. Its fixture mocks the seven FYERS master requests and verifies NIFTY/BANKNIFTY alias normalization, derivative suffix stripping and company-name whitespace normalization.

## Test evidence and limitation

Node.js v22.16.0:
- Focused catalogue fixture test: 1 test passed, 0 failed.
- `node --check` on the runtime catalogue mirror: passed.
- `node --check` on the regression test: passed.

The execution environment could not clone the repository directly. The runtime module and test file were materialized from GitHub-fetched contents into the local test workspace; both local Git blob SHA-1 values matched the exact GitHub blob SHAs (runtime: `649ba1e4c06eb96fecd66e591ca2b98a5a2e237e`; test: `ba43888b5f57d289f98cd95f2ee579cd3c510dff`). The focused test therefore ran against the exact fetched runtime source bytes and the committed test file, not a rewritten approximation. It was not executed from a full repository checkout.

## Repository-wide coverage status

This is not a completed repository-wide audit. The recursive tree was fully retrieved, and critical backend, frontend, collector, store, WordPress API, chart and workflow files were inspected selectively. All 82 blob contents have not been independently reviewed line-by-line; no full repository syntax scan or integration suite was run.

Not yet verified:
- Complete API/frontend field, unit and timestamp contract across every module.
- All frontend render paths and error states.
- Full cache, pagination, deduplication and retry behavior under tests.
- PostgreSQL production connectivity, live collector throughput and retention/export.
- Render deployment health and rollback.
- Full root-cause logs for recent failed Actions runs (GitHub returned zero job records for the inspected failures).
- All other open PRs against the latest main commit.

## Safety

No production data, secrets, environment variables, unrelated pages, theme, CSS, option-chain design or SENSEX override were changed. No deployment was triggered.
