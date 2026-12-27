# NSE delivery CSV nullable-value integrity — 2026-12-27

## Confirmed defect
In `market-intelligence-api.js`, the NSE security-deliverable CSV parser converted blank numeric cells with `Number(String(value).replace(/,/g,''))`. JavaScript converts an empty string to numeric zero. The parser then accepted those rows because zero is finite. Missing delivery quantity or delivery percentage could therefore be ranked and returned as a genuine zero.

This is an application parser defect, not an NSE feed delay.

## Minimal correction
- Add a local nullable CSV numeric parser.
- Treat null, undefined, empty and whitespace-only fields as unavailable.
- Preserve explicit numeric zero and valid comma-separated/decimal values.
- Exclude rows with unavailable delivery quantity or delivery percentage from the ranked delivery dataset.
- Preserve API field names, units, report dates, thresholds and existing source selection.
- Leave traded quantity unavailable if blank; it cannot pass the existing minimum-traded-quantity qualification.

## Regression tests
The focused test extracts the actual helper from `market-intelligence-api.js` and covers absent/blank fields, whitespace, genuine zero, comma-formatted values, percentages and invalid placeholders.
A dedicated read-only workflow runs `node --check market-intelligence-api.js` and the Node test.

## Scope and safety
Only `market-intelligence-api.js` changes at runtime. Tests, workflow and this report are audit-only additions. No market figures are synthesized; blank fields remain null. No CSS, theme, other page, SENSEX override, database, secrets, environment variables, merge or deployment changed.
