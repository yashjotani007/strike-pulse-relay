# Strike Pulse Option History V2 — Render PostgreSQL

This isolated collector stores historical NIFTY option-chain snapshots directly in Render PostgreSQL. The WordPress plugin and legacy /sp/v1/option-history route are not used by this architecture and remain untouched for rollback.

## Render configuration
The current relay service runs in Oregon, while the strike-pulse-history PostgreSQL database runs in Singapore. Because they are in different regions, use the database's External Database URL, not its Internal Database URL.

On the existing strike-pulse-relay service, set:
- DATABASE_URL = the External Database URL copied from the Render PostgreSQL Connect panel (keep the value private).
- PGSSLMODE = require (already configured on the relay; it takes effect on the next deploy).

Do not paste the URL or password into chat or commit it to GitHub. The code uses the pg package already present in package.json.

## Storage and API
On first use, the relay creates sp_option_history_v2 and its lookup indexes in PostgreSQL.
- GET /api/option-history/health — checks database connectivity and table readiness.
- GET /api/option-history/snapshots?symbol=NIFTY&expiry=YYYY-MM-DD&option_type=CE&limit=500 — reads stored snapshots (limit capped at 1000).

## Automatic NIFTY collector
The Render relay collector uses the existing NSE option-chain loader and stores available CE/PE values (premium, OI, OI change, volume, IV, bid, ask, spread and spot) once per minute during weekdays from 09:15 to 15:30 Asia/Kolkata. It normalizes NSE expiry labels such as 15-Dec-2026 to 2026-12-15. It does not modify the live option-chain response or collect outside market hours.

The collector is wired in server.js after server-original.js initializes global.__SP_LOAD_CHAIN__. It remains inactive until DATABASE_URL is configured.

## Optional snapshot retention
Automatic cleanup is opt-in and is disabled unless both environment settings are deliberately configured:
- OPTION_HISTORY_RETENTION_ENABLED=true
- OPTION_HISTORY_RETENTION_DAYS=30

When enabled, the relay removes snapshots older than the configured number of days at startup and then once every 24 hours. The accepted range is 1–3650 days. Invalid or absent settings leave cleanup disabled. This feature does not run any cleanup by default; do not enable it on production until the retention policy and its impact on existing history have been explicitly approved.

## Operational note
The existing Render Free PostgreSQL instance has a 30-day lifetime and expires on 2027-01-13. Export/migrate the data before expiry if history must be retained longer. This design does not imply permanent free database retention.