# Strike Pulse audit artifacts

This folder contains narrowly scoped audit helpers, regression tests and evidence.
It is not part of the user-facing UI.

## SENSEX option OI integrity

`sensex-oi-integrity.js` calculates CE/PE totals and derived PCR/Max Pain
without treating absent or non-numeric source OI as zero. A side total is
available only if every returned strike has an explicit finite, non-negative
OI value for that side. Max Pain requires both sides to be complete.

Run the focused test with:

```sh
node --test .strike-pulse-audit/sensex-oi-integrity.test.js
```

The SENSEX route integration imports this helper. It does not change the
upstream source, strike rows, UI, theme, CSS, or other market routes.
