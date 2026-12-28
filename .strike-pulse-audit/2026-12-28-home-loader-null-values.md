# Home loader nullable-value integrity — 2026-12-28

## Confirmed main-branch defects
The root loader's shared `num(v,d)` used `Number(v)`, so null/undefined/empty/whitespace values rendered as zero. This affects home and expanded option-chain cells, spot/ATM/OI summaries, and market-card prices. The card percentage renderer separately used `Number(x.change)`, causing a missing change to display as 0.00% and receive neutral styling. The Trade Setup parser similarly converted null/blank inputs to zero. Strike-window selectors used `Number(null)` and could treat a missing strike/ATM as strike zero.

## Minimal correction
- Add a nullable numeric parser and use it for the root loader's formatter, card percentage and strike-window selection.
- Preserve genuine numeric zero and valid numeric formatting.
- Keep missing values rendered as an em dash and do not assign a neutral change class when the source is unavailable.
- Make the Trade Setup parser reject null/blank values before conversion.
- No formulas, source fields, units, CSS, theme or SENSEX override changed.

## Tests
Focused tests exercise actual helper functions extracted from the runtime source and assert that missing values remain unavailable while zero is preserved. Static assertions cover strike filtering and market-card classification. Dedicated workflow runs syntax and regression tests.

## Safety
No production data, secrets, environment variables, merge or deployment changed. This branch is based on current main and remains draft pending CI/browser review.
