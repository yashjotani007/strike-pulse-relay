# Trading Intelligence combined OI integrity audit — 2026-12-25

## Confirmed UI defect

The active Trading Intelligence page (public/trading-intelligence-page.js, renderOptions) computed combined open interest as:

    (num(callOI) || 0) + (num(putOI) || 0)

When either side was missing, the UI silently treated that side as zero and ranked the strike using an incomplete total. It also plotted those incomplete totals as if they were complete OI observations. This is an application-level display/calculation defect; no upstream source delay is required to explain it.

## Minimal correction

- Combined OI is numeric only when both CE and PE OI are present and numeric.
- Missing either side leaves combined OI unavailable (null).
- Incomplete combined values sort after complete totals.
- The OI distribution bars include only complete combined values; if none are complete, the UI explicitly says the distribution is unavailable.
- Genuine zero values remain valid and are not converted to missing.

No backend values, API field names, units, option-chain layout, CSS, theme, SENSEX override, or source figures were changed.

## Regression test

The Node test extracts and executes the actual null-safe numeric parser and combined-OI helper from the page source. It covers complete CE/PE values, missing CE, missing PE, empty input, and genuine zero. A read-only GitHub Actions workflow runs Node syntax validation and this test. No production endpoint or database is called.

## Repository and production context

- Main commit audited: 9ed59016cef241d97d083d254bd571f8673432d5.
- Current production relay remains deployed from main; no deployment was requested or performed.
- Read-only PostgreSQL audit: 28,602 rows, 39 symbols, zero duplicate logical snapshot identities; latest observation 2026-12-24T04:05:42.454Z.
- 25 December 2026 is an official NSE F&O holiday (NSE/FAOP/71777); no same-day market snapshot is expected.
- Existing PR #53 addresses backend NSE OI aggregates; this PR addresses the separate Trading Intelligence frontend ranking and chart calculation.
- PR #59 separately addresses fractional quantity truncation, crossed-spread handling, the derivatives session close and the holiday guard. Its latest CI is still running; dependency security audit findings remain unresolved.

## Scope and safety

Only public/trading-intelligence-page.js changes at runtime. Audit test, report and read-only workflow are stored under .strike-pulse-audit/. No production data, secrets, environment variables, Render configuration, or unrelated pages were modified. The PR remains draft until CI and broader security/integration checks are complete.
