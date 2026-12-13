# Strike Pulse Option History V2

This is an isolated WordPress plugin. It does not modify the existing option-chain, Trading Intelligence, chart engine, or legacy `/sp/v1/option-history` route.

## Install
1. Upload this folder as `wp-content/plugins/strike-pulse-option-history-v2/` and activate **Strike Pulse Option History V2**.
2. In WordPress Admin open **Settings → Strike Pulse History**.
3. Set a private random secret (at least 32 characters). Do not reuse the old key or commit the secret to GitHub.
4. In Render, add environment variables:
   - `SP_HISTORY_URL=https://yashjotani.free.nf/wordpress/wp-json/strike-pulse-history/v1/snapshots`
   - `SP_HISTORY_KEY=<the same private key>`
5. Restart the Render service after setting environment variables.

Activation creates a separate table: `{wp_prefix}sp_option_history_v2`.

## API
- `GET /wp-json/strike-pulse-history/v1/health` — authenticated table check.
- `POST /wp-json/strike-pulse-history/v1/snapshots` — authenticated batch insert/upsert.
- `GET /wp-json/strike-pulse-history/v1/snapshots?symbol=NIFTY&expiry=YYYY-MM-DD&option_type=CE&limit=500` — authenticated history query.

Header: `X-SP-History-Key: <private key>`.

POST body:
```json
{
  "observedAt": "2026-12-13T09:15:00Z",
  "rows": [{
    "symbol": "NIFTY", "expiry": "2026-12-17", "strike": 26000,
    "option_type": "CE", "premium": 125.5, "oi": 123456,
    "oi_change": 1000, "volume": 25000, "iv": 12.4,
    "bid": 125.2, "ask": 125.8, "spread": 0.6, "spot": 25950,
    "source": "nse"
  }]
}
```

## Important
This plugin provides storage and read APIs only. It does not invent or fetch market data. A relay-side collector must send real option-chain snapshots to this API. The legacy route is intentionally left untouched. Verify health and a test POST/GET before wiring automatic collection.
