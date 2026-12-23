'use strict';
const assert = require('node:assert/strict');
const catalog = require('./universal-asset-catalog');

const URL = 'https://public.fyers.in/sym_details/NSE_FO_sym_master.json';

(async () => {
  const response = await fetch(URL, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(30000)
  });
  assert.equal(response.ok, true, 'FYERS NSE_FO master must be reachable');
  const master = await response.json();
  assert.ok(master && typeof master === 'object' && !Array.isArray(master), 'NSE_FO master must be a JSON object');

  const result = catalog.optionUnderlyingsFromFnoMaster(master);
  assert.ok(result.scannedContracts > 1000, 'live NSE_FO master should contain a substantial contract set');
  assert.ok(result.symbols.length >= 50, 'live parser should discover at least 50 equity option underlyings');
  assert.ok(result.symbols.includes('RELIANCE'), 'RELIANCE should be present in NSE equity options');
  assert.ok(result.symbols.includes('INFY'), 'INFY should be present in NSE equity options');

  console.log('LIVE FYERS NSE_FO master verification:', JSON.stringify({
    scannedContracts: result.scannedContracts,
    optionUnderlyings: result.symbols.length,
    sample: result.symbols.slice(0, 12),
    includesRELIANCE: result.symbols.includes('RELIANCE'),
    includesINFY: result.symbols.includes('INFY')
  }));
})().catch(error => {
  console.error('Live FYERS NSE_FO master verification failed:', error);
  process.exitCode = 1;
});
