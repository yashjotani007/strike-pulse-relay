# UTC-safe NSE session clock audit — 2026-12-28

## Confirmed defect on main
Three active paths parsed an Asia/Kolkata locale-formatted string back through Date: marketStatus() in market-intelligence-api.js, isNseOpen() in server-original.js, and Trading Intelligence refresh timers in public/trading-intelligence-page.js. Date parses that string in the host/browser timezone, not the timezone used to format it. On a UTC Render host this shifts the interpreted clock by 5h30, causing incorrect NSE session gating and timestamps. This is application timezone handling, not an NSE source delay.

## Minimal correction
- Add a shared helper that extracts calendar/clock fields with Intl.DateTimeFormat(timeZone: Asia/Kolkata).
- Use the helper in both backend market-session paths.
- Use the same explicit Intl parts approach in browser refresh timers.
- Preserve existing weekday, pre-open and regular-session boundaries and API response fields.
- Do not change SENSEX override, option-chain calculations, CSS or unrelated pages.

## Regression evidence
A deterministic Node test checks pre-open/open/close/weekend boundaries and exact +05:30 timestamp round-trip. CI runs syntax and tests under UTC, Asia/Kolkata and America/Los_Angeles to prove host timezone independence.

## Safety
No market data is synthesized. No production database, secrets, environment variables, deployment or merge is changed. PR remains draft pending CI and full integration review.
