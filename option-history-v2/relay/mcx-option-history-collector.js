'use strict';
// Opt-in MCX history collector. It never starts unless SP_MCX_HISTORY_COLLECTOR_ENABLED=true.
const history = require('./option-history-v2-client');
const universe = require('./mcx-option-universe');
const mcxChain = require('./mcx-option-chain');
const INTERVAL_MS = 5 * 60 * 1000;
const MAX_CHAIN_AGE_MS = 15 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 2 * 60 * 1000;

// MCX circular 636/2025 (2026) and circular 719/2026 (2027).
// Values describe exchange session availability, not commodity-specific trading hours.
const MCX_HOLIDAY_SESSIONS = Object.freeze({
  // 2026: morning open, evening closed
  '2026-01-01': 'morning-only',
  // 2026: both sessions closed
  '2026-01-26': 'closed',
  '2026-04-03': 'closed',
  '2026-10-02': 'closed',
  '2026-12-25': 'closed',
  // 2026: morning closed, evening open
  '2026-03-03': 'evening-only',
  '2026-03-26': 'evening-only',
  '2026-03-31': 'evening-only',
  '2026-04-14': 'evening-only',
  '2026-05-01': 'evening-only',
  '2026-05-28': 'evening-only',
  '2026-06-26': 'evening-only',
  '2026-09-14': 'evening-only',
  '2026-10-20': 'evening-only',
  '2026-11-10': 'evening-only',
  '2026-11-24': 'evening-only',
  // 2027: morning open, evening closed
  '2027-01-01': 'morning-only',
  // 2027: both sessions closed
  '2027-01-26': 'closed',
  '2027-03-26': 'closed',
  // 2027: morning closed, evening open
  '2027-03-10': 'evening-only',
  '2027-03-22': 'evening-only',
  '2027-04-14': 'evening-only',
  '2027-04-15': 'evening-only',
  '2027-04-19': 'evening-only',
  '2027-05-17': 'evening-only',
  '2027-06-16': 'evening-only',
  // Muhurat timing has not been specified in the published holiday notice.
  '2027-10-29': 'closed'
});
function numberOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function indiaDateParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit',
    day: '2-digit', weekday: 'short', hour: '2-digit',
    minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(now);
  const get = type => parts.find(part => part.type === type)?.value;
  return {
    date: get('year') + '-' + get('month') + '-' + get('day'),
    weekday: get('weekday'),
    minutes: Number(get('hour')) * 60 + Number(get('minute'))
  };
}
function isWinterCloseWindow(date) {
  return date >= '2026-11-02' && date <= '2027-03-12';
}
function marketIsOpen(now = new Date()) {
  const { date, weekday, minutes } = indiaDateParts(now);
  if (!['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(weekday)) return false;
  const holidaySession = MCX_HOLIDAY_SESSIONS[date];
  if (holidaySession === 'closed' || holidaySession === undefined && date === '2027-10-29') return false;
  const morningOpen = holidaySession !== 'evening-only';
  const eveningOpen = holidaySession !== 'morning-only';
  const closeMinutes = isWinterCloseWindow(date) ? 1435 : 1410;
  if (minutes >= 540 && minutes < 1020) return morningOpen;
  if (minutes >= 1020 && minutes < closeMinutes) return eveningOpen;
  return false;
}
function makeSnapshotRows(chain, expectedSymbol) {
  const symbol = String(expectedSymbol || '').trim().toUpperCase();
  if (!/^MCX:[A-Z0-9]{2,24}$/.test(symbol) ||
      !chain || chain.success !== true ||
      String(chain.symbol || '').toUpperCase() !== symbol ||
      chain.source !== 'mcx') {
    throw new Error('MCX option-chain response failed symbol/source validation');
  }
  const expiry = String(chain.expiry || '');
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(expiry) ||
      new Date(expiry + 'T00:00:00Z').toISOString().slice(0, 10) !== expiry) {
    throw new Error('MCX chain expiry is invalid');
  }
  if (!Array.isArray(chain.rows) || chain.rows.length < 2 || chain.rows.length > 1000) {
    throw new Error('MCX strike count outside expected range');
  }
  const output = [];
  for (const strikeRow of chain.rows) {
    const strike = numberOrNull(strikeRow?.strike);
    if (strike === null || strike <= 0) continue;
    for (const [optionType, side] of [['CE', strikeRow.ce], ['PE', strikeRow.pe]]) {
      const bid = numberOrNull(side?.bid), ask = numberOrNull(side?.ask);
      const values = {
        premium: numberOrNull(side?.ltp),
        oi: numberOrNull(side?.oi),
        oi_change: numberOrNull(side?.oiChange),
        volume: numberOrNull(side?.volume),
        iv: numberOrNull(side?.iv),
        bid, ask,
        spread: bid !== null && ask !== null && ask >= bid ? ask - bid : null
      };
      if (!Object.values(values).some(value => value !== null)) continue;
      output.push({
        symbol, expiry, strike, option_type: optionType, ...values,
        spot: numberOrNull(chain.spot), source: 'mcx'
      });
    }
  }
  if (!output.length) throw new Error(symbol + ' MCX chain contained no usable CE/PE values');
  if (output.length > 1500) throw new Error(symbol + ' MCX snapshot exceeds database batch limit');
  return output;
}
function indiaDateKey(now = new Date()) {
  return indiaDateParts(now).date;
}
function selectNextExpiry(item, now = new Date()) {
  const today = indiaDateKey(now);
  // The MCX collector supports OPTFUT only; do not select OPTIDX expiries.
  const expiries = (item?.instrumentType === 'optfut' && Array.isArray(item.expiries) ? item.expiries : [])
    .map(expiry => ({
      iso: String(expiry?.iso || ''),
      request: String(expiry?.request || '')
    }))
    .filter(expiry => /^\\d{4}-\\d{2}-\\d{2}$/.test(expiry.iso) &&
      /^\\d{1,2}(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\\d{4}$/i.test(expiry.request) &&
      expiry.iso >= today)
    .sort((a, b) => a.iso.localeCompare(b.iso));
  return expiries[0] || null;
}
function createCollector(options = {}) {
  const saveHistory = options.history || history;
  const loadUniverse = options.loadUniverse || universe.fetchMCXUniverse;
  const loadChain = options.loadChain || mcxChain.fetchMCXChain;
  const now = options.now || (() => new Date());
  const isOpen = options.marketIsOpen || marketIsOpen;
  const setTimer = options.setInterval || setInterval;
  const clearTimer = options.clearInterval || clearInterval;
  const enabled = options.enabled === true;
  const intervalMs = Number.isFinite(options.intervalMs) && options.intervalMs >= 60000
    ? options.intervalMs : INTERVAL_MS;
  let timer = null, running = false, cursor = 0;
  let lastAttemptAt = null, lastSuccessAt = null, lastSaved = 0;
  let lastSymbol = null, lastExpiry = null, lastError = null;
  async function collectOnce() {
    if (!enabled || running || !saveHistory.enabled() || !isOpen(now())) return {
      skipped: true, reason: !enabled ? 'disabled' : running ? 'already-running' :
        !saveHistory.enabled() ? 'database-disabled' : 'market-closed'
    };
    running = true;
    lastAttemptAt = now().toISOString();
    try {
      const catalogue = await loadUniverse();
      if (!catalogue || catalogue.success !== true || !Array.isArray(catalogue.symbols)) {
        throw new Error('MCX option universe failed validation');
      }
      const symbols = catalogue.symbols.filter(item =>
        item && item.exchange === 'MCX' && item.instrumentType === 'optfut' &&
        /^[A-Z0-9]{2,24}$/.test(String(item.symbol || '')) &&
        selectNextExpiry(item, now())
      );
      if (!symbols.length) throw new Error('No eligible MCX OPTFUT symbols or future expiries');
      const item = symbols[cursor % symbols.length];
      cursor = (cursor + 1) % symbols.length;
      const expiry = selectNextExpiry(item, now());
      const symbol = 'MCX:' + item.symbol;
      lastSymbol = symbol;
      lastExpiry = expiry.iso;
      const chain = await loadChain({
        symbol: item.symbol, expiry: expiry.request, instrumentType: 'optfut'
      });
      const asOnMs = Date.parse(chain?.asOn || '');
      const observedNow = now().getTime();
      if (!Number.isFinite(asOnMs) || observedNow - asOnMs > MAX_CHAIN_AGE_MS || asOnMs - observedNow > MAX_FUTURE_SKEW_MS) {
        throw new Error('MCX chain timestamp missing, stale, or unexpectedly in the future');
      }
      const rows = makeSnapshotRows(chain, symbol);
      const result = await saveHistory.save(rows, now().toISOString());
      if (!result || result.success !== true || Number(result.saved) !== rows.length) {
        throw new Error('PostgreSQL did not confirm the complete MCX snapshot batch');
      }
      lastSaved = Number(result.saved);
      lastSuccessAt = now().toISOString();
      lastError = null;
      return {
        success: true, symbol, expiry: expiry.iso,
        recordsSaved: lastSaved, source: 'mcx'
      };
    } catch (error) {
      lastError = error?.message || 'MCX collector failed';
      return { success: false, error: lastError };
    } finally {
      running = false;
    }
  }
  function start() {
    if (!enabled) return state;
    if (timer) return state;
    if (!saveHistory.enabled()) {
      lastError = 'DATABASE_URL is not configured';
      return state;
    }
    // Deliberately no immediate collection on startup. First possible write is after one interval.
    timer = setTimer(() => { collectOnce().catch(error => {
      lastError = error?.message || 'MCX collector timer failed';
    }); }, intervalMs);
    return state;
  }
  const state = {
    enabled, intervalMs,
    start, collectOnce,
    stop() { if (timer) clearTimer(timer); timer = null; },
    get status() {
      return {
        enabled, running, intervalMs, cursor, lastAttemptAt, lastSuccessAt,
        lastSaved, lastSymbol, lastExpiry, lastError
      };
    }
  };
  return state;
}
const collector = createCollector({
  enabled: String(process.env.SP_MCX_HISTORY_COLLECTOR_ENABLED || '').toLowerCase() === 'true'
});
function start() {
  if (!collector.status.enabled) {
    console.log('[MCX OPTION HISTORY] collector disabled; set SP_MCX_HISTORY_COLLECTOR_ENABLED=true only after review');
    return collector;
  }
  collector.start();
  console.log('[MCX OPTION HISTORY] opt-in collector scheduled', JSON.stringify({
    intervalMs: collector.intervalMs, firstRunAfterInterval: true
  }));
  return collector;
}
module.exports = {
  start, createCollector, makeSnapshotRows, marketIsOpen, selectNextExpiry, indiaDateKey, INTERVAL_MS, MAX_CHAIN_AGE_MS
};
