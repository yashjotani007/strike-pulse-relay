'use strict';

// Isolated Market Intelligence layer.
// It only adds /api/market-intelligence and does not alter option-chain routes.
const express = require('express');

const ORIGINAL_GET = express.application.get;
const ORIGINAL_USE = express.application.use;
const NSE = 'https://www.nseindia.in';
const YAHOO = 'https://query1.finance.yahoo.com';
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 11.0; Win64; x64) AppleWebKit/537.36 Chrome/134 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
  'Accept': '*/*',
  'Referer': 'https://www.nseindia.in/market-data/live-market-indices'
};

let cookies = '';
let cookieAt = 0;
let last = null;
let lastAt = 0;
let historyCache = null, historyAt = 0;

function num(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function getCookies(r) {
  if (typeof r.headers.getSetCookie === 'function') {
    return r.headers.getSetCookie().map(x => x.split(';')[0]).filter(Boolean).join('; ');
  }
  const x = r.headers.get('set-cookie') || '';
  return x ? x.split(/,(?=[^;,=]+=[^;,=]+)/).map(v => v.split(';')[0].trim()).filter(Boolean).join('; ') : '';
}

function mergeCookies(a, b) {
  const m = new Map();
  for (const part of String(a || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) m.set(part.slice(0, i).trim(), part.trim());
  }
  for (const part of String(b || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) m.set(part.slice(0, i).trim(), part.trim());
  }
  return [...m.values()].join('; ');
}

async function warm() {
  if (cookies && Date.now() - cookieAt < 240000) return cookies;
  let r = await fetch(NSE + '/', { headers: HEADERS, redirect: 'follow', signal: AbortSignal.timeout(12000) });
  cookies = mergeCookies(cookies, getCookies(r));
  try {
    r = await fetch(NSE + '/option-chain?symbol=NIFTY', {
      headers: { ...HEADERS, Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
      redirect: 'follow',
      signal: AbortSignal.timeout(12000)
    });
    cookies = mergeCookies(cookies, getCookies(r));
  } catch (_) {}
  cookieAt = Date.now();
  return cookies;
}

async function nse(path, referer = HEADERS.Referer) {
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (attempt > 0) {
        cookies = '';
        cookieAt = 0;
      }
      const c = await warm();
      const r = await fetch(NSE + path, {
        headers: { ...HEADERS, Referer: referer, ...(c ? { Cookie: c } : {}), 'X-Requested-With': 'XMLHttpRequest' },
        redirect: 'follow',
        signal: AbortSignal.timeout(12000)
      });
      if ([401, 403, 429, 500, 502, 503, 504].includes(r.status)) {
        throw Error('NSE HTTP ' + r.status);
      }
      const text = await r.text();
      if (!r.ok) throw Error('NSE HTTP ' + r.status);
      try {
        return JSON.parse(text);
      } catch (_) {
        throw Error('NSE returned non-JSON response');
      }
    } catch (e) {
      lastError = e;
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1)));
    }
  }
  throw lastError || Error('NSE request failed');
}


async function nseCsv(path) {
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (attempt > 0) {
        cookies = '';
        cookieAt = 0;
      }
      const c = await warm();
      const r = await fetch(NSE + path, {
        headers: { ...HEADERS, Accept: 'text/csv,text/plain,*/*', ...(c ? { Cookie: c } : {}), 'X-Requested-With': 'XMLHttpRequest' },
        redirect: 'follow',
        signal: AbortSignal.timeout(20000)
      });
      if ([401, 403, 429, 500, 502, 503, 504].includes(r.status)) throw Error('NSE CSV HTTP ' + r.status);
      const body = await r.text();
      if (!r.ok) throw Error('NSE CSV HTTP ' + r.status);
      if (!body || body.trim().startsWith('<') || body.trim().startsWith('{')) throw Error('NSE returned a non-CSV deal report');
      return body;
    } catch (e) {
      lastError = e;
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw lastError || Error('NSE CSV request failed');
}

async function yahoo(symbol) {
  const r = await fetch(YAHOO + '/v8/finance/chart/' + encodeURIComponent(symbol) + '?range=1d&interval=5m', { headers: { 'User-Agent': HEADERS['User-Agent'] } });
  if (!r.ok) throw Error('Yahoo HTTP ' + r.status);
  const j = await r.json();
  const result = j?.chart?.result?.[0];
  const meta = result?.meta || {};
  const price = num(meta.regularMarketPrice);
  const previous = num(meta.previousClose);
  return { price, change: price != null && previous ? ((price - previous) / previous) * 100 : null };
}

