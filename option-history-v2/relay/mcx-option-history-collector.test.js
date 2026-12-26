'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createCollector, makeSnapshotRows, marketIsOpen, selectNextExpiry, INTERVAL_MS
} = require('./mcx-option-history-collector');
const chain = {
  success: true, source: 'mcx', symbol: 'MCX:GOLD', expiry: '2026-12-31', spot: 125200, asOn: '2026-12-24T05:00:00.000Z',
  rows: [
    { strike: 125000, ce: { ltp: 0, oi: 0, oiChange: 0, volume: 0, bid: 10, ask: 11 }, pe: { ltp: 12, oi: 5, oiChange: 1, volume: 3, bid: 12, ask: 13 } },
    { strike: 125500, ce: { ltp: 2, oi: 4, oiChange: 2, volume: 6 }, pe: { ltp: 0, oi: 0, oiChange: 0, volume: 0 } }
  ]
};
const fixedNow = () => new Date('2026-12-24T05:00:00.000Z');
const catalogue = { success: true, symbols: [
  { symbol: 'GOLD', exchange: 'MCX', instrumentType: 'optfut', expiries: [
    { iso: '2026-12-31', request: '31dec2026' }, { iso: '2027-01-29', request: '29jan2027' }
  ] },
  { symbol: 'MCXBULLDEX', exchange: 'MCX', instrumentType: 'optidx', expiries: [
    { iso: '2026-12-30', request: '30dec2026' }
  ] }
]};
test('maps MCX CE/PE rows and preserves zero values/source', () => {
  const rows = makeSnapshotRows(chain, 'MCX:GOLD');
  assert.equal(rows.length, 4);
  assert.equal(rows[0].symbol, 'MCX:GOLD');
  assert.equal(rows[0].source, 'mcx');
  assert.equal(rows[0].premium, 0);
  assert.equal(rows[0].oi, 0);
  assert.equal(rows[0].spread, 1);
  assert.equal(rows[0].spot, 125200);
});
test('rejects mismatched symbols, source, expiry and empty snapshots', () => {
  assert.throws(() => makeSnapshotRows(chain, 'MCX:SILVER'), /validation/);
  assert.throws(() => makeSnapshotRows({ ...chain, source: 'nse' }, 'MCX:GOLD'), /validation/);
  assert.throws(() => makeSnapshotRows({ ...chain, expiry: '2026-02-31' }, 'MCX:GOLD'), /expiry/);
  assert.throws(() => makeSnapshotRows({ ...chain, rows: [] }, 'MCX:GOLD'), /strike count/);
});
test('selects nearest non-expired OPTFUT expiry only', () => {
  const selected = selectNextExpiry(catalogue.symbols[0], fixedNow());
  assert.equal(selected.iso, '2026-12-31');
  assert.equal(selectNextExpiry(catalogue.symbols[1], fixedNow()), null);
});
test('does not write or schedule when disabled by default', async () => {
  let saves = 0, scheduled = 0;
  const c = createCollector({
    history: { enabled: () => true, save: async () => { saves++; return { success: true, saved: 4 }; } },
    loadUniverse: async () => catalogue, loadChain: async () => chain,
    now: fixedNow, marketIsOpen: () => true,
    setInterval: () => { scheduled++; return 1; }
  });
  c.start();
  const result = await c.collectOnce();
  assert.equal(c.status.enabled, false);
  assert.equal(scheduled, 0);
  assert.equal(saves, 0);
  assert.equal(result.reason, 'disabled');
});
test('enabled collector writes exactly one validated MCX snapshot per cycle', async () => {
  let savedRows = null, savedAt = null, scheduled = 0, chainArgs = null;
  const c = createCollector({
    enabled: true,
    history: { enabled: () => true, save: async (rows, at) => {
      savedRows = rows; savedAt = at; return { success: true, saved: rows.length };
    }},
    loadUniverse: async () => catalogue,
    loadChain: async args => { chainArgs = args; return chain; },
    now: fixedNow, marketIsOpen: () => true,
    setInterval: () => { scheduled++; return 7; }, clearInterval: () => {}
  });
  c.start();
  assert.equal(scheduled, 1);
  assert.equal(c.status.lastAttemptAt, null, 'start must not collect immediately');
  const result = await c.collectOnce();
  assert.equal(result.success, true);
  assert.equal(result.symbol, 'MCX:GOLD');
  assert.equal(chainArgs.instrumentType, 'optfut');
  assert.equal(chainArgs.expiry, '31dec2026');
  assert.equal(savedRows.length, 4);
  assert.equal(savedRows.every(row => row.source === 'mcx'), true);
  assert.equal(savedAt, '2026-12-24T05:00:00.000Z');
  assert.equal(c.status.lastSaved, 4);
  assert.equal(c.status.lastError, null);
  c.stop();
});
test('skips collection when database is disabled or market is closed', async () => {
  let universeCalls = 0;
  const disabledDb = createCollector({
    enabled: true, history: { enabled: () => false, save: async () => ({ success: true, saved: 0 }) },
    loadUniverse: async () => { universeCalls++; return catalogue; },
    now: fixedNow, marketIsOpen: () => true
  });
  assert.equal((await disabledDb.collectOnce()).reason, 'database-disabled');
  const closed = createCollector({
    enabled: true, history: { enabled: () => true, save: async () => ({ success: true, saved: 0 }) },
    loadUniverse: async () => { universeCalls++; return catalogue; },
    now: fixedNow, marketIsOpen: () => false
  });
  assert.equal((await closed.collectOnce()).reason, 'market-closed');
  assert.equal(universeCalls, 0);
});
test('uses a conservative five-minute collection interval and weekday MCX session', () => {
  assert.equal(INTERVAL_MS, 300000);
  assert.equal(marketIsOpen(new Date('2026-12-24T05:00:00Z')), true);
  assert.equal(marketIsOpen(new Date('2026-12-26T05:00:00Z')), false);
  assert.equal(marketIsOpen(new Date('2026-12-24T00:00:00Z')), false);
});

