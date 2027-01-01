'use strict';
const { Pool } = require('pg');
const connectionString = String(process.env.DATABASE_URL || '');
const pool = connectionString ? new Pool({
  connectionString, max: 5, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000,
  ...(process.env.PGSSLMODE === 'require' ? { ssl: { rejectUnauthorized: false } } : {})
}) : null;
let schemaPromise;
function enabled() { return !!pool; }
function validSymbol(value) {
  const symbol = String(value || '').trim().toUpperCase();
  if (!/^(?:[A-Z0-9&.-]{1,24}|(?:NSE|BSE|MCX):[A-Z0-9&.-]{1,20})$/.test(symbol)) throw new Error('Invalid symbol');
  return symbol;
}
function integerOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  const integer = Math.trunc(parsed);
  if (!Number.isSafeInteger(integer)) throw new Error('Option quantity exceeds safe integer range');
  return integer;
}
async function ensureSchema() {
  if (!pool) throw new Error('DATABASE_URL is not configured');
  if (!schemaPromise) schemaPromise = pool.query(`
    CREATE TABLE IF NOT EXISTS sp_option_history_v2 (
      id BIGSERIAL PRIMARY KEY, observed_at TIMESTAMPTZ NOT NULL,
      symbol VARCHAR(24) NOT NULL, expiry DATE NOT NULL, strike NUMERIC(14,2) NOT NULL,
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
function configuredRetentionDays() {
  if (String(process.env.OPTION_HISTORY_RETENTION_ENABLED || '').toLowerCase() !== 'true') return null;
  const raw = String(process.env.OPTION_HISTORY_RETENTION_DAYS || '');
  if (!/^\d+$/.test(raw)) return null;
  const days = Number(raw);
  return Number.isSafeInteger(days) && days >= 1 && days <= 3650 ? days : null;
}
async function pruneExpired(retentionDays) {
  const days = Number(retentionDays);
  if (!Number.isSafeInteger(days) || days < 1 || days > 3650) throw new Error('Retention days must be an integer from 1 to 3650');
  await ensureSchema();
  const result = await pool.query(
    'DELETE FROM sp_option_history_v2 WHERE observed_at < NOW() - ($1::int * INTERVAL \'1 day\')',
    [days]
  );
  return { success:true, deleted:Number(result.rowCount || 0), retentionDays:days };
}
async function health() {
  if (!pool) return { success:false, databaseConfigured:false, tableReady:false };
  await ensureSchema(); await pool.query('SELECT 1');
  const result = await pool.query('SELECT COUNT(*)::int AS rows, COUNT(DISTINCT symbol)::int AS symbols FROM sp_option_history_v2');
  return { success:true, databaseConfigured:true, tableReady:true, ...result.rows[0] };
}
async function save(rows, observedAt = new Date().toISOString()) {
  if (!Array.isArray(rows) || !rows.length) return { success:true, saved:0, received:0 };
  if (rows.length > 1500) throw new Error('Snapshot batch exceeds 1500 records');
  await ensureSchema();
  const client = await pool.connect(); let saved = 0;
  try {
    await client.query('BEGIN');
    const sql = `INSERT INTO sp_option_history_v2
      (observed_at,symbol,expiry,strike,option_type,premium,oi,oi_change,volume,iv,bid,ask,spread,spot,source)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`;
    for (const row of rows) {
      let symbol;
      try { symbol = validSymbol(row?.symbol); } catch { continue; }
      if (!['CE','PE'].includes(row?.option_type) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(String(row.expiry)) ||
          !Number.isFinite(Number(row.strike)) || Number(row.strike) <= 0) continue;
      await client.query(sql, [observedAt,symbol,row.expiry,row.strike,row.option_type,
        row.premium ?? null,integerOrNull(row.oi),integerOrNull(row.oi_change),integerOrNull(row.volume),
        row.iv ?? null,row.bid ?? null,row.ask ?? null,row.spread ?? null,row.spot ?? null,row.source || 'nse']);
      saved++;
    }
    await client.query('COMMIT');
    return { success:true,saved,received:rows.length,observedAt,symbol:saved?String(rows[0].symbol).toUpperCase():null };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
async function symbols() {
  await ensureSchema();
  const result = await pool.query(`SELECT symbol, COUNT(*)::int AS records,
    MAX(observed_at) AS last_observed_at FROM sp_option_history_v2
    GROUP BY symbol ORDER BY CASE WHEN symbol='NIFTY' THEN 0 ELSE 1 END, symbol`);
  return { success:true, symbols:result.rows };
}
async function history(filters = {}) {
  await ensureSchema();
  const symbol = validSymbol(filters.symbol || 'NIFTY');
  const params = [symbol]; let where = 'symbol = $1';
  if (filters.expiry) { params.push(String(filters.expiry)); where += ' AND expiry = $' + params.length; }
  if (filters.option_type) {
    const type = String(filters.option_type).toUpperCase();
    if (!['CE','PE'].includes(type)) throw new Error('option_type must be CE or PE');
    params.push(type); where += ' AND option_type = $' + params.length;
  }
  const requestedLimit = Number.parseInt(filters.limit,10);
  const limit = Number.isSafeInteger(requestedLimit) && requestedLimit > 0 ? Math.min(1000,requestedLimit) : 500;
  const requestedOffset = Number.parseInt(filters.offset,10);
  const offset = Number.isSafeInteger(requestedOffset) && requestedOffset >= 0 ? Math.min(10000000,requestedOffset) : 0;
  params.push(limit + 1, offset);
  const result = await pool.query(`SELECT id,observed_at,symbol,expiry,strike,option_type,
    premium,oi,oi_change,volume,iv,bid,ask,spread,spot,source FROM sp_option_history_v2
    WHERE ${where} ORDER BY observed_at DESC,id DESC,strike ASC LIMIT $${params.length - 1} OFFSET $${params.length}`,params);
  const hasMore = result.rows.length > limit;
  const points = hasMore ? result.rows.slice(0,limit) : result.rows;
  return { success:true,count:points.length,limit,offset,hasMore,nextOffset:hasMore ? offset + points.length : null,points };
}

async function expiries(filters = {}) {
  await ensureSchema();
  const symbol = validSymbol(filters.symbol || 'NIFTY');
  const result = await pool.query(`SELECT TO_CHAR(expiry, 'YYYY-MM-DD') AS expiry,
    COUNT(*)::int AS records, COUNT(DISTINCT option_type)::int AS option_types,
    MAX(observed_at) AS latest_snapshot
    FROM sp_option_history_v2 WHERE symbol = $1
    GROUP BY expiry ORDER BY expiry DESC`, [symbol]);
  return { success:true, symbol, expiries:result.rows.map(row => row.expiry), details:result.rows };
}

module.exports = { enabled, ensureSchema, configuredRetentionDays, pruneExpired, health, save, history, symbols, expiries };
