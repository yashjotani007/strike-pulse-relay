# Market Intelligence unavailable-value integrity audit — 2026-12-27

## Baseline
- Main commit: 9ed59016cef241d97d083d254bd571f8673432d5
- Branch: audit/market-intelligence-unavailable-values-2026-12-27
- Runtime integration: root strike-pulse.js, final Market Intelligence IIFE only.

## Confirmed application defect
The Market Intelligence loader's local numeric parser used Number(value), so null, undefined and empty string became numeric zero. Its score helper then substituted 50 for a missing regime score, and its VIX gauge substituted 30 for a missing VIX price. The page consequently displayed a neutral score/gauge despite missing source fields. This is an application-level null-handling defect, not an upstream delay.

## Minimal correction
- Treat null, undefined and empty-string numeric inputs as unavailable in this IIFE.
- Return null from score/gauge when their source input is unavailable.
- Render the score as an em dash and final score as "Unavailable".
- Hide score/VIX indicator fills when unavailable.
- Preserve genuine numeric zero and all existing formulas for valid inputs.
- No other IIFE, page, CSS, theme, option-chain design, SENSEX override, API, database, secrets or environment variables changed.

## Regression coverage
The focused Node test extracts the actual N, score and gauge functions from strike-pulse.js and checks:
- null/undefined/empty input remains null;
- genuine numeric zero remains zero;
- valid score/gauge boundary calculations remain unchanged;
- missing score is rendered as unavailable and indicators are hidden.

GitHub Actions runs Node syntax and the focused test on Node 20.

## Limitations
This is a focused source regression, not a full browser DOM/render test or live API integration test. No local repository checkout or local Node test execution was available in this automation run. The workflow must pass before merge. Full repository audit coverage is separately reported; only retrieved files were content-inspected.

## Safety
No production data, market figures, ownership/deal figures, secrets, environment variables, Render settings or deployments were changed. PR is draft and unmerged.
