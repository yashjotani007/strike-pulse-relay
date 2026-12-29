# Home option-chain missing-OI integrity audit — 2026-12-28

## Confirmed main-branch defect
At main commit 9ed59016cef241d97d083d254bd571f8673432d5, `strike-pulse.js` derives home option-chain aggregates with `Number(p.callOI)`, `Number(p.putOI)`, and per-row `Number(value) || 0`. JavaScript converts null and empty strings to zero. When API aggregates are absent or incomplete, missing CE/PE OI is therefore counted as a genuine zero in aggregate OI and derived Max Pain. PCR can then be derived from incomplete totals.

This is a proven application defect; it is not an upstream NSE delay or a missing source field being repaired.

## Minimal correction
Reapply the previously reviewed one-function correction from stale PR #48 onto the current main source:
- preserve valid API-provided aggregate values;
- derive a missing aggregate only when all required row values are present;
- preserve null/undefined/empty OI as unavailable;
- derive PCR only from complete aggregate values with positive call OI;
- derive Max Pain only from complete strike/CE-OI/PE-OI rows;
- preserve genuine numeric zero and existing formulas.

Only `strike-pulse.js` is changed at runtime. No CSS, theme, option-chain design, other page, or separate SENSEX override is changed.

## Regression coverage
The focused Node test covers missing OI, complete rows and exact Max Pain, API aggregate preservation, and partial API aggregate derivation. A dedicated read-only workflow runs `node --check strike-pulse.js` and `node --test .strike-pulse-audit/tests/option-oi-missing-values.test.js`.

## Branch hygiene
Older PR #48 contains the same fix but its branch is 10 commits ahead and 10 behind current main and has no recorded PR workflow runs. This fresh branch starts at current main to avoid merging a divergent historical branch. PR #48 is left open pending this branch's CI result; no existing PR is closed automatically.

## Safety
No production data, secrets, environment variables, database schema, merge, or deployment is changed.
