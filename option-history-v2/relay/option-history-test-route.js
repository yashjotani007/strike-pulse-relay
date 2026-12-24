'use strict';
const crypto = require('node:crypto');
const { makeSnapshotRows, marketIsOpen } = require('./option-history-v2-collector');

const ALLOWED_SYMBOLS = Object.freeze(['RELIANCE', 'INFY', 'TCS']);
const TOKEN_HEADER = 'x-sp-option-history-test-token';

function tokenMatches(provided, expected) {
  const a = Buffer.from(String(provided || ''), 'utf8');
  const b = Buffer.from(String(expected || ''), 'utf8');
  return a.length >= 32 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createHandler({ loadChain, store, getToken = () => process.env.OPTION_HISTORY_TEST_TOKEN, isMarketOpen = marketIsOpen }) {
  let running = false;
  let consumed = false;

  return async function optionHistoryTestCollect(req, res) {
    const expected = String(getToken() || '');
    if (expected.length < 32) {
      return res.status(503).json({ success: false, error: 'One-shot test route is not configured' });
    }
    if (!tokenMatches(req.get(TOKEN_HEADER), expected)) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    // Do not timestamp and persist a pre-market/after-hours cached chain as a fresh observation.
    if (typeof isMarketOpen !== 'function' || !isMarketOpen()) {
      return res.status(409).json({ success: false, error: 'One-shot collection is available only during the NSE derivatives session' });
    }
    if (running) return res.status(409).json({ success: false, error: 'Test run already in progress' });
    if (consumed) return res.status(409).json({ success: false, error: 'One-shot test already used; rotate the token and restart before another run' });
    if (!store || typeof store.enabled !== 'function' || !store.enabled()) {
      return res.status(503).json({ success: false, error: 'Option History database is unavailable' });
    }
    if (typeof loadChain !== 'function') {
      return res.status(503).json({ success: false, error: 'Live option-chain loader is unavailable' });
    }

    running = true;
    consumed = true;
    const results = [];
    try {
      for (const symbol of ALLOWED_SYMBOLS) {
        try {
          const chain = await loadChain(symbol, null, true);
          const rows = makeSnapshotRows(chain, symbol);
          const observedAt = new Date().toISOString();
          const saved = await store.save(rows, observedAt);
          if (!saved || saved.success !== true || Number(saved.saved) !== rows.length) {
            throw new Error('Database did not confirm the complete snapshot batch');
          }

          const expiry = rows[0].expiry;
          const [ceHistory, peHistory] = await Promise.all([
            store.history({ symbol, expiry, option_type: 'CE', limit: 1000 }),
            store.history({ symbol, expiry, option_type: 'PE', limit: 1000 })
          ]);
          const countAtSaveTime = history => (Array.isArray(history?.points) ? history.points : [])
            .filter(point => Date.parse(point.observed_at) === Date.parse(observedAt)).length;
          const readBackCE = countAtSaveTime(ceHistory);
          const readBackPE = countAtSaveTime(peHistory);
          const expectedCE = rows.filter(row => row.option_type === 'CE').length;
          const expectedPE = rows.filter(row => row.option_type === 'PE').length;
          const verified = readBackCE === expectedCE && readBackPE === expectedPE;
          results.push({
            symbol, expiry, strikes: chain.rows.length, recordsSaved: Number(saved.saved),
            readBackCE, readBackPE, verified
          });
          if (!verified) throw new Error('Saved snapshot read-back count did not match the inserted rows');
        } catch (error) {
          results.push({ symbol, verified: false, error: String(error?.message || 'Snapshot test failed').slice(0, 200) });
        }
      }

      const passed = results.filter(result => result.verified).length;
      return res.status(passed === ALLOWED_SYMBOLS.length ? 200 : 502).json({
        success: passed === ALLOWED_SYMBOLS.length,
        oneShot: true,
        symbolsTested: [...ALLOWED_SYMBOLS],
        passed,
        failed: ALLOWED_SYMBOLS.length - passed,
        results
      });
    } finally {
      running = false;
    }
  };
}

function register(app, dependencies) {
  app.post('/api/option-history/test-collect', createHandler(dependencies));
}

module.exports = { ALLOWED_SYMBOLS, createHandler, register, tokenMatches };
