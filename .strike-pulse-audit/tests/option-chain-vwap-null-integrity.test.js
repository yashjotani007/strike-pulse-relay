'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('vwap.js', 'utf8');
const helper = source.match(/function calc\(rows\)\{[^\n]*\}/);
assert.ok(helper, 'vwap.js must define the tested chain calculation');
const sandbox = {};
vm.runInNewContext(helper[0] + '\nglobalThis.calc = calc;', sandbox);

test('missing option LTP is excluded instead of treated as zero', () => {
  const result = sandbox.calc([{ce:{ltp:null,volume:100},pe:{ltp:10,volume:2}}]);
  assert.equal(result.v, 10);
  assert.equal(result.n, 1);
});

test('empty LTP and missing volume are excluded', () => {
  const result = sandbox.calc([{ce:{ltp:'',volume:100},pe:{ltp:20,volume:null}}]);
  assert.equal(Number.isNaN(result.v), true);
  assert.equal(result.n, 0);
});

test('genuine numeric zero remains a valid supplied price', () => {
  const result = sandbox.calc([{ce:{ltp:0,volume:5}}]);
  assert.equal(result.v, 0);
  assert.equal(result.n, 1);
});