async function intradayHistory() {
  if (historyCache && Date.now() - historyAt < 60000) return historyCache;
  const symbols = { nifty:'^NSEI', banknifty:'^NSEBANK', finnifty:'^CNXFIN', sensex:'^BSESN' };
  const series = {};
  const seriesMeta = {};
  const fetchedAt = Date.now();
  const session = marketStatus();

  await Promise.all(Object.entries(symbols).map(async ([key, symbol]) => {
    try {
      const r = await fetch(YAHOO + '/v8/finance/chart/' + encodeURIComponent(symbol) + '?range=1d&interval=5m', {
        headers: { 'User-Agent': HEADERS['User-Agent'] },
        signal: AbortSignal.timeout(9000)
      });
      if (!r.ok) throw Error('Yahoo HTTP ' + r.status);

      const j = await r.json();
      const q = j?.chart?.result?.[0];
      const baseline = num(q?.meta?.chartPreviousClose ?? q?.meta?.previousClose);
      const times = q?.timestamp || [];
      const quote = q?.indicators?.quote?.[0] || {};
      const closes = quote.close || [];
      if (!baseline) throw Error('Previous close unavailable');

      const points = times.map((t, i) => {
        const timestamp = Number(t) * 1000;
        // Ignore provider bars materially ahead of the server clock.
        if (!Number.isFinite(timestamp) || timestamp > fetchedAt + 60000) return null;
        const price = num(closes[i]);
        if (price == null) return null;

        const time = new Date(timestamp).toLocaleTimeString('en-GB', {
          timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false
        });
        if (time < '09:15' || time > '15:30') return null;

        const rawVolume = num(quote.volume?.[i]);
        return {
          timestamp,
          change: Number(((price - baseline) / baseline * 100).toFixed(4)),
          open: num(quote.open?.[i]),
          high: num(quote.high?.[i]),
          low: num(quote.low?.[i]),
          close: price,
          // Yahoo index candles commonly report zero because index volume is not supplied.
          // Null means unavailable; it must not be presented as zero traded volume.
          volume: rawVolume != null && rawVolume > 0 ? rawVolume : null
        };
      }).filter(Boolean).sort((a, b) => a.timestamp - b.timestamp);

      if (points.length) {
        series[key] = points;
        const latestTimestamp = points[points.length - 1].timestamp;
        const ageSeconds = Math.max(0, Math.round((fetchedAt - latestTimestamp) / 1000));
        const freshness = !session.open
          ? session.session
          : ageSeconds <= 10 * 60 ? 'FRESH'
          : ageSeconds <= 20 * 60 ? 'DELAYED'
          : 'STALE';

        seriesMeta[key] = {
          latestTimestamp,
          ageSeconds,
          freshness,
          pointCount: points.length,
          volumeAvailable: points.some(point => point.volume != null),
          volumeNote: 'Yahoo index volume is unavailable when the provider reports zero.'
        };
      } else {
        seriesMeta[key] = { freshness: 'UNAVAILABLE', pointCount: 0, volumeAvailable: false };
      }
    } catch (e) {
      console.warn('[INTRADAY]', key, e.message);
      seriesMeta[key] = { freshness: 'UNAVAILABLE', pointCount: 0, volumeAvailable: false, error: e.message };
    }
  }));

  const freshnessRank = { FRESH: 0, DELAYED: 1, STALE: 2, 'PRE-OPEN': 0, CLOSED: 0, UNAVAILABLE: 3 };
  const statuses = Object.values(seriesMeta).map(meta => meta.freshness);
  const overallStatus = statuses.length
    ? statuses.reduce((worst, current) =>
        (freshnessRank[current] ?? 3) > (freshnessRank[worst] ?? 3) ? current : worst
      )
    : 'UNAVAILABLE';

  historyCache = {
    source: 'yahoo-5m',
    status: overallStatus,
    session: session.session,
    fetchedAt: new Date(fetchedAt).toISOString(),
    seriesMeta,
    series
  };
  historyAt = Date.now();
  return historyCache;
}
function marketStatus(instant = new Date()) {
  // Read IST wall-clock fields directly. Parsing a locale-formatted IST string
  // with new Date() interprets it in the host timezone (often UTC on Render).
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(instant).reduce((out, part) => {
    out[part.type] = part.value;
    return out;
  }, {});
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  const mins = Number(parts.hour) * 60 + Number(parts.minute);
  const weekday = day >= 1 && day <= 5;
  const open = weekday && mins >= 555 && mins < 930;
  const pre = weekday && mins >= 540 && mins < 555;
  const ist = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}.000+05:30`;
  return { open, preOpen: pre, session: open ? 'LIVE' : pre ? 'PRE-OPEN' : 'CLOSED', ist };
}


let livePressureCache = null, livePressureAt = 0;
function marketNumber(value) {
  if (value == null || value === '') return null;
  const parsed = Number(String(value).replace(/,/g, '').replace(/%/g, '').trim());
  return Number.isFinite(parsed) ? parsed : null;
}
async function getLivePressure(force = false) {
  if (!force && livePressureCache && Date.now() - livePressureAt < 15000) {
    return { ...livePressureCache, cached: true };
  }
  const market = marketStatus();
  try {
    const raw = await nse('/api/equity-stock-indices?index=NIFTY%2050', 'https://www.nseindia.in/market-data/live-equity-market?symbol=NIFTY%2050');
    const sourceRows = Array.isArray(raw?.data) ? raw.data : [];
    const stocks = sourceRows.map(row => {
      const symbol = String(row?.symbol || row?.meta?.symbol || '').trim().toUpperCase();
      const change = marketNumber(row?.pChange ?? row?.percentChange ?? row?.change);
      const price = marketNumber(row?.lastPrice ?? row?.last ?? row?.ltp);
      const volume = marketNumber(row?.totalTradedVolume ?? row?.totalTradedQty ?? row?.volume);
      let turnover = marketNumber(row?.totalTradedValue ?? row?.turnover ?? row?.valueTraded);
      if (turnover == null && price != null && volume != null) turnover = price * volume;
      return { symbol, change, price, volume, turnover };
    }).filter(row => row.symbol && row.symbol !== 'NIFTY 50' && row.change != null && row.turnover != null && row.turnover > 0);
    if (stocks.length < 40) throw Error('NSE returned only ' + stocks.length + ' usable NIFTY 50 constituent rows');
    const totalTurnover = stocks.reduce((sum, row) => sum + row.turnover, 0);
    const up = stocks.filter(row => row.change > 0.05);
    const down = stocks.filter(row => row.change < -0.05);
    const flat = stocks.filter(row => Math.abs(row.change) <= 0.05);
    const upTurnover = up.reduce((sum, row) => sum + row.turnover, 0);
    const downTurnover = down.reduce((sum, row) => sum + row.turnover, 0);
    const flatTurnover = flat.reduce((sum, row) => sum + row.turnover, 0);
    const weightedPressure = stocks.reduce((sum, row) => {
      const cappedChange = Math.max(-2, Math.min(2, row.change));
      return sum + row.turnover * cappedChange / 2;
    }, 0) / totalTurnover * 100;
    const pressure = Number(Math.max(-100, Math.min(100, weightedPressure)).toFixed(2));
    const top = rows => rows.sort((x, y) => (y.turnover * Math.abs(Math.max(-2, Math.min(2, y.change)))) - (x.turnover * Math.abs(Math.max(-2, Math.min(2, x.change))))).slice(0, 5)
      .map(row => ({ symbol: row.symbol, change: Number(row.change.toFixed(2)), price: row.price,
        volume: row.volume, turnoverCr: Number((row.turnover / 10000000).toFixed(2)),
        pressureContribution: Number((row.turnover * (Math.max(-2, Math.min(2, row.change)) / 2) / totalTurnover * 100).toFixed(3)) }));
    const result = {
      available: true,
      source: 'NSE India · NIFTY 50 constituent market snapshot',
      session: market.session,
      marketOpen: market.open,
      reportDate: new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date()),
      updatedAt: new Date().toISOString(),
      symbols: stocks.length,
      pressure,
      bias: pressure >= 8 ? 'POSITIVE' : pressure <= -8 ? 'NEGATIVE' : 'BALANCED',
      totalTurnoverCr: Number((totalTurnover / 10000000).toFixed(2)),
      upTurnoverCr: Number((upTurnover / 10000000).toFixed(2)),
      downTurnoverCr: Number((downTurnover / 10000000).toFixed(2)),
      flatTurnoverCr: Number((flatTurnover / 10000000).toFixed(2)),
      advances: up.length, declines: down.length, unchanged: flat.length,
      topPositive: top(stocks.filter(row => row.change > 0)),
      topNegative: top(stocks.filter(row => row.change < 0)),
      method: 'Turnover-weighted price momentum proxy',
      disclaimer: 'Estimated market-pressure indicator only. It does not identify FII/DII trades or prove institutional participation.',
      cached: false
    };
    livePressureCache = result;
    livePressureAt = Date.now();
    return result;
  } catch (error) {
    return { available: false, source: 'NSE India · NIFTY 50 constituent market snapshot',
      session: market.session, reason: error.message || 'Live market snapshot unavailable',
      updatedAt: new Date().toISOString(), cached: false };
  }
}

function classifyVix(change) {
  if (change == null) return 'UNKNOWN';
  if (change > 0) return 'VOLATILITY_UP';
  if (change < 0) return 'VOLATILITY_DOWN';
  return 'VOLATILITY_STABLE';
}

function classify(change) {
  if (change == null) return 'UNKNOWN';
  if (change >= 0.50) return 'STRONG_BULLISH';
  if (change >= 0.10) return 'BULLISH';
  if (change <= -0.50) return 'STRONG_BEARISH';
  if (change <= -0.10) return 'BEARISH';
  return 'NEUTRAL';
}

function buildRegime(m) {
  const changes = [m.nifty?.change, m.banknifty?.change, m.finnifty?.change, m.sensex?.change].filter(v => v != null);
  if (!changes.length) return { label: 'UNKNOWN', score: 0 };
  const avg = changes.reduce((a, b) => a + b, 0) / changes.length;
  // India VIX measures expected volatility/risk, not equity direction.
  // Keep it out of the directional regime score.
  const score = Math.max(-100, Math.min(100, avg * 45));
  const label = score >= 35 ? 'BULLISH' : score <= -35 ? 'BEARISH' : 'MIXED';
  return { label, score: Number(score.toFixed(1)), averageChange: Number(avg.toFixed(3)) };
}

function buildVolatilityContext(vix) {
  const level = num(vix?.price);
  const change = num(vix?.change);
  const state = change == null ? 'UNAVAILABLE'
    : change >= 3 ? 'RISING'
    : change <= -3 ? 'FALLING'
    : 'STABLE';
  const labels = {
    RISING: 'Volatility rising',
    FALLING: 'Volatility falling',
    STABLE: 'Volatility broadly stable',
    UNAVAILABLE: 'Volatility change unavailable'
  };
  const descriptions = {
    RISING: 'India VIX is rising; market risk/expected volatility is increasing.',
    FALLING: 'India VIX is falling; market risk/expected volatility is easing.',
    STABLE: 'India VIX is broadly stable; no strong volatility change is detected.',
    UNAVAILABLE: 'India VIX change is unavailable; volatility context cannot be assessed.'
  };
  return { state, label: labels[state], level, change, description: descriptions[state],
    note: 'India VIX is a volatility/risk measure, not a bullish or bearish equity-direction signal.' };
}

let deliveryCache = null, deliveryAt = 0;
function parseCsvLine(line) {
  const out=[]; let value='', quoted=false;
  for(let i=0;i<line.length;i++){
    const ch=line[i];
    if(ch==='"' && quoted && line[i+1]==='"'){value+='"';i++;}
    else if(ch==='"') quoted=!quoted;
    else if(ch===',' && !quoted){out.push(value.trim());value='';}
    else value+=ch;
  }
  out.push(value.trim()); return out;
}
async function getDelivery(force = false) {
  if(!force && deliveryCache && Date.now()-deliveryAt<(deliveryCache.available?900000:120000)) return deliveryCache;
  let lastError='NSE delivery report unavailable';
  const fetchStartedAt=Date.now();
  for(let back=0;back<5;back++){
    const day=new Date(); day.setDate(day.getDate()-back);
    const dd=String(day.getDate()).padStart(2,'0'), mm=String(day.getMonth()+1).padStart(2,'0'), yyyy=day.getFullYear();
    const dateKey=dd+mm+yyyy;
    const url='https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_'+dateKey+'.csv';
    const remainingMs=20000-(Date.now()-fetchStartedAt);
    if(remainingMs<=0) break;
    try{
      const response=await fetch(url,{headers:{'User-Agent':HEADERS['User-Agent'],Accept:'text/csv,text/plain,*/*'},redirect:'follow',signal:AbortSignal.timeout(Math.min(5000,remainingMs))});
      if(!response.ok){lastError='NSE report HTTP '+response.status+' for '+dateKey;continue;}
      const raw=await response.text();
      if(!raw || raw.length<100 || /^</.test(raw.trim())){lastError='NSE returned an empty or non-CSV report';continue;}
      const lines=raw.replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x.trim());
      const headers=parseCsvLine(lines.shift()).map(x=>x.toUpperCase().replace(/[^A-Z0-9]/g,''));
      const col=name=>headers.indexOf(name);
      const ix={symbol:col('SYMBOL'),series:col('SERIES'),date:col('DATE1'),qty:col('TTLTRDQNTY'),delivery:col('DELIVQTY'),percent:col('DELIVPER')};
      if(Object.values(ix).some(v=>v<0)) {lastError='NSE CSV schema did not contain expected delivery columns';continue;}
      const rows=lines.map(line=>parseCsvLine(line)).filter(c=>c.length>=headers.length && c[ix.series]==='EQ').map(c=>({
        symbol:c[ix.symbol],date:c[ix.date],tradedQty:Number(String(c[ix.qty]).replace(/,/g,'')),
        deliveryQty:Number(String(c[ix.delivery]).replace(/,/g,'')),
        deliveryPercent:Number(String(c[ix.percent]).replace(/,/g,''))
      })).filter(x=>x.symbol && Number.isFinite(x.deliveryQty) && Number.isFinite(x.deliveryPercent));
      if(!rows.length){lastError='NSE CSV contained no valid EQ delivery rows';continue;}
      const reportDate=rows[0].date || dateKey;
      // Exclude thinly traded securities from both rankings to avoid misleading
      // 100% delivery readings on tiny traded quantities.
      const minTradedQty = 100000;
      const qualifiedRows = rows.filter(x => x.tradedQty >= minTradedQty && x.deliveryQty >= 0 && x.deliveryPercent >= 0);
      deliveryCache={available:true,source:'NSE India · Full Bhavcopy and Security Deliverable data',date:reportDate,
        rows:rows.length,qualifiedRows:qualifiedRows.length,minTradedQty,
        topByDeliveryQty:[...qualifiedRows].sort((a,b)=>b.deliveryQty-a.deliveryQty).slice(0,10),
        topByDeliveryPercent:[...qualifiedRows].sort((a,b)=>b.deliveryPercent-a.deliveryPercent).slice(0,10)};
      deliveryAt=Date.now(); return deliveryCache;
    }catch(e){lastError=e.message||lastError;}
  }
  deliveryCache={available:false,source:'NSE India · Full Bhavcopy and Security Deliverable data',reason:lastError};
  deliveryAt=Date.now(); return deliveryCache;
}

let participantCache = null, participantAt = 0;
let largeDealsCache = null, largeDealsAt = 0;
function dealDate(d) {
  const p = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',day:'2-digit',month:'2-digit',year:'numeric'}).formatToParts(d);
  const v = Object.fromEntries(p.map(x=>[x.type,x.value]));
  return v.day+'-'+v.month+'-'+v.year;
}
async function getDealType(optionType, from, to) {
  const path = '/api/historicalOR/bulk-block-short-deals?optionType=' + encodeURIComponent(optionType) +
    '&from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to) + '&csv=true';
  const raw = await nseCsv(path);
  const lines = raw.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
  if (lines.length < 2) return { available: true, sourceFormat: 'NSE CSV', rows: [], totalRows: 0 };
  const headers = parseCsvLine(lines.shift()).map(value => value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
  const col = name => headers.indexOf(name);
  const ix = {
    date: col('DATE'), symbol: col('SYMBOL'), securityName: col('SECURITYNAME'),
    clientName: col('CLIENTNAME'), side: col('BUYSELL'), quantity: col('QUANTITYTRADED'),
    averagePrice: col('TRADEPRICEWGHTAVGPRICE'), remarks: col('REMARKS')
  };
  if (Object.values(ix).some(index => index < 0)) {
    throw Error('NSE ' + optionType + ' CSV schema changed: expected deal columns were not found');
  }
  const parseDealNumber = value => {
    if (value == null || value === '') return null;
    const parsed = Number(String(value).replace(/,/g, '').replace(/₹/g, '').trim());
    return Number.isFinite(parsed) ? parsed : null;
  };
  const rows = lines.map(line => parseCsvLine(line)).filter(cells => cells.length >= headers.length).map(cells => ({
    date: String(cells[ix.date] || ''),
    symbol: String(cells[ix.symbol] || '').trim().toUpperCase(),
    securityName: String(cells[ix.securityName] || ''),
    clientName: String(cells[ix.clientName] || ''),
    side: String(cells[ix.side] || '').trim().toUpperCase(),
    quantity: parseDealNumber(cells[ix.quantity]),
    averagePrice: parseDealNumber(cells[ix.averagePrice]),
    remarks: String(cells[ix.remarks] || '')
  })).filter(row => row.symbol && row.clientName && ['BUY', 'SELL'].includes(row.side) &&
    row.quantity != null && row.averagePrice != null);
  const unique = [...new Map(rows.map(row => [
    [row.date, row.symbol, row.clientName, row.side, row.quantity, row.averagePrice].join('|'), row
  ])).values()];
  return { available: true, sourceFormat: 'NSE CSV', rows: unique, totalRows: unique.length };
}
async function getShortSelling(from, to) {
  const raw = await nse('/api/historicalOR/bulk-block-short-deals?optionType=short_selling&from='+encodeURIComponent(from)+'&to='+encodeURIComponent(to));
  const sourceRows = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : Array.isArray(raw?.data?.data) ? raw.data.data : null;
  if (!sourceRows) throw Error('NSE short-selling response did not contain a recognized data array');
  const rows = sourceRows.map(x=>({
    date:String(x.SS_DATE||x.date||''),
    symbol:String(x.SS_SYMBOL||x.symbol||'').trim().toUpperCase(),
    securityName:String(x.SS_NAME||x.securityName||x.name||''),
    quantity:num(x.SS_QTY??x.quantity??x.shortSellQuantity)
  })).filter(x=>x.symbol && x.quantity!=null);
  return {available:true,rows:rows.slice(0,100),totalRows:rows.length};
}
async function getLargeDeals(force = false) {
  if (!force && largeDealsCache && Date.now()-largeDealsAt<300000) return largeDealsCache;
  const toDate=new Date(), fromDate=new Date(toDate.getTime()-6*86400000);
  const from=dealDate(fromDate), to=dealDate(toDate);
  const [bulk,block,shortSelling]=await Promise.allSettled([
    getDealType('bulk_deals',from,to),
    getDealType('block_deals',from,to),
    getShortSelling(from,to)
  ]);
  const result={
    available:bulk.status==='fulfilled'||block.status==='fulfilled'||shortSelling.status==='fulfilled',
    source:'NSE India · Historical Bulk / Block / Short Selling Disclosures',
    from,to,
    bulk:bulk.status==='fulfilled'?bulk.value:{available:false,rows:[],reason:bulk.reason?.message||'NSE bulk deals unavailable'},
    block:block.status==='fulfilled'?block.value:{available:false,rows:[],reason:block.reason?.message||'NSE block deals unavailable'},
    shortSelling:shortSelling.status==='fulfilled'?shortSelling.value:{available:false,rows:[],reason:shortSelling.reason?.message||'NSE short-selling report unavailable'}
  };
  if(!result.available) result.reason='Bulk: '+result.bulk.reason+' · Block: '+result.block.reason+' · Short selling: '+result.shortSelling.reason;
  // Cache only successful source responses. A transient NSE failure must not
  // poison the normal page load for the full five-minute cache window.
  if (result.available) {
    largeDealsCache=result;
    largeDealsAt=Date.now();
  }
  return result;
}

async function getParticipants(force = false) {
  if (!force && participantCache && Date.now() - participantAt < 300000) return participantCache;
  try {
    const raw = await nse('/api/fiidiiTradeReact');
    if (!Array.isArray(raw) || !raw.length) throw Error('NSE returned no FII/DII rows');
    const rows = raw.map(row => ({
      date: String(row?.date || ''),
      category: String(row?.category || '').trim(),
      buyValue: num(row?.buyValue),
      sellValue: num(row?.sellValue),
      netValue: num(row?.netValue)
    })).filter(row => row.category && (row.buyValue != null || row.sellValue != null || row.netValue != null));
    if (!rows.length) throw Error('NSE FII/DII response had no recognized values');
    participantCache = {
      available: true,
      source: 'NSE India · fiidiiTradeReact',
      date: rows[0].date || null,
      provisional: true,
      rows
    };
  } catch (e) {
    participantCache = {
      available: false,
      source: 'NSE India · fiidiiTradeReact',
      reason: e.message || 'NSE FII/DII feed unavailable',
      rows: []
    };
  }
  // Do not cache unavailable responses: NSE blocks are often transient.
  if (participantCache.available) participantAt = Date.now();
  else participantAt = 0;
  return participantCache;
}


function parseShareholdingXbrl(xml) {
  const text = String(xml || '');
  if (!/<(?:\w+:)?xbrl\b/i.test(text) && !/<(?:\w+:)?context\b/i.test(text)) {
    throw Error('Downloaded filing is not recognizable XBRL');
  }
  const contexts = new Map();
  const contextRe = /<(?:[\w.-]+:)?context\b([^>]*)>([\s\S]*?)<\/(?:[\w.-]+:)?context>/gi;
  let match;
  while ((match = contextRe.exec(text))) {
    const id = (match[1].match(/\bid=["']([^"']+)["']/i) || [])[1];
    if (!id) continue;
    const members = [...match[2].matchAll(/<(?:[\w.-]+:)?explicitMember\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?explicitMember>/gi)]
      .map(x => x[1].replace(/<[^>]+>/g, '').trim());
    contexts.set(id, members);
  }
  const categories = {
    promoter: ['ShareholdingOfPromoterAndPromoterGroupMember'],
    public: ['PublicShareholdingMember'],
    fii: ['InstitutionsForeignMember'],
    dii: ['InstitutionsDomesticMember'],
    mutualFunds: ['MutualFundsOrUTIMember', 'MutualFundsMember']
  };
  const facts = {};
  const shares = {};
  const factRe = /<(?:[\w.-]+:)?(ShareholdingAsAPercentageOfTotalNumberOfShares|NumberOfShares)\b([^>]*)>([\s\S]*?)<\/(?:[\w.-]+:)?(?:ShareholdingAsAPercentageOfTotalNumberOfShares|NumberOfShares)>/gi;
  while ((match = factRe.exec(text))) {
    const kind = match[1] === 'NumberOfShares' ? 'shares' : 'pct';
    const attrs = match[2];
    const contextId = (attrs.match(/\bcontextRef=["']([^"']+)["']/i) || [])[1];
    if (!contextId) continue;
    const members = contexts.get(contextId) || [];
    if (members.length > 2) continue;
    const raw = match[3].replace(/<[^>]+>/g, '').replace(/,/g, '').trim();
    if (!/^-?\d+(?:\.\d+)?$/.test(raw)) continue;
    const value = Number(raw);
    for (const [category, names] of Object.entries(categories)) {
      if (names.some(name => members.some(member => member.endsWith(':' + name) || member === name))) {
        const target = kind === 'pct' ? facts : shares;
        if (target[category] == null) target[category] = value;
        break;
      }
    }
  }
  if (!Object.keys(facts).length) throw Error('No recognized shareholding percentage facts in XBRL');
  const anchor = (facts.promoter ?? 0) + (facts.public ?? 0);
  const scale = anchor > 1000 ? 0.01 : anchor > 0 && anchor < 2 ? 100 : 1;
  const percentages = Object.fromEntries(Object.entries(facts).map(([key, value]) => [key, Number((value * scale).toFixed(4))]));
  const promoterShares = shares.promoter, publicShares = shares.public;
  return {
    percentages,
    shares: Object.fromEntries(Object.entries(shares).map(([key, value]) => [key, value])),
    totalShares: promoterShares != null && publicShares != null ? promoterShares + publicShares : null,
    taxonomy: (text.match(/xmlns:[\w.-]+="(https?:\/\/[^"]*shp[^"]*)"/i) || [])[1] || null
  };
}

async function parseOwnershipFiling(row) {
  const url = String(row.reportUrl || '');
  if (!/^https:\/\/(?:nsearchives\.nseindia\.(?:in|com))\//i.test(url)) {
    return { ...row, parsed: { available: false, reason: 'Untrusted XBRL host' } };
  }
  try {
    const response = await fetch(url, {
      headers: { ...HEADERS, Accept: 'application/xml,text/xml,*/*', Referer: 'https://www.nseindia.in/companies-listing/corporate-filings-shareholding-pattern' },
      redirect: 'follow', signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw Error('NSE XBRL HTTP ' + response.status);
    const xml = await response.text();
    if (xml.length > 5_000_000) throw Error('XBRL document exceeds 5 MB safety limit');
    const parsed = parseShareholdingXbrl(xml);
    return { ...row, parsed: { available: true, ...parsed } };
  } catch (error) {
    return { ...row, parsed: { available: false, reason: error.message || 'XBRL parsing failed' } };
  }
}

// Keep parsed XBRL facts in memory so refreshes can work through the filing
// index in bounded batches instead of repeatedly parsing only the first six.
const ownershipParsedCache = new Map();
let ownershipParseCursor = 0;
async function enrichOwnershipFilings(rows) {
  const targets = [...new Map(rows.filter(row => row.reportUrl).map(row => [row.reportUrl, row])).values()];
  if (!targets.length) return rows;

  const now = Date.now();
  const retryAfter = 10 * 60 * 1000;
  const maxAge = 24 * 60 * 60 * 1000;
  const start = ownershipParseCursor % targets.length;
  const selected = [];
  let scanned = 0;

  while (scanned < targets.length && selected.length < 6) {
    const row = targets[(start + scanned) % targets.length];
    scanned++;
    const cached = ownershipParsedCache.get(row.reportUrl);
    const age = cached ? now - cached.at : Infinity;
    const expired = !cached || age > (cached.parsed?.available ? maxAge : retryAfter);
    if (expired) selected.push(row);
  }

  ownershipParseCursor = (start + scanned) % targets.length;
  const results = new Array(selected.length);
  let next = 0;
  const workers = Array.from({ length: 3 }, async () => {
    while (next < selected.length) {
      const index = next++;
      const parsedRow = await parseOwnershipFiling(selected[index]);
      results[index] = parsedRow;
      ownershipParsedCache.set(parsedRow.reportUrl, {
        at: Date.now(),
        parsed: parsedRow.parsed
      });
    }
  });
  await Promise.all(workers);

  // Bound memory if the exchange returns a very large rolling filing index.
  while (ownershipParsedCache.size > 300) {
    ownershipParsedCache.delete(ownershipParsedCache.keys().next().value);
  }

  const parsedCount = rows.filter(row =>
    ownershipParsedCache.get(row.reportUrl)?.parsed?.available
  ).length;
  return rows.map(row => {
    const cached = ownershipParsedCache.get(row.reportUrl);
    if (cached) return { ...row, parsed: cached.parsed };
    return { ...row, parsed: { available: false, reason: 'Queued for a later XBRL batch' } };
  });
}

let ownershipCache = null, ownershipAt = 0;
async function getOwnershipDisclosures(force = false) {
  if (!force && ownershipCache && Date.now() - ownershipAt < 900000) return ownershipCache;
  const refreshStartedAt = Date.now();
  const toDate = new Date();
  const fromDate = new Date(toDate.getTime() - 30 * 86400000);
  const from = dealDate(fromDate), to = dealDate(toDate);
  try {
    const path = '/api/corporate-share-holdings-master?index=equities&from_date=' +
      encodeURIComponent(from) + '&to_date=' + encodeURIComponent(to);
    const raw = await nse(path, 'https://www.nseindia.in/companies-listing/corporate-filings-shareholding-pattern');
    const sourceRows = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
    const rows = sourceRows.map(row => {
      const report = String(row?.xbrl || row?.xbrlFile || row?.xbrlFileLink || '').trim();
      let reportUrl = null;
      if (/^https:\/\//i.test(report)) reportUrl = report;
      else if (report.startsWith('/')) reportUrl = 'https://nsearchives.nseindia.com' + report;
      return {
        symbol: String(row?.symbol || row?.companySymbol || '').trim().toUpperCase(),
        company: String(row?.companyName || row?.company || row?.compName || '').trim(),
        date: String(row?.date || row?.asOnDate || '').trim(),
        submissionDate: String(row?.submissionDate || row?.submission_date || '').trim(),
        broadcastDate: String(row?.broadcastDate || row?.broadcast_date || '').trim(),
        recordId: String(row?.recordId || row?.record_id || '').trim(),
        reportUrl
      };
    }).filter(row => row.symbol || row.company || row.reportUrl);
    const unique = [...new Map(rows.map(row => [
      row.recordId || [row.symbol, row.date, row.reportUrl].join('|'), row
    ])).values()];
    const indexedRows = unique.slice(0, 100);
    const parsedRows = await enrichOwnershipFilings(indexedRows);
    const parsedCount = parsedRows.filter(row => row.parsed?.available).length;
    const processedThisRefresh = parsedRows.filter(row =>
      ownershipParsedCache.has(row.reportUrl) &&
      ownershipParsedCache.get(row.reportUrl).at >= refreshStartedAt
    ).length;
    ownershipCache = {
      available: true,
      source: 'NSE India · Corporate Shareholding Pattern filing index + XBRL',
      from, to, totalRows: unique.length, parsedRows: parsedCount,
      processedThisRefresh, batchSize: 6,
      remainingToParse: parsedRows.filter(row => row.reportUrl && !ownershipParsedCache.has(row.reportUrl)).length,
      rows: parsedRows,
      note: 'XBRL parsing advances through the filing index in batches of up to six per refresh. Parsed facts are cached in memory; only recognized aggregate categories are displayed and missing values are not estimated.'
    };
    ownershipAt = Date.now();
    return ownershipCache;
  } catch (error) {
    return {
      available: false,
      source: 'NSE India · Corporate Shareholding Pattern filing index',
      reason: error.message || 'Shareholding disclosures unavailable',
      rows: []
    };
  }
}


let insiderNoticeCache = null, insiderNoticeAt = 0;
function decodeXml(value) {
  return String(value || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/\s+/g, ' ').trim();
}
function parseInsiderXbrl(xml) {
  const text = String(xml || '');
  if (!/<(?:[\w.-]+:)?xbrl\b/i.test(text) && !/<(?:[\w.-]+:)?context\b/i.test(text)) {
    throw Error('Downloaded insider filing is not recognizable XBRL');
  }

  // NSE PIT filings use Disclosure<n> contexts, sometimes with suffixes.
  // Read simple XBRL facts by local tag name so namespace prefixes do not matter.
  const tags = {
    NameOfThePerson: 'person',
    CategoryOfPerson: 'category',
    TypeOfInstrument: 'instrument',
    SecuritiesAcquiredOrDisposedTransactionType: 'transactionType',
    ModeOfAcquisitionOrDisposal: 'mode',
    SecuritiesAcquiredOrDisposedNumberOfSecurity: 'quantity',
    SecuritiesAcquiredOrDisposedValueOfSecurity: 'valueInr',
    SecuritiesHeldPriorToAcquisitionOrDisposalNumberOfSecurity: 'heldBefore',
    SecuritiesHeldPriorToAcquisitionOrDisposalPercentageOfShareholding: 'heldBeforePercent',
    SecuritiesHeldPostAcquistionOrDisposalNumberOfSecurity: 'heldAfter',
    SecuritiesHeldPostAcquistionOrDisposalPercentageOfShareholding: 'heldAfterPercent',
    DateOfAllotmentAdviceOrAcquisitionOfSharesOrSaleOfSharesSpecifyFromDate: 'tradeFrom',
    DateOfAllotmentAdviceOrAcquisitionOrSaleOfSharesSpecifyToDate: 'tradeTo',
    DateOfAllotmentAdviceOrAcquisitionOfSharesOrSaleOfSharesSpecifyToDate: 'tradeToAlt',
    DateOfIntimationToCompany: 'intimated'
  };

  const grouped = new Map();
  const factRe = /<(?:[A-Za-z0-9_.-]+:)?([A-Za-z0-9_]+)\s+[^>]*\bcontextRef=["']([^"']+)["'][^>]*>([^<]*)</gi;
  let match;
  while ((match = factRe.exec(text))) {
    const field = tags[match[1]];
    const contextRef = match[2] || '';
    if (!field || !/^disclosure/i.test(contextRef)) continue;
    const value = decodeXml(match[3]);
    if (!value || value === '-') continue;
    if (!grouped.has(contextRef)) grouped.set(contextRef, {});
    grouped.get(contextRef)[field] = value;
  }

  const number = value => {
    if (value == null || value === '' || value === '-') return null;
    const n = Number(String(value).replace(/,/g, '').replace(/[₹,%]/g, '').trim());
    return Number.isFinite(n) ? n : null;
  };

  return [...grouped.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
    .map(([contextRef, row]) => ({
      contextRef,
      person: row.person || null,
      category: row.category || null,
      instrument: row.instrument || null,
      transactionType: row.transactionType || null,
      mode: row.mode || null,
      quantity: number(row.quantity),
      valueInr: number(row.valueInr),
      heldBefore: number(row.heldBefore),
      heldBeforePercent: number(row.heldBeforePercent),
      heldAfter: number(row.heldAfter),
      heldAfterPercent: number(row.heldAfterPercent),
      tradeDate: row.tradeTo || row.tradeToAlt || row.tradeFrom || null,
      intimated: row.intimated || null
    }))
    .filter(row => row.person || row.transactionType || row.quantity != null);
}

const insiderFilingCache = new Map();
const INSIDER_FILE_CACHE_TTL = 30 * 60 * 1000;
const INSIDER_FILE_FAILURE_TTL = 5 * 60 * 1000;

async function getInsiderTransactions(force = false) {
  const toDate = new Date();
  const fromDate = new Date(toDate.getTime() - 7 * 86400000);
  const from = dealDate(fromDate), to = dealDate(toDate);
  const path = '/api/corporates-pit-gg?index=equities&from_date=' +
    encodeURIComponent(from) + '&to_date=' + encodeURIComponent(to);
  const raw = await nse(path, 'https://www.nseindia.in/companies-listing/corporate-filings-insider-trading-archive-data');
  const sourceRows = Array.isArray(raw?.data) ? raw.data : [];
  if (!sourceRows.length) throw Error('NSE insider filing index returned no rows');
  const filings = sourceRows.slice(0, 45).map(row => {
    let xmlUrl = String(row?.xmlFileName || row?.xbrl || '').trim();
    if (xmlUrl.startsWith('/')) xmlUrl = 'https://nsearchives.nseindia.com' + xmlUrl;
    else if (xmlUrl && !/^https:\/\//i.test(xmlUrl)) xmlUrl = 'https://nsearchives.nseindia.com/corporate/xbrl/' + xmlUrl.split('/').pop();
    return {
      appId: String(row?.appId || ''),
      symbol: String(row?.symbol || '').trim().toUpperCase(),
      company: String(row?.companyName || '').trim(),
      regulation: String(row?.regulation || ''),
      submissionType: String(row?.typeOfSubmission || ''),
      broadcastDateTime: String(row?.broadcastDateTime || row?.exchdisstime || ''),
      xmlUrl,
      ixbrl: String(row?.ixbrl || '')
    };
  }).filter(row => row.symbol && /^https:\/\/nsearchives\.nseindia\.(?:in|com)\//i.test(row.xmlUrl));
  const uniqueFilings = [...new Map(filings.map(row => [row.appId || row.xmlUrl, row])).values()];
  if (!uniqueFilings.length) throw Error('NSE insider filing index returned no usable XBRL filing URLs');

  // Warm the NSE archive session with one bounded retry. If the exchange
  // session is unavailable, direct XBRL requests are still attempted.
  let insiderCookies = '';
  const insiderHeaders = {
    ...HEADERS,
    Accept: 'application/json, text/plain, application/xml, text/xml, */*',
    Referer: 'https://www.nseindia.com/companies-listing/corporate-filings-insider-trading-archive-data'
  };
  let sessionReady = false;
  let sessionError = null;
  for (let attempt = 0; attempt < 2 && !sessionReady; attempt++) {
    try {
      const warmResponse = await fetch('https://www.nseindia.com/', {
        headers: { ...insiderHeaders, Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
        redirect: 'follow', signal: AbortSignal.timeout(10000)
      });
      if (!warmResponse.ok) throw Error('NSE session warm-up HTTP ' + warmResponse.status);
      insiderCookies = mergeCookies(insiderCookies, getCookies(warmResponse));
      const pageResponse = await fetch(insiderHeaders.Referer, {
        headers: { ...insiderHeaders, ...(insiderCookies ? { Cookie: insiderCookies } : {}) },
        redirect: 'follow', signal: AbortSignal.timeout(10000)
      });
      if (!pageResponse.ok) throw Error('NSE insider archive page HTTP ' + pageResponse.status);
      insiderCookies = mergeCookies(insiderCookies, getCookies(pageResponse));
      sessionReady = true;
    } catch (error) {
      sessionError = error;
      if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  if (!sessionReady && sessionError) {
    console.warn('[INSIDER SESSION] warm-up unavailable; attempting direct XBRL downloads:', sessionError.message);
  }

  const results = [];
  const downloadErrors = [];
  let downloadedFiles = 0;
  let cachedFiles = 0;
  let cursor = 0;
  const appendTransactions = (filing, transactions) => {
    for (const transaction of transactions) {
      results.push({
        ...transaction,
        appId: filing.appId,
        symbol: filing.symbol,
        company: filing.company,
        regulation: filing.regulation,
        submissionType: filing.submissionType,
        broadcastDateTime: filing.broadcastDateTime,
        sourceUrl: filing.ixbrl || filing.xmlUrl
      });
    }
  };

  const workers = Array.from({ length: 3 }, async () => {
    while (cursor < uniqueFilings.length) {
      const filing = uniqueFilings[cursor++];
      const cached = insiderFilingCache.get(filing.xmlUrl);
      const ttl = cached?.available ? INSIDER_FILE_CACHE_TTL : INSIDER_FILE_FAILURE_TTL;
      if (cached && Date.now() - cached.at < ttl) {
        cachedFiles++;
        if (cached.available) {
          appendTransactions(filing, cached.transactions);
          if (cached.warning) downloadErrors.push({ symbol: filing.symbol, error: cached.warning });
        } else downloadErrors.push({ symbol: filing.symbol, error: cached.reason || 'Recent XBRL download failure; retry is queued' });
        continue;
      }
      try {
        // A small stagger reduces archive throttling while retaining limited concurrency.
        await new Promise(resolve => setTimeout(resolve, 300));
        const response = await fetch(filing.xmlUrl, {
          headers: { ...insiderHeaders, ...(insiderCookies ? { Cookie: insiderCookies } : {}) },
          redirect: 'follow', signal: AbortSignal.timeout(15000)
        });
        insiderCookies = mergeCookies(insiderCookies, getCookies(response));
        if (!response.ok) throw Error('XBRL HTTP ' + response.status);
        const xml = await response.text();
        if (!xml || xml.length > 5000000) throw Error('Empty filing or document exceeds 5 MB');
        const transactions = parseInsiderXbrl(xml);
        downloadedFiles++;
        const warning = transactions.length ? null : 'XBRL downloaded but no Disclosure facts matched';
        insiderFilingCache.set(filing.xmlUrl, { at: Date.now(), available: true, transactions, warning });
        appendTransactions(filing, transactions);
        if (warning) downloadErrors.push({ symbol: filing.symbol, error: warning });
      } catch (error) {
        const reason = error.message || 'XBRL download failed';
        insiderFilingCache.set(filing.xmlUrl, { at: Date.now(), available: false, reason, transactions: [] });
        downloadErrors.push({ symbol: filing.symbol, error: reason });
        console.warn('[INSIDER XBRL]', filing.symbol, reason);
      }
    }
  });
  await Promise.all(workers);

  // Keep this process-local cache bounded as the rolling NSE filing index changes.
  while (insiderFilingCache.size > 150) {
    insiderFilingCache.delete(insiderFilingCache.keys().next().value);
  }

  const deduped = [...new Map(results.map(row => [
    [row.appId, row.contextRef, row.tradeDate, row.person, row.transactionType, row.quantity].join('|'), row
  ])).values()];
  deduped.sort((a, b) => String(b.tradeDate || b.broadcastDateTime).localeCompare(String(a.tradeDate || a.broadcastDateTime)));
  return {
    available: true,
    source: 'NSE India · Insider Trading XBRL filings',
    from, to,
    filingsFound: uniqueFilings.length,
    downloadedFiles,
    cachedFiles,
    failedFiles: downloadErrors.length,
    sampleErrors: downloadErrors.slice(0, 5),
    parsedTransactions: deduped.length,
    rows: deduped,
    note: 'Transaction facts are extracted from NSE XBRL Disclosure contexts. Buy/sell and pledge events are shown as filed; filing revisions remain separately identified.'
  };
}
async function getInsiderNotices(force = false) {
  if (!force && insiderNoticeCache && Date.now() - insiderNoticeAt < 300000) return insiderNoticeCache;

  // RSS notices and XBRL transactions are independent exchange sources.
  // A failure in one must not suppress valid data from the other.
  let rows = [];
  let rssAvailable = false;
  let rssReason = null;
  try {
    const response = await fetch('https://nsearchives.nseindia.com/content/RSS/InsiderTrading.xml', {
      headers: { 'User-Agent': HEADERS['User-Agent'], Accept: 'application/rss+xml,application/xml,text/xml,*/*' },
      redirect: 'follow', signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw Error('NSE insider RSS HTTP ' + response.status);
    const xml = await response.text();
    if (!xml || !/<rss|<feed/i.test(xml)) throw Error('NSE insider RSS returned an unrecognized feed');
    rows = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map(match => {
      const block = match[1];
      const field = name => {
        const found = block.match(new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + name + '>', 'i'));
        return found ? decodeXml(found[1]) : '';
      };
      return { title: field('title'), date: field('pubDate'), link: field('link'), description: field('description') };
    }).filter(row => row.title || row.link).slice(0, 30);
    rssAvailable = true;
  } catch (error) {
    rssReason = error.message || 'NSE insider RSS unavailable';
  }

  let transactions = { available: false, rows: [], parsedTransactions: 0, reason: 'Insider XBRL feed not loaded' };
  try {
    transactions = await getInsiderTransactions(force);
  } catch (error) {
    transactions.reason = error.message || 'Insider XBRL parsing unavailable';
  }

  const available = rssAvailable || transactions.available === true;
  insiderNoticeCache = {
    available,
    rssAvailable,
    rssReason,
    source: 'NSE India · Insider Trading RSS + XBRL',
    totalRows: rows.length,
    rows,
    transactions,
    reason: available ? null : [rssReason, transactions.reason].filter(Boolean).join(' · ') || 'Insider disclosures unavailable',
    note: transactions.available
      ? transactions.note
      : rssAvailable
        ? 'RSS notices are available, but XBRL transaction details could not be loaded: ' + transactions.reason
        : 'RSS notices are unavailable; XBRL transaction details are shown only when independently verified.'
  };
  insiderNoticeAt = Date.now();
  return insiderNoticeCache;
}

async function intelligence(force = false) {
  const status = marketStatus();
  if (!force && last && Date.now() - lastAt < 10000) return { ...last, cached: true };

  const data = {};
  let list = [];
  let body = null;
  try {
    body = await nse('/api/allIndices');
    list = Array.isArray(body?.data) ? body.data : [];
    const aliases = {
      nifty: ['NIFTY 50', 'NIFTY'],
      banknifty: ['NIFTY BANK', 'BANK NIFTY', 'NIFTY BANK 50'],
      finnifty: ['NIFTY FINANCIAL SERVICES', 'NIFTY FIN SERVICE', 'FINNIFTY'],
      vix: ['INDIA VIX', 'INDIA VIX INDEX'],
      sensex: ['SENSEX', 'BSE SENSEX', 'S&P BSE SENSEX', 'BSE SENSEX 30']
    };
    for (const [key, names] of Object.entries(aliases)) {
      const item = list.find(x => {
        const idx = String(x?.index || '').trim().toUpperCase();
        return names.some(n => idx === n) || (key === 'finnifty' && (idx.includes('FINANCIAL SERVICES') || idx.includes('FIN SERVICE')));
      });
      if (item) data[key] = { price: num(item.last ?? item.lastPrice ?? item.value), change: num(item.percentChange ?? item.pChange ?? item.change), direction: key === 'vix' ? classifyVix(num(item.percentChange ?? item.pChange ?? item.change)) : classify(num(item.percentChange ?? item.pChange ?? item.change)) };
    }
  } catch (e) {
    data.nseError = e.message;
  }

  // Sector/index momentum from the same NSE allIndices response.
  // Only publish sectors that NSE actually returned; no placeholder values.
  const sectorAliases = {
    banking: ['NIFTY BANK'],
    it: ['NIFTY IT'],
    energy: ['NIFTY ENERGY'],
    auto: ['NIFTY AUTO'],
    finance: ['NIFTY FINANCIAL SERVICES'],
    fmcg: ['NIFTY FMCG'],
    metal: ['NIFTY METAL'],
    pharma: ['NIFTY PHARMA'],
    realty: ['NIFTY REALTY'],
    media: ['NIFTY MEDIA']
  };
  data.sectors = {};
  const normalizeIndexName = value => String(value || '')
    .toUpperCase()
    .replace(/&/g, ' AND ')
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [key, names] of Object.entries(sectorAliases)) {
    const wanted = names.map(normalizeIndexName);
    const item = list.find(x => {
      const idx = normalizeIndexName(x?.index || x?.indexName || x?.name);
      if (!idx) return false;
      return wanted.some(name => idx === name || idx.includes(name) || name.includes(idx));
    });
    if (item) {
      const change = num(item.percentChange ?? item.pChange ?? item.change);
      const itemPrice = num(item.last ?? item.lastPrice ?? item.value ?? item.close);
      data.sectors[key] = {
        price: itemPrice,
        change,
        direction: classify(change),
        name: String(item.index || item.indexName || item.name || names[0])
      };
    }
  }

  const extraRows = [
    ...(Array.isArray(body?.sectorData) ? body.sectorData : []),
    ...(Array.isArray(body?.sectorIndices) ? body.sectorIndices : []),
    ...(Array.isArray(body?.indices) ? body.indices : [])
  ];
  for (const row of extraRows) {
    const idx = normalizeIndexName(row?.index || row?.indexName || row?.name);
    if (!idx) continue;
    const match = Object.entries(sectorAliases).find(([, names]) =>
      names.some(name => {
        const wanted = normalizeIndexName(name);
        return idx === wanted || idx.includes(wanted) || wanted.includes(idx);
      })
    );
    if (!match) continue;
    const [key, names] = match;
    const change = num(row?.percentChange ?? row?.pChange ?? row?.change);
    const itemPrice = num(row?.last ?? row?.lastPrice ?? row?.value ?? row?.close);
    if (!data.sectors[key] || data.sectors[key].change == null) {
      data.sectors[key] = {
        price: itemPrice,
        change,
        direction: classify(change),
        name: String(row?.index || row?.indexName || row?.name || names[0])
      };
    }
  }

  // When NSE allIndices omits sector rows, use individually quoted sector
  // index symbols. Only publish real quotes with a valid price and change.
  const sectorFallbacks = {
    banking: ['^NSEBANK'],
    it: ['^CNXIT'],
    auto: ['^CNXAUTO'],
    pharma: ['^CNXPHARMA'],
    energy: ['^CNXENERGY'],
    fmcg: ['^CNXFMCG'],
    metal: ['^CNXMETAL'],
    realty: ['^CNXREALTY']
  };
  const missingSectors = Object.entries(sectorFallbacks)
    .filter(([key]) => data.sectors[key]?.change == null);
  const sectorQuotes = await Promise.allSettled(missingSectors.map(async ([key, symbols]) => {
    for (const symbol of symbols) {
      try {
        const quote = await yahoo(symbol);
        if (quote.price != null && quote.change != null) {
          return [key, { price: quote.price, change: quote.change,
            direction: classify(quote.change), name: sectorAliases[key][0],
            source: 'yahoo-fallback' }];
        }
      } catch (_) { /* An unavailable quote is not a zero-percent move. */ }
    }
    return null;
  }));
  for (const result of sectorQuotes) {
    if (result.status === 'fulfilled' && result.value) {
      const [key, quote] = result.value;
      data.sectors[key] = quote;
    }
  }

  const fallback = { nifty: '^NSEI', banknifty: '^NSEBANK', finnifty: '^CNXFIN', sensex: '^BSESN', vix: '^INDIAVIX' };
  for (const [key, symbol] of Object.entries(fallback)) {
    if (!data[key]?.price) {
      try {
        const q = await yahoo(symbol);
        data[key] = { price: q.price, change: q.change, direction: key === 'vix' ? classifyVix(q.change) : classify(q.change), source: 'yahoo-fallback' };
      } catch (e) {}
    }
  }

  let breadth = null;
  try {
    const body = await nse('/api/equity-stockIndices?index=NIFTY%2050');
    const rows = Array.isArray(body?.data) ? body.data : [];
    let advances = 0, declines = 0, unchanged = 0;
    for (const x of rows) {
      const c = num(x?.pChange ?? x?.percentChange ?? x?.change);
      if (c == null) continue;
      if (c > 0.05) advances++; else if (c < -0.05) declines++; else unchanged++;
    }
    if (advances + declines + unchanged >= 45) breadth = { advances, declines, unchanged, total: advances + declines + unchanged, source:'nse-nifty50-constituents' };
  } catch (e) {}

  // Use NSE's published index-level breadth only if the constituent feed is blocked.
  if (!breadth) {
    const niftyRow = list.find(x => String(x?.index || '').trim().toUpperCase() === 'NIFTY 50');
    const advances = num(niftyRow?.advances ?? niftyRow?.advance);
    const declines = num(niftyRow?.declines ?? niftyRow?.decline);
    const unchanged = num(niftyRow?.unchanged) ?? 0;
    if (advances != null && declines != null && advances + declines + unchanged >= 45 && advances + declines + unchanged <= 51) {
      breadth = {advances,declines,unchanged,total:advances+declines+unchanged,source:'nse-index-summary'};
    }
  }

  // Reuse the site's existing, verified option-chain relay with v3 endpoint fallback.
  let options = {available:false,source:null,symbol:'NIFTY',strikes:[],pcr:null,maxPain:null,error:null};
  try {
    if (typeof global.__SP_LOAD_CHAIN__ !== 'function') throw Error('Option-chain relay unavailable');
    const chain = await global.__SP_LOAD_CHAIN__('NIFTY',null,true);
    const strikes = (chain.rows || []).map(row=>({
      strike:num(row.strike),
      callOI:num(row.ce?.oi),
      putOI:num(row.pe?.oi)
    })).filter(row=>row.strike!=null && (row.callOI!=null || row.putOI!=null));
    if (chain.success && strikes.length >= 10) {
      options={available:true,source:chain.source||'nse-option-chain',symbol:'NIFTY',
        expiry:chain.expiry,strikes,totalCallOI:num(chain.callOI),totalPutOI:num(chain.putOI),
        pcr:num(chain.pcr),maxPain:num(chain.maxPain),error:null};
    } else options.error='Verified strike-wise OI unavailable';
  } catch(e) {options.error=e.message;}

  const sectorEntries = Object.entries(data.sectors || {})
    .filter(([, v]) => v && v.change != null)
    .sort((a, b) => b[1].change - a[1].change);

  data.drivers = {
    strongest: sectorEntries[0] ? { key: sectorEntries[0][0], ...sectorEntries[0][1] } : null,
    weakest: sectorEntries.length ? { key: sectorEntries[sectorEntries.length - 1][0], ...sectorEntries[sectorEntries.length - 1][1] } : null,
    sectors: sectorEntries.slice(0, 4).map(([key, v]) => ({ key, ...v }))
  };

  const intraday = await intradayHistory();
  const regime = buildRegime(data);
  const signals = [];
  if (regime.label === 'BULLISH') signals.push('Index momentum is broadly positive');
  if (regime.label === 'BEARISH') signals.push('Index momentum is broadly negative');
  if (regime.label === 'MIXED') signals.push('Major indices are giving mixed signals');
  if (breadth && breadth.advances > breadth.declines) signals.push('NIFTY 50 breadth is positive');
  if (breadth && breadth.declines > breadth.advances) signals.push('NIFTY 50 breadth is negative');
  data.volatility = buildVolatilityContext(data.vix);
  if (data.volatility.state !== 'UNAVAILABLE') signals.push(data.volatility.description);
  if (data.drivers?.strongest?.name) signals.push(data.drivers.strongest.name + ' is showing the strongest sector momentum');
  if (data.drivers?.weakest?.name && data.drivers.weakest.key !== data.drivers?.strongest?.key) signals.push(data.drivers.weakest.name + ' is showing the weakest sector momentum');

  const participants = await getParticipants(force);
  const ownership = await getOwnershipDisclosures(force);
  const insiderNotices = await getInsiderNotices(force);
  const delivery = await getDelivery(force);
  const largeDeals = await getLargeDeals(force);
  last = { success: true, source: 'strike-pulse-market-intelligence', market: status, regime, breadth, options, intraday, indices: data, participants, ownership, insiderNotices, delivery, largeDeals, signals, generatedAt: new Date().toISOString(), cached: false };
  lastAt = Date.now();
  return last;
}

global.__SP_MARKET_INTELLIGENCE_HANDLER__ = intelligence;

express.application.use = function(...args) {
  const middleware = async function(req, res, next) {
    if (req?.path === '/api/live-market-pressure' || req?.originalUrl?.split('?')[0] === '/api/live-market-pressure') {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      if (req.method === 'OPTIONS') return res.sendStatus(204);
      try { return res.json({ success: true, data: await getLivePressure(String(req.query?.refresh || '') === '1') }); }
      catch (e) { return res.status(502).json({ success: false, error: e.message, source: 'strike-pulse-live-market-pressure' }); }
    }
    if (req?.path === '/api/market-intelligence' || req?.originalUrl?.split('?')[0] === '/api/market-intelligence') {
      // This middleware runs before the original server's CORS middleware,
      // so the isolated endpoint must provide its own CORS headers.
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      if (req.method === 'OPTIONS') return res.sendStatus(204);
      try { return res.json(await intelligence(String(req.query?.refresh || '') === '1')); }
      catch (e) { return res.status(502).json({ success: false, error: e.message, source: 'strike-pulse-market-intelligence' }); }
    }
    return next();
  };
  return ORIGINAL_USE.call(this, middleware, ...args);
};

express.application.get = function(path, ...handlers) {
  if (path === '/api/market-intelligence') {
    return ORIGINAL_GET.call(this, path, async (req, res) => {
      try { res.json(await intelligence()); }
      catch (e) { res.status(502).json({ success: false, error: e.message, source: 'strike-pulse-market-intelligence' }); }
    });
  }
  return ORIGINAL_GET.call(this, path, ...handlers);
};

console.log('[MARKET INTELLIGENCE] isolated route loaded — /api/market-intelligence');
