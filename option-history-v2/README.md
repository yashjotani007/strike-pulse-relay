# Strike Pulse Option History V2 — Render PostgreSQL

This isolated collector stores historical option-chain snapshots for the supported NSE indices and stock-option universe directly in Render PostgreSQL. The WordPress plugin and legacy /sp/v1/option-history route are not used by this architecture and remain untouched for rollback.

## Render configuration
The relay runs in Oregon and the strike-pulse-history PostgreSQL database runs in Singapore. Use the database's External Database URL, not its Internal Database URL.

On the existing strike-pulse-relay service:
- DATABASE_URL = the External Database URL copied from the Render PostgreSQL Connect panel (keep the value private).
- PGSSLMODE = require.

Do not paste the URL or password into chat or commit it to GitHub. The code uses the pg package already present in package.json.

## Storage and API
On first use, the relay creates sp_option_history_v2 and its lookup indexes in PostgreSQL.
- GET /api/option-history/health — checks database connectivity and table readiness.
- GET /api/option-history/symbols — lists symbols already present in history.
- GET /api/option-history/snapshots?symbol=NIFTY&expiry=YYYY-MM-DD&option_type=CE&limit=500 — reads stored snapshots (limit capped at 1000).

## Automatic multi-symbol collector
The Render relay collector rotates through the symbols exposed by /api/option-symbols, prioritizing NIFTY and NSE indices before individual stocks. It processes two symbols per minute during weekdays from 09:15 to 15:30 Asia/Kolkata, with a short pause between symbol requests. Each successful cycle stores available CE/PE values (premium, OI, OI change, volume, IV, bid, ask, spread and spot). NSE expiry labels such as 15-Dec-2026 are normalized to 2026-12-15.

This is a rotating collection schedule, not a one-minute refresh for every symbol. Symbols without active contracts or valid upstream data are skipped and retried on later rotations. The collector does not modify the live option-chain response or collect outside market hours.

SENSEX (BSE) is excluded until its BSE payload is normalized for this collector. Gold, Silver and Crude Oil appear as commodity search hints only; no commodity market-data feed or commodity option-history collector is connected yet.

## Asset search UI
The separate Render-hosted Option History UI includes autocomplete for the supported NSE stock/index symbol universe. Gold, Silver and Crude Oil are explicitly marked as feed-pending rather than displaying fabricated prices or option history.

## Operational note
The existing Render Free PostgreSQL instance expires on 2027-01-13. Export or migrate the data before expiry if history must be retained longer. This design does not imply permanent free database retention.