test('refuses stale or missing MCX timestamps without writing', async () => {
  let saves = 0;
  const history = { enabled: () => true, save: async () => { saves++; return { success: true, saved: 4 }; } };
  const stale = createCollector({
    enabled: true, history, loadUniverse: async () => catalogue,
    loadChain: async () => ({ ...chain, asOn: '2026-12-24T04:00:00.000Z' }),
    now: fixedNow, marketIsOpen: () => true
  });
  const missing = createCollector({
    enabled: true, history, loadUniverse: async () => catalogue,
    loadChain: async () => ({ ...chain, asOn: null }),
    now: fixedNow, marketIsOpen: () => true
  });
  assert.match((await stale.collectOnce()).error, /timestamp missing, stale/);
  assert.match((await missing.collectOnce()).error, /timestamp missing, stale/);
  assert.equal(saves, 0);
});

test('uses MCX winter close through 23:55 IST and the normal 23:30 close otherwise', () => {
  assert.equal(marketIsOpen(new Date('2026-12-24T18:04:00Z')), true); // 23:34 IST
  assert.equal(marketIsOpen(new Date('2026-12-24T18:25:00Z')), false); // 23:55 IST
  assert.equal(marketIsOpen(new Date('2026-11-01T18:05:00Z')), false); // 23:35 IST, before winter window
  assert.equal(marketIsOpen(new Date('2027-03-13T18:05:00Z')), false); // 23:35 IST, after winter window
});
test('blocks full-day MCX holidays and observes partial-session holidays', () => {
  assert.equal(marketIsOpen(new Date('2026-12-25T04:30:00Z')), false); // Christmas morning
  assert.equal(marketIsOpen(new Date('2026-12-25T13:30:00Z')), false); // Christmas evening
  assert.equal(marketIsOpen(new Date('2027-01-26T05:00:00Z')), false); // Republic Day
  assert.equal(marketIsOpen(new Date('2026-03-03T05:00:00Z')), false); // morning closed
  assert.equal(marketIsOpen(new Date('2026-03-03T12:00:00Z')), true); // evening open
  assert.equal(marketIsOpen(new Date('2027-01-01T05:00:00Z')), true); // morning open
  assert.equal(marketIsOpen(new Date('2027-01-01T12:00:00Z')), false); // evening closed
  assert.equal(marketIsOpen(new Date('2027-10-29T12:00:00Z')), false); // Muhurat timings unannounced
});
