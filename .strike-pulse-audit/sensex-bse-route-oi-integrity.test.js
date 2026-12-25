'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { summarize } = require('./sensex-oi-integrity');

test('complete BSE source OI retains totals, PCR and Max Pain', () => {
  const rows = [
    { strike: 100, ce: { oi: 10 }, pe: { oi: 30 } },
    { strike: 110, ce: { oi: 20 }, pe: { oi: 40 } }
  ];
  assert.deepEqual(summarize(rows), { callOI: 30, putOI: 70, pcr: 70 / 30, maxPain: 110 });
});

test('missing CE OI remains null and blocks PCR and Max Pain', () => {
  const rows = [
    { strike: 100, ce: { oi: null }, pe: { oi: 30 } },
    { strike: 110, ce: { oi: 20 }, pe: { oi: 40 } }
  ];
  assert.deepEqual(summarize(rows), { callOI: null, putOI: 70, pcr: null, maxPain: null });
});

test('missing PE OI remains null and blocks PCR and Max Pain', () => {
  const rows = [
    { strike: 100, ce: { oi: 10 }, pe: { oi: 30 } },
    { strike: 110, ce: { oi: 20 }, pe: { oi: null } }
  ];
  assert.deepEqual(summarize(rows), { callOI: 30, putOI: null, pcr: null, maxPain: null });
});

test('explicit zero remains valid and is not confused with missing data', () => {
  const rows = [
    { strike: 100, ce: { oi: 0 }, pe: { oi: 0 } },
    { strike: 110, ce: { oi: 0 }, pe: { oi: 0 } }
  ];
  assert.deepEqual(summarize(rows), { callOI: 0, putOI: 0, pcr: null, maxPain: 100 });
});

test('BSE sensex-option-chain route delegates all derived OI metrics to the helper', () => {
  const source = fs.readFileSync(require('node:path').resolve(__dirname, '../server-original.js'), 'utf8');
  assert.match(source, /const oiSummary=require\(["']\.\/\.strike-pulse-audit\/sensex-oi-integrity\.js["']\)\.summarize\(rows\)/);
  assert.match(source, /callOI:oiSummary\.callOI,putOI:oiSummary\.putOI,pcr:oiSummary\.pcr,maxPain:oiSummary\.maxPain/);
  assert.doesNotMatch(source, /const callOI=rows\.reduce\(\(s,x\)=>s\+\(x\.ce\.oi\|\|0\)/);
});
