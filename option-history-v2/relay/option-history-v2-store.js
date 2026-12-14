'use strict';
const { Pool } = require('pg');
const connectionString = String(process.env.DATABASE_URL || '');
const pool = connectionString ? new Pool({
  connectionString,
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  ...(process.env.PGSSLMODE === 'require' ? { ssl: { rejectUnauthorized: false } } : {})
}) : null;
let schemaPromise;
function enabled() { return !!pool; }
async function ensureSchema() {
  if (!pool) throw new Error('DATABASE_URL is not configured');
  if (!schemaPromise) schemaPromise = pool.query(`
    CREATE TABLE IF NOT EXISTS sp_option_history_v2 (
      id BIGSERIAL PRIMARY KEY,
      observed_at TIMESTAMPTZ NOT NULL,
      symbol VARCHAR(24) NOT NULL,
      expiry DATE NOT NULL,
      strike NUMERIC(14,2) NOT NULL,
      option_type VARCHAR(2) NOT NULL CHECK (option_type IN ('CE','PE')),
      premium NUMERIC(18,4), oi BIGINT, oi_change BIGINT, volume BIGINT,
      iv NUMERIC(12,4), bid NUMERIC(18,4), ask NUMERIC(18,4),
      spread NUMERIC(18,4), spot NUMERIC(18,4), source VARCHAR(24) NOT NULL DEFAULT 'nse'
    );
    CREATE INDEX IF NOT EXISTS idx_sp_option_history_v2_lookup
      ON sp_option_history_v2 (symbol, expiry, option_type, observed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sp_option_history_v2_observed
      ON sp_option_history_v2 (observed_at DESC);
  `).catch(error => { schemaPromise = null; throw error; });
  await schemaPromise;
}
async function health() {
  if (!pool) return { success: false, databaseConfigured: false, tableReady: false };
  await ensureSchema();
  await pool.query('SELECT 1');
  return { success: true, databaseConfigured: true, tableReady: true };
}
async function save(rows, observedAt = new Date().toISOString()) {
  if (!Array.isArray(rows) || !rows.length) return { success: true, saved: 0, received: 0 };
  if (rows.length > 1500) throw new Error('Snapshot batch exceeds 1500 records');
  await ensureSchema();
  const client = await pool.connect();
  let saved = 0;
  try {
    await client.query('BEGIN');
    const sql = `INSERT INTO sp_option_history_v2
      (observed_at,symbol,expiry,strike,option_type,premium,oi,oi_change,volume,iv,bid,ask,spread,spot,source)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`;
    for (const row of rows) {
      if (!row || row.symbol !== 'NIFTY' || !['CE','PE'].includes(row.option_type) ||
          !/^\\d{4}-\\d{2}-\\d{2}$/.test(String(row.expiry)) ||
          !Number.isFinite(Number(row.strike)) || Number(row.strike) <= 0) continue;
      await client.query(sql, [
        observedAt, row.symbol, row.expiry, row.strike, row.option_type,
        row.premium ?? null, row.oi ?? null, row.oi_change ?? null, row.volume ?? null,
        row.iv ?? null, row.bid ?? null, row.ask ?? null, row.spread ?? null,
        row.spot ?? null, row.source || 'nse'
      ]);
      saved++;
    }
    await client.query('COMMIT');
    return { success: true, saved, received: rows.length, observedAt };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
async function history(filters = {}) {
  await ensureSchema();
  const symbol = String(filters.symbol || 'NIFTY').toUpperCase();
  if (symbol !== 'NIFTY') throw new Error('Only NIFTY history is currently collected');
  const params = [symbol];
  let where = 'symbol = $1';
  if (filters.expiry) { params.push(String(filters.expiry)); where += ' AND expiry = $' + params.length; }
  if (filters.option_type) {
    const type = String(filters.option_type).toUpperCase();
    if (!['CE','PE'].includes(type)) throw new Error('option_type must be CE or PE');
    params.push(type); where += ' AND option_type = $' + params.length;
  }
  const limit = Math.max(1, Math.min(1000, Number.parseInt(filters.limit, 10) || 500));
  params.push(limit);
  const result = await pool.query(`SELECT id, observed_at, symbol, expiry, strike, option_type,
    premium, oi, oi_change, volume, iv, bid, ask, spread, spot, source
    FROM sp_option_history_v2 WHERE ${where}
    ORDER BY observed_at DESC, strike ASC LIMIT $${params.length}`, params);
  return { success: true, count: result.rowCount, points: result.rows };
}
module.exports = { enabled, ensureSchema, health, save, history };
