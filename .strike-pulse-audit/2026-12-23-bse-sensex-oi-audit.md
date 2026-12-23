# BSE SENSEX direct option-chain OI integrity — 2026-12-23

## Finding

The direct `/api/sensex-option-chain` route in `server-original.js` summed `(oi || 0)` for both CE and PE and calculated PCR/Max Pain from those totals. If the BSE source omitted OI on one or more strikes, the route could publish an incomplete aggregate as a numeric total and could calculate PCR/Max Pain from incomplete inputs.

This route is distinct from the `/api/option-chain?symbol=SENSEX` interception in `sensex-override.js`; fixing that interception alone does not correct this direct BSE route.

## Narrow correction

The direct route now delegates OI totals, PCR and Max Pain to the existing null-preserving audit helper. A side total is available only when every returned strike has a finite non-negative OI for that side. PCR requires both complete sides and a positive call total. Max Pain requires complete CE/PE OI and valid strikes.

## Validation

Five Node test cases are included: complete OI, missing CE OI, missing PE OI, explicit zero, and route integration source assertion. Tests are synthetic and do not access production data. CI execution is pending.

## Scope

- Runtime: `server-original.js` only.
- Audit artifacts: `.strike-pulse-audit/`.
- No SENSEX override, UI, CSS, theme, other page, production database, secret or environment variable is modified.
