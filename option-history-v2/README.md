# Strike Pulse Option History V2

This isolated WordPress plugin stores historical option-chain snapshots in its own table and namespace. Existing option-chain, Trading Intelligence, chart engine, and legacy `/sp/v1/option-history` route remain separate.

## Install
1. Upload and activate **Strike Pulse Option History V2**.
2. In WordPress Admin open **Settings → Strike Pulse History** and save a private random secret (at least 32 characters). Never commit or share it.
3. In Render set:
   - `SP_HISTORY_URL=https://yashjotani.free.nf/wordpress/wp-json/strike-pulse-history/v1` (the namespace base is accepted; `/snapshots` is also accepted)
   - `SP_HISTORY_KEY=<same private key>`
4. Restart the Render service after deployment.

Activation creates a separate table: `{wp_prefix}sp_option_history_v2`.

## API
- `GET /wp-json/strike-pulse-history/v1/health` — authenticated table check.
- `POST /wp-json/strike-pulse-history/v1/snapshots` — authenticated batch insert/upsert.
- `GET /wp-json/strike-pulse-history/v1/snapshots?symbol=NIFTY&expiry=YYYY-MM-DD&option_type=CE&limit=500` — authenticated history query.

Header: `X-SP-History-Key: <private key>`.

## Automatic NIFTY collector
The Render relay collector uses the existing NSE option-chain loader and requests the full NIFTY chain. It stores available CE/PE values (premium, OI, OI change, volume, IV, bid, ask, spread and spot) once per minute during weekdays from 09:15 to 15:30 Asia/Kolkata. It normalizes NSE expiry labels such as `15-Dec-2026` to `2026-12-15` for storage. It does not modify the live option-chain response or collect outside market hours.

The collector is wired in `server.js` after `server-original.js` initializes `global.__SP_LOAD_CHAIN__`. It remains inactive if the V2 URL/key are not configured.

## POST payload
```json
{
  "observedAt": "2026-12-14T09:15:00+05:30",
  "rows": [{
    "symbol": "NIFTY", "expiry": "2026-12-15", "strike": 26000,
    "option_type": "CE", "premium": 125.5, "oi": 123456,
    "oi_change": 1000, "volume": 25000, "iv": 12.4,
    "bid": 125.2, "ask": 125.8, "spread": 0.6, "spot": 25950,
    "source": "nse"
  }]
}
```

## Safety
The plugin is storage/read only; market values come from the existing NSE relay loader. No credentials are stored in GitHub. The legacy route is intentionally untouched. The integration is on a feature branch and must be reviewed before merging/deploying.
