# Strike Pulse full audit — 2026-12-29

## Repository baseline
- Repository: yashjotani007/strike-pulse-relay
- Default branch: main
- Current main commit verified: 9fe13c3c8af06ba0c4aa04f03a381f8e89f4a0e1
- Repository is public and active.
- The GitHub connector returned repository metadata and commits, but does not expose a recursive tree-read action. The public GitHub tree/API URL was also inaccessible through the web reader in this run. Therefore a fresh 110-entry recursive tree enumeration and 91-file body retrieval could not be repeated. Prior conversation reports 91 files/110 tree entries; this run does not treat that as newly verified coverage.

## Current source files retrieved and inspected
- server.js
- market-intelligence-api.js
- market-analysis/shared.js
- public/market-analysis.js
- option-history-v2/relay/option-history-v2-store.js
- option-history-v2/relay/option-history-v2-collector.js
- sensex-override.js
- package.json
- .github/workflows/welcome-only-fix.yml
- .github/workflows/install-live-price-websocket.yml
- .github/workflows/fix-nse-session.yml
- PR branch diffs/tests/workflows for #73, #74, #78, #79 and #80.

## Syntax checks performed
JavaScript parse checks passed using Node-compatible syntax parsing for:
- server.js
- market-intelligence-api.js
- market-analysis/shared.js
- public/market-analysis.js
- option-history-v2/relay/option-history-v2-store.js
- option-history-v2/relay/option-history-v2-collector.js
- sensex-override.js

YAML was not parsed by a YAML validator in this run. PHP lint, CSS parsing, complete all-file syntax checks and browser rendering tests remain outstanding.

## Confirmed main-branch data-integrity defects and isolated PRs
1. PR #73 — market-intelligence-api.js delivery CSV: blank/whitespace numeric cells became zero. The PR adds a delivery-specific nullable parser. Review also found an unrelated shared marketNumber() percent-parsing regression; the branch was corrected to retain '%' normalization while rejecting whitespace. Latest focused CI run #12 passed.
2. PR #74 — strike-pulse.js home option chain: missing CE/PE OI could be converted to zero in aggregate/PCR/Max Pain calculations. Whitespace-only inputs were a residual edge; the validity predicate now rejects trimmed-empty strings. Latest focused CI run #5 passed.
3. PR #78 — market-analysis/shared.js and public/market-analysis.js: whitespace-only numeric values could become zero. Regression test was moved into .strike-pulse-audit/tests/. Latest focused CI run #15 passed.
4. PR #79 — public/market-intelligence-page.js: missing regime score could become a neutral 50. Follow-up review found a separate summary panel still used a 50 fallback; that panel now displays Unavailable and UNAVAILABLE for a missing score. Test file is under .strike-pulse-audit/tests/. Latest focused CI run #18 passed.
5. PR #80 — option-history-v2/relay/option-history-v2-collector.js: whitespace-only source numeric fields could be persisted as zero. Minimal local parser correction preserves genuine zero. Initial test attempt failed because requiring the collector loaded pg without installing dependencies; test was changed to evaluate the collector in a VM with its database client dependency stubbed. The focused workflow run #4 passed, and the existing Option History Syntax Checks workflow #73 passed after installing dependencies.

All five PRs remain draft/unmerged. No runtime change from these branches is on main.

## Other relevant findings
- Main package.json has no test script and no committed package lockfile in the inspected repository state.
- Render build uses `yarn install`; repository workflows use `npm install`. Without a committed lockfile this can produce different dependency resolutions.
- Main package.json still lists smartapi-javascript 1.0.27. Snyk's current public page reports no direct vulnerability for that package but notes inactive maintenance; this is not a complete transitive dependency audit. Prior PR #59 reported 9 transitive dependency findings; that result was not freshly reproduced in this run.
- Inspected main workflows welcome-only-fix.yml, install-live-price-websocket.yml and fix-nse-session.yml declare contents: write. fix-nse-session.yml uses git add -A. These are high-impact automation surfaces requiring full workflow boundary review. No untrusted pull_request_target trigger was found in these three inspected workflows; the remaining workflows were not all retrieved.
- server.js performs an asynchronous startup diagnostic fetch to the WordPress test.php URL with a 15-second abort timeout. This is external diagnostic coupling; it was not changed.
- Option History schema uses TIMESTAMPTZ for observed_at and BIGINT for OI/OI change/volume. Store has non-unique lookup/time indexes and a primary key only on id; no logical snapshot uniqueness constraint was found in the inspected schema. API history query caps limit at 1,000, so pagination remains a coverage/feature gap.

