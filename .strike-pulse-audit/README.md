# Strike Pulse audit artifacts

Each audit run stores focused reports, helper scripts, regression tests and evidence here. Runtime source remains at its existing integration points; this folder is not a replacement for module-local test suites.

Latest report: [2026-12-24 Option History source-value integrity](2026-12-24-option-history-source-value-integrity.md)

Run the focused synthetic regression:

```sh
node --test .strike-pulse-audit/tests/source-value-integrity.test.js
```

The tests use synthetic fixtures and a mocked PostgreSQL adapter; they never write to production.
