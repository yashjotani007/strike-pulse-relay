# Strike Pulse audit artifacts

Focused tests and reports for repository integrity fixes. Run the welcome workflow safety test with:

```sh
node --test .strike-pulse-audit/tests/welcome-workflow-tail-preservation.test.js
```

The test uses repository source fixtures only and does not access production services or data.
