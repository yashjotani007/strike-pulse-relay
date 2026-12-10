/* Strike Pulse Chart Terminal — isolated chart engine
 * Uses the existing /api/market-analysis/chart endpoint.
 * No synthetic candles; unavailable provider fields remain unavailable.
 */
(() => {
  'use strict';
  function boot() {
  if (window.__SP_CHART_ENGINE_V1__) return;
  const root = document.querySelector('#sp-chart-page');
  if (!root) return;
  // Remove any stale message left by the permanent loader before async imports begin.
  root.querySelectorAll('.spc-loader-status').forEach(el => el.remove());
  window.__SP_CHART_ENGINE_V1__ = true;

  // Remove loader text even if another page script inserts it after engine startup.
  const loaderObserver = new MutationObserver(() => {
    root.querySelectorAll('.spc-loader-status').forEach(node => node.remove());
    syncTimeframeUI();
  });
  loaderObserver.observe(root, { childList: true, subtree: true, characterData: true });

  const API = 'https://strike-pulse-relay.onrender.com/api/market-analysis/chart';
  const state = {
    symbol: 'NIFTY',
    range: '1mo',
    interval: '1d',
    type: 'candlestick',
    candles: [],
    chart: null,
    series: [],
    library: null,
    busy: false,
    pendingLoad: false
  };
  const $ = (selector) => root.querySelector(selector);
  const number = (v) => v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
  const format = (v, digits = 2) => number(v) == null ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: digits });
  const escapeText = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const intervals = {
    '1m': ['1d', '1m'], '5m': ['5d', '5m'], '15m': ['5d', '15m'],
    '30m': ['1mo', '30m'], '1h': ['1mo', '60m'], '1d': ['1y', '1d'], '1w': ['5y', '1wk']
  };

  function status(message, error = false) {
    // The permanent loader owns a separate status node. Once the engine is
    // running, remove that node so it cannot remain beside the live data status.
    root.querySelectorAll('.spc-loader-status').forEach(node => node.remove());
    let el = $('.spc-engine-status');
    if (!el) {
      el = document.createElement('div');
      el.className = 'spc-engine-status';
      el.setAttribute('role', 'status');
      const toolbar = $('.spc-chart-toolbar') || $('.spc-chart-panel');
      if (toolbar) toolbar.insertAdjacentElement('afterend', el);
    }
    if (!el) return;
    el.textContent = message;
    el.style.cssText = 'padding:7px 10px;font-size:11px;color:' + (error ? '#b42318' : '#64748b') + ';background:' + (error ? '#fff5f4' : '#f8fafc') + ';border-bottom:1px solid #e2e8f0;';
    syncTimeframeUI();
  }

  function syncTimeframeUI() {
    const labels = { '1m':'1m', '5m':'5m', '15m':'15m', '30m':'30m', '60m':'1h', '1h':'1h', '1d':'1d', '1wk':'1w' };
    const wanted = labels[state.interval];
    if (!wanted) return;
    root.querySelectorAll('.spc-timeframes button').forEach(button => {
      const key = (button.dataset.interval || button.dataset.timeframe || button.textContent || '').trim().toLowerCase().replace(/\s+/g, '');
      const normalized = ({'1h':'1h','1d':'1d','1w':'1w'})[key] || key;
      const active = normalized === wanted;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function cleanSymbol(value) {
    const s = String(value || '').trim().toUpperCase().replace(/\.NS$/, '').replace(/\s+/g, '');
    return /^[A-Z0-9][A-Z0-9&-]{0,24}$/.test(s) ? s : null;
  }

  function calculateEMA(values, period) {
    const k = 2 / (period + 1);
    let previous = null;
    return values.map(value => {
      if (!Number.isFinite(value)) return null;
      previous = previous == null ? value : value * k + previous * (1 - k);
      return previous;
    });
  }

  function chartData(candles) {
    const rows = candles.filter(c => {
      const t = number(c.timestamp);
      if (t == null || t <= 0 || ![c.open, c.high, c.low, c.close].every(v => number(v) != null)) return false;
      const open = Number(c.open), high = Number(c.high), low = Number(c.low), close = Number(c.close);
      const volume = number(c.volume);
      return open > 0 && high > 0 && low > 0 && close > 0 &&
        high >= Math.max(open, close) && low <= Math.min(open, close) &&
        high >= low && (volume == null || volume >= 0);
    }).map(c => ({
      time: Math.floor(Number(c.timestamp) / 1000),
      open: Number(c.open), high: Number(c.high), low: Number(c.low), close: Number(c.close),
      volume: number(c.volume)
    })).sort((a, b) => a.time - b.time);
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].time === rows[i - 1].time) throw new Error('Provider returned duplicate candle timestamps; chart data was rejected.');
    }
    return rows;
  }

  async function load() {
    if (state.busy) { state.pendingLoad = true; return; }
    state.busy = true;
    status('Fetching historical market candles…');
    try {
      const url = new URL(API);
      url.searchParams.set('symbol', state.symbol);
      url.searchParams.set('range', state.range);
      url.searchParams.set('interval', state.interval);
      const response = await fetch(url.toString(), { cache: 'no-store', headers: { Accept: 'application/json' } });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || data.success !== true || data.available !== true) {
        throw new Error(data?.error || 'Historical chart data is unavailable (HTTP ' + response.status + ')');
      }
      const rows = chartData(Array.isArray(data.candles) ? data.candles : []);
      if (!rows.length) throw new Error('Provider returned no valid OHLC candles. No estimated candles will be shown.');
      state.candles = rows;
      render(data);
      status('Source: ' + (data.source || 'provider not specified') + ' · ' + rows.length + ' verified candles · ' + state.interval);
    } catch (error) {
      status(error.message || 'Chart data unavailable', true);
      const stage = $('.spc-chart-stage');
      if (stage && !state.chart) stage.innerHTML = '<div class="spc-chart-empty"><strong>Chart data unavailable</strong><p>' + escapeText(error.message || error) + '</p><small>No synthetic or estimated prices are displayed.</small></div>';
    } finally {
      state.busy = false;
      if (state.pendingLoad) {
        state.pendingLoad = false;
        queueMicrotask(() => load());
      }
    }
  }

  function removeChart() {
    if (state.chart) {
      state.chart.remove();
      state.chart = null;
    }
    state.series = [];
  }

  function render(data) {
    const stage = $('.spc-chart-stage');
    if (!stage) throw new Error('Chart stage .spc-chart-stage was not found in the page HTML.');
    if (!state.library) throw new Error('Interactive chart library is not ready.');
    removeChart();
    stage.innerHTML = '';

    const lib = state.library;
    state.chart = lib.createChart(stage, {
      width: Math.max(280, stage.clientWidth || 600),
      height: Math.max(320, stage.clientHeight || 440),
      layout: { background: { color: '#ffffff' }, textColor: '#64748b', fontFamily: 'inherit' },
      grid: { vertLines: { color: '#edf1f6' }, horzLines: { color: '#edf1f6' } },
      rightPriceScale: { borderColor: '#e2e8f0' },
      timeScale: { borderColor: '#e2e8f0', timeVisible: true, secondsVisible: false },
      crosshair: { mode: lib.CrosshairMode?.Normal ?? 0 },
      localization: { locale: 'en-IN' }
    });

    let price;
    if (state.type === 'line') {
      price = state.chart.addSeries(lib.LineSeries, { color: '#2168c5', lineWidth: 2 });
      price.setData(state.candles.map(c => ({ time: c.time, value: c.close })));
    } else if (state.type === 'area') {
      price = state.chart.addSeries(lib.AreaSeries, { lineColor: '#2168c5', topColor: '#2168c533', bottomColor: '#2168c505', lineWidth: 2 });
      price.setData(state.candles.map(c => ({ time: c.time, value: c.close })));
    } else {
      price = state.chart.addSeries(lib.CandlestickSeries, {
        upColor: '#159b65', downColor: '#dc525c', borderVisible: false,
        wickUpColor: '#159b65', wickDownColor: '#dc525c'
      });
      price.setData(state.candles.map(c => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close })));
    }
    state.series.push({ name: 'price', series: price });

    const closes = state.candles.map(c => c.close);
    [9, 20, 50].forEach(period => {
      const line = state.chart.addSeries(lib.LineSeries, {
        color: period === 9 ? '#e5a13a' : period === 20 ? '#2584f4' : '#8b68c8',
        lineWidth: 2, priceLineVisible: false, lastValueVisible: false
      });
      line.setData(calculateEMA(closes, period).map((v, i) => v == null ? null : ({ time: state.candles[i].time, value: v })).filter(Boolean));
      line.applyOptions({ visible: featureState.active.has('ema') });
      state.series.push({ name: 'ema' + period, series: line });
    });

    const volumeRows = state.candles.filter(c => c.volume != null);
    if (volumeRows.length) {
      const volume = state.chart.addSeries(lib.HistogramSeries, {
        priceFormat: { type: 'volume' }, priceScaleId: ''
      });
      volume.setData(volumeRows.map(c => ({
        time: c.time, value: c.volume,
        color: c.close >= c.open ? '#159b6580' : '#dc525c80'
      })));
      volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      state.series.push({ name: 'volume', series: volume });
    }
    state.chart.timeScale().fitContent();
    renderIndicatorFeatures();
    renderLevels();
    ensureCompareUI();
    ensureDrawingUI();
    setupDrawingOverlay();
    const last = state.candles[state.candles.length - 1];
    const priceBlock = $('.spc-price-block strong');
    if (priceBlock) priceBlock.textContent = format(last.close);
    const symbolLabel = $('.spc-symbolbar [data-chart-symbol]');
    if (symbolLabel) symbolLabel.textContent = state.symbol;
    const meta = $('.spc-symbol-meta');
    if (meta) {
      const updated = data.providerTimestamp || data.generatedAt;
      const note = meta.querySelector('[data-chart-updated]');
      if (note) note.textContent = updated ? new Date(updated).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—';
    }
  }

  function selectInterval(button) {
    const raw = (button.dataset.interval || button.dataset.timeframe || button.textContent || '').trim().toLowerCase();
    const key = raw.replace(/\s/g, '');
    const choice = intervals[key];
    if (!choice) return;
    state.range = choice[0];
    state.interval = choice[1];
    root.querySelectorAll('.spc-timeframes button').forEach(b => b.classList.toggle('active', b === button));
    load();
  }

  function prepareControls() {
    root.querySelectorAll('.spc-timeframes button').forEach(button => {
      const key = (button.dataset.interval || button.dataset.timeframe || button.textContent || '').trim().toLowerCase().replace(/\\s/g, '');
      if (!intervals[key]) {
        button.disabled = true;
        button.title = 'This interval is not supported by the connected Yahoo Finance chart API.';
        button.setAttribute('aria-disabled', 'true');
        button.style.opacity = '0.45';
        button.style.cursor = 'not-allowed';
      }
      // Keep the selected UI timeframe aligned with the actual API interval on first load.
      button.classList.toggle('active', key === state.interval);
      button.setAttribute('aria-pressed', String(key === state.interval));
    });
    root.querySelectorAll('.spc-indicatorbar button').forEach(button => {
      const label = (button.dataset.indicator || button.textContent || '').trim().toLowerCase();
      const supported = ['ema','sma','rsi','macd','bollinger','vwap'].some(x => label.includes(x));
      button.disabled = !supported;
      button.title = supported ? 'Toggle ' + label.toUpperCase() : 'This control is not implemented yet.';
      button.setAttribute('aria-disabled', String(!supported));
      button.style.opacity = supported ? '' : '0.45';
      button.style.cursor = supported ? 'pointer' : 'not-allowed';
    });
  }


  const featureState = {
    active: new Set(),
    panelCharts: [],
    compareSymbols: [],
    watchlist: [],
    drawings: [],
    drawingMode: '',
    levelLines: [],
    compareChart: null
  };

  function sma(values, period) {
    return values.map((_, i) => {
      if (i + 1 < period) return null;
      const slice = values.slice(i + 1 - period, i + 1);
      return slice.every(Number.isFinite) ? slice.reduce((a, b) => a + b, 0) / period : null;
    });
  }
  function bollinger(values, period = 20, multiplier = 2) {
    const mid = sma(values, period);
    return {
      mid,
      upper: mid.map((m, i) => {
        if (m == null) return null;
        const slice = values.slice(i + 1 - period, i + 1);
        const variance = slice.reduce((a, v) => a + Math.pow(v - m, 2), 0) / period;
        return m + multiplier * Math.sqrt(variance);
      }),
      lower: mid.map((m, i) => {
        if (m == null) return null;
        const slice = values.slice(i + 1 - period, i + 1);
        const variance = slice.reduce((a, v) => a + Math.pow(v - m, 2), 0) / period;
        return m - multiplier * Math.sqrt(variance);
      })
    };
  }
  function rsi(values, period = 14) {
    const out = Array(values.length).fill(null);
    if (values.length <= period) return out;
    let gain = 0, loss = 0;
    for (let i = 1; i <= period; i++) {
      const d = values[i] - values[i - 1];
      gain += Math.max(0, d); loss += Math.max(0, -d);
    }
    let avgGain = gain / period, avgLoss = loss / period;
    out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    for (let i = period + 1; i < values.length; i++) {
      const d = values[i] - values[i - 1];
      avgGain = (avgGain * (period - 1) + Math.max(0, d)) / period;
      avgLoss = (avgLoss * (period - 1) + Math.max(0, -d)) / period;
      out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    }
    return out;
  }
  function macd(values, fast = 12, slow = 26, signal = 9) {
    const fastLine = calculateEMA(values, fast);
    const slowLine = calculateEMA(values, slow);
    const line = values.map((_, i) => fastLine[i] == null || slowLine[i] == null ? null : fastLine[i] - slowLine[i]);
    const compact = line.filter(Number.isFinite);
    const signalCompact = calculateEMA(compact, signal);
    let j = 0;
    const signalLine = line.map(v => v == null ? null : signalCompact[j++]);
    return { line, signal: signalLine, histogram: line.map((v, i) => v == null || signalLine[i] == null ? null : v - signalLine[i]) };
  }
  function vwap(candles) {
    let pv = 0, volume = 0, session = '';
    return candles.map(c => {
      const day = new Date(c.time * 1000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      if (day !== session) { session = day; pv = 0; volume = 0; }
      if (c.volume == null || c.volume <= 0) return null;
      const typical = (c.high + c.low + c.close) / 3;
      pv += typical * c.volume; volume += c.volume;
      return volume ? pv / volume : null;
    });
  }
  function linePoints(values) {
    return values.map((v, i) => v == null ? null : ({ time: state.candles[i].time, value: v })).filter(Boolean);
  }
  function ensureFeaturePanels() {
    let host = $('#spc-feature-panels');
    if (!host) {
      host = document.createElement('div');
      host.id = 'spc-feature-panels';
      host.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;margin-top:12px;';
      const stage = $('.spc-chart-stage');
      if (stage) stage.insertAdjacentElement('afterend', host);
    }
    return host;
  }
  function destroyFeatureCharts() {
    featureState.panelCharts.forEach(c => { try { c.remove(); } catch (_) {} });
    featureState.panelCharts = [];
    if (featureState.compareChart) { try { featureState.compareChart.remove(); } catch (_) {} featureState.compareChart = null; }
    const host = $('#spc-feature-panels');
    if (host) host.innerHTML = '';
  }
  function makeMiniChart(host, title, values, color, min, max) {
    const panel = document.createElement('section');
    panel.style.cssText = 'min-width:0;border:1px solid #e2e8f0;border-radius:8px;background:#fff;padding:8px;';
    const heading = document.createElement('div');
    heading.textContent = title;
    heading.style.cssText = 'font-size:11px;font-weight:700;color:#334155;margin:0 0 6px;';
    const mount = document.createElement('div');
    mount.style.cssText = 'height:130px;width:100%;';
    panel.append(heading, mount); host.append(panel);
    const chart = state.library.createChart(mount, {
      width: Math.max(220, mount.clientWidth || 280), height: 130,
      layout: { background: { color: '#fff' }, textColor: '#64748b', fontFamily: 'inherit' },
      grid: { vertLines: { visible: false }, horzLines: { color: '#edf1f6' } },
      rightPriceScale: { borderColor: '#e2e8f0' }, timeScale: { visible: false, borderColor: '#e2e8f0' },
      leftPriceScale: { visible: false }
    });
    const series = chart.addSeries(state.library.LineSeries, { color, lineWidth: 2, priceLineVisible: false, lastValueVisible: true });
    series.setData(linePoints(values));
    if (min != null || max != null) series.applyOptions({ autoscaleInfoProvider: () => ({ priceRange: { minValue: min, maxValue: max } }) });
    featureState.panelCharts.push(chart);
  }
  function renderIndicatorFeatures() {
    featureState.panelCharts.forEach(c => { try { c.remove(); } catch (_) {} });
    featureState.panelCharts = [];
    // Remove previous price-overlay indicators before rebuilding them.
    // Without this, toggling SMA/Bollinger/VWAP repeatedly stacks duplicate series.
    const overlayNames = new Set(['sma20', 'bbUpper', 'bbMid', 'bbLower', 'vwap']);
    state.series.filter(item => overlayNames.has(item.name)).forEach(item => {
      try { state.chart.removeSeries(item.series); } catch (_) {}
    });
    state.series = state.series.filter(item => !overlayNames.has(item.name));
    const host = ensureFeaturePanels();
    host.innerHTML = '';
    const closes = state.candles.map(c => c.close);
    const active = featureState.active;
    if (active.has('sma')) {
      const line = state.chart.addSeries(state.library.LineSeries, { color: '#0f9d8a', lineWidth: 2, priceLineVisible: false });
      line.setData(linePoints(sma(closes, 20)));
      state.series.push({ name: 'sma20', series: line });
    }
    if (active.has('bollinger')) {
      const bands = bollinger(closes);
      [['bbUpper', bands.upper, '#8b5cf6'], ['bbMid', bands.mid, '#a78bfa'], ['bbLower', bands.lower, '#8b5cf6']].forEach(([name, values, color]) => {
        const line = state.chart.addSeries(state.library.LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
        line.setData(linePoints(values)); state.series.push({ name, series: line });
      });
    }
    if (active.has('vwap') && ['1m','2m','5m','15m','30m','60m','1h'].includes(state.interval)) {
      const values = vwap(state.candles);
      if (values.some(Number.isFinite)) {
        const line = state.chart.addSeries(state.library.LineSeries, { color: '#d97706', lineWidth: 2, priceLineVisible: false });
        line.setData(linePoints(values)); state.series.push({ name: 'vwap', series: line });
      } else {
        status('VWAP unavailable: provider did not supply usable volume for these candles.', true);
      }
    } else if (active.has('vwap')) {
      status('VWAP is an intraday measure and is disabled on daily/weekly/monthly candles.', true);
    }
    if (active.has('rsi')) makeMiniChart(host, 'RSI (14)', rsi(closes), '#7c3aed', 0, 100);
    if (active.has('macd')) {
      const m = macd(closes);
      makeMiniChart(host, 'MACD (12, 26, 9)', m.line, '#2563eb');
      makeMiniChart(host, 'MACD Signal (9)', m.signal, '#d97706');
    }
    const notes = [];
    if (active.has('macd') && closes.length < 35) notes.push('MACD needs a longer history (approximately 35 candles) before a signal line can be displayed.');
    if (active.has('ema') && closes.length < 50) notes.push('EMA 50 will appear after at least 50 candles are available.');
    if (active.has('bollinger') && closes.length < 20) notes.push('Bollinger Bands need at least 20 candles.');
    if (active.has('vwap') && !['1m','2m','5m','15m','30m','60m','1h'].includes(state.interval)) notes.push('VWAP is an intraday measure and is not calculated on daily/weekly/monthly candles.');
    if (active.has('vwap') && ['1m','2m','5m','15m','30m','60m','1h'].includes(state.interval) && !vwap(state.candles).some(Number.isFinite)) notes.push('VWAP unavailable: no usable positive volume was supplied by the provider.');
    if (notes.length) {
      const note = document.createElement('div'); note.textContent = notes.join(' ');
      note.style.cssText = 'grid-column:1/-1;padding:7px 9px;border:1px solid #e2e8f0;border-radius:6px;background:#f8fafc;color:#64748b;font-size:10px;line-height:1.5;';
      host.append(note);
    }
  }

  function renderWatchlist() {
    let box = $('#spc-watchlist-feature');
    if (!box) {
      box = document.createElement('section'); box.id = 'spc-watchlist-feature';
      box.style.cssText = 'margin-top:12px;padding:10px;border:1px solid #e2e8f0;border-radius:8px;background:#fff;';
      const side = $('.spc-sidebar') || $('.spc-chart-panel');
      if (side) side.append(box);
    }
    if (!box) return;
    box.innerHTML = '<div style="font-size:12px;font-weight:700;margin-bottom:8px;color:#24364b;">Watchlist</div><div style="display:flex;gap:6px;margin-bottom:8px;"><input data-spc-watch-input placeholder="Symbol e.g. RELIANCE" aria-label="Watchlist symbol" style="min-width:0;flex:1;padding:7px;border:1px solid #dbe2ea;border-radius:6px;font-size:12px;"><button type="button" data-spc-watch-add style="padding:7px 10px;border:0;border-radius:6px;background:#2168c5;color:#fff;">Add</button></div><div data-spc-watch-items style="display:flex;flex-wrap:wrap;gap:6px;"></div>';
    const items = box.querySelector('[data-spc-watch-items]');
    featureState.watchlist.forEach(symbol => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = symbol;
      b.dataset.symbol = symbol; b.style.cssText = 'padding:5px 8px;border:1px solid #dbe2ea;border-radius:6px;background:#f8fafc;color:#24364b;font-size:11px;';
      items.append(b);
    });
  }
  function loadWatchlist() {
    try {
      const saved = JSON.parse(localStorage.getItem('sp-chart-watchlist-v1') || '[]');
      featureState.watchlist = Array.isArray(saved) ? saved.map(cleanSymbol).filter(Boolean).slice(0, 30) : [];
    } catch (_) { featureState.watchlist = []; }
    renderWatchlist();
  }
  function addWatchSymbol(value) {
    const symbol = cleanSymbol(value);
    if (!symbol) return status('Enter a valid watchlist symbol.', true);
    if (!featureState.watchlist.includes(symbol) && featureState.watchlist.length < 30) featureState.watchlist.push(symbol);
    try { localStorage.setItem('sp-chart-watchlist-v1', JSON.stringify(featureState.watchlist)); } catch (_) {}
    renderWatchlist();
  }

  function renderLevels() {
    featureState.levelLines.forEach(line => { try { state.series.find(x => x.name === 'price')?.series.removePriceLine(line); } catch (_) {} });
    featureState.levelLines = [];
    const row = $('.spc-level-row');
    if (row) row.innerHTML = '';
    const candles = state.candles;
    const pivots = [];
    for (let i = 2; i < candles.length - 2; i++) {
      const high = candles[i].high, low = candles[i].low;
      if (high > candles[i-1].high && high > candles[i-2].high && high > candles[i+1].high && high > candles[i+2].high) pivots.push({ type: 'Resistance', price: high });
      if (low < candles[i-1].low && low < candles[i-2].low && low < candles[i+1].low && low < candles[i+2].low) pivots.push({ type: 'Support', price: low });
    }
    const latest = candles[candles.length - 1].close;
    const nearest = pivots.sort((a,b) => Math.abs(a.price-latest)-Math.abs(b.price-latest)).slice(0,4);
    const priceSeries = state.series.find(x => x.name === 'price')?.series;
    if (!priceSeries || !nearest.length) {
      if (row) row.textContent = 'Insufficient candle history to calculate swing levels.';
      return;
    }
    nearest.forEach(item => {
      const line = priceSeries.createPriceLine({ price: item.price, color: item.type === 'Resistance' ? '#dc525c' : '#159b65', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: item.type });
      featureState.levelLines.push(line);
      if (row) {
        const chip = document.createElement('span'); chip.textContent = item.type + ' · ' + format(item.price);
        chip.style.cssText = 'display:inline-block;margin:3px 6px 3px 0;padding:4px 7px;border-radius:5px;background:#f8fafc;border:1px solid #e2e8f0;font-size:10px;color:#334155;';
        row.append(chip);
      }
    });
  }

  function ensureCompareUI() {
    let box = $('#spc-compare-feature');
    if (!box) {
      box = document.createElement('section'); box.id = 'spc-compare-feature';
      box.style.cssText = 'margin-top:12px;padding:10px;border:1px solid #e2e8f0;border-radius:8px;background:#fff;';
      const host = ensureFeaturePanels();
      host.insertAdjacentElement('afterend', box);
    }
    if (!box) return;
    box.innerHTML = '<div style="font-size:12px;font-weight:700;color:#24364b;margin-bottom:7px;">Compare symbols (indexed to 100)</div><div style="display:flex;gap:6px;"><input data-spc-compare-input placeholder="RELIANCE, TCS" aria-label="Symbols to compare" style="min-width:0;flex:1;padding:7px;border:1px solid #dbe2ea;border-radius:6px;font-size:12px;"><button type="button" data-spc-compare-run style="padding:7px 10px;border:0;border-radius:6px;background:#2168c5;color:#fff;">Compare</button></div><div data-spc-compare-chart style="height:210px;margin-top:8px;"></div>';
  }
  async function runComparison() {
    const input = $('#spc-compare-feature [data-spc-compare-input]');
    const symbols = [...new Set(String(input?.value || '').split(',').map(cleanSymbol).filter(Boolean))].slice(0,4);
    if (symbols.length < 2) return status('Enter at least two valid comma-separated symbols to compare.', true);
    const mount = $('#spc-compare-feature [data-spc-compare-chart]');
    if (!mount) return;
    status('Loading comparison candles…');
    try {
      const results = await Promise.all(symbols.map(async symbol => {
        const url = new URL(API); url.searchParams.set('symbol', symbol); url.searchParams.set('range', state.range); url.searchParams.set('interval', state.interval);
        const response = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' } });
        const data = await response.json();
        if (!response.ok || data?.success !== true || data?.available !== true) throw new Error(symbol + ': data unavailable');
        const rows = chartData(data.candles || []);
        if (!rows.length) throw new Error(symbol + ': no valid candles');
        const base = rows[0].close;
        return { symbol, rows: rows.map(c => ({ time: c.time, value: c.close / base * 100 })) };
      }));
      if (featureState.compareChart) featureState.compareChart.remove();
      featureState.compareChart = state.library.createChart(mount, {
        width: Math.max(240, mount.clientWidth || 400), height: 210,
        layout: { background: { color: '#fff' }, textColor: '#64748b' },
        grid: { vertLines: { color: '#edf1f6' }, horzLines: { color: '#edf1f6' } },
        rightPriceScale: { borderColor: '#e2e8f0' }, timeScale: { borderColor: '#e2e8f0' }
      });
      const palette = ['#2168c5','#159b65','#d97706','#8b5cf6'];
      results.forEach((item,i) => {
        const line = featureState.compareChart.addSeries(state.library.LineSeries, { color: palette[i], lineWidth: 2, title: item.symbol });
        line.setData(item.rows);
      });
      featureState.compareChart.timeScale().fitContent();
      status('Comparison loaded · indexed to 100 at each symbol’s first candle.');
    } catch (error) { status(error.message || 'Comparison unavailable.', true); }
  }

  function ensureDrawingUI() {
    let box = $('#spc-drawing-feature');
    if (!box) {
      box = document.createElement('div'); box.id = 'spc-drawing-feature';
      box.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin:8px 0;';
      const toolbar = $('.spc-drawing-tools') || $('.spc-chart-toolbar');
      if (toolbar) toolbar.append(box);
    }
    if (!box) return;
    box.innerHTML = '<span style="font-size:11px;color:#64748b;align-self:center;">Draw:</span><button type="button" data-spc-draw="horizontal">Horizontal</button><button type="button" data-spc-draw="trend">Trendline</button><button type="button" data-spc-draw="clear">Clear</button>';
    box.querySelectorAll('button').forEach(b => b.style.cssText = 'padding:5px 8px;border:1px solid #dbe2ea;border-radius:6px;background:#fff;color:#334155;font-size:11px;');
  }
  function setupDrawingOverlay() {
    const stage = $('.spc-chart-stage');
    if (!stage || !state.chart) return;
    stage.style.position = 'relative';
    let canvas = stage.querySelector('#spc-drawing-canvas');
    if (!canvas) {
      canvas = document.createElement('canvas'); canvas.id = 'spc-drawing-canvas';
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:5;pointer-events:none;';
      stage.append(canvas);
    }
    const resize = () => {
      const rect = stage.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.floor(rect.width*dpr)); canvas.height = Math.max(1, Math.floor(rect.height*dpr));
      const ctx = canvas.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0); drawCanvas(ctx, rect.width, rect.height);
    };
    const drawCanvas = (ctx,w,h) => {
      ctx.clearRect(0,0,w,h); ctx.strokeStyle = '#2168c5'; ctx.lineWidth = 2;
      featureState.drawings.forEach(d => {
        const x1 = state.chart.timeScale().timeToCoordinate(d.t1), x2 = d.t2 == null ? x1 : state.chart.timeScale().timeToCoordinate(d.t2);
        const y1 = state.series.find(x=>x.name==='price')?.series.priceToCoordinate(d.p1), y2 = d.p2 == null ? y1 : state.series.find(x=>x.name==='price')?.series.priceToCoordinate(d.p2);
        if ([x1,x2,y1,y2].some(v=>v==null || !Number.isFinite(v))) return;
        ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
      });
    };
    canvas._spResize = resize; resize();
    if (!canvas._spRangeBound && state.chart.timeScale().subscribeVisibleLogicalRangeChange) {
      state.chart.timeScale().subscribeVisibleLogicalRangeChange(() => { if (canvas._spResize) canvas._spResize(); });
      canvas._spRangeBound = true;
    }
    if (!canvas._spBound) {
      canvas._spBound = true;
      let first = null;
      canvas.addEventListener('pointerdown', e => {
        if (!featureState.drawingMode) return;
        const rect=canvas.getBoundingClientRect(), x=e.clientX-rect.left, y=e.clientY-rect.top;
        const series=state.series.find(v=>v.name==='price')?.series;
        const time=state.chart.timeScale().coordinateToTime(x), price=series?.coordinateToPrice(y);
        if (time==null || price==null) return;
        if (featureState.drawingMode==='horizontal') {
          featureState.drawings.push({t1:state.candles[0].time,t2:state.candles[state.candles.length-1].time,p1:price,p2:price});
          featureState.drawingMode='';
        } else if (!first) first={time,price};
        else { featureState.drawings.push({t1:first.time,t2:time,p1:first.price,p2:price}); first=null; featureState.drawingMode=''; }
        resize();
        canvas.style.pointerEvents = featureState.drawingMode ? 'auto' : 'none';
      });
    }
    canvas.style.pointerEvents = featureState.drawingMode ? 'auto' : 'none';
  }
  function activateDrawing(mode) {
    featureState.drawingMode = mode;
    setupDrawingOverlay();
    const canvas = $('#spc-drawing-canvas');
    if (canvas) canvas.style.pointerEvents = mode ? 'auto' : 'none';
    status(mode ? 'Drawing mode: ' + mode + ' · click chart to place points.' : 'Drawing tools ready.');
  }


  function bind() {
    prepareControls();
    root.addEventListener('click', event => {
      const timeframe = event.target.closest('.spc-timeframes button');
      if (timeframe) {
        selectInterval(timeframe);
        return;
      }
      const indicator = event.target.closest('.spc-indicatorbar button');
      if (indicator && !indicator.disabled) {
        const label = (indicator.dataset.indicator || indicator.textContent || '').toLowerCase();
        const key = ['bollinger','vwap','sma','rsi','macd'].find(x => label.includes(x));
        if (label.includes('ema')) {
          const visible = !featureState.active.has('ema');
          featureState.active.has('ema') ? featureState.active.delete('ema') : featureState.active.add('ema');
          state.series.filter(x => /^ema(9|20|50)$/.test(x.name)).forEach(item => item.series.applyOptions({ visible }));
          indicator.setAttribute('aria-pressed', String(visible));
          indicator.classList.toggle('active', visible);
        } else if (key) {
          featureState.active.has(key) ? featureState.active.delete(key) : featureState.active.add(key);
          indicator.setAttribute('aria-pressed', String(featureState.active.has(key)));
          indicator.classList.toggle('active', featureState.active.has(key));
          renderIndicatorFeatures(); renderLevels(); setupDrawingOverlay();
        }
        return;
      }
      const watchAdd = event.target.closest('[data-spc-watch-add]');
      if (watchAdd) {
        const input = $('#spc-watchlist-feature [data-spc-watch-input]');
        addWatchSymbol(input?.value); if (input) input.value = ''; return;
      }
      const watchSymbol = event.target.closest('#spc-watchlist-feature [data-symbol]');
      if (watchSymbol) {
        if (state.symbol !== watchSymbol.dataset.symbol) { featureState.drawings = []; featureState.drawingMode = ''; }
        state.symbol = watchSymbol.dataset.symbol;
        const input = $('.spc-symbol-search input'); if (input) input.value = state.symbol;
        load(); return;
      }
      if (event.target.closest('[data-spc-compare-run]')) { runComparison(); return; }
      const draw = event.target.closest('[data-spc-draw]');
      if (draw) {
        const mode = draw.dataset.spcDraw;
        if (mode === 'clear') {
          featureState.drawings = []; featureState.drawingMode = '';
          const canvas = $('#spc-drawing-canvas'); if (canvas?._spResize) canvas._spResize();
          if (canvas) canvas.style.pointerEvents = 'none';
        } else activateDrawing(mode);
        return;
      }
    });

    const input = $('.spc-symbol-search input');
    const searchButton = $('.spc-symbol-search button');
    const runSearch = () => {
      const symbol = cleanSymbol(input?.value);
      if (!symbol) return status('Enter a valid symbol, for example NIFTY or RELIANCE.', true);
      if (symbol !== state.symbol) { featureState.drawings = []; featureState.drawingMode = ''; }
      state.symbol = symbol;
      load();
    };
    searchButton?.addEventListener('click', runSearch);
    input?.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        runSearch();
      }
    });

    root.addEventListener('keydown', event => {
      if (event.target.matches('#spc-watchlist-feature [data-spc-watch-input]') && event.key === 'Enter') {
        event.preventDefault(); addWatchSymbol(event.target.value); event.target.value = '';
      }
      if (event.target.matches('#spc-compare-feature [data-spc-compare-input]') && event.key === 'Enter') {
        event.preventDefault(); runComparison();
      }
    });
    const typeSelect = $('.spc-chart-actions select');
    typeSelect?.addEventListener('change', () => {
      const value = String(typeSelect.value || '').toLowerCase();
      state.type = ['line', 'area'].includes(value) ? value : 'candlestick';
      if (state.candles.length) render({ source: 'cached chart data' });
    });

    let resizeTimer;
    window.addEventListener('resize', () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (state.chart && $('.spc-chart-stage')) state.chart.applyOptions({ width: $('.spc-chart-stage').clientWidth });
      }, 150);
    });
  }

  async function start() {
    bind();
    loadWatchlist();
    ensureDrawingUI();
    try {
      state.library = await import('https://cdn.jsdelivr.net/npm/lightweight-charts@5.0.8/+esm');
      await load();
    } catch (error) {
      status('Chart library could not load: ' + (error.message || error), true);
    }
  }
  start();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();