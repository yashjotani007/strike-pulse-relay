'use strict';
const assert = require('node:assert/strict');
const Module = require('node:module');

// Keep this pure unit test independent of PostgreSQL and Render environment variables.
const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (request === './option-history-v2-client' &&
      String(parent?.filename || '').endsWith('/option-history-v2-collector.js')) {
    return { enabled: () => true, save: async () => ({ success: true, saved: 4 }) };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const { makeSnapshotRows, normalizeExpiry } = require('./option-history-v2-collector');
Module._load = originalLoad;

const chain = {
  success: true,
  symbol: 'RELIANCE',
  expiry: '29-Dec-2026',
  spot: 1512.5,
  rows: [
    { strike: 1500, ce: { ltp: 42.5, oi: 12000, oiChange: 1500, volume: 25000, iv: 22.4, bid: 42, ask: 43 }, pe: { ltp: 25.2, oi: 9000, oiChange: -500, volume: 18000, iv: 21.8, bid: 25, ask: 25.5 } },
    { strike: 1520, ce: { ltp: 31.1, oi: 8000, oiChange: 900, volume: 16000, iv: 23.1, bid: 31, ask: 31.5 }, pe: { ltp: 37.8, oi: 11000, oiChange: 700, volume: 21000, iv: 22.7, bid: 37.5, ask: 38 } }
  ]
};
const rows = makeSnapshotRows(chain, 'RELIANCE');
assert.equal(rows.length, 4, 'two strikes should produce CE and PE rows');
assert.deepEqual([...new Set(rows.map(row => row.symbol))], ['RELIANCE']);
assert.deepEqual([...new Set(rows.map(row => row.expiry))], ['2026-12-29']);
assert.deepEqual([...new Set(rows.map(row => row.option_type))].sort(), ['CE', 'PE']);
assert.equal(rows[0].source, 'nse');
assert.equal(rows[0].spot, 1512.5);
assert.equal(rows[0].premium, 42.5);
assert.equal(rows[0].oi_change, 1500);
assert.equal(rows[0].spread, 1);
assert.equal(normalizeExpiry('29-Dec-2026'), '2026-12-29');
const crossed = makeSnapshotRows({ ...chain, rows: [{ strike: 1500, ce: { bid: 43, ask: 42 }, pe: { bid: 25, ask: 25.5 } }, chain.rows[1]] }, 'RELIANCE');
assert.equal(crossed.find(row => row.option_type === 'CE').spread, null, 'crossed quotes remain unavailable, not fabricated zero');
assert.throws(() => makeSnapshotRows({ ...chain, symbol: 'INFY' }, 'RELIANCE'), /failed validation/);
assert.throws(() => makeSnapshotRows({ ...chain, rows: [] }, 'RELIANCE'), /strike count/);
console.log('Stock option snapshot mapping: 13 assertions passed');
