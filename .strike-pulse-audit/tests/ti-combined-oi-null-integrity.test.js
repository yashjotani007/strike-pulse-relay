'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('public/trading-intelligence-page.js', 'utf8');
const numDecl = source.match(/const num=v=>v==null\|\|v===''\|\|!Number\.isFinite\(Number\(v\)\)\?null:Number\(v\);/);
const helper = source.match(/function combinedOI\(callOI,putOI\)\{[^}]*\}/);
assert.ok(numDecl, 'the page must retain its null-safe numeric parser');
assert.ok(helper, 'the page must define the combined OI helper');

const sandbox = {};
vm.runInNewContext(numDecl[0] + '\n' + helper[0] + '\nglobalThis.combine = combinedOI;', sandbox);
const combine = sandbox.combine;

test('combined OI requires both call and put values', () => {
  assert.equal(combine(100, 200), 300);
  assert.equal(combine(null, 200), null);
  assert.equal(combine(100, null), null);
  assert.equal(combine('', 200), null);
});

test('genuine zero OI remains numeric', () => {
  assert.equal(combine(0, 0), 0);
  assert.equal(combine(0, 12), 12);
});
