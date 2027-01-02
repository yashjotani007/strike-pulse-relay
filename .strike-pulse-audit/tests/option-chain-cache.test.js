'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createBoundedTtlCache } = require('../../option-chain-cache');

test('expires entries at the TTL boundary', () => {
  let now = 1000;
  const cache = createBoundedTtlCache({ ttlMs: 5000, maxEntries: 10, now: () => now });
  const value = { success: true, rows: [] };
  cache.set('NIFTY|AUTO|true', value);
  assert.equal(cache.get('NIFTY|AUTO|true'), value);
  now = 5999;
  assert.equal(cache.get('NIFTY|AUTO|true'), value);
  now = 6000;
  assert.equal(cache.get('NIFTY|AUTO|true'), undefined);
  assert.equal(cache.size, 0);
});

test('evicts least-recently-used entries when capacity is reached', () => {
  let now = 0;
  const cache = createBoundedTtlCache({ ttlMs: 5000, maxEntries: 2, now: () => now });
  cache.set('a', 1);
  cache.set('b', 2);
  assert.equal(cache.get('a'), 1);
  cache.set('c', 3);
  assert.equal(cache.get('a'), 1);
  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.get('c'), 3);
  assert.equal(cache.size, 2);
});

test('replacing a key resets its TTL and does not increase size', () => {
  let now = 0;
  const cache = createBoundedTtlCache({ ttlMs: 100, maxEntries: 2, now: () => now });
  cache.set('a', 'old');
  now = 90;
  cache.set('a', 'new');
  assert.equal(cache.size, 1);
  now = 150;
  assert.equal(cache.get('a'), 'new');
  now = 190;
  assert.equal(cache.get('a'), undefined);
});

test('rejects invalid capacity and TTL configuration', () => {
  assert.throws(() => createBoundedTtlCache({ ttlMs: 0 }), /ttlMs/);
  assert.throws(() => createBoundedTtlCache({ maxEntries: 0 }), /maxEntries/);
});
