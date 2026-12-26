# MCX collector session audit — 2026-12-26

## Repository baseline
- Main: `9ed59016cef241d97d083d254bd571f8673432d5`
- MCX feature base: `23f7d2cab116613edbe0cf1fd4cdc6023355a440`
- PR: #71, branch `fix/mcx-session-calendar-and-winter-close-2026-12-26`
- Original head: `47d7c8e5fcc6e7e81389b7936be56f5c45c2399b`
- Corrective head: `0e7d348257453fd16224c2b6db8b917f5564e6c9`

## Confirmed defect in the first PR revision
The collector's expiry validators were accidentally double-escaped:
- `/^\\\\d{4}-\\\\d{2}-\\\\d{2}$/`
- `/^\\\\d{1,2}(... )\\\\d{4}$/i`

Those patterns match a literal backslash followed by `d`, not digits. As a result, valid ISO expiry dates and request expiries were rejected. This blocked MCX snapshot mapping and expiry selection before any database save.

The first GitHub Actions run (2026-12-26, run 51885966076) proved the defect:
- Syntax check passed.
- MCX collector test suite: 10 tests, 5 passed, 5 failed.
- Failures included valid expiry mapping, expiry selection, enabled collection and stale timestamp rejection. The first error was `MCX chain expiry is invalid`.
- This is an application regex defect, not an MCX upstream outage.

## Minimal correction
Commit `0e7d348257453fd16224c2b6db8b917f5564e6c9` changes only the three expiry regexes in `option-history-v2/relay/mcx-option-history-collector.js` from double-escaped digit classes to normal JavaScript regex digit classes. No source data, units, timestamps, calculations, UI, database schema, secrets or production settings changed.

The existing MCX test suite exercises:
- Valid chain expiry mapping.
- Invalid expiry rejection.
- Nearest future OPTFUT expiry selection and request-format validation.
- Enabled collector persistence path.
- Stale/missing source timestamp rejection.
- Disabled-by-default and no-write guards.
- Session and holiday boundaries.

## Corrective CI
After the correction, GitHub Actions run 51888491205 reported:
- npm install with lifecycle scripts disabled: passed.
- `node --check option-history-v2/relay/mcx-option-history-collector.js`: passed.
- `node --test option-history-v2/relay/mcx-option-history-collector.test.js`: passed.
- Run 51888491205 completed successfully. GitHub reported the full job conclusion as success, including install, syntax, all 10 MCX tests and cleanup. The corrected commit is `0e7d348257453fd16224c2b6db8b917f5564e6c9`.

## Exchange evidence
MCX official Market Operations FAQ states:
- Internationally referenceable non-agri commodities: 09:00 open, 23:30 after US spring DST, 23:55 after US fall DST.
- Other commodity categories have earlier closes; this collector's ten-symbol OPTFUT universe must therefore remain limited to the eligible internationally referenceable non-agri category or use per-contract session metadata before assuming a 23:55 close.
Official source: https://www.mcxindia.com/faq/market-operations

MCX official 2026 holiday page lists full and partial session holidays:
https://www.mcxindia.com/market-operations/trading-surveillance/trading-holidays

MCX circular listing records circular 719, Trading Holidays for Calendar Year 2027, dated 22-Dec-2026:
https://www.mcxindia.com/circulars/all-circulars

## Remaining review limitation
The proposed session function applies one common session window to all ten catalogued OPTFUT symbols. MCX's official FAQ differentiates internationally referenceable non-agri, internationally referenceable agri and other agri commodities. Before enabling this collector, verify each catalogued contract's category/session eligibility. Do not apply the 23:55 close universally without that mapping.

## Safety
- PR #71 remains draft and targets `feature/mcx-option-chain-relay`, not main.
- MCX history collector remains disabled by default.
- No Render deploy, production DB write, secret/environment update, merge or production-data change was performed.
- No SENSEX override, NSE/BSE collector, CSS, theme or option-chain UI was changed.
