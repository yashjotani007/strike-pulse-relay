'use strict';
const assert = require('node:assert/strict');
const Module = require('node:module');

const originalLoad = Module._load;
const originalDatabaseUrl = process.env.DATABASE_URL;
const originalRetentionEnabled = process.env.OPTION_HISTORY_RETENTION_ENABLED;
const originalRetentionDays = process.env.OPTION_HISTORY_RETENTION_DAYS;
const statements = [];
const inserted = [];
const poolCalls = [];
const fakeClient = {
  async query(sql, params) {
    statements.push(String(sql).trim().split(/\\s+/).slice(0, 3).join(' '));
    if (/^INSERT INTO sp_option_history_v2/i.test(String(sql).trim())) inserted.push({ sql, params });
    return { rowCount: 1, rows: [] };
  },
  release() { statements.push('RELEASE'); }
};
class FakePool {
  constructor(config) { assert.equal(config.connectionString, 'postgres://unit-test'); }
  async query(sql, params) { poolCalls.push({ sql:String(sql), params }); statements.push(String(sql).trim().split(/\\s+/).slice(0, 3).join(' ')); return { rowCount: 0, rows: [] }; }
  async connect() { return fakeClient; }
}
delete process.env.OPTION_HISTORY_RETENTION_ENABLED;
delete process.env.OPTION_HISTORY_RETENTION_DAYS;
process.env.DATABASE_URL = 'postgres://unit-test';
Module._load = function(request, parent, isMain) {
  if (request === 'pg') return { Pool: FakePool };
  return originalLoad.call(this, request, parent, isMain);
};

(async () => {
  try {
    const store = require('./option-history-v2-store');
    const client = require('./option-history-v2-client');
    assert.equal(store.enabled(), true);
    assert.equal(client.configuredRetentionDays, store.configuredRetentionDays, 'collector client exposes retention configuration');
    assert.equal(client.pruneExpired, store.pruneExpired, 'collector client exposes the cleanup operation');
    const observedAt = '2026-12-22T04:00:00.000Z';
    const rows = [
      { symbol:'RELIANCE', expiry:'2026-12-29', strike:1500, option_type:'CE', premium:42.5, oi:12000, oi_change:1500, volume:25000, iv:22.4, bid:42, ask:43, spread:1, spot:1512.5, source:'nse' },
      { symbol:'RELIANCE', expiry:'2026-12-29', strike:1500, option_type:'PE', premium:25.2, oi:9000, oi_change:-500, volume:18000, iv:21.8, bid:25, ask:25.5, spread:0.5, spot:1512.5, source:'nse' }
    ];
    const result = await store.save(rows, observedAt);
    assert.deepEqual(result, { success:true, saved:2, received:2, observedAt, symbol:'RELIANCE' });
    assert.equal(inserted.length, 2, 'CE and PE each reach the parameterized INSERT');
    assert.equal(inserted[0].params[0], observedAt);
    assert.equal(inserted[0].params[1], 'RELIANCE');
    assert.equal(inserted[0].params[4], 'CE');
    assert.equal(inserted[1].params[4], 'PE');
    assert.equal(inserted[0].params[6], 12000);
    assert.equal(inserted[0].params[7], 1500);
    const fractional = await store.save([{ ...rows[0], oi:628.2307692307693, oi_change:-12.8, volume:'15.9' }], observedAt);
    assert.equal(fractional.saved, 1);
    assert.equal(inserted[2].params[6], 628, 'fractional OI is normalized to a bigint-safe integer');
    assert.equal(inserted[2].params[7], -12, 'fractional OI change is normalized to a bigint-safe integer');
    assert.equal(inserted[2].params[8], 15, 'fractional volume is normalized to a bigint-safe integer');
    assert.ok(statements.includes('BEGIN'));
    assert.ok(statements.includes('COMMIT'));
    assert.ok(statements.includes('RELEASE'));
    assert.equal(store.configuredRetentionDays(), null, 'retention is disabled unless explicitly opted in');
    process.env.OPTION_HISTORY_RETENTION_ENABLED = 'true';
    process.env.OPTION_HISTORY_RETENTION_DAYS = '30';
    assert.equal(store.configuredRetentionDays(), 30, '30-day retention configuration is recognized');
    const cleanup = await store.pruneExpired(store.configuredRetentionDays());
    assert.deepEqual(cleanup, { success:true, deleted:0, retentionDays:30 });
    const deleteCall = statements.findIndex(value => value.startsWith('DELETE FROM sp_option_history_v2'));
    assert.notEqual(deleteCall, -1, 'cleanup issues a bounded-age DELETE against the history table');
    const deleteQuery = poolCalls.find(call => call.sql.includes('DELETE FROM sp_option_history_v2'));
    assert.deepEqual(deleteQuery.params, [30], 'retention age is passed as a parameter, not interpolated into SQL');
    assert.deepEqual(inserted.length, 3, 'retention cleanup does not insert or rewrite snapshots');
    await assert.rejects(() => store.pruneExpired(0), /Retention days must be an integer/);
    process.env.OPTION_HISTORY_RETENTION_ENABLED = 'false';
    assert.equal(store.configuredRetentionDays(), null, 'retention can be kept disabled in production');
    const historyPage = await store.history({ symbol:'RELIANCE', expiry:'2026-12-29', option_type:'CE', limit:250, offset:500 });
    assert.equal(historyPage.success, true);
    assert.equal(historyPage.limit, 250);
    assert.equal(historyPage.offset, 500);
    assert.equal(historyPage.hasMore, false, 'empty mocked page reports no additional history');
    const pageQuery = poolCalls.find(call => call.sql.includes('ORDER BY observed_at DESC,id DESC'));
    assert.deepEqual(pageQuery.params, ['RELIANCE','2026-12-29','CE',251,500], 'pagination uses a stable id tie-breaker and parameterized offset');
    assert.match(pageQuery.sql, /LIMIT \\$4 OFFSET \\$5/, 'limit and offset use the final two bound parameter positions');
    console.log('Option-history PostgreSQL adapter: retention and PostgreSQL adapter assertions passed (mock transaction; no real DB writes)');
  } finally {
    Module._load = originalLoad;
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
    if (originalRetentionEnabled === undefined) delete process.env.OPTION_HISTORY_RETENTION_ENABLED;
    else process.env.OPTION_HISTORY_RETENTION_ENABLED = originalRetentionEnabled;
    if (originalRetentionDays === undefined) delete process.env.OPTION_HISTORY_RETENTION_DAYS;
    else process.env.OPTION_HISTORY_RETENTION_DAYS = originalRetentionDays;
  }
})().catch(error => {
  console.error('Option-history PostgreSQL adapter test failed:', error);
  process.exitCode = 1;
});
