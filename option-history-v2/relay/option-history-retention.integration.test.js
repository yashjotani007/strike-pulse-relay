'use strict';
const assert = require('node:assert/strict');
const { Pool } = require('pg');

(async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const store = require('./option-history-v2-store');
  const now = Date.now();
  const oldAt = new Date(now - 31 * 24 * 60 * 60 * 1000).toISOString();
  const recentAt = new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString();
  const symbol = 'SPRETENTIONTEST';
  try {
    await store.ensureSchema();
    await pool.query('DELETE FROM sp_option_history_v2 WHERE symbol = $1', [symbol]);
    const base = { symbol, expiry: '2027-01-28', strike: 100, option_type: 'CE', premium: 10, oi: 100, oi_change: 1, volume: 10, source: 'test' };
    await store.save([base], oldAt);
    await store.save([{ ...base, strike: 110 }], recentAt);
    const before = await pool.query('SELECT COUNT(*)::int AS count FROM sp_option_history_v2 WHERE symbol = $1', [symbol]);
    assert.equal(before.rows[0].count, 2, 'fixture contains one old and one recent snapshot');
    const result = await store.pruneExpired(30);
    assert.equal(result.success, true);
    const after = await pool.query('SELECT COUNT(*)::int AS count, MIN(observed_at) AS oldest FROM sp_option_history_v2 WHERE symbol = $1', [symbol]);
    assert.equal(after.rows[0].count, 1, '31-day snapshot is deleted');
    assert.equal(new Date(after.rows[0].oldest).toISOString(), recentAt, '2-day snapshot is retained');
    await assert.rejects(() => store.pruneExpired(0), /Retention days must be an integer/);
    console.log('PostgreSQL retention integration: old row deleted; recent row retained; invalid limit rejected');
  } finally {
    await pool.query('DELETE FROM sp_option_history_v2 WHERE symbol = $1', [symbol]).catch(() => {});
    await pool.end();
    process.exitCode = 0;
  }
})().catch(error => {
  console.error('PostgreSQL retention integration failed:', error);
  process.exitCode = 1;
});
