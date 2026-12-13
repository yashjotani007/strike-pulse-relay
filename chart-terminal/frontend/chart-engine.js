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
  const SEARCH_API = 'https://strike-pulse-relay.onrender.com/api/stock-search';
  const state = {
    symbol: 'NIFTY',
    companyName: 'NIFTY 50',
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
    const marketStatus = $('.spc-market-status');
    if (marketStatus) {
      const stateLabel = error ? 'ERROR' : /fetching|loading/i.test(message) ? 'LOADING' : 'CONNECTED';
      const textNode = [...marketStatus.childNodes].find(child => child.nodeType === Node.TEXT_NODE);
      if (textNode) textNode.textContent = ' DATA STATUS: ' + stateLabel;
      else marketStatus.append(document.createTextNode(' DATA STATUS: ' + stateLabel));
      marketStatus.dataset.state = stateLabel.toLowerCase();
    }
    syncTimeframeUI();
  }

  function chartSurfaceColor(element) {
    const color = element ? getComputedStyle(element).backgroundColor : '';
    return color && color !== 'rgba(0, 0, 0, 0)' ? color : '#0b1220';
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


  const symbolSearchMatches = new Map();
  let symbolSearchTimer = null;
  let symbolSearchAbort = null;

  function setupSymbolSearch() {
    const input = $('.spc-symbol-search input');
    if (!input || input.dataset.spcAutocompleteReady === '1') return;
    input.dataset.spcAutocompleteReady = '1';
    input.setAttribute('list', 'spc-symbol-suggestions');
    input.setAttribute('autocomplete', 'off');

    let list = $('#spc-symbol-suggestions');
    if (!list) {
      list = document.createElement('datalist');
      list.id = 'spc-symbol-suggestions';
      input.insertAdjacentElement('afterend', list);
    }

    input.addEventListener('input', () => {
      const query = input.value.trim();
      clearTimeout(symbolSearchTimer);
      if (symbolSearchAbort) symbolSearchAbort.abort();
      list.replaceChildren();
      symbolSearchMatches.clear();
      if (!query) return;
      symbolSearchTimer = setTimeout(async () => {
        const controller = new AbortController();
        symbolSearchAbort = controller;
        try {
          const response = await fetch(SEARCH_API + '?q=' + encodeURIComponent(query), {
            cache: 'no-store',
            headers: { Accept: 'application/json' },
            signal: controller.signal
          });
          if (!response.ok) throw new Error('Stock search HTTP ' + response.status);
          const data = await response.json();
          if (!Array.isArray(data.results)) throw new Error('Invalid stock search response');
          list.replaceChildren();
          data.results.forEach(item => {
            const symbol = cleanSymbol(item.symbol);
            if (!symbol) return;
            const name = String(item.name || symbol);
            symbolSearchMatches.set(symbol, name);
            const option = document.createElement('option');
            option.value = symbol;
            option.label = name + ' · ' + (item.exchange || 'NSE');
            list.appendChild(option);
          });
        } catch (error) {
          if (error.name !== 'AbortError') console.warn('[STRIKE PULSE] Stock suggestions unavailable:', error.message);
        }
      }, 220);
    });
  }

  async function resolveSearchSymbol(value) {
    const symbol = cleanSymbol(value);
    if (!symbol) throw new Error('Enter a valid stock symbol.');
    const indexNames = {
      NIFTY: 'NIFTY 50',
      BANKNIFTY: 'BANK NIFTY',
      FINNIFTY: 'FIN NIFTY',
      SENSEX: 'SENSEX'
    };
    if (indexNames[symbol]) return { symbol, name: indexNames[symbol] };
    if (symbolSearchMatches.has(symbol)) return { symbol, name: symbolSearchMatches.get(symbol) };
    const response = await fetch(SEARCH_API + '?q=' + encodeURIComponent(symbol), {
      cache: 'no-store', headers: { Accept: 'application/json' }
    });
    if (!response.ok) throw new Error('Stock directory search failed (HTTP ' + response.status + ').');
    const data = await response.json();
    const exact = (data.results || []).find(item => cleanSymbol(item.symbol) === symbol);
    if (!exact) throw new Error('No matching NSE stock found for ' + symbol + '. Select a stock from the suggestions.');
    symbolSearchMatches.set(symbol, exact.name || symbol);
    return { symbol, name: exact.name || symbol };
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
      const isFlatZeroVolumeCloseMarker = volume === 0 && open === high && high === low && low === close &&
        new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23'
        }).format(new Date(Math.floor(t / 1000) * 1000)) === '15:30';
      return !isFlatZeroVolumeCloseMarker &&
        open > 0 && high > 0 && low > 0 && close > 0 &&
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
      layout: { background: { color: chartSurfaceColor(stage) }, textColor: 'auto', fontFamily: 'inherit' },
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
    setupDrawingOverlay();
    const last = state.candles[state.candles.length - 1];
    const priceBlock = $('.spc-price-block strong');
    if (priceBlock) priceBlock.textContent = format(last.close);
    const changeBlock = $('#spc-change');
    const previous = state.candles.length > 1 ? state.candles[state.candles.length - 2].close : null;
    if (changeBlock && previous != null && previous !== 0) {
      const delta = last.close - previous;
      changeBlock.textContent = (delta >= 0 ? '+' : '') + format(delta) + ' (' + (delta >= 0 ? '+' : '') + (delta / previous * 100).toFixed(2) + '%)';
    } else if (changeBlock) changeBlock.textContent = 'Change unavailable';
    const metaValues = { OPEN:last.open, HIGH:last.high, LOW:last.low, VOLUME:last.volume };
    $('.spc-symbol-meta')?.querySelectorAll('span').forEach(span => {
      const key = span.textContent.trim().split(/\s+/)[0];
      const value = span.querySelector('b');
      if (value && Object.prototype.hasOwnProperty.call(metaValues, key)) value.textContent = key === 'VOLUME' ? (metaValues[key] == null ? '—' : format(metaValues[key], 0)) : format(metaValues[key]);
    });
    const marketStatus = $('.spc-market-status');
    if (marketStatus) {
      const textNode = [...marketStatus.childNodes].find(child => child.nodeType === Node.TEXT_NODE);
      if (textNode) textNode.textContent = ' DATA STATUS: CONNECTED';
      marketStatus.dataset.state = 'connected';
    }
    let symbolLabel = $('.spc-symbolbar [data-chart-symbol]');
    if (!symbolLabel) {
      symbolLabel = $('.spc-symbolbar h1, .spc-symbolbar h2, .spc-symbolbar h3, .spc-symbolbar strong');
      if (symbolLabel) symbolLabel.dataset.chartSymbol = '1';
    }
    if (symbolLabel) symbolLabel.textContent = state.symbol;
    const meta = $('.spc-symbol-meta');
    if (meta) {
      const updated = data.providerTimestamp || data.generatedAt;
      let note = meta.querySelector('[data-chart-updated]');
      if (!note) {
        note = document.createElement('small');
        note.dataset.chartUpdated = '1';
        note.style.cssText = 'display:block;font-size:10px;opacity:.72;margin-top:2px;';
        meta.append(note);
      }
      note.textContent = updated ? 'Updated: ' + new Date(updated).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Updated: —';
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
      const key = (button.dataset.interval || button.dataset.timeframe || button.textContent || '').trim().toLowerCase().replace(/\s/g, '');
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
    const heikin = [...root.querySelectorAll('.spc-chart-actions select option')].find(option => /heikin/i.test(option.textContent));
    if (heikin) { heikin.disabled = true; heikin.title = 'Heikin Ashi is not implemented in this chart engine yet.'; }
    root.querySelectorAll('.spc-drawing-tools button[title]').forEach(button => {
      const title = button.title.toLowerCase();
      const supported = ['cursor','crosshair','trendline','horizontal line','clear drawings','rectangle','fibonacci','text annotation'].some(x => title.includes(x));
      button.disabled = !supported;
      if (!supported) {
        button.title += ' (not implemented yet)';
        button.setAttribute('aria-disabled','true');
        button.style.opacity = '0.45';
        button.style.cursor = 'not-allowed';
      }
    });
    root.querySelectorAll('.spc-indicatorbar button').forEach(button => {
      const label = (button.dataset.indicator || button.textContent || '').trim().toLowerCase();
      if (/^\\+?\\s*add$/.test(label.replace('＋', '+'))) {
        button.disabled = false;
        button.title = 'Open indicator and feature library';
        button.setAttribute('aria-label', 'Open indicator and feature library');
        button.removeAttribute('aria-disabled');
        button.style.opacity = '';
        button.style.cursor = 'pointer';
        button.dataset.spcFeatureLibrary = '1';
        return;
      }
      const supported = ['ema','sma','rsi','macd','bollinger','vwap'].some(x => label.includes(x));
      button.disabled = !supported;
      button.title = supported ? 'Toggle ' + label.toUpperCase() : 'This control is not implemented yet.';
      button.setAttribute('aria-disabled', String(!supported));
      button.style.opacity = supported ? '' : '0.45';
      button.style.cursor = supported ? 'pointer' : 'not-allowed';
      if (supported) {
        const key = ['bollinger','vwap','sma','rsi','macd','ema'].find(x => label.includes(x));
        const active = !!key && featureState.active.has(key);
        button.setAttribute('aria-pressed', String(active));
        button.classList.toggle('active', active);
      }
    });
  }


  const featureState = {
    active: (() => {
      try {
        const saved = JSON.parse(localStorage.getItem('sp-chart-active-indicators-v1') || '[]');
        const allowed = new Set(['ema','sma','rsi','macd','bollinger','vwap']);
        return new Set(Array.isArray(saved) ? saved.filter(key => allowed.has(key)) : []);
      } catch (_) { return new Set(); }
    })(),
    panelCharts: [],
    compareSymbols: [],
    watchlist: [],
    drawings: [],
    drawingMode: '',
    levelLines: [],
    compareChart: null
  };

  function saveActiveIndicators() {
    try { localStorage.setItem('sp-chart-active-indicators-v1', JSON.stringify([...featureState.active])); } catch (_) {}
  }

  // Read-only browser diagnostic: exposes registered chart series without
  // changing chart state or requiring access to Lightweight Charts internals.
  window.__SP_CHART_DIAGNOSTICS_V1__ = function () {
    const closes = state.candles.map(c => c.close);
    const active = [...featureState.active];
    const bb = bollinger(closes);
    const vw = vwap(state.candles);
    const pointCounts = {
      price: state.candles.length,
      ema9: calculateEMA(closes, 9).filter(Number.isFinite).length,
      ema20: calculateEMA(closes, 20).filter(Number.isFinite).length,
      ema50: calculateEMA(closes, 50).filter(Number.isFinite).length,
      sma20: sma(closes, 20).filter(Number.isFinite).length,
      bbUpper: bb.upper.filter(Number.isFinite).length,
      bbMid: bb.mid.filter(Number.isFinite).length,
      bbLower: bb.lower.filter(Number.isFinite).length,
      vwap: vw.filter(Number.isFinite).length,
      volume: state.candles.filter(c => c.volume != null).length
    };
    const visibility = name => {
      if (/^ema(9|20|50)$/.test(name)) return active.includes('ema');
      if (/^bb(Upper|Mid|Lower)$/.test(name)) return active.includes('bollinger');
      if (name === 'sma20') return active.includes('sma');
      if (name === 'vwap') return active.includes('vwap') && pointCounts.vwap > 0;
      return true;
    };
    const panel = $('#spc-feature-panels');
    return {
      diagnosticVersion: 1,
      symbol: state.symbol,
      interval: state.interval,
      candleCount: state.candles.length,
      chartReady: !!state.chart,
      activeIndicators: active,
      registeredSeries: state.series.map(item => ({
        name: item.name,
        points: pointCounts[item.name] ?? null,
        visible: visibility(item.name)
      })),
      // Read-only VWAP values for independent numerical verification.
      vwapAudit: {
        latestCandleTime: state.candles.length ? state.candles[state.candles.length - 1].time : null,
        lastPlottedValue: (() => { for (let i = vw.length - 1; i >= 0; i--) if (Number.isFinite(vw[i])) return vw[i]; return null; })(),
        lastPlottedCandleTime: (() => { for (let i = vw.length - 1; i >= 0; i--) if (Number.isFinite(vw[i])) return state.candles[i].time; return null; })()
      },
      miniChartCount: featureState.panelCharts.length,
      miniChartTitles: panel ? [...panel.children].map(node => node.firstElementChild?.textContent || node.textContent.trim()).filter(Boolean) : []
    };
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
    const card = [...root.querySelectorAll('.spc-sidebar .spc-card')].find(el => /watchlist/i.test(el.querySelector('h2')?.textContent || ''));
    if (!card) return;
    const input = card.querySelector('.spc-watch-search');
    const items = card.querySelector('.spc-watch-items');
    const add = card.querySelector('.spc-card-heading button');
    if (input) {
      input.dataset.spcWatchInput = '1';
      input.setAttribute('aria-label', 'Add symbol to watchlist');
      input.placeholder = 'Add symbol e.g. RELIANCE';
    }
    if (add) { add.dataset.spcWatchAdd = '1'; add.setAttribute('aria-label', 'Add to watchlist'); }
    if (!items) return;
    items.innerHTML = '';
    featureState.watchlist.forEach(symbol => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:5px;width:100%;margin:3px 0;';
      const select = document.createElement('button');
      select.type = 'button'; select.dataset.symbol = symbol; select.textContent = symbol;
      select.style.cssText = 'flex:1;min-width:0;padding:7px 8px;border:1px solid #e2e8f0;border-radius:6px;background:#f8fafc;color:#24364b;font-size:11px;text-align:left;cursor:pointer;';
      const remove = document.createElement('button');
      remove.type = 'button'; remove.dataset.spcWatchRemove = symbol;
      remove.textContent = '×'; remove.setAttribute('aria-label', 'Remove ' + symbol + ' from watchlist');
      remove.title = 'Remove ' + symbol;
      remove.style.cssText = 'width:28px;min-width:28px;padding:5px;border:1px solid #e2e8f0;border-radius:6px;background:#fff;color:#b42318;font-size:16px;line-height:1;cursor:pointer;';
      row.append(select, remove);
      items.append(row);
    });
  }
  function loadWatchlist() {
    try {
      const saved = JSON.parse(localStorage.getItem('sp-chart-watchlist-v1') || 'null');
      featureState.watchlist = Array.isArray(saved)
        ? saved.map(cleanSymbol).filter(Boolean).slice(0, 30)
        : ['NIFTY','BANKNIFTY','FINNIFTY','SENSEX'];
    } catch (_) { featureState.watchlist = ['NIFTY','BANKNIFTY','FINNIFTY','SENSEX']; }
    try { localStorage.setItem('sp-chart-watchlist-v1', JSON.stringify(featureState.watchlist)); } catch (_) {}
    renderWatchlist();
  }
  function addWatchSymbol(value) {
    const symbol = cleanSymbol(value);
    if (!symbol) return status('Enter a valid watchlist symbol.', true);
    if (!featureState.watchlist.includes(symbol) && featureState.watchlist.length < 30) featureState.watchlist.push(symbol);
    try { localStorage.setItem('sp-chart-watchlist-v1', JSON.stringify(featureState.watchlist)); } catch (_) {}
    renderWatchlist();
  }
  function removeWatchSymbol(value) {
    const symbol = cleanSymbol(value);
    if (!symbol || !featureState.watchlist.includes(symbol)) return;
    featureState.watchlist = featureState.watchlist.filter(item => item !== symbol);
    try { localStorage.setItem('sp-chart-watchlist-v1', JSON.stringify(featureState.watchlist)); } catch (_) {}
    renderWatchlist();
    status(symbol + ' removed from watchlist.');
  }

  function renderLevels() {
    featureState.levelLines.forEach(line => { try { state.series.find(x => x.name === 'price')?.series.removePriceLine(line); } catch (_) {} });
    featureState.levelLines = [];
    const rows = [...root.querySelectorAll('.spc-level-row')];
    const candles = state.candles;
    const priceSeries = state.series.find(x => x.name === 'price')?.series;
    if (!candles.length || !priceSeries) return;
    const last = candles[candles.length - 1];
    const pivot = (last.high + last.low + last.close) / 3;
    const levels = [
      { label:'Resistance 2', price:pivot + (last.high - last.low) },
      { label:'Resistance 1', price:2 * pivot - last.low },
      { label:'Pivot', price:pivot },
      { label:'Support 1', price:2 * pivot - last.high },
      { label:'Support 2', price:pivot - (last.high - last.low) }
    ];
    rows.forEach((row, i) => {
      const value = levels[i];
      if (!value) return;
      const label = row.querySelector('span');
      const output = row.querySelector('b');
      if (label) label.textContent = value.label;
      if (output) output.textContent = format(value.price);
    });
    levels.forEach(item => {
      const resistance = item.label.startsWith('Resistance');
      const line = priceSeries.createPriceLine({
        price:item.price, color:resistance ? '#dc525c' : item.label === 'Pivot' ? '#64748b' : '#159b65',
        lineWidth:1, lineStyle:2, axisLabelVisible:true, title:item.label
      });
      featureState.levelLines.push(line);
    });
  }

  function ensureCompareUI() {
    const card = [...root.querySelectorAll('.spc-sidebar .spc-card')].find(el => /compare/i.test(el.querySelector('h2')?.textContent || ''));
    if (!card) return;
    const inputs = card.querySelectorAll('input');
    const button = card.querySelector('button');
    const result = card.querySelector('.spc-compare-result');
    if (inputs[0]) inputs[0].dataset.spcCompareInput = '1';
    if (inputs[1]) inputs[1].dataset.spcCompareInput = '2';
    if (button) button.dataset.spcCompareRun = '1';
    if (result) { result.dataset.spcCompareChart = '1'; result.style.height = '210px'; result.style.marginTop = '8px'; }
  }
  async function runComparison() {
    const card = [...root.querySelectorAll('.spc-sidebar .spc-card')].find(el => /compare/i.test(el.querySelector('h2')?.textContent || ''));
    const inputs = card ? [...card.querySelectorAll('input')] : [];
    const symbols = [...new Set(inputs.map(input => cleanSymbol(input.value)).filter(Boolean))].slice(0,4);
    if (symbols.length < 2) return status('Enter two valid symbols to compare.', true);
    const mount = card?.querySelector('[data-spc-compare-chart]');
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
      mount.innerHTML = '';
      featureState.compareChart = state.library.createChart(mount, {
        width: Math.max(240, mount.clientWidth || 400), height: 210,
        layout: { background: { color: chartSurfaceColor(mount) }, textColor: 'auto' },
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
    box.innerHTML = '<span style="font-size:11px;color:#64748b;align-self:center;">Draw:</span><button type="button" data-spc-draw="horizontal">Horizontal</button><button type="button" data-spc-draw="trend">Trendline</button><button type="button" data-spc-draw="rectangle">Rectangle</button><button type="button" data-spc-draw="fibonacci">Fibonacci</button><button type="button" data-spc-draw="text">Text</button><button type="button" data-spc-draw="clear">Clear</button>';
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
        if (d.type === 'rectangle') {
          ctx.strokeRect(Math.min(x1,x2), Math.min(y1,y2), Math.abs(x2-x1), Math.abs(y2-y1));
        } else if (d.type === 'fibonacci') {
          const levels = [0,0.236,0.382,0.5,0.618,0.786,1];
          levels.forEach(level => {
            const y = y1 + (y2-y1)*level;
            ctx.beginPath(); ctx.moveTo(Math.min(x1,x2),y); ctx.lineTo(Math.max(x1,x2),y); ctx.stroke();
            ctx.font = '10px sans-serif'; ctx.fillStyle = '#2168c5';
            ctx.fillText((level*100).toFixed(1)+'%', Math.min(x1,x2)+4, y-3);
          });
        } else if (d.type === 'text') {
          ctx.font = '12px sans-serif'; ctx.fillStyle = '#2168c5';
          ctx.fillText(d.text || 'Note', x1+4, y1-5);
        } else {
          ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
        }
      });
    };
    canvas._spResize = resize; resize();
    if (!canvas._spRangeBound && state.chart.timeScale().subscribeVisibleLogicalRangeChange) {
      state.chart.timeScale().subscribeVisibleLogicalRangeChange(() => { if (canvas._spResize) canvas._spResize(); });
      canvas._spRangeBound = true;
    }
    if (!canvas._spBound) {
      canvas._spBound = true;
      let first = null, firstMode = '';
      canvas.addEventListener('pointerdown', e => {
        const mode = featureState.drawingMode;
        if (!mode) return;
        const rect=canvas.getBoundingClientRect(), x=e.clientX-rect.left, y=e.clientY-rect.top;
        const series=state.series.find(v=>v.name==='price')?.series;
        const time=state.chart.timeScale().coordinateToTime(x), price=series?.coordinateToPrice(y);
        if (time==null || price==null) return;
        if (mode !== firstMode) { first = null; firstMode = mode; }
        if (mode === 'horizontal') {
          featureState.drawings.push({type:'horizontal',t1:state.candles[0].time,t2:state.candles[state.candles.length-1].time,p1:price,p2:price});
          featureState.drawingMode='';
        } else if (mode === 'text') {
          const note = window.prompt('Enter chart annotation text:');
          if (note && note.trim()) featureState.drawings.push({type:'text',t1:time,t2:time,p1:price,p2:price,text:note.trim().slice(0,120)});
          featureState.drawingMode='';
        } else if (!first) {
          first={time,price};
        } else {
          const type = mode === 'rectangle' ? 'rectangle' : mode === 'fibonacci' ? 'fibonacci' : 'trend';
          featureState.drawings.push({type,t1:first.time,t2:time,p1:first.price,p2:price});
          first=null; firstMode=''; featureState.drawingMode='';
        }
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


  function showIndicatorLibrary() {
    let modal = $('#spc-indicator-library');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'spc-indicator-library';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', 'Indicator and feature library');
      modal.style.cssText = 'position:fixed;inset:0;z-index:99999;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(2,8,23,.68);';
      modal.innerHTML = '<section style="width:min(420px,100%);max-height:80vh;overflow:auto;background:#0b1730;color:#e8f0ff;border:1px solid #29466f;border-radius:12px;padding:14px;box-shadow:0 18px 55px rgba(0,0,0,.4);"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;"><strong style="font-size:14px;">Indicator &amp; Feature Library</strong><button type="button" data-spc-library-close aria-label="Close library" style="border:0;background:transparent;color:inherit;font-size:22px;cursor:pointer;">×</button></div><p style="font-size:11px;opacity:.75;margin:0 0 10px;">Select an implemented indicator to turn it on or off.</p><div data-spc-library-items style="display:grid;grid-template-columns:1fr 1fr;gap:7px;"></div><div style="margin-top:12px;padding-top:10px;border-top:1px solid #29466f;font-size:10px;opacity:.7;">Additional tools will appear here after implementation. Unsupported features are not simulated.</div></section>';
      root.append(modal);
      modal.addEventListener('click', event => {
        if (event.target === modal || event.target.closest('[data-spc-library-close]')) {
          modal.style.display = 'none';
          return;
        }
        const item = event.target.closest('[data-spc-library-indicator]');
        if (!item) return;
        const key = item.dataset.spcLibraryIndicator;
        const active = !featureState.active.has(key);
        active ? featureState.active.add(key) : featureState.active.delete(key);
        saveActiveIndicators();
        const toolbarButton = [...root.querySelectorAll('.spc-indicatorbar button')].find(button => {
          const label = (button.dataset.indicator || button.textContent || '').toLowerCase();
          return label.includes(key);
        });
        if (toolbarButton) {
          toolbarButton.setAttribute('aria-pressed', String(active));
          toolbarButton.classList.toggle('active', active);
        }
        if (key === 'ema') {
          state.series.filter(x => /^ema(9|20|50)$/.test(x.name)).forEach(x => x.series.applyOptions({ visible: active }));
        } else {
          renderIndicatorFeatures();
          renderLevels();
          setupDrawingOverlay();
        }
        populateIndicatorLibrary();
      });
    }
    populateIndicatorLibrary();
    modal.style.display = 'flex';
  }

  function populateIndicatorLibrary() {
    const host = $('#spc-indicator-library [data-spc-library-items]');
    if (!host) return;
    const items = [
      ['ema','EMA 9 / 20 / 50'],['sma','SMA 20'],['rsi','RSI 14'],
      ['macd','MACD 12 / 26 / 9'],['bollinger','Bollinger Bands'],['vwap','VWAP']
    ];
    host.innerHTML = items.map(([key,label]) => '<button type="button" data-spc-library-indicator="' + key + '" aria-pressed="' + String(featureState.active.has(key)) + '" style="text-align:left;padding:9px;border:1px solid #36547e;border-radius:7px;background:' + (featureState.active.has(key) ? '#173b63' : '#101f3a') + ';color:#e8f0ff;font-size:11px;cursor:pointer;">' + label + '<span style="display:block;font-size:9px;opacity:.7;margin-top:3px;">' + (featureState.active.has(key) ? 'Added · tap to remove' : 'Implemented · tap to add') + '</span></button>').join('');
  }

  function bind() {
    prepareControls();
    root.addEventListener('click', event => {
      const libraryButton = event.target.closest('[data-spc-feature-library]');
      if (libraryButton) { showIndicatorLibrary(); return; }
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
          saveActiveIndicators();
          indicator.setAttribute('aria-pressed', String(featureState.active.has('ema')));
          indicator.classList.toggle('active', featureState.active.has('ema'));
          state.series.filter(x => /^ema(9|20|50)$/.test(x.name)).forEach(item => item.series.applyOptions({ visible }));
          indicator.setAttribute('aria-pressed', String(visible));
          indicator.classList.toggle('active', visible);
        } else if (key) {
          featureState.active.has(key) ? featureState.active.delete(key) : featureState.active.add(key);
          saveActiveIndicators();
          indicator.setAttribute('aria-pressed', String(featureState.active.has(key)));
          indicator.classList.toggle('active', featureState.active.has(key));
          renderIndicatorFeatures(); renderLevels(); setupDrawingOverlay();
        }
        return;
      }
      const watchAdd = event.target.closest('[data-spc-watch-add]');
      if (watchAdd) {
        const input = $('.spc-watch-search');
        addWatchSymbol(input?.value); if (input) input.value = ''; return;
      }
      const watchRemove = event.target.closest('[data-spc-watch-remove]');
      if (watchRemove) { removeWatchSymbol(watchRemove.dataset.spcWatchRemove); return; }
      const watchSymbol = event.target.closest('.spc-sidebar .spc-watch-items [data-symbol]');
      if (watchSymbol) {
        if (state.symbol !== watchSymbol.dataset.symbol) { featureState.drawings = []; featureState.drawingMode = ''; }
        state.symbol = watchSymbol.dataset.symbol;
        const input = $('.spc-symbol-search input'); if (input) input.value = state.symbol;
        load(); return;
      }
      if (event.target.closest('[data-spc-compare-run]')) { runComparison(); return; }
      const legacyTool = event.target.closest('.spc-drawing-tools button[title]');
      if (legacyTool) {
        const title = (legacyTool.title || '').toLowerCase();
        if (title.includes('horizontal')) { activateDrawing('horizontal'); return; }
        if (title.includes('trendline')) { activateDrawing('trend'); return; }
        if (title.includes('rectangle')) { activateDrawing('rectangle'); return; }
        if (title.includes('fibonacci')) { activateDrawing('fibonacci'); return; }
        if (title.includes('text annotation')) { activateDrawing('text'); return; }
        if (title.includes('clear')) {
          featureState.drawings = []; featureState.drawingMode = '';
          const canvas = $('#spc-drawing-canvas'); if (canvas?._spResize) canvas._spResize();
          if (canvas) canvas.style.pointerEvents = 'none';
          return;
        }
        if (title.includes('cursor') || title.includes('crosshair')) {
          featureState.drawingMode = '';
          const canvas = $('#spc-drawing-canvas'); if (canvas) canvas.style.pointerEvents = 'none';
          status('Cursor mode selected.');
          return;
        }
      }
      const draw = event.target.closest('[data-spc-draw]');
      if (draw) {
        const mode = draw.dataset.spcDraw;
        if (mode === 'clear') {
          featureState.drawings = []; featureState.drawingMode = '';
          const canvas = $('#spc-drawing-canvas'); if (canvas?._spResize) canvas._spResize();
          if (canvas) canvas.style.pointerEvents = 'none';
        } else activateDrawing(mode === 'text' ? 'text' : mode);
        return;
      }
    });

    const refreshButton = $('.spc-header-right .spc-btn-primary');
    refreshButton?.addEventListener('click', () => load());
    const input = $('.spc-symbol-search input');
    const searchButton = $('.spc-symbol-search button');
    const runSearch = async () => {
      try {
        const selected = await resolveSearchSymbol(input?.value);
        if (selected.symbol !== state.symbol) { featureState.drawings = []; featureState.drawingMode = ''; }
        state.symbol = selected.symbol;
        state.companyName = selected.name;
        if (input) input.value = selected.symbol;
        load();
      } catch (error) {
        status(error.message || 'Stock search failed.', true);
      }
    };
    setupSymbolSearch();
    searchButton?.addEventListener('click', runSearch);
    input?.addEventListener('change', () => {
      const symbol = cleanSymbol(input.value);
      if (symbol && symbolSearchMatches.has(symbol)) runSearch();
    });
    input?.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        runSearch();
      }
    });

    root.addEventListener('keydown', event => {
      if (event.target.matches('.spc-watch-search') && event.key === 'Enter') {
        event.preventDefault(); addWatchSymbol(event.target.value); event.target.value = '';
      }
      if (event.target.matches('.spc-sidebar .spc-card input[data-spc-compare-input]') && event.key === 'Enter') {
        event.preventDefault(); runComparison();
      }
    });
    const fullscreenButton = [...root.querySelectorAll('.spc-chart-actions button')].find(button =>
      /fullscreen|full screen/i.test((button.title || '') + ' ' + (button.getAttribute('aria-label') || '')) ||
      /⛶|⛶|fullscreen/i.test(button.textContent || '')
    ) || root.querySelector('.spc-chart-actions button:last-of-type');
    if (fullscreenButton) {
      fullscreenButton.setAttribute('aria-label', 'Toggle chart fullscreen');
      fullscreenButton.title = 'Toggle chart fullscreen';
      fullscreenButton.addEventListener('click', async () => {
        const target = $('.spc-chart-panel') || $('.spc-chart-stage');
        try {
          if (document.fullscreenElement) await document.exitFullscreen();
          else if (target?.requestFullscreen) await target.requestFullscreen();
          else status('Fullscreen is not supported by this browser.', true);
        } catch (error) { status('Fullscreen unavailable: ' + (error.message || error), true); }
      });
      document.addEventListener('fullscreenchange', () => {
        fullscreenButton.setAttribute('aria-pressed', String(!!document.fullscreenElement));
      });
    }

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