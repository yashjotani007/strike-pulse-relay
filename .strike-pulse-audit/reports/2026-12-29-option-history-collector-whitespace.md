# Option History collector whitespace numeric integrity — 2026-12-29

## Confirmed application defect
The active NSE Option History collector's local `n(value)` parser rejected null, undefined and exactly-empty strings but passed whitespace-only strings to `Number(value)`. JavaScript converts whitespace-only strings to zero. Consequently blank source OI, OI change, volume, IV, bid/ask, LTP or spot values could be persisted as genuine numeric zero in PostgreSQL.

This is an application mapping defect. It is not an upstream NSE delay or a source field being inferred.

## Minimal correction
- Reject values whose string representation trims to empty.
- Preserve numeric zero, string zero, finite decimals and the existing mapping.
- No SQL schema, source selection, formulas, retention behavior, cadence, API field names, units, CSS, theme or SENSEX override changed.

## Regression coverage
Exercise the exported `makeSnapshotRows()` using fixture chains:
- whitespace-only and missing numeric fields remain null;
- valid premium values remain unchanged;
- explicit numeric zero remains zero;
- spot zero remains zero.

CI runs Node 20 syntax validation and the focused Node test. No production collector execution is part of this workflow.

## Safety
No production database writes, secrets, environment variables, merge or deployment changed. The collector's existing enablement and scheduling behavior remain unchanged.
