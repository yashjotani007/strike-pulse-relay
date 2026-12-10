/* Strike Pulse — Permanent Chart Terminal Loader
 * Keep this WordPress URL stable. Update the engine in this repository;
 * this loader remains the single entry point.
 */
(() => {
  'use strict';
  const KEY = '__SP_CHART_TERMINAL_LOADER_V1__';
  if (window[KEY]) return;
  window[KEY] = { status: 'waiting-for-dom', version: '1' };

  const ENGINE_URL = 'https://cdn.jsdelivr.net/gh/yashjotani007/strike-pulse-relay@main/chart-terminal/frontend/chart-engine.js';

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
    if (window.__SP_CHART_ENGINE_V1__) {
      window[KEY].status = 'engine-already-started';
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
        const status = root.querySelector('.spc-loader-status');
        if (status) status.remove();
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
