# Option History source-value integrity audit — 2026-12-24

## Confirmed defects

Production corroboration: Render application logs from 2026-12-23 repeatedly reported `NIFTY: invalid input syntax for type bigint: "628.2307692307693"` at 05:50:27Z, 05:56:06Z, 06:01:25Z, 06:07:32Z, 06:13:33Z and 06:19:13Z. The per-symbol transaction failed for NIFTY while BANKNIFTY, FINNIFTY, MIDCPNIFTY and NIFTYNXT50 snapshots were saved. This explains why NIFTY's latest stored observation is 2026-12-22 while the other four have 2026-12-23 records. It is an application/database type-contract failure triggered by a fractional source field, not an NSE availability delay. The PR preserves that quantity as NULL under the existing BIGINT schema so the remaining valid fields can still be stored without inventing an integer.

3. The collector's `marketIsOpen()` stopped at 15:30 IST (`minutes < 930`) although NSE's derivatives session normally runs to 15:45 IST for stock derivatives and for index derivatives except expiring index derivatives on expiry days. This dropped the final 15 minutes of eligible stock-option collection. The collector is now scheduled through 15:44:59 IST; at 15:45 it stops. Expiring index contracts that stop at 15:30 may return unavailable during the remaining interval, which remains a source/contract response rather than a fabricated snapshot.

1. `option-history-v2/relay/option-history-v2-store.js` used `Math.trunc` before inserting OI, OI change and volume into PostgreSQL BIGINT columns. Fractional source values were silently changed (for example, 628.23 became 628). The existing store test explicitly asserted this truncation.
2. `option-history-v2/relay/option-history-v2-collector.js` used `Math.max(0, ask - bid)`. A crossed quote (ask below bid) was silently converted into a zero spread instead of remaining unavailable.

These are application-level transformations, not exchange delays. The corrected behavior preserves integer quantities and stores non-integral quantities as NULL because the current schema uses BIGINT; it preserves a crossed quote's bid/ask but marks its derived spread NULL. No market source fields are rewritten.

## Minimal fix

- BIGINT-bound quantities: non-finite, missing and fractional values map to NULL; finite safe integers are preserved exactly; unsafe integer values still fail validation.
- Derived spread: calculated only when both bid and ask exist and ask is greater than or equal to bid. A genuine equal quote remains spread 0; a crossed quote becomes NULL.
- No schema, API field, unit, timestamp, UI, option-chain route, SENSEX override, CSS, theme, database record, secret or environment variable changes.

## Validation

The branch updates the existing collector/store regression tests and adds a focused Node test under `.strike-pulse-audit/tests/`. Tests use a fake PostgreSQL adapter and synthetic quote fixtures; they do not connect to production.

Required commands:
- `node --check option-history-v2/relay/option-history-v2-collector.js`
- `node --check option-history-v2/relay/option-history-v2-store.js`
- `node --check option-history-v2/relay/option-history-v2-collector.test.js`
- `node --check option-history-v2/relay/option-history-v2-store.test.js`
- `node --test .strike-pulse-audit/tests/source-value-integrity.test.js`
- Existing collector/store tests via the repository's Option History workflow.

## Dependency security finding

A CI `npm audit --omit=dev --audit-level=high` run found 9 vulnerabilities in the installed production dependency tree: 3 high and 6 moderate. The high findings include transitive Axios and serialize-javascript advisories; npm reports no available fix for the affected dependency ranges. The chain includes the direct `smartapi-javascript` package, which pulls vulnerable Axios/Mocha/NYC/public-ip dependencies. Moderate findings include `got` via `public-ip` and old `uuid` via NYC. No dependency was upgraded or replaced because that could alter the relay/WebSocket integration; dependency remediation requires a separately tested replacement or compatible upstream release. The audit step is intentionally last so regression tests still execute even though the security job remains failed.

## Production evidence and limitations

On 2026-12-24 the Render deployment of main commit `8680cec7d9781c410f07c34a4708811827ead714` became live. Startup logs showed the FYERS NSE_FO master loaded 219 equity option underlyings plus five index symbols (224 total). The collector is market-hours-only; the deploy completed before the NSE session, so no same-day equity snapshot is expected yet.

Read-only PostgreSQL audit at 2026-12-24 08:17 IST found 24,456 rows across the five existing index symbols, zero non-index rows, zero null OI and zero null premium. Per-symbol latest observations were NIFTY `2026-12-22T04:00:16.329Z`, BANKNIFTY `2026-12-23T06:19:31.577Z`, FINNIFTY `2026-12-23T06:20:55.579Z`, MIDCPNIFTY `2026-12-23T06:16:34.834Z`, and NIFTYNXT50 `2026-12-23T06:18:32.585Z`. The 24 December deployment was before the 09:15 IST market session; no same-day stock rows are expected before collection starts. Production writes were not tested in this audit.

