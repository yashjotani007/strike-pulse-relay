# OI Analysis null-integrity audit — 2026-12-25

## Confirmed defect

The active OI Analysis page (public/oi-analysis.js) parsed values with Number(String(value ?? '').replace(/,/g, '')). For null or empty values, this becomes Number('') and returns zero. The same parser is used for CE/PE OI, OI change, premium, strike, spot, PCR and Max Pain. Missing values could therefore appear as zero, and missing strike rows could be retained as strike 0.

The local aggregate fallback also used (value || 0), summing incomplete CE/PE values as if missing values were zero. When the API aggregate was unavailable, the UI could display a partial total and derive PCR/positioning from it.

## Minimal correction

- The numeric parser returns null for null, undefined, empty and whitespace-only values; numeric zero remains zero.
- Local CE/PE OI and OI-change totals are computed only when every row in that side has a numeric value; otherwise the aggregate remains null.
- PCR is derived only when both totals are present and call OI is positive.
- Missing PCR leaves score/strength unavailable rather than substituting a neutral 50.
- Flow classification requires complete OI-change and price-change observations.
- OI walls ignore rows with missing OI.
- Missing shift-side inputs remain unavailable.

No backend data, API names, units, option-chain design, CSS, theme or SENSEX override changes.

## Regression coverage

The test executes the actual parser and complete-only aggregation helper extracted from the page source. It verifies null/undefined/empty/whitespace, numeric strings with commas, invalid strings, genuine zero, complete sums and incomplete sums. A read-only GitHub Actions workflow runs page syntax validation and the Node tests.

## Scope and safety

Runtime change is limited to public/oi-analysis.js. Test, report and workflow are under .strike-pulse-audit/. No production data, secrets, environment variables, Render settings or deployment changes were made. PR remains draft pending CI and browser integration review.
