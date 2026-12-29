'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('market-intelligence-api.js', 'utf8');
const match = source.match(/function parseDeliveryNumber\(value\)\s*\{[^}]+\}/);
assert.ok(match, 'parseDeliveryNumber must remain in the delivery parser');
const parseDeliveryNumber = vm.runInNewContext('(' + match[0].replace(/^function\s+parseDeliveryNumber/, 'function') + ')');

test('blank and absent NSE delivery fields remain unavailable', () => {
  for (const value of [null, undefined, '', '   ', '\t']) {
    assert.equal(parseDeliveryNumber(value), null);
  }
});

test('genuine numeric zero remains a supplied value', () => {
  assert.equal(parseDeliveryNumber(0), 0);
  assert.equal(parseDeliveryNumber('0'), 0);
  assert.equal(parseDeliveryNumber('0.00'), 0);
});

test('valid NSE CSV numeric formatting is preserved', () => {
  assert.equal(parseDeliveryNumber('1,234'), 1234);
  assert.equal(parseDeliveryNumber('12,345.67'), 12345.67);
  assert.equal(parseDeliveryNumber('42.5'), 42.5);
});

test('invalid placeholders do not become zero', () => {
  for (const value of ['-', '--', 'NA', 'null', 'abc']) {
    assert.equal(parseDeliveryNumber(value), null);
  }
});

test('shared live-pressure parser rejects whitespace but preserves percent suffixes', () => {
  const start = source.indexOf('function marketNumber(value) {');
  const end = source.indexOf('\n}', start);
  assert.ok(start >= 0 && end >= 0, 'marketNumber must remain available for live-pressure parsing');
  const helper = source.slice(start, end + 2);
  const marketNumber = vm.runInNewContext('(' + helper + ')');
  for (const value of [null, undefined, '', '   ', '\\t', '\\n']) assert.equal(marketNumber(value), null);
  assert.equal(marketNumber('12.5%'), 12.5);
  assert.equal(marketNumber('1,234.5%'), 1234.5);
  assert.equal(marketNumber('0%'), 0);
  assert.equal(marketNumber(0), 0);
});
