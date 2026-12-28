# Market Intelligence page nullable metrics — 2026-12-28

## Confirmed active-page defects
`server.js` loads `market-intelligence-page-route.js`, which serves `public/market-intelligence-page.js` at `/market-intelligence-page.js`; `market-intelligence-loader-route.js` loads that page script. The first IIFE's numeric parser used `Number(v)` without rejecting null/blank inputs. Missing regime score therefore became zero before the formula, and its fallback explicitly substituted a neutral score of 50. The second Trading Intelligence IIFE also converted null/empty/whitespace numeric inputs to zero, affecting FII/DII values and large-deal quantities/prices.

## Minimal correction
- Reject null, undefined and trimmed-empty values in both page-local numeric parsers.
- Keep a missing regime score unavailable instead of substituting 50; hide its meter and display an em dash / Unavailable label.
- Preserve the existing score formula and valid numeric zero behavior.
- No API fields, units, source data, CSS, theme, other pages or SENSEX override changed.

## Regression tests
Execute the actual parsers and regime renderer extracted from the runtime file. Cover null, undefined, empty, whitespace, tab, newline, genuine zero, score bounds and missing-score rendering. CI runs syntax and focused tests.

## Safety
No production data, secrets, environment variables, merge or deployment changed. Draft PR pending CI and browser integration review.
