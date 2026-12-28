# Live-price WebSocket installer audit — 2026-12-28

## Confirmed defects on main
1. The installer edits `server.js`, but current `server.js` is only the bootstrap and contains neither the SSE marker nor the insertion needle. The active Express app, `price` state and `updatePrices()` loop live in `server-original.js`; the expected insertion needle exists there. This mismatch explains why the patch cannot apply to the current runtime source.
2. The generated SSE template literals contain double-escaped newline sequences inside a Python raw string. The resulting JavaScript writes literal backslash-n text instead of the required SSE line delimiters, so EventSource frames are malformed.
3. The workflow runs automatically on every push to main and has `contents: write`; a successful run commits runtime changes back to main, which is connected to automatic Render deployment. This can cause an unapproved production change. The corrected workflow is manual-dispatch only.

## Minimal correction
- Target `server-original.js`, where the active app and exact insertion point exist.
- Use single JavaScript newline escapes in generated SSE frames.
- Require explicit manual workflow dispatch rather than automatically patching/deploying on every main push.
- Preserve the existing marker idempotency check and fail-closed insertion-point validation.

## Validation
A focused static Node test checks the target source, exact insertion needle, manual-only trigger and SSE framing. It does not connect to Angel One or test live WebSocket credentials/data. Full relay integration remains a separate gated test.

## Safety
No production source, database, secrets, environment variables, Render deployment or live WebSocket session changed. The workflow change is on a new branch and remains draft pending CI/review.
