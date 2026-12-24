'use strict';
const assert = require('node:assert/strict');
const { createHandler, ALLOWED_SYMBOLS, tokenMatches, timestampMs } = require('./option-history-test-route');

const token = 'test-token-value-that-is-at-least-32-chars';
const chainFor = symbol => ({
  success: true, symbol, expiry: '29-Dec-2026', spot: 1500,
  rows: [
    { strike: 1500, ce: { ltp: 10, oi: 100, oiChange: 5, volume: 20 }, pe: { ltp: 11, oi: 110, oiChange: 6, volume: 21 } },
    { strike: 1520, ce: { ltp: 8, oi: 90, oiChange: 4, volume: 18 }, pe: { ltp: 13, oi: 120, oiChange: 7, volume: 22 } }
  ]
});
function response() {
  return {
    statusCode: 200, body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}
(async () => {
  assert.deepEqual(ALLOWED_SYMBOLS, ['RELIANCE', 'INFY', 'TCS']);
  assert.equal(tokenMatches(token, token), true);
  assert.equal(tokenMatches('wrong-token-that-is-also-32-characters', token), false);
  assert.equal(tokenMatches('short', token), false);
  assert.equal(timestampMs(new Date('2026-12-24T03:03:01.685Z')), Date.parse('2026-12-24T03:03:01.685Z'));
  assert.equal(timestampMs('invalid timestamp'), null);

  let loads = 0, saves = 0;
  const store = {
    enabled: () => true,
    async save(rows, observedAt) { saves++; return { success: true, saved: rows.length, observedAt }; },
    async history({ symbol, option_type }) {
      return { success: true, points: Array.from({ length: 2 }, (_, i) => ({
        symbol, option_type, observed_at: new Date(this.lastObservedAt)
      })) };
    }
  };
  store.save = async function(rows, observedAt) {
    saves++; this.lastObservedAt = observedAt;
    return { success: true, saved: rows.length, observedAt };
  };
  const handler = createHandler({
    loadChain: async symbol => { loads++; return chainFor(symbol); },
    store,
    getToken: () => token
  });

  const denied = response();
  await handler({ get: () => 'incorrect-secret' }, denied);
  assert.equal(denied.statusCode, 401);
  assert.equal(loads, 0);

  const ok = response();
  await handler({ get: name => name === 'x-sp-option-history-test-token' ? token : undefined }, ok);
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.body.success, true);
  assert.equal(ok.body.passed, 3);
  assert.equal(ok.body.results.length, 3);
  assert.equal(loads, 3);
  assert.equal(saves, 3);
  assert.equal(ok.body.results.every(item => item.recordsSaved === 4 && item.readBackCE === 2 && item.readBackPE === 2), true);

  const replay = response();
  await handler({ get: () => token }, replay);
  assert.equal(replay.statusCode, 409);
  console.log('One-shot production test route: 15 assertions passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
