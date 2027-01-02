'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').resolve(__dirname, '../option-history-ui/app.js'), 'utf8');
const match = source.match(/const number=v=>\{[^}]*\};/);
assert.ok(match, 'numeric parser must remain a small auditable helper');
const number = vm.runInNewContext(match[0] + '\nnumber');
test('missing nullable metrics remain unavailable', () => {
  assert.equal(number(null), null);
  assert.equal(number(undefined), null);
  assert.equal(number(''), null);
});
test('explicit numeric zero remains a real value', () => {
  assert.equal(number(0), 0);
  assert.equal(number('0'), 0);
});
test('valid numeric strings are parsed and invalid values stay unavailable', () => {
  assert.equal(number('12.5'), 12.5);
  assert.equal(number('not-a-number'), null);
});
