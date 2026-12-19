'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

test('catalogue normalizes index aliases, derivative contract suffixes and names', async t => {
  const originalFetch = global.fetch;
  const modulePath = path.resolve(__dirname, '../option-history-v2/relay/universal-asset-catalog.js');
  delete require.cache[modulePath];

  const masters = {
    NSE_CM: {
      'NSE:NIFTY 50-INDEX': { exSymbol: 'NIFTY 50', symbolDesc: 'NIFTY 50', tradeStatus: 1 },
      'NSE:NIFTY BANK-INDEX': { exSymbol: 'NIFTY BANK', symbolDesc: 'NIFTY BANK', tradeStatus: 1 },
      'NSE:RELIANCE-EQ': { exSymbol: 'RELIANCE-EQ', symbolDesc: 'Reliance   Industries', tradeStatus: 1 }
    },
    NSE_FO: {
      'NSE:NIFTY26DEC25000CE': { exSymbol: 'NIFTY26DEC25000CE', symbolDesc: 'NIFTY 26 DEC 25000 CE', tradeStatus: 1 },
      'NSE:BANKNIFTY26D55000PE': { exSymbol: 'BANKNIFTY26D55000PE', symbolDesc: 'BANKNIFTY 26 D 55000 PE', tradeStatus: 1 }
    }
  };

  global.fetch = async url => {
    const match = String(url).match(/sym_details\\/([^/]+)_sym_master\\.json$/);
    const id = match?.[1];
    const data = masters[id] || {};
    return { ok: true, json: async () => data };
  };
  t.after(() => {
    global.fetch = originalFetch;
    delete require.cache[modulePath];
  });

  const catalogue = require(modulePath);
  const result = await catalogue.search('NIFTY', 100);
  assert.equal(result.success, true);
  assert.ok(result.symbols.some(x => x.symbol === 'NIFTY' && x.instrumentType === 'INDEX'));
  assert.ok(result.symbols.some(x => x.symbol === 'BANKNIFTY' && x.instrumentType === 'INDEX'));
  assert.ok(result.symbols.some(x => x.symbol === 'NIFTY' && x.segment.includes('F&O')));
  assert.ok(result.symbols.some(x => x.symbol === 'BANKNIFTY' && x.segment.includes('F&O')));

  const reliance = await catalogue.search('RELIANCE', 100);
  assert.equal(reliance.symbols.find(x => x.symbol === 'RELIANCE')?.name, 'Reliance Industries');
});
