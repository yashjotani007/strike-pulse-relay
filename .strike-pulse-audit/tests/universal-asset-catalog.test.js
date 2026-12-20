'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { __test } = require('../../option-history-v2/relay/universal-asset-catalog');

const FO = { segment: 'F&O' };
const CASH = { segment: 'CASH', exchange: 'NSE', type: 'EQUITY' };

test('strips monthly derivative expiry from the contract symbol', () => {
  assert.equal(__test.baseSymbol('NIFTY26DEC25000CE', { exSymbol: 'NIFTY26DEC25000CE' }, FO), 'NIFTY');
});

test('strips weekly derivative expiry from the contract symbol', () => {
  assert.equal(__test.baseSymbol('BANKNIFTY26D1625000CE', { exSymbol: 'BANKNIFTY26D1625000CE' }, FO), 'BANKNIFTY');
});

test('collapses repeated whitespace in underlying symbols', () => {
  assert.equal(__test.baseSymbol('ABC', { underSym: 'ABC   LIMITED' }, CASH), 'ABC LIMITED');
});

test('normalizes NIFTY 50 index aliases to NIFTY', () => {
  const grouped = new Map();
  __test.addMaster({
    'NIFTY-INDEX': { underSym: 'NIFTY 50', exSymbol: 'NIFTY 50', symDetails: 'INDEX NIFTY 50', symbolDesc: 'NIFTY   50' }
  }, CASH, grouped);
  assert.equal(grouped.get('NSE|NIFTY')?.baseSymbol, 'NIFTY');
});

test('normalizes NIFTY BANK index aliases to BANKNIFTY', () => {
  const grouped = new Map();
  __test.addMaster({
    'NIFTY-BANK-INDEX': { underSym: 'NIFTY BANK', exSymbol: 'NIFTY BANK', symDetails: 'INDEX NIFTY BANK' }
  }, CASH, grouped);
  assert.equal(grouped.get('NSE|BANKNIFTY')?.baseSymbol, 'BANKNIFTY');
});
