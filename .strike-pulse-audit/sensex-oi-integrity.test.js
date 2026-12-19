'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { summarize } = require('./sensex-oi-integrity');

test('complete source OI preserves totals, PCR and Max Pain', () => {
  const rows = [
    { strike: 100, ce: { oi: 10 }, pe: { oi: 30 } },
    { strike: 110, ce: { oi: 20 }, pe: { oi: 40 } }
  ];
  assert.deepEqual(summarize(rows), {
    callOI: 30, putOI: 70, pcr: 70 / 30, maxPain: 110
  });
});

test('missing CE OI remains unavailable and blocks derived metrics', () => {
  const rows = [
    { strike: 100, ce: { oi: null }, pe: { oi: 30 } },
    { strike: 110, ce: { oi: 20 }, pe: { oi: 40 } }
  ];
  assert.deepEqual(summarize(rows), {
    callOI: null, putOI: 70, pcr: null, maxPain: null
  });
});

test('missing PE OI remains unavailable and blocks derived metrics', () => {
  const rows = [
    { strike: 100, ce: { oi: 10 }, pe: { oi: 30 } },
    { strike: 110, ce: { oi: 20 }, pe: { oi: null } }
  ];
  assert.deepEqual(summarize(rows), {
    callOI: 30, putOI: null, pcr: null, maxPain: null
  });
});

test('explicit zero is retained as a real value, not treated as missing', () => {
  const rows = [
    { strike: 100, ce: { oi: 0 }, pe: { oi: 0 } },
    { strike: 110, ce: { oi: 0 }, pe: { oi: 0 } }
  ];
  assert.deepEqual(summarize(rows), {
    callOI: 0, putOI: 0, pcr: null, maxPain: 100
  });
});

test('SENSEX route returns helper PCR unchanged instead of dividing nullable totals', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../sensex-override.js'), 'utf8');
  assert.match(source, /const \\{callOI,putOI,pcr,maxPain\\}=oiSummary;/);
  assert.match(source, /pcr,maxPain/);
  assert.doesNotMatch(source, /pcr:callOI\\?putOI\\/callOI:null/);
});
