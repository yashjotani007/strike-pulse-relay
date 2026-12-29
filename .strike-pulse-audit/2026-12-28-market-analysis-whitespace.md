# Market Analysis whitespace numeric integrity — 2026-12-28

## Confirmed defect
The Market Analysis module is mounted by server.js via `require('./market-analysis')`, and `market-analysis/routes.js` serves `public/market-analysis.js`. Its backend `numberOrNull` and two frontend numeric parsers rejected null and exactly-empty strings but not whitespace-only strings. JavaScript `Number('   ')` is zero, so blank source fields could become numeric zero in scanners, option/stock analysis and rendered Market Analysis metrics.

## Minimal fix
Reject any value whose trimmed string is empty in the three existing parsers. Preserve explicit numeric zero and all valid numeric inputs. No formulas, API field names, units, CSS, theme, or other pages changed.

## Tests
Six focused assertions groups execute the actual shared and frontend parser functions, covering null, undefined, empty, spaces, tabs, newline, genuine zero and valid decimal numbers. CI runs syntax checks and the tests.

## Safety
No production data, secrets, environment variables, merge or deployment changed. Draft PR pending CI and page integration review.
