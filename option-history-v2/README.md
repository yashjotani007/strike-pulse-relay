# Strike Pulse Option History V2

Option History V2 stores historical NIFTY option-chain snapshots directly in Render PostgreSQL. The existing market-price relay, option-chain response, Trading Intelligence, Charts, and legacy WordPress API remain separate.

## Render setup
1. Open the Render database **strike-pulse-history** and copy its **Internal Database URL** from the Connect section.
2. Open the existing **strike-pulse-relay** web service and add environment variable `DATABASE_URL` with that Internal Database URL.
3. Keep the relay and database in the same region (Singapore).
4. Deploy the reviewed code to the existing relay. On first startup, the relay creates table `sp_option_history_v2` and its lookup index automatically.
5. Do not paste the database URL into chat or commit it to GitHub.

The Render PostgreSQL database is the only storage destination for the relay collector. The WordPress plugin/API is not called by this collector; it can remain installed during migration as a rollback reference and should not be removed until the Render history flow is verified.

## API
- `GET /api/option-history/health` — database/table health and latest saved timestamp.
- `GET /api/option-history?symbol=NIFTY&expiry=YYYY-MM-DD&option_type=CE&limit=500` — saved history. `option_type` is optional; `CE` or `PE` filters one side. Limit is capped at 1000.

These endpoints expose public market-history data only; no database credentials are exposed.

## Automatic NIFTY collector
The relay collector uses the existing NSE option-chain loader and requests the full NIFTY chain. It stores available CE/PE values (premium, OI, OI change, volume, IV, bid, ask, spread and spot) once per minute during weekdays from 09:15 to 15:30 Asia/Kolkata. It normalizes NSE expiry labels such as `15-Dec-2026` to `2026-12-15` for storage. It does not modify the live option-chain response or collect outside market hours.

The collector is wired in `server.js` after `server-original.js` initializes `global.__SP_LOAD_CHAIN__`. It remains inactive until `DATABASE_URL` is configured.

## Table design
The unique key is observation timestamp + symbol + expiry + strike + option type, preventing duplicate CE/PE rows within a snapshot. Numeric market fields are stored in PostgreSQL numeric/bigint columns, and an index supports symbol/expiry/type/time history reads.

## Important
The Render Free PostgreSQL database expires on **13 January 2027**. Export or migrate the data before expiry. The existing WordPress plugin and legacy endpoint are intentionally left untouched for rollback until the new flow passes live verification.
