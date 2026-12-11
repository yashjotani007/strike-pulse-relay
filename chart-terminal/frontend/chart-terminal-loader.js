/* Strike Pulse — Permanent Chart Terminal Loader
 * Keep this WordPress URL stable. Update the engine in this repository;
 * this loader remains the single entry point and tolerates a legacy direct engine tag.
 */
(() => {
  'use strict';
  const KEY = '__SP_CHART_TERMINAL_LOADER_V1__';
  if (window[KEY]) {
    const existingRoot = document.querySelector('#sp-chart-page');
    existingRoot?.querySelectorAll('.spc-loader-status').forEach(node => node.remove());
    return;
  }
  window[KEY] = { status: 'waiting-for-dom', version: '1' };

  // Read-only diagnostics only; does not touch chart markup or styles.
  window.__SP_CHART_LOADER_DIAGNOSTICS_V1__ = function () {
    return {
      loaderStatus: window[KEY]?.status || 'unknown',
      engineStarted: !!window.__SP_CHART_ENGINE_V1__,
      engineDiagnosticsAvailable: typeof window.__SP_CHART_DIAGNOSTICS_V1__ === 'function',
      engineScripts: [...document.scripts]
        .filter(script => /chart-engine\.js(?:[?#]|$)/i.test(script.src))
        .map(script => ({
          src: script.src,
          injectedByLoader: script.dataset.spChartEngineLoader === '1'
        }))
    };
  };

  const ENGINE_URL = 'https://cdn.jsdelivr.net/gh/yashjotani007/strike-pulse-relay@2f18dbe81c73460e54b4d9fb1f5a8e9c2c746457/chart-terminal/frontend/chart-engine.js';

  function removeLoaderMessages(root) {
    root?.querySelectorAll('.spc-loader-status').forEach(node => node.remove());
  }

  function watchForLateLoaderMessages(root) {
    if (!root || root.__spChartLoaderCleanupObserver) return;
    const observer = new MutationObserver(() => {
      if (window.__SP_CHART_ENGINE_V1__) removeLoaderMessages(root);
    });
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    root.__spChartLoaderCleanupObserver = observer;
  }

  function syncTimeframeWithEngine(root) {
    const message = root?.querySelector('.spc-engine-status')?.textContent || '';
    const match = message.match(/·\s*([0-9]+[a-z]+)\s*$/i);
    if (!match) return;
    const interval = match[1].toLowerCase();
    const labels = { '1m':'1m', '5m':'5m', '15m':'15m', '30m':'30m', '60m':'1h', '1h':'1h', '1d':'1d', '1wk':'1w' };
    const wanted = labels[interval];
    if (!wanted) return;
    root.querySelectorAll('.spc-timeframes button').forEach(button => {
      const label = (button.dataset.interval || button.dataset.timeframe || button.textContent || '').trim().toLowerCase().replace(/\s/g, '');
      const normalized = ({'1h':'1h','1d':'1d','1w':'1w'})[label] || label;
      const active = normalized === wanted;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function showStatus(message, error) {
    const root = document.querySelector('#sp-chart-page');
    if (!root) return;
    let el = root.querySelector('.spc-loader-status');
    if (!el) {
      el = document.createElement('div');
      el.className = 'spc-loader-status';
      el.setAttribute('role', 'status');
      const host = root.querySelector('.spc-chart-toolbar') || root.querySelector('.spc-chart-panel') || root;
      host.insertAdjacentElement('afterend', el);
    }
    el.textContent = message;
    el.style.cssText = 'padding:7px 10px;font-size:11px;color:' + (error ? '#b42318' : '#64748b') + ';background:' + (error ? '#fff5f4' : '#f8fafc') + ';border-bottom:1px solid #e2e8f0;';
  }

  function boot() {
    const root = document.querySelector('#sp-chart-page');
    if (!root) {
      window[KEY].status = 'page-not-found';
      return;
    }
    watchForLateLoaderMessages(root);
    if (window.__SP_CHART_ENGINE_V1__) {
      window[KEY].status = 'engine-already-started';
      removeLoaderMessages(root);
      syncTimeframeWithEngine(root);
      return;
    }
    if (document.querySelector('script[data-sp-chart-engine-loader="1"]')) return;

    window[KEY].status = 'loading-engine';
    showStatus('Loading Strike Pulse Chart Terminal…', false);
    const script = document.createElement('script');
    script.src = ENGINE_URL;
    script.async = true;
    script.dataset.spChartEngineLoader = '1';
    script.onload = () => {
      window[KEY].status = window.__SP_CHART_ENGINE_V1__ ? 'engine-started' : 'engine-script-loaded';
      if (window.__SP_CHART_ENGINE_V1__) {
        removeLoaderMessages(root);
        syncTimeframeWithEngine(root);
      } else {
        showStatus('Chart engine file loaded, but initialization did not start. Check the browser console.', true);
      }
    };
    script.onerror = () => {
      window[KEY].status = 'engine-load-failed';
      showStatus('Chart engine could not load. Please retry after refreshing the page.', true);
    };
    (document.head || document.body).appendChild(script);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
