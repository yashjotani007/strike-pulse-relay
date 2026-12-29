'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('public/oi-analysis.js', 'utf8');
const numberHelper = source.match(/const N=v=>\{[^}]*\};/);
const sumHelper = source.match(/function sumComplete\(rows,side,key\)\{[^}]*\}/);
assert.ok(numberHelper, 'OI page must define the null-safe number parser');
assert.ok(sumHelper, 'OI page must define complete-only aggregation');
const sandbox = {};
vm.runInNewContext(numberHelper[0] + '\n' + sumHelper[0] + '\nglobalThis.N=N;globalThis.sumComplete=sumComplete;', sandbox);

test('missing OI values remain null while genuine zero is preserved', () => {
  assert.equal(sandbox.N(null), null);
  assert.equal(sandbox.N(undefined), null);
  assert.equal(sandbox.N(''), null);
  assert.equal(sandbox.N('   '), null);
  assert.equal(sandbox.N('0'), 0);
  assert.equal(sandbox.N('1,234'), 1234);
  assert.equal(sandbox.N('bad'), null);
});

test('aggregate OI is unavailable when any strike value is missing', () => {
  const rows = [{ce:{oi:100}},{ce:{oi:200}}];
  assert.equal(sandbox.sumComplete(rows,'ce','oi'), 300);
  assert.equal(sandbox.sumComplete([{ce:{oi:100}},{ce:{oi:null}}],'ce','oi'), null);
  assert.equal(sandbox.sumComplete([{ce:{oi:0}},{ce:{oi:0}}],'ce','oi'), 0);
  assert.equal(sandbox.sumComplete([],'ce','oi'), null);
});
