# Option-chain VWAP null-integrity audit — 2026-12-25

## Confirmed defect

The selected option-chain VWAP addon in vwap.js converted LTP with Number(value). When an LTP field was null, JavaScript produced numeric zero. If the same contract had positive volume, the calculation included that zero-price observation in the weighted average and contract count. This silently changed a missing market field into a zero-price input.

## Minimal correction

- Null and empty LTP values are excluded from the weighted calculation.
- Null and empty volume values are excluded.
- Valid numeric values, including a genuine numeric zero, remain unchanged.
- Existing formula, contract selection, display, API, CSS, option-chain design and all other pages remain unchanged.

The calculation is an addon-derived volume-weighted average across the option-chain CE/PE rows; it is not an exchange-published underlying VWAP. This PR does not change that existing meaning or relabel the component.

## Regression tests

The Node test executes the actual calc() function extracted from vwap.js. It verifies that a missing LTP is excluded, empty LTP/missing volume are excluded, and a genuine numeric zero remains numeric. A read-only GitHub Actions workflow runs syntax validation and the test. No market API or production database is called.

## Scope and safety

Runtime change is limited to vwap.js. Test, report and workflow are under .strike-pulse-audit/. No production data, secrets, environment variables, Render settings or deployment changes were made. PR remains draft pending CI and visual/browser integration review.
