'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('market-intelligence-api.js', 'utf8');
const helper = source.match(/function parseDeliveryNumber\(value\)\s*\{[\s\S]*?\n\}/);
assert.ok(helper, 'market-intelligence-api.js must define the tested delivery parser');
const sandbox = {};
vm.runInNewContext(helper[0] + '\nglobalThis.parse = parseDeliveryNumber;', sandbox);
const parse = sandbox.parse;

test('blank and unavailable NSE delivery cells remain null', () => {
  for (const value of [null, undefined, '', '   ', '-', 'NA', 'N/A', 'not-a-number']) {
    assert.equal(parse(value), null, String(value));
  }
});

test('valid quantities, percentages and genuine zero are preserved', () => {
  assert.equal(parse('100,000'), 100000);
  assert.equal(parse('1,234.56'), 1234.56);
  assert.equal(parse('0'), 0);
  assert.equal(parse('0.00'), 0);
  assert.equal(parse('-12'), -12);
});
