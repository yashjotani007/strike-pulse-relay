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

async function testDynamicOptionHistoryUniverse() {
  const originalFetch = global.fetch;
  const masters = {
    NSE_CM: {
      "NSE:RELIANCE-EQ": {
        exSymbol: "RELIANCE", symDetails: "RELIANCE INDUSTRIES",
        symTicker: "NSE:RELIANCE-EQ", tradeStatus: 1
      }
    },
    NSE_FO: {
      "NSE:RELIANCE26JUN2500CE": {
        optType: "CE", underSym: "RELIANCE",
        symDetails: "RELIANCE 25 JUN 2026 2500 CE", tradeStatus: 1
      },
      "NSE:RELIANCE26JUN2500PE": {
        optType: "PE", underSym: "RELIANCE",
        symDetails: "RELIANCE 25 JUN 2026 2500 PE", tradeStatus: 1
      },
      "NSE:RELIANCE26JUNFUT": {
        optType: "XX", underSym: "RELIANCE",
        symDetails: "RELIANCE 25 JUN 2026 FUT", tradeStatus: 1
      }
    },
    NSE_CD: { "NSE:USDINR26JUNFUT": { optType: "XX", underSym: "USDINR" } },
    NSE_COM: { "NSE:CRUDEOIL26JUNFUT": { optType: "XX", underSym: "CRUDEOIL" } },
    BSE_CM: { "BSE:RELIANCE-A": { exSymbol: "RELIANCE", tradeStatus: 1 } },
    BSE_FO: { "BSE:SENSEX26JUN80000CE": { optType: "CE", underSym: "SENSEX" } },
    MCX_COM: { "MCX:GOLD26JUNFUT": { optType: "XX", underSym: "GOLD" } }
  };

  global.fetch = async url => {
    const match = String(url).match(/\\/(NSE_CM|NSE_FO|NSE_CD|NSE_COM|BSE_CM|BSE_FO|MCX_COM)_sym_master\\.json$/);
    const master = match && match[1];
    if (!master || !masters[master]) throw new Error("Unexpected FYERS master URL: " + url);
    return { ok: true, status: 200, json: async () => masters[master] };
  };

  try {
    const catalog = require("./universal-asset-catalog");
    await catalog.refresh();
    const result = await catalog.optionHistoryUniverse();
    assert.equal(result.success, true, "universe discovery succeeds");
    assert.deepEqual(result.symbols, ["RELIANCE"], "only NSE equity option underlyings enter collector universe");
    assert.equal(result.masters.includes("NSE_FO"), true, "NSE F&O master is confirmed available");
    console.log("Dynamic option-history universe: fixture integration passed");
  } finally {
    global.fetch = originalFetch;
  }
}

testDynamicOptionHistoryUniverse().catch(error => {
  console.error("Dynamic option-history universe fixture failed:", error);
  process.exitCode = 1;
});

