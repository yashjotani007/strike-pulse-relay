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

The recursive tree was fully retrieved and all 82 blob contents were fetched from the current main commit. A static V8 parse was run against all 65 JavaScript files using the Function constructor: 65 passed, 0 syntax errors. package.json parsed as valid JSON. This is a JavaScript syntax parse, not a runtime test suite or a full checkout-based node --check run.

Critical backend, frontend, collector, store, WordPress API, chart and workflow files were also inspected selectively. The six GitHub Actions workflow definitions were retrieved. PHP syntax, YAML schema validation, CSS parsing, and line-by-line semantic review of all 82 files were not completed.

Additional verified integrity/operational findings on current main:
- server-original.js still aggregates CE/PE OI and OI-change using value || 0; its Max Pain calculation also treats absent OI as zero. This can publish incomplete NSE option aggregates as real totals. This is separate from the SENSEX-only helper in PR #50.
- server-original.js returns HTTP 400 for failures from the Option History snapshots and expiries routes, including database-side failures. This misclassifies server/database outages as client input errors.
- The Option History V2 store has no unique constraint for a snapshot identity. The collector has an in-process overlap guard, but retry/idempotency under ambiguous commit outcomes was not tested.
- PR #49's proposed UI requests at most 1,000 snapshot rows and has no continuation cursor. That branch is not merged; long history may be truncated at the API limit.
- The market-session code contains locale-string-to-Date round-trips. For code paths that only read local wall-clock components this is not, by itself, proof of a defect; the expiry comparison in market-analysis/options/option-chain.js remains host-timezone-sensitive and needs a controlled cross-TZ regression before changing it.
- The BSE SENSEX endpoint in server-original.js can fall back to the shared price.sensex/Yahoo price while returning source: "bse" and does not expose a separate spot-source field. This is a source-provenance risk; the route's production use and actual fallback frequency were not verified.

These findings are not upstream NSE/Yahoo feed delays. They are application-level handling or contract risks visible in source, except where explicitly marked as not yet reproduced.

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


## Render and Option History operational evidence — 2026-12-20

Read-only Render checks:
- Relay service is configured for main and the latest deployed commit is 23bafb2e87a0faad41c7caea27fa9590412417e1; deploy completed successfully at 2026-12-19 20:34 UTC.
- The prior asset-catalogue deployment repeatedly hit Node heap OOM at the 512 MiB service limit. The memory-bounded deployment then processed all seven FYERS masters; the observed memory series peaked around 419 MB during startup and settled near 216 MB over the following minutes. This is evidence of a successful startup after the memory change, not long-duration stability proof.
- Render PostgreSQL reports status available. A read-only SQL query succeeded.
- Stored history contains 9,440 rows, one symbol (NIFTY), 40 snapshot timestamps, zero duplicate identity groups, and no null OI/OI-change in stored rows. The newest snapshot is 2026-12-17 04:09:27 UTC.
- The collector log after the current deploy reports five supported symbols and 60-second rotation. The five-symbol universe was deployed after the Friday 2026-12-18 NSE session; 19 and 20 December are Saturday/Sunday. Therefore the lack of post-deploy snapshots so far is consistent with the collector's market-hours guard, not proof of an upstream feed failure. Verify after the next NSE session.
- The current main server passes only five NSE index symbols to the collector. The universal catalogue can search NSE/BSE/MCX stocks, derivatives, currencies and commodities, but this does not mean history is being collected for all of those assets. PR #49 proposes a broader collector/UI but remains unmerged.

The Render Free PostgreSQL database reports expiry on 2027-01-13. Historical retention beyond that date needs an export/migration plan; no data was changed or exported in this audit.


### PostgreSQL schema and deduplication detail
- observed_at is timestamp with time zone; expiry is date; oi and oi_change are nullable bigint fields.
- Existing indexes cover (symbol, expiry, option_type, observed_at DESC) and observed_at DESC. The only unique index is the surrogate id primary key; there is no unique constraint on the logical snapshot identity.
- The read-only duplicate-identity query returned zero duplicate groups in the current 9,440 rows. This proves no duplicates in the current sample, not idempotency under a retried/ambiguous commit.
