# Home option-chain whitespace OI regression — 2026-12-29

## Finding
Review of PR #74 identified an uncovered input edge case in `deriveHomeSummary()`: its numeric validity predicate rejected null, undefined and exactly-empty strings, but accepted whitespace-only strings. JavaScript converts whitespace-only strings to zero, so blank CE/PE OI, PCR or Max Pain fields could still be treated as genuine numeric zero.

## Minimal correction
- Change only the local `valid()` predicate in `strike-pulse.js` to reject values whose string representation trims to empty.
- Preserve explicit numeric zero and all finite numeric inputs.
- No formulas, API field names, units, rendering design, CSS, theme, unrelated pages or SENSEX override changed.

## Regression coverage
- Whitespace-only aggregate callOI/putOI/PCR/Max Pain.
- Whitespace-only row OI preventing derived totals and Max Pain.
- Explicit zero OI remains valid.
- Existing missing-value, complete-row and API-authoritative aggregate tests remain.

## Safety
No production data, secrets, environment variables, merge or deployment changed. CI must pass before this PR is considered ready.