## Render and PostgreSQL read-only audit
- Service: strike-pulse-relay, free web service, Oregon.
- Live deploy: dep-dcotetvt1lnc73bej320, commit 9fe13c3c8af06ba0c4aa04f03a381f8e89f4a0e1.
- Build command: yarn install; start: node server.js; auto-deploy on main.
- PostgreSQL: strike-pulse-history, free, Singapore, PostgreSQL 18.
- Expiry: 2027-01-13T05:34:52.845602Z (2027-01-13 11:04:52 IST).
- Database size: 13 MB.
- Rows: 28,602; distinct symbols: 39; null observed_at: 0; duplicate logical groups on (symbol, expiry, option_type, strike, observed_at): 0.
- Oldest observed_at: 2026-12-14T06:13:13.264Z.
- Latest observed_at: 2026-12-24T04:05:42.454Z.
- Render application logs queried 2026-12-29 00:00–03:35 UTC; no logs returned. This does not prove an outage or successful availability.
- All SQL was read-only. No production writes, exports, migrations, secrets or environment variables changed.

## CI results
- PR #73 run 52440692189: success.
- PR #74 run 52440417549: success.
- PR #78 run 52440564748: success.
- PR #79 run 52440790501: success after fixing two test-harness failures from the preceding run 52440605954.
- PR #80 focused run 52440845129: success after correcting the test's module-loading approach.
- PR #80 existing Option History Syntax Checks run 52440737488: success.
- No browser/DOM integration or live-source tests were run.

## Safety and release decision
- Main branch unchanged by this audit.
- Render deployment unchanged.
- Production PostgreSQL queried read-only.
- No secrets or environment variables changed.
- No merge or deployment performed.
- Rollback was not tested.
- All five PRs remain draft. Main branch is not considered clean because the confirmed defects remain unmerged.

## Coverage gaps / next actions
1. Obtain a fresh recursive Git tree and retrieve all current source blobs; the available connector lacks a tree-read action in this run.
2. Run full JS syntax checks, YAML validation, PHP lint, CSS parsing and browser/DOM integration tests.
3. Resolve PR #73/#74/#78/#79/#80 review and base-branch freshness before any merge.
4. Perform full dependency audit with a committed lockfile and reconcile npm/yarn install parity.
5. Add logical snapshot uniqueness/idempotency and cursor pagination only after dedicated design/tests.
6. Preserve PostgreSQL history before the verified 2027-01-13 expiry; no export was performed.


## Additional open PR status checked in this run
- PR #72 (root Market Intelligence IIFE nullable score/gauge): latest focused run #7 passed; draft/unmerged. Its regression includes whitespace-only values.
- PR #59 (Option History exact-value, crossed-spread and 15:45 session): latest recorded repository syntax/Option History workflow run #71 failed. The PR's documented npm audit reports 9 production-tree findings (3 high, 6 moderate); the dependency gate remains blocking. No dependency update was forced.
- PR #66 (MCX option discovery/live-chain relay): focused Option History PR run #19 passed, but it changes 18 files on a separate feature base and remains draft/unmerged. It is not production-enabled by this audit.
- PR #71 (MCX session/holiday calendar): regression run #6 passed, but GitHub reports mergeable=false and the PR remains draft/unmerged on its feature base.

## Fresh public dependency and platform references
- Snyk's current smartapi-javascript package page reports no direct vulnerability for version 1.0.27, but flags inactive maintenance and does not establish the full transitive tree: https://security.snyk.io/package/npm/smartapi-javascript
- GitHub's Actions security guidance recommends least-privilege GITHUB_TOKEN permissions and avoiding privileged execution of untrusted PR code: https://docs.github.com/en/actions/reference/security/secure-use
- Render's current Free-plan documentation confirms 15-minute idle spin-down for free web services, 30-day Free Postgres expiry, 1 GB cap and no backups: https://render.com/docs/free


## Collector runtime evidence — 2026-12-28 market session
A second read-only Render log query materially clarified the stale database:
- The current deployment logged `[OPTION HISTORY V2] rotating NSE collector enabled` at 2026-12-28 03:28:58Z and again at 03:29:25Z.
- The FYERS NSE_FO catalogue refreshed to 224 symbols (219 equity-option underlyings + 5 indices) at 03:30:07Z.
- No `snapshot saved` collector log was returned for the rest of the queried 2026-12-28 03:30–10:30Z window.
- No request-type logs were returned for that window; the general app log stream stopped at 03:44:18Z in the retrieved page.
- The database still has no observations later than 2026-12-24 04:05:42Z.

This is consistent with the Free web service idling before the 09:15 IST market open: Render documents spin-down after 15 minutes without inbound traffic. The collector runs as an in-process timer inside the web service, not as a durable background worker. The retrieved evidence does not prove an NSE/Yahoo source outage; it points to an operational scheduling/hosting limitation. No production code, service settings or database were changed. A periodic inbound ping could consume nearly the workspace's 750 free instance-hours/month (about 720 hours for a continuously awake 30-day service), so it is not silently enabled.


## Branch freshness / merge-base review
GitHub commit comparison against current main (9fe13c3c8af06ba0c4aa04f03a381f8e89f4a0e1) shows PR branches #72, #73, #74, #78 and #79 are each 2 commits behind main (their merge base is 9ed59016cef241d97d083d254bd571f8673432d5). Their focused CI used GitHub-generated PR merge commits, but branches still require reconciliation before merge. PR #80 is based on current main and compares ahead 9 / behind 0. PR #59 is based on older commit 8680cec; PRs #66 and #71 target separate feature-line bases. None of these branches was merged or deployed.
