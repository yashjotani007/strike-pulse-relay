/* Strike Pulse Chart Terminal — isolated chart engine
 * Uses the existing /api/market-analysis/chart endpoint.
 * No synthetic candles; unavailable provider fields remain unavailable.
 */
(() => {
  'use strict';
  if (window.__SP_CHART_ENGINE_V1__) return;
  const root = document.querySelector('#sp-chart-page');
  if (!root) return;
  window.__SP_CHART_ENGINE_V1__ = true;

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
    busy: false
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
    return candles.filter(c => {
      const t = number(c.timestamp);
      return t != null && [c.open, c.high, c.low, c.close].every(v => number(v) != null) &&
        Number(c.high) >= Number(c.low);
    }).map(c => ({
      time: Math.floor(Number(c.timestamp) / 1000),
      open: Number(c.open), high: Number(c.high), low: Number(c.low), close: Number(c.close),
      volume: number(c.volume)
    })).sort((a, b) => a.time - b.time);
  }

  async function load() {
    if (state.busy) return;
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
    stage.innerHTML = '';
    removeChart();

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
      line.applyOptions({ visible: false });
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
    });
    root.querySelectorAll('.spc-indicatorbar button').forEach(button => {
      const label = (button.dataset.indicator || button.textContent || '').trim().toLowerCase();
      if (label === 'ema') return;
      button.disabled = true;
      button.title = 'This indicator is not implemented in the current chart engine yet.';
      button.setAttribute('aria-disabled', 'true');
      button.style.opacity = '0.45';
      button.style.cursor = 'not-allowed';
    });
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
      if (indicator) {
        const label = (indicator.dataset.indicator || indicator.textContent || '').toLowerCase();
        const match = label.match(/ema\s*(9|20|50)/);
        if (match) {
          const item = state.series.find(x => x.name === 'ema' + match[1]);
          if (item) {
            const visible = !(indicator.getAttribute('aria-pressed') === 'true');
            item.series.applyOptions({ visible });
            indicator.setAttribute('aria-pressed', String(visible));
            indicator.classList.toggle('active', visible);
          }
        }
      }
    });

    const input = $('.spc-symbol-search input');
    const searchButton = $('.spc-symbol-search button');
    const runSearch = () => {
      const symbol = cleanSymbol(input?.value);
      if (!symbol) return status('Enter a valid symbol, for example NIFTY or RELIANCE.', true);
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
    try {
      state.library = await import('https://cdn.jsdelivr.net/npm/lightweight-charts@5.0.8/+esm');
      await load();
    } catch (error) {
      status('Chart library could not load: ' + (error.message || error), true);
    }
  }
  start();
})();