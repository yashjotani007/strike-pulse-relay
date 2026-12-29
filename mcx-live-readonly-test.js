const http = require('node:http');

const state = { status: 'running', startedAt: new Date().toISOString(), finishedAt: null, results: [], error: null };

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.url === '/healthz') {
    res.writeHead(200);
    return res.end(JSON.stringify({ ok: true, status: state.status }));
  }
  if (req.url === '/results' || req.url === '/') {
    res.writeHead(200);
    return res.end(JSON.stringify(state, null, 2));
  }
  res.writeHead(404);
  res.end(JSON.stringify({ error: 'not found' }));
});
server.listen(Number(process.env.PORT || 10000), '0.0.0.0');

async function run() {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    'Accept-Language': 'en-US,en;q=0.9',
    'Referer': 'https://www.mcxindia.com/'
  };
  try {
    const page = await fetch('https://www.mcxindia.com/market-data/option-chain', {
      headers: { ...headers, Accept: 'text/html,application/xhtml+xml' },
      signal: AbortSignal.timeout(20000)
    });
    if (!page.ok) throw new Error('MCX catalogue HTTP ' + page.status);
    const html = await page.text();
    const tags = html.match(/<(?:input|textarea)\\b[^>]*>/gi) || [];
    const tag = tags.find(x => /\\bid\\s*=\\s*["']symbol-data["']/i.test(x));
    if (!tag) throw new Error('MCX #symbol-data field not found');
    const vm = tag.match(/\\bvalue\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))/i);
    let raw = vm ? (vm[1] ?? vm[2] ?? vm[3] ?? '') : '';
    raw = raw.replace(/&quot;|&#0*34;|&#x0*22;/gi, '"')
      .replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>');
    const catalogue = JSON.parse(raw);
    if (!Array.isArray(catalogue)) throw new Error('MCX catalogue is not an array');
    for (const symbol of ['GOLD', 'SILVER', 'CRUDEOIL']) {
      const expiries = [...new Set(catalogue
        .filter(x => String(x.InstrumentName || '').toUpperCase() === 'OPTFUT'
          && String(x.SymbolValue || x.Symbol || '').toUpperCase() === symbol && x.ExpiryDate)
        .map(x => String(x.ExpiryDate).trim().toLowerCase()))].sort();
      if (!expiries.length) {
        state.results.push({ symbol, status: 'FAIL', reason: 'No OPTFUT expiry in live catalogue' });
        continue;
      }
      const expiry = expiries[expiries.length - 1];
      const url = 'https://www.mcxindia.com/GetOptionChain?InstrumentType=optfut&Symbol='
        + encodeURIComponent(symbol) + '&Expiry=' + encodeURIComponent(expiry);
      const response = await fetch(url, {
        headers: { ...headers, Accept: 'application/json, text/javascript, */*; q=0.01',
          'X-Requested-With': 'XMLHttpRequest',
          Referer: 'https://www.mcxindia.com/market-data/option-chain' },
        signal: AbortSignal.timeout(20000)
      });
      const bodyText = await response.text();
      let body;
      try { body = JSON.parse(bodyText); } catch { body = null; }
      if (body && typeof body.d === 'string') {
        try { body = JSON.parse(body.d); } catch { body = null; }
      }
      const rows = Array.isArray(body?.Data) ? body.Data : Array.isArray(body?.data) ? body.data : [];
      const underlying = rows.map(x => Number(x.UnderlyingValue)).find(Number.isFinite);
      const ok = response.ok && body && body.IsSuccess !== false && rows.length >= 2;
      state.results.push({ symbol, expiry, http: response.status, rows: rows.length,
        underlying: Number.isFinite(underlying) ? underlying : null,
        status: ok ? 'PASS' : 'FAIL',
        reason: ok ? undefined : String(body?.Message || bodyText.slice(0, 160) || 'Invalid/empty chain') });
    }
    state.status = state.results.length === 3 && state.results.every(x => x.status === 'PASS') ? 'PASS' : 'FAIL';
  } catch (error) {
    state.status = 'FAIL';
    state.error = String(error?.message || error);
  } finally {
    state.finishedAt = new Date().toISOString();
    console.log('MCX_RENDER_READ_ONLY_RESULTS ' + JSON.stringify(state));
  }
}
run();
