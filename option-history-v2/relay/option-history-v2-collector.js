'use strict';
// Isolated NIFTY option-history collector. Does not modify the live chain response.
const history = require('./option-history-v2-client');
const INTERVAL_MS = 60 * 1000;
const SYMBOL = 'NIFTY';
let running = false, lastAttemptAt = null, lastSuccessAt = null, lastSaved = 0, lastError = null;

function n(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function normalizeExpiry(value) {
  const raw = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const match = raw.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (!match) throw new Error('NSE expiry format is not recognized');
  const months = { Jan:'01', Feb:'02', Mar:'03', Apr:'04', May:'05', Jun:'06', Jul:'07', Aug:'08', Sep:'09', Oct:'10', Nov:'11', Dec:'12' };
  const month = months[match[2]];
  if (!month) throw new Error('NSE expiry month is not recognized');
  return match[3] + '-' + month + '-' + match[1].padStart(2, '0');
}
function marketIsOpen(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(now);
  const get = type => parts.find(part => part.type === type)?.value;
  const minutes = Number(get('hour')) * 60 + Number(get('minute'));
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(get('weekday')) && minutes >= 555 && minutes < 930;
}
function makeSnapshotRows(chain) {
  if (!chain || chain.success !== true || chain.symbol !== SYMBOL) throw new Error('NIFTY option-chain response failed validation');
  const expiry = normalizeExpiry(chain.expiry);
  if (!Array.isArray(chain.rows) || chain.rows.length < 2 || chain.rows.length > 750) {
    throw new Error('NIFTY option-chain strike count is outside the expected range');
  }
  const output = [];
  for (const strikeRow of chain.rows) {
    const strike = n(strikeRow?.strike);
    if (strike === null || strike <= 0) continue;
    for (const [optionType, side] of [['CE', strikeRow.ce], ['PE', strikeRow.pe]]) {
      const bid = n(side?.bid), ask = n(side?.ask);
      const values = {
        premium: n(side?.ltp), oi: n(side?.oi), oi_change: n(side?.oiChange),
        volume: n(side?.volume), iv: n(side?.iv), bid, ask,
        spread: bid !== null && ask !== null ? Math.max(0, ask - bid) : null
      };
      if (!Object.values(values).some(value => value !== null)) continue;
      output.push({
        symbol: SYMBOL, expiry, strike, option_type: optionType, ...values,
        spot: n(chain.spot), source: 'nse'
      });
    }
  }
  if (!output.length) throw new Error('NSE option chain contained no usable CE/PE market values');
  if (output.length > 1500) throw new Error('Snapshot batch exceeds WordPress API limit');
  return output;
}
async function collect(loadChain) {
  if (running || !history.enabled() || !marketIsOpen()) return;
  if (typeof loadChain !== 'function') { lastError = 'Existing NSE option-chain loader is unavailable'; return; }
  running = true;
  lastAttemptAt = new Date().toISOString();
  try {
    const chain = await loadChain(SYMBOL, null, true);
    const rows = makeSnapshotRows(chain);
    const result = await history.save(rows, new Date().toISOString());
    if (!result || result.success !== true || Number(result.saved) < 1) {
      throw new Error('WordPress did not confirm any saved option snapshots');
    }
    lastSaved = Number(result.saved);
    lastSuccessAt = new Date().toISOString();
    lastError = null;
    console.log('[OPTION HISTORY V2] NIFTY snapshot saved', JSON.stringify({
      expiry: rows[0].expiry, strikes: chain.rows.length, recordsSaved: lastSaved,
      observedAt: result.observedAt || lastSuccessAt
    }));
  } catch (error) {
    lastError = error?.message || 'Collector failed';
    console.error('[OPTION HISTORY V2] collection failed:', lastError);
  } finally { running = false; }
}
function start(loadChain) {
  if (global.__SP_OPTION_HISTORY_V2_COLLECTOR__) return global.__SP_OPTION_HISTORY_V2_COLLECTOR__;
  const state = {
    enabled: history.enabled(), intervalMs: INTERVAL_MS, symbol: SYMBOL,
    get status() { return { running, lastAttemptAt, lastSuccessAt, lastSaved, lastError }; }
  };
  global.__SP_OPTION_HISTORY_V2_COLLECTOR__ = state;
  if (!state.enabled) {
    console.log('[OPTION HISTORY V2] collector disabled: SP_HISTORY_URL/SP_HISTORY_KEY not configured');
    return state;
  }
  console.log('[OPTION HISTORY V2] NIFTY collector enabled; interval=60s; market-hours only');
  collect(loadChain);
  setInterval(() => collect(loadChain), INTERVAL_MS);
  return state;
}
module.exports = { start, makeSnapshotRows, marketIsOpen, normalizeExpiry };
