# Market Intelligence summary fallback follow-up — 2026-12-29

## Confirmed residual defect in PR #79
The first Market Intelligence IIFE's main regime card was changed to show unavailable when the score is absent, but its separate summary panel function `updateSummary()` still substituted score 50 and retained a MIXED label when `regime.score` was missing. This would leave one part of the same page showing a fabricated neutral score despite the main card being unavailable.

## Minimal correction
- Keep the final summary score null when the source regime score is null/blank.
- Render the summary as `Unavailable` and the bias label as `UNAVAILABLE`.
- Preserve the existing score formula and label for valid numeric scores.
- Move the regression test into `.strike-pulse-audit/tests/` to comply with the repository audit-artifact layout.

## Validation
The dedicated workflow checks syntax and runs the focused test file. CI must pass after this follow-up commit. Browser DOM integration remains outstanding.

## Safety
Only `public/market-intelligence-page.js` is changed at runtime. No formulas for valid values, API fields, units, CSS, theme, other pages, SENSEX override, production data, secrets, environment variables, merge or deployment are changed.
