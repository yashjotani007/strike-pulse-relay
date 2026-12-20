'use strict';
const assert = require('node:assert/strict');
const { isOptionContract } = require('./universal-asset-catalog');

const cases = [
  ['compact NSE call symbol', 'NSE:RELIANCE26JUN2500CE', {}, true],
  ['compact NSE put symbol', 'NSE:RELIANCE26JUN2500PE', {}, true],
  ['descriptor call suffix', 'NSE:INFY26JUN1500', { symbolDesc: 'INFY 25 JUN 2026 1500 CE' }, true],
  ['FYERS optType call', 'NSE:TCS26JUN3500', { optType: 'CE' }, true],
  ['FYERS optType put', 'NSE:INFY26JUN1500', { optType: 'PE' }, true],
  ['other FYERS optType is not an option', 'NSE:RELIANCE26JUNFUT', { optType: 'XX' }, false],
  ['legacy explicit option type', 'NSE:TCS26JUN3500', { optionType: 'PE' }, true],
  ['future contract is not an option', 'NSE:RELIANCE26JUNFUT', { symbolDesc: 'RELIANCE 25 JUN 2026 FUT' }, false],
  ['cash equity is not an option', 'NSE:RELIANCE-EQ', { symbolDesc: 'Reliance Industries' }, false]
];
for (const [label, key, row, expected] of cases) {
  assert.equal(isOptionContract(key, row), expected, label);
}
console.log('Option contract detection:', cases.length, 'cases passed');
