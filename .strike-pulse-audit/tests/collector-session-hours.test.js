'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (request === './option-history-v2-client' && String(parent?.filename || '').endsWith('/option-history-v2-collector.js')) {
    return { enabled: () => false, save: async () => ({ success:true, saved:0 }) };
  }
  return originalLoad.call(this, request, parent, isMain);
};
let marketIsOpen;
try { ({ marketIsOpen } = require('../../option-history-v2/relay/option-history-v2-collector')); }
finally { Module._load = originalLoad; }

test('NSE derivatives collector opens at 09:15 IST, not during pre-open', () => {
  assert.equal(marketIsOpen(new Date('2026-12-24T03:44:00Z')), false);
  assert.equal(marketIsOpen(new Date('2026-12-24T03:45:00Z')), true);
});

test('collector includes the 15:30–15:44 derivatives interval', () => {
  assert.equal(marketIsOpen(new Date('2026-12-24T10:00:00Z')), true);
  assert.equal(marketIsOpen(new Date('2026-12-24T10:14:59Z')), true);
  assert.equal(marketIsOpen(new Date('2026-12-24T10:15:00Z')), false);
});

test('collector remains closed on weekends', () => {
  assert.equal(marketIsOpen(new Date('2026-12-26T04:00:00Z')), false);
  assert.equal(marketIsOpen(new Date('2026-12-27T04:00:00Z')), false);
});

test('collector remains closed on published NSE F&O holidays', () => {
  assert.equal(marketIsOpen(new Date('2026-12-25T04:00:00Z')), false, 'Christmas 2026');
  assert.equal(marketIsOpen(new Date('2027-01-26T04:00:00Z')), false, 'Republic Day 2027');
  assert.equal(marketIsOpen(new Date('2027-03-10T04:00:00Z')), false, 'Id-Ul-Fitr 2027');
  assert.equal(marketIsOpen(new Date('2027-10-29T04:00:00Z')), false, 'Diwali/Muhurat normal session 2027');
  assert.equal(marketIsOpen(new Date('2026-12-24T04:00:00Z')), true, 'ordinary Thursday session remains open');
});
