'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('strike-pulse.js', 'utf8');
function extract(name) {
  const match = source.match(new RegExp('function ' + name + '\\(v\\)\\{[^}]+\\}'));
  assert.ok(match, name + ' must remain in the Market Intelligence module');
  return match[0];
}
const sandbox = {};
vm.runInNewContext([
  extract('N'), extract('score'), extract('gauge'),
  'globalThis.api = { N, score, gauge };'
].join('\n'), sandbox);

test('null, undefined and empty market inputs remain unavailable', () => {
  for (const value of [null, undefined, '', '   ', '\\t']) {
    assert.equal(sandbox.api.N(value), null);
    assert.equal(sandbox.api.score(value), null);
    assert.equal(sandbox.api.gauge(value), null);
  }
});

test('genuine numeric zero is preserved as a supplied value', () => {
  assert.equal(sandbox.api.N(0), 0);
  assert.equal(sandbox.api.N('0'), 0);
  assert.equal(sandbox.api.score(0), 50);
  assert.equal(sandbox.api.gauge(0), 0);
});

test('valid score and gauge calculations retain their existing formulas', () => {
  assert.equal(sandbox.api.score(-100), 0);
  assert.equal(sandbox.api.score(100), 100);
  assert.equal(sandbox.api.gauge(5), 0);
  assert.equal(sandbox.api.gauge(30), 100);
});

test('unavailable score is rendered as unavailable, not a neutral 50', () => {
  assert.match(source, /S\('spmi-score',sc==null\?'—':Math\.round\(sc\)\)/);
  assert.match(source, /S\('spmi-final-score',sc==null\?'Unavailable':Math\.round\(sc\)\+'\/100'\)/);
  assert.match(source, /ptr\.style\.display=sc==null\?'none':''/);
  assert.match(source, /g\.style\.display=gv==null\?'none':''/);
});
