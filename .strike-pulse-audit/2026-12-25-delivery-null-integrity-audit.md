# NSE delivery null-integrity audit — 2026-12-25

## Confirmed defect

In market-intelligence-api.js, getDelivery() parsed CSV cells using Number(String(value).replace(/,/g, '')). JavaScript converts an empty string to numeric zero. Consequently, a blank DELIVQTY or DELIVPER cell could be represented as a genuine zero and pass the finite-number filter; if traded quantity was above the 100,000-share display threshold, the row could appear in rankings with fabricated zero delivery.

This is a deterministic application parsing defect. It does not establish that NSE's current bhavcopy contains blank values; no production source row was altered or fabricated during this audit.

## Minimal correction

- Blank, whitespace-only, dash, NA, N/A and non-numeric cells map to null.
- Commas are removed before numeric parsing.
- Genuine numeric zero and decimal values remain numeric.
- Rows enter delivery rankings only when traded quantity, deliverable quantity and delivery percentage are all present and numeric.
- Existing source, units, report date, threshold, cache duration, ordering and API field names remain unchanged.

## Regression coverage

The test extracts and executes the actual parser from market-intelligence-api.js. It covers null, undefined, blank, whitespace, dash, NA, N/A, invalid text, comma-separated quantities, decimal values and genuine zero. A read-only GitHub Actions workflow checks API syntax and runs the Node test. No network calls or production writes are performed.

## Scope and safety

Runtime change: market-intelligence-api.js only. Test, report and workflow are under .strike-pulse-audit/. No ownership, insider, bulk/block deal, market, or production delivery figures were modified. No secrets, environment variables, Render settings or database records were changed. The PR remains draft pending CI and full integration/security review.
