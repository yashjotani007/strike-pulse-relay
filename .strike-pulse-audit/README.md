# Strike Pulse audit artifacts

This directory stores repository audit reports, isolated regression tests and test evidence. It is not part of the user-facing UI.

## 2026-12-20 — universal asset catalogue normalization

- Runtime file: `option-history-v2/relay/universal-asset-catalog.js`
- Regression test: `universal-asset-catalog.test.js`
- Report: `2026-12-20-universal-asset-catalog-audit.md`
- Evidence: `universal-asset-catalog-test-results.txt`

Run the focused regression test with Node.js 18 or newer:

```sh
node --test .strike-pulse-audit/universal-asset-catalog.test.js
```

This focused test is not a substitute for the full repository integration and deployment audit.
