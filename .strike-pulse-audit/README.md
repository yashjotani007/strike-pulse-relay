# Strike Pulse audit artifacts

This folder contains focused regression helpers and evidence for the BSE SENSEX option-chain data-integrity audit. Runtime code changes are limited to the existing BSE SENSEX response path in `server-original.js`.

Run the isolated tests with:

```sh
node --test .strike-pulse-audit/sensex-bse-route-oi-integrity.test.js
```

The tests use synthetic fixtures only; they do not access exchange services or production databases.