Render logs show the new deployment started successfully, the collector was enabled, retention cleanup remained disabled, and the 224-symbol universe refreshed. Memory metrics after deploy remained below the prior 512 MiB limit (latest sampled point approximately 273 MB). This is short-window evidence only; no rollback was exercised.

## Scope

Runtime changes are limited to the Option History collector and PostgreSQL adapter. Existing test expectations are updated only where they encoded the defective truncation behavior. Audit evidence and a focused regression test are in this folder.

## Full repository inventory and verification scope — 2026-12-24

- Fresh recursive main tree: 108 entries, 89 blobs, not truncated; root commit `8680cec7d9781c410f07c34a4708811827ead714`.
- All 89 main-branch blob contents were retrieved in this run. Extension inventory: 71 JavaScript, 7 YAML workflow files, 6 CSS, 1 PHP, 1 JSON and 3 Markdown files.
- Main still has no `.strike-pulse-audit/` directory and no package lockfile (package-lock.json, yarn.lock or pnpm-lock.yaml). This PR introduces the dedicated audit folder; it is not yet present on main.
- GitHub Actions full tracked-JavaScript syntax step passed for the repository snapshot on PR run #51495385177. The same run's dependency audit failed and skipped the regression suite; a later run is ordered to execute tests before the audit gate.
- PHP lint, YAML schema validation, CSS parsing, full cross-file API/frontend contract verification and all rendering/error-state paths remain unverified. The full 89-file fetch is not a claim that every line has completed semantic review.
- Dependency installation has no committed lockfile, so CI's npm resolution and Render's Yarn resolution are not guaranteed reproducible. The audit found 9 vulnerabilities (3 high, 6 moderate) in the installed production dependency tree. No dependency changes were made.
- Render Free PostgreSQL retention cleanup remains disabled; the database expires 2027-01-13. No export or migration was performed.


## Follow-up audit — 2026-12-25

### Additional confirmed collector defect: no exchange-holiday guard

The main-branch collector's session predicate checked only weekday and clock time. It therefore considered Friday 2026-12-25 a valid NSE F&O collection day at 09:15 IST, despite the official NSE F&O holiday circular listing Christmas as a full-day holiday. If an upstream endpoint returned cached/stale option-chain rows with a successful payload, the collector could persist them with the current collection timestamp. No stale holiday snapshot was observed in the production database during this audit; this is a proven session-calendar defect and a conditional stale-write risk, not a claim that NSE actually served stale data.

The correction uses the published NSE F&O holiday dates for 2026 and 2027, in addition to the existing Asia/Kolkata weekday/time check. The 2027 Diwali/Muhurat date is excluded from the normal session because its special-session hours are separately notified; the normal 09:15–15:45 collector must not run on that date. The calendar must be updated when NSE publishes subsequent F&O holiday circulars.

Sources:
- NSE F&O Circular NSE/FAOP/71777 dated 12-Dec-2025 (2026 holidays): https://nsearchives.nseindia.in/content/circulars/FAOP71777.pdf
- NSE F&O Circular NSE/FAOP/78112 dated 22-Dec-2026 (2027 holidays): https://nsearchives.nseindia.in/content/circulars/FAOP78112.pdf
- NSE derivatives session timings: https://www.nseindia.in/resources/exchange-communication-holidays

### Regression test correction

The earlier session test used 03:14Z/03:15Z for 09:14/09:15 IST, which is incorrect by 30 minutes. Correct UTC fixtures are 03:44Z/03:45Z. The corrected tests now cover 09:15 opening, 15:45 closing, weekends, 2026 Christmas, and representative 2027 F&O holidays.

### Current production observation

Read-only Render PostgreSQL query at 2026-12-25 08:05 IST found 28,602 rows across 39 symbols, zero duplicate logical identities, and latest stored observation 2026-12-24T04:05:42.454Z. This is consistent with the 25-Dec NSE/BSE/MCX Christmas closure; it is not evidence of an upstream outage. The production relay remains deployed at main commit 9ed59016cef241d97d083d254bd571f8673432d5. No production writes or deployment were performed.

### Current verification limits

- PR #59's source-value and crossed-quote tests passed in the 24-Dec CI run.
- Its session-hours test initially failed because the test fixture's UTC conversion was wrong. PR #62 corrected the fixture; its regression step passed, while the production dependency audit remained failed.
- This follow-up applies the corrected UTC fixture and holiday regression to PR #59's branch. CI must run again before considering the PR.
- The 9 production dependency audit findings (3 high, 6 moderate) remain unresolved. No dependency was upgraded.
- Main still lacks the audit folder until the PR is merged.
- The full semantic review of every repository file, PHP lint, YAML schema validation, CSS parsing, browser rendering and rollback drill remain incomplete.
