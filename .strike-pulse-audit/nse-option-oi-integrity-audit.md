# NSE option OI integrity audit — 2026-12-20

## Snapshot
- Repository: yashjotani007/strike-pulse-relay
- Base main commit: 23bafb2e87a0faad41c7caea27fa9590412417e1
- Runtime integration: server-original.js

## Confirmed defect
The NSE loadChain path used (row.ce.oi || 0) and (row.pe.oi || 0) for CE/PE totals, and did the same for OI-change totals. It passed normalized rows into a Max Pain routine that also substitutes missing OI with zero. Null/missing source fields could therefore become fabricated aggregate values and derived PCR/Max Pain.

This is application behavior, not an NSE/Yahoo delay. The source rows themselves are not modified.

## Isolated correction
A helper under .strike-pulse-audit/ now computes:
- CE and PE totals only when every returned row on that side has a finite, non-negative OI.
- CE and PE OI-change totals only when every returned row on that side has a finite OI-change value (negative changes remain valid).
- PCR only when both OI totals exist and CE OI is positive.
- Max Pain only when every all-strike row has finite positive strike and complete CE/PE OI.

The existing NSE response shape and meaning are preserved; unavailable aggregate fields are null. The selected-row scope of CE/PE totals is unchanged, and Max Pain still uses the full normalized strike set. The separate SENSEX override and BSE SENSEX route are not modified by this PR.

## Tests
Node.js v22.16.0:
- 6 focused tests passed, 0 failed.
- Covered complete OI/OI-change, missing CE OI, missing PE OI, missing OI-change, explicit zero, and incomplete/empty Max Pain rows.
- Runtime server-original.js syntax parse via V8 Function constructor: passed.
- Helper and test files passed node --check.
- Exact fetched helper/test Git blob hashes matched local test copies.

## Coverage limits
This is a focused NSE OI regression fix, not a complete integration test of the full relay. Production NSE payloads, Render health, DB health, and live UI rendering were not exercised. The full repository audit remains in progress.

## Safety
No market figures were changed, estimated or substituted. No production database, secret, environment variable, CSS, theme, page, option-chain design or SENSEX override was modified. No deployment was triggered.
