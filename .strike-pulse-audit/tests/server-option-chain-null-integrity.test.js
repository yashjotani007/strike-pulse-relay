'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('server-original.js', 'utf8');
const numLine = source.split('\n').find(line => line.startsWith('const num='));
const sumLine = source.split('\n').find(line => line.startsWith('function sumKnown('));
const painLine = source.split('\n').find(line => line.startsWith('function maxPain('));
assert.ok(numLine && sumLine && painLine, 'expected production helper declarations');

const helpers = vm.runInNewContext(`${numLine}\n${sumLine}\n${painLine}\n({num,sumKnown,maxPain})`);
const { num, sumKnown, maxPain } = helpers;

for (const value of [null, undefined, '', ' ', '\\t', '\\n']) {
  assert.equal(num(value), null, `missing numeric input ${String(value)} remains unavailable`);
}
assert.equal(num(0), 0);
assert.equal(num('0'), 0);
assert.equal(num('12.5'), 12.5);
assert.equal(num(' 12.5 '), 12.5);
assert.equal(num('not-a-number'), null);
assert.equal(num(Infinity), null);

const complete = [
  { ce: { oi: 10, oiChange: 1 }, pe: { oi: 30, oiChange: -1 } },
  { ce: { oi: 20, oiChange: 2 }, pe: { oi: 20, oiChange: -2 } }
];
assert.equal(sumKnown(complete, row => row.ce.oi), 30);
assert.equal(sumKnown(complete, row => row.pe.oi), 50);
assert.equal(sumKnown(complete, row => row.ce.oiChange), 3);
assert.equal(sumKnown([{ ce: { oi: 10 } }, { ce: { oi: null } }], row => row.ce.oi), null);
assert.equal(sumKnown([{ ce: { oi: 10 } }, { ce: { oi: undefined } }], row => row.ce.oi), null);

const painRows = [
  { strike: 90, ce: { openInterest: 10 }, pe: { openInterest: 30 } },
  { strike: 100, ce: { openInterest: 20 }, pe: { openInterest: 20 } },
  { strike: 110, ce: { openInterest: 30 }, pe: { openInterest: 10 } }
];
assert.equal(maxPain(painRows), 100);
assert.equal(maxPain([{ strike: 90, ce: { openInterest: 10 }, pe: { openInterest: null } }]), null);
assert.equal(maxPain([]), null);

assert.match(source, /callOI=sumKnown\(rows,row=>row\.ce\.oi\)/);
assert.match(source, /putOI=sumKnown\(rows,row=>row\.pe\.oi\)/);
assert.match(source, /pcr:callOI!==null&&putOI!==null&&callOI!==0\?putOI\/callOI:null/);
assert.doesNotMatch(source, /row\.ce\.oi\|\|0/);
assert.doesNotMatch(source, /row\.pe\.oi\|\|0/);

console.log('server option-chain nullable integrity: all assertions passed');
