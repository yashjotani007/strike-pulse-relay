'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { summarize } = require('./nse-option-oi-integrity');

test('complete OI and OI-change preserve totals and derived metrics', () => {
  const rows = [
    { strike: 100, ce: { oi: 10, oiChange: -2 }, pe: { oi: 30, oiChange: 4 } },
    { strike: 110, ce: { oi: 20, oiChange: 3 }, pe: { oi: 40, oiChange: -1 } }
  ];
  assert.deepEqual(summarize(rows), {
    callOI: 30, putOI: 70, callOIChange: 1, putOIChange: 3,
    pcr: 70 / 30, maxPain: 110
  });
});

test('missing CE OI stays null while complete PE total is retained', () => {
  const rows = [
    { strike: 100, ce: { oi: null, oiChange: 2 }, pe: { oi: 30, oiChange: 4 } },
    { strike: 110, ce: { oi: 20, oiChange: 3 }, pe: { oi: 40, oiChange: -1 } }
  ];
  const result = summarize(rows);
  assert.equal(result.callOI, null);
  assert.equal(result.putOI, 70);
  assert.equal(result.pcr, null);
  assert.equal(result.maxPain, null);
});

test('missing PE OI stays null and cannot create a zero PCR', () => {
  const rows = [
    { strike: 100, ce: { oi: 10, oiChange: 2 }, pe: { oi: 30, oiChange: 4 } },
    { strike: 110, ce: { oi: 20, oiChange: 3 }, pe: { oi: null, oiChange: -1 } }
  ];
  const result = summarize(rows);
  assert.equal(result.callOI, 30);
  assert.equal(result.putOI, null);
  assert.equal(result.pcr, null);
  assert.equal(result.maxPain, null);
});

test('missing OI change does not fabricate a zero change total', () => {
  const rows = [
    { strike: 100, ce: { oi: 10, oiChange: null }, pe: { oi: 30, oiChange: 4 } },
    { strike: 110, ce: { oi: 20, oiChange: 3 }, pe: { oi: 40, oiChange: -1 } }
  ];
  const result = summarize(rows);
  assert.equal(result.callOI, 30);
  assert.equal(result.callOIChange, null);
  assert.equal(result.putOIChange, 3);
});

test('explicit zero remains a valid source value', () => {
  const rows = [
    { strike: 100, ce: { oi: 0, oiChange: 0 }, pe: { oi: 0, oiChange: 0 } },
    { strike: 110, ce: { oi: 0, oiChange: 0 }, pe: { oi: 0, oiChange: 0 } }
  ];
  assert.deepEqual(summarize(rows), {
    callOI: 0, putOI: 0, callOIChange: 0, putOIChange: 0,
    pcr: null, maxPain: 100
  });
});

test('empty or incomplete all-strike rows cannot produce Max Pain', () => {
  assert.equal(summarize([], []).maxPain, null);
  assert.equal(summarize([{ strike: 100, ce: { oi: 1 }, pe: { oi: 1 } }],
    [{ strike: null, ce: { oi: 1 }, pe: { oi: 1 } }]).maxPain, null);
});
