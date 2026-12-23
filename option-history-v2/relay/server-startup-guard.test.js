'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../../server.js'), 'utf8');
let universeRefreshCalls = 0;
let intervalCalls = 0;
let collectorStartCalls = 0;
const logs = [];

const sandbox = {
  console: {
    log: (...args) => logs.push(args.join(' ')),
    warn: (...args) => logs.push(args.join(' '))
  },
  setTimeout: () => 1,
  setInterval: () => { intervalCalls++; return 2; },
  global: { __SP_LOAD_CHAIN__: () => ({ success: true }) },
  require(request) {
    if (request === './server-original.js') return {};
    if (request === './option-history-v2/relay/option-history-v2-collector.js') {
      return {
        start() {
          collectorStartCalls++;
          return { enabled: false, updateUniverse() { throw new Error('must not update while disabled'); } };
        }
      };
    }
    if (request === './option-history-v2/relay/universal-asset-catalog.js') {
      return { async optionHistoryUniverse() { universeRefreshCalls++; return { success: true, symbols: ['RELIANCE'] }; } };
    }
    return {};
  }
};

(async () => {
  vm.runInNewContext(source, sandbox, { filename: 'server.js' });
  // Allow any accidentally-started async refresh to reach its first awaited call.
  await Promise.resolve();
  assert.equal(collectorStartCalls, 1, 'collector initializes once');
  assert.equal(universeRefreshCalls, 0, 'catalogue is not loaded when collector storage is disabled');
  assert.equal(intervalCalls, 0, 'no four-hour refresh timer is registered when disabled');
  assert.ok(logs.some(line => line.includes('skipping NSE F&O universe refresh')), 'disabled path is logged');
  console.log('Disabled-storage startup guard: 4 assertions passed');
})().catch(error => {
  console.error('Disabled-storage startup guard test failed:', error);
  process.exitCode = 1;
});
