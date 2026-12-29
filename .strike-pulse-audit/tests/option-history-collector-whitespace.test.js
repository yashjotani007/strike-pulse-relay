'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../../option-history-v2/relay/option-history-v2-collector.js'), 'utf8');
const moduleStub = { exports: {} };
vm.runInNewContext(source, {
  module: moduleStub,
  exports: moduleStub.exports,
  require: name => {
    if (name === './option-history-v2-client') return {};
    throw new Error('Unexpected module dependency in collector fixture: ' + name);
  }
});
const { makeSnapshotRows } = moduleStub.exports;

test('whitespace-only NSE option fields remain unavailable', () => {
  const rows = makeSnapshotRows({
    success: true,
    symbol: 'NIFTY',
    expiry: '2026-12-31',
    spot: '  ',
    rows: [
      { strike: '25000', ce: { ltp: '101.5', oi: ' ', oiChange: '\t', volume: '\n', iv: ' ', bid: ' ', ask: ' ' }, pe: { ltp: '99.5', oi: null } },
      { strike: '25050', ce: { oi: 0 }, pe: { oi: 5 } }
    ]
  }, 'NIFTY');
  const ce = rows.find(x => x.strike === 25000 && x.option_type === 'CE');
  assert.ok(ce);
  assert.equal(ce.premium, 101.5);
  assert.equal(ce.oi, null);
  assert.equal(ce.oi_change, null);
  assert.equal(ce.volume, null);
  assert.equal(ce.iv, null);
  assert.equal(ce.bid, null);
  assert.equal(ce.ask, null);
  assert.equal(ce.spread, null);
  assert.equal(ce.spot, null);
});

test('explicit zero and valid numeric option fields are preserved', () => {
  const rows = makeSnapshotRows({
    success: true,
    symbol: 'NIFTY',
    expiry: '2026-12-31',
    spot: 0,
    rows: [
      { strike: 25000, ce: { oi: 0, volume: '0', ltp: 12.25 }, pe: { oi: 5, volume: 20, ltp: 10 } },
      { strike: 25050, ce: { oi: 2 }, pe: { oi: 3 } }
    ]
  }, 'NIFTY');
  const ce = rows.find(x => x.strike === 25000 && x.option_type === 'CE');
  assert.equal(ce.oi, 0);
  assert.equal(ce.volume, 0);
  assert.equal(ce.premium, 12.25);
  assert.equal(ce.spot, 0);
});
