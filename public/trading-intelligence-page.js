/* Strike Pulse — standalone Trading Intelligence page */
(()=>{'use strict';
if(window.__SP_TRADING_INTELLIGENCE_PAGE_V1__)return;
window.__SP_TRADING_INTELLIGENCE_PAGE_V1__=true;
const API='https://strike-pulse-relay.onrender.com/api/market-intelligence';
const ROOT_ID='sp-ti-page';
const $=(sel,root=document)=>root.querySelector(sel);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);
const fmt=(v,d=2)=>num(v)==null?'—':Number(v).toLocaleString('en-IN',{minimumFractionDigits:d,maximumFractionDigits:d});
function combinedOI(callOI,putOI){const call=num(callOI),put=num(putOI);return call==null||put==null?null:call+put;}
const table=(heads,rows,empty)=>'<div class="ti-table-wrap"><table><thead><tr>'+heads.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+(rows.length?rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v??'—')+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="'+heads.length+'" class="ti-empty">'+esc(empty||'No verified records available')+'</td></tr>')+'</tbody></table></div>';
let busy=false,lastGood=null,root=null,lastMainRefreshAt=0;
function markup(){return [
'<header class="ti-hero"><div><p class="ti-eyebrow">STRIKE PULSE · RESEARCH TERMINAL</p><h1>Trading Intelligence</h1><p class="ti-lead">Institutional activity, disclosed large deals, delivery participation and ownership disclosures. Exchange-published data only — research and analysis, not trading execution.</p></div><div class="ti-tools"><span class="ti-status" id="ti-status" role="status">Connecting to verified sources…</span><button class="ti-refresh" id="ti-refresh" type="button">↻ Refresh All</button></div></header>',
'<nav class="ti-nav" aria-label="Trading Intelligence sections"><a href="#ti-overview">Market Overview</a><a href="#ti-sectors">Sector Rotation</a><a href="#ti-options">Options Intelligence</a><a href="#ti-intraday">Intraday Trends</a><a href="#ti-institutional">Institutional Activity</a><a href="#ti-live-pressure">Live Activity</a><a href="#ti-stock-flow">Stock-wise Holdings</a><a href="#ti-bulk">Bulk Deals</a><a href="#ti-block">Block Deals</a><a href="#ti-short-selling">Short Selling</a><a href="#ti-delivery">Delivery Trends</a><a href="#ti-ownership">Ownership & Disclosures</a></nav>',
'<section class="ti-section" id="ti-overview"><div class="ti-section-head"><div><h2>00 · Market Regime & Breadth</h2><p class="ti-desc">Cross-index direction, volatility context and NIFTY 50 participation breadth.</p></div><span class="ti-meta" id="ti-overview-meta">Awaiting verified snapshot</span></div><div class="ti-overview-grid"><article class="ti-regime-card"><small>MARKET REGIME</small><strong id="ti-regime-label">—</strong><span id="ti-regime-score">Score —</span></article><div class="ti-breadth-grid"><article class="ti-kpi"><small>ADVANCES</small><strong id="ti-breadth-adv">—</strong></article><article class="ti-kpi"><small>DECLINES</small><strong id="ti-breadth-dec">—</strong></article><article class="ti-kpi"><small>UNCHANGED</small><strong id="ti-breadth-unch">—</strong></article></div></div><div id="ti-index-grid" class="ti-index-grid"></div><div id="ti-signals" class="ti-signals"></div><p class="ti-note">Regime is a rule-based summary of available index momentum and India VIX. It is context, not a prediction or trade instruction.</p></section><section class="ti-section" id="ti-sectors"><div class="ti-section-head"><div><h2>08 · Sector Rotation Intelligence</h2><p class="ti-desc">NSE sector-index performance ranked by reported percentage change.</p></div><span class="ti-meta" id="ti-sector-meta">Awaiting sector quotes</span></div><div id="ti-sector-grid" class="ti-sector-grid"></div><p class="ti-note">Sector index movement indicates relative momentum; it does not establish institutional buying or fund flows.</p></section><section class="ti-section" id="ti-options"><div class="ti-section-head"><div><h2>09 · Options Intelligence</h2><p class="ti-desc">NIFTY option-chain positioning from the existing verified option-chain relay.</p></div><span class="ti-meta" id="ti-options-meta">Awaiting option chain</span></div><div class="ti-kpis ti-options-kpis"><article class="ti-kpi"><small>PUT / CALL OI RATIO</small><strong id="ti-options-pcr">—</strong><span>Aggregate open interest ratio</span></article><article class="ti-kpi"><small>MAX PAIN</small><strong id="ti-options-maxpain">—</strong><span id="ti-options-expiry">Expiry —</span></article><article class="ti-kpi"><small>TOTAL CALL OI</small><strong id="ti-options-calloi">—</strong><span>Contracts as supplied by relay</span></article><article class="ti-kpi"><small>TOTAL PUT OI</small><strong id="ti-options-putoi">—</strong><span>Contracts as supplied by relay</span></article></div><div class="ti-options-layout"><div><h3>Highest Combined OI Strikes</h3><div id="ti-options-strikes"></div></div><div><h3>OI Distribution</h3><div id="ti-options-bars"></div></div></div><p class="ti-note">PCR and Max Pain are positioning statistics, not standalone buy/sell signals. Figures are only shown when the relay returns a verified chain.</p></section><section class="ti-section" id="ti-intraday"><div class="ti-section-head"><div><h2>10 · Intraday Trend Monitor</h2><p class="ti-desc">Five-minute index history supplied by the market-intelligence service.</p></div><span class="ti-meta" id="ti-intraday-meta">Awaiting intraday history</span></div><div id="ti-intraday-grid" class="ti-intraday-grid"></div><p class="ti-note">Yahoo Finance fallback data may be delayed or incomplete. Missing points are not interpolated; this chart is for context only.</p></section><section class="ti-section" id="ti-institutional"><div class="ti-section-head"><div><h2>01 · Institutional Activity</h2><p class="ti-desc">Market-wide FII/FPI and DII cash-market gross purchases, gross sales and net flow.</p></div><span class="ti-meta" id="ti-inst-meta">NSE India · awaiting report</span></div><div class="ti-kpis"><article class="ti-kpi"><small>FII / FPI NET FLOW · ₹ CRORE</small><strong id="ti-fii-net">—</strong><span id="ti-fii-date">Report date: —</span></article><article class="ti-kpi"><small>DII NET FLOW · ₹ CRORE</small><strong id="ti-dii-net">—</strong><span id="ti-dii-date">Report date: —</span></article></div><div id="ti-inst-table" style="margin-top:14px"></div><p class="ti-note">These are market-wide totals, not stock-wise flows. Exchange figures may be provisional and can be revised. Report date and source are shown separately from the time this page fetched the data.</p></section>',
'<section class="ti-section" id="ti-live-pressure"><div class="ti-section-head"><div><h2>02 · Live Market Pressure Tracker</h2><p class="ti-desc">Same-day NIFTY 50 market-pressure estimate, refreshed automatically during market hours.</p></div><span class="ti-meta" id="ti-live-meta">Connecting to NSE snapshot…</span></div><div class="ti-live-disclaimer">ESTIMATED MARKET PROXY · This is turnover-weighted price momentum, not confirmed FII/DII flow. It cannot identify the investor behind a trade.</div><div class="ti-live-kpis"><article class="ti-kpi"><small>MARKET PRESSURE SCORE</small><strong id="ti-live-score">—</strong><span id="ti-live-bias">Waiting for live snapshot</span></article><article class="ti-kpi"><small>ADVANCING STOCK TURNOVER · ₹ CR</small><strong id="ti-live-up">—</strong><span id="ti-live-adv">Advancing stocks: —</span></article><article class="ti-kpi"><small>DECLINING STOCK TURNOVER · ₹ CR</small><strong id="ti-live-down">—</strong><span id="ti-live-dec">Declining stocks: —</span></article></div><div class="ti-live-tables"><div><h3>Strongest Positive Pressure</h3><div id="ti-live-positive"></div></div><div><h3>Strongest Negative Pressure</h3><div id="ti-live-negative"></div></div></div><p class="ti-note" id="ti-live-note">NSE constituent snapshot is used where available. Auto-refresh interval: 30 seconds. Actual FII/DII identity-wise intraday trades are not publicly identified by this feed.</p></section>',
'<section class="ti-section" id="ti-stock-flow"><div class="ti-section-head"><div><h2>03 · Stock-wise Institutional Holdings</h2><p class="ti-desc">Company-wise FII/FPI, DII and mutual-fund ownership percentages from NSE shareholding-pattern XBRL filings.</p></div><span class="ti-meta" id="ti-stock-flow-meta">Awaiting parsed NSE XBRL holdings</span></div><div id="ti-stock-flow-table"></div><p class="ti-note">These are reported shareholding snapshots for each filing date, not daily gross purchases, sales or net flows. Missing categories are left blank; holdings changes are not treated as transactions.</p></section>',
'<section class="ti-section" id="ti-bulk"><div class="ti-section-head"><div><h2>04 · Bulk Deals</h2><p class="ti-desc">Exchange-disclosed bulk transactions in the available report window.</p></div><span class="ti-meta" id="ti-bulk-meta">NSE disclosures</span></div><div id="ti-bulk-table"></div></section>',
'<section class="ti-section" id="ti-block"><div class="ti-section-head"><div><h2>05 · Block Deals</h2><p class="ti-desc">Exchange-disclosed block transactions in the available report window.</p></div><span class="ti-meta" id="ti-block-meta">NSE disclosures</span></div><div id="ti-block-table"></div></section>',
'<section class="ti-section" id="ti-short-selling"><div class="ti-section-head"><div><h2>05A · Short Selling Disclosures</h2><p class="ti-desc">Exchange-reported security-wise short-selling quantities in the available report window.</p></div><span class="ti-meta" id="ti-short-selling-meta">NSE disclosures</span></div><div id="ti-short-selling-table"></div><p class="ti-note">Reported short-selling quantity is a market activity statistic. It is not outstanding short interest, a net position, or a standalone directional signal.</p></section>',
'<section class="ti-section" id="ti-delivery"><div class="ti-section-head"><div><h2>06 · Delivery Trends</h2><p class="ti-desc">Security-wise deliverable quantity and delivery percentage from NSE full bhavcopy.</p></div><span class="ti-meta" id="ti-delivery-meta">NSE full bhavcopy</span></div><div class="ti-toolbar"><span class="ti-meta">Ranked by deliverable quantity · thinly traded symbols filtered</span><input class="ti-search" id="ti-search" type="search" placeholder="Filter visible tables by symbol / client"></div><div class="ti-delivery-grid"><div><h3>Highest Deliverable Quantity</h3><div id="ti-delivery-table"></div></div><div><h3>Highest Delivery Percentage</h3><div id="ti-delivery-percent-table"></div></div></div><p class="ti-note" id="ti-delivery-note">Delivery is a participation metric, not proof of institutional buying or a directional signal. Thinly traded symbols are filtered from both rankings.</p></section>',
'<section class="ti-section" id="ti-ownership"><div class="ti-section-head"><div><h2>07 · Ownership & Regulatory Disclosures</h2><p class="ti-desc">Promoter, insider and mutual-fund portfolio disclosures.</p></div><span class="ti-meta" id="ti-ownership-meta">NSE shareholding filings · awaiting report</span></div><div class="ti-placeholder-grid"><article class="ti-placeholder"><strong>Promoter Shareholding</strong><span id="ti-promoter-state">Waiting for verified NSE XBRL percentage facts.</span></article><article class="ti-placeholder"><strong>Insider Transactions</strong><span id="ti-insider-state">SEBI PIT / exchange disclosure parser is not connected yet. No inferred insider activity is shown.</span></article><article class="ti-placeholder"><strong>Mutual Fund Shareholding</strong><span id="ti-mf-state">Mutual-fund category is shown only when explicitly reported in the XBRL filing.</span></article></div><div id="ti-ownership-table" style="margin-top:14px"></div><div id="ti-ownership-parsed" style="margin-top:16px"></div><div class="ti-section-head" style="margin-top:18px"><div><h3>Latest NSE Insider Trading Notices</h3><p class="ti-desc">Official RSS disclosure notices and source links, not a normalized trade ledger.</p></div><span class="ti-meta" id="ti-insider-meta">Awaiting NSE feed</span></div><div id="ti-insider-table"></div><p class="ti-note" id="ti-ownership-note">NSE filing index is shown separately from detailed ownership percentages. Open the original XBRL report for full promoter and public-holder breakdowns.</p></section>',
'<footer class="ti-footer">Powered By Yash Jotani · Data is shown only when a source response is available. A successful refresh does not imply live market data; some exchange reports are published after market hours. Research only.</footer>'
].join('')}

function renderLivePressure(payload){
 const d=payload?.data||payload||{};
 const meta=$('#ti-live-meta',root);
 if(!d.available){meta.textContent=d.reason||'Live snapshot unavailable';$('#ti-live-note',root).textContent='NSE live constituent snapshot is currently unavailable. Official FII/DII report remains separate.';return;}
 const score=$('#ti-live-score',root),bias=$('#ti-live-bias',root);
 score.textContent=(d.pressure>0?'+':'')+fmt(d.pressure)+'%';
 score.className=d.pressure>0?'ti-positive':d.pressure<0?'ti-negative':'';
 bias.textContent=d.bias+' · '+d.session;
 $('#ti-live-up',root).textContent=fmt(d.upTurnoverCr);
 $('#ti-live-down',root).textContent=fmt(d.downTurnoverCr);
 $('#ti-live-adv',root).textContent='Advancing stocks: '+d.advances+' / '+d.symbols;
 $('#ti-live-dec',root).textContent='Declining stocks: '+d.declines+' / '+d.symbols;
 meta.textContent=d.source+' · '+d.reportDate+' · '+new Date(d.updatedAt||Date.now()).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'});
 const map=rows=>rows.map(x=>[x.symbol,(x.change>0?'+':'')+fmt(x.change)+'%',fmt(x.turnoverCr),fmt(x.pressureContribution)]);
 $('#ti-live-positive',root).innerHTML=table(['Symbol','Change','Turnover ₹ Cr','Pressure'],map(d.topPositive||[]),'No positive movers available.');
 $('#ti-live-negative',root).innerHTML=table(['Symbol','Change','Turnover ₹ Cr','Pressure'],map(d.topNegative||[]),'No negative movers available.');
 $('#ti-live-note',root).textContent='Method: '+d.method+'. '+d.disclaimer+' Auto-refresh: every 30 seconds during the session.';
}
async function loadLivePressure(force=false){
 try{
  const url='https://strike-pulse-relay.onrender.com/api/live-market-pressure'+(force?'?refresh=1&t=':'?t=')+Date.now();
  const res=await fetch(url,{cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(18000)});
  const payload=await res.json();
  if(!res.ok||payload?.success!==true)throw Error(payload?.error||('HTTP '+res.status));
  renderLivePressure(payload.data);
 }catch(e){$('#ti-live-meta',root).textContent='Live estimate unavailable · '+(e.message||'source error');}
}

function init(){
 root=document.getElementById(ROOT_ID);
 if(!root){console.warn('[Strike Pulse] Trading Intelligence root not found; page script did not mount.');return;}
 root.innerHTML=markup();
 $('#ti-refresh',root).addEventListener('click',()=>{load(true);loadLivePressure(true);});
 $('#ti-search',root).addEventListener('input',e=>filterTables(e.target.value));
 load(false);
 loadLivePressure(false);
 if(!window.__SP_TI_LIVE_PRESSURE_TIMER__){window.__SP_TI_LIVE_PRESSURE_TIMER__=setInterval(()=>{const now=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Kolkata'}));const day=now.getDay(),mins=now.getHours()*60+now.getMinutes();if(document.visibilityState!=='hidden'&&day>=1&&day<=5&&mins>=540&&mins<930)loadLivePressure(false);},30000);}
 if(!window.__SP_TI_MAIN_REFRESH_TIMER__){window.__SP_TI_MAIN_REFRESH_TIMER__=setInterval(()=>{const now=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Kolkata'}));const day=now.getDay(),mins=now.getHours()*60+now.getMinutes();const marketOpen=day>=1&&day<=5&&mins>=555&&mins<930;if(document.visibilityState!=='hidden'&&marketOpen&&!busy&&Date.now()-lastMainRefreshAt>=60000)load(false);},60000);}
}
function filterTables(value){const term=String(value||'').trim().toUpperCase();['#ti-bulk-table','#ti-block-table','#ti-short-selling-table','#ti-delivery-table','#ti-delivery-percent-table'].forEach(sel=>{const box=$(sel,root);if(!box)return;box.querySelectorAll('tbody tr').forEach(tr=>{tr.hidden=!!term&&!tr.textContent.toUpperCase().includes(term);});});}
function setNet(id,row){const el=$(id,root),v=num(row?.netValue);el.textContent=fmt(v);el.className=v==null?'':v>0?'ti-positive':v<0?'ti-negative':'';}
function dealMatchKey(x){return [x.date,x.symbol,String(x.clientName||'').trim().toUpperCase(),x.side,num(x.quantity),num(x.averagePrice)].join('|');}
function renderDeals(targetId,metaId,section,dateRange,otherRows,otherLabel){const data=section||{},rows=Array.isArray(data.rows)?data.rows:[],otherKeys=new Set((Array.isArray(otherRows)?otherRows:[]).map(dealMatchKey));const mapped=rows.map(x=>{const cross=otherKeys.has(dealMatchKey(x));return [x.date,x.symbol,x.clientName,x.side,fmt(x.quantity,0),fmt(x.averagePrice),num(x.quantity)!=null&&num(x.averagePrice)!=null?fmt(num(x.quantity)*num(x.averagePrice),2):'—',cross?otherLabel:'—'];});$(targetId,root).innerHTML=table(['Date','Symbol','Client','Side','Quantity','Avg Price','Deal Value','Cross-listed'],mapped,'No disclosed records in the available report window.');const range=data.date||dateRange||'report date unavailable';const overlap=mapped.filter(row=>row[7]===otherLabel).length;$(metaId,root).textContent=data.available?String(data.totalRows??rows.length)+' disclosed records · '+String(range)+' · '+overlap+' also listed in '+otherLabel:(data.reason||'Source unavailable');}

function renderOverview(data){
 const regime=data.regime||{},breadth=data.breadth||{},indices=data.indices||{};
 $('#ti-regime-label',root).textContent=regime.label||'UNKNOWN';
 $('#ti-regime-label',root).className=regime.label==='BULLISH'?'ti-positive':regime.label==='BEARISH'?'ti-negative':'';
 $('#ti-regime-score',root).textContent='Score '+(num(regime.score)==null?'—':fmt(regime.score,1))+(num(regime.averageChange)==null?'':' · Avg '+fmt(regime.averageChange,2)+'%');
 $('#ti-breadth-adv',root).textContent=num(breadth.advances)==null?'—':fmt(breadth.advances,0);
 $('#ti-breadth-dec',root).textContent=num(breadth.declines)==null?'—':fmt(breadth.declines,0);
 $('#ti-breadth-unch',root).textContent=num(breadth.unchanged)==null?'—':fmt(breadth.unchanged,0);
 $('#ti-overview-meta',root).textContent=(data.market?.session||'Session unknown')+' · '+(breadth.source||'Breadth unavailable');
 const labels={nifty:'NIFTY 50',banknifty:'BANK NIFTY',finnifty:'FINNIFTY',sensex:'SENSEX',vix:'INDIA VIX'};
 const cards=Object.entries(labels).filter(([key])=>indices[key]).map(([key,label])=>{
  const q=indices[key],v=num(q.change),cls=key==='vix'?'':v>0?'ti-positive':v<0?'ti-negative':'';
  const sourceLabel=key==='vix'?(indices.volatility?.label||q.source||'NSE snapshot'):(q.source||'NSE snapshot');
  return '<article class="ti-index-card"><small>'+esc(label)+'</small><strong>'+fmt(q.price)+'</strong><span class="'+cls+'">'+(v>0?'+':'')+fmt(v)+'%</span><em>'+esc(sourceLabel)+'</em></article>';
 });
 $('#ti-index-grid',root).innerHTML=cards.length?cards.join(''):'<div class="ti-empty">No verified index quotes returned.</div>';
 const signals=Array.isArray(data.signals)?data.signals:[];
 $('#ti-signals',root).innerHTML=signals.length?signals.map(s=>'<span class="ti-signal">'+esc(s)+'</span>').join(''):'<span class="ti-meta">No additional market signals available.</span>';
}
function renderSectors(data){
 const sectors=data.indices?.sectors||{},rows=Object.entries(sectors).filter(([,v])=>v&&num(v.change)!=null).sort((a,b)=>b[1].change-a[1].change);
 $('#ti-sector-meta',root).textContent=rows.length+' verified sector quotes';
 $('#ti-sector-grid',root).innerHTML=rows.length?rows.map(([key,v])=>{
  const value=num(v.change),width=Math.max(2,Math.min(100,Math.abs(value)*20));
  return '<article class="ti-sector-card"><div><strong>'+esc(v.name||key.toUpperCase())+'</strong><b class="'+(value>0?'ti-positive':value<0?'ti-negative':'')+'">'+(value>0?'+':'')+fmt(value)+'%</b></div><div class="ti-sector-track"><i class="'+(value>=0?'up':'down')+'" style="width:'+width+'%"></i></div><small>'+esc(v.source||'NSE sector index')+'</small></article>';
 }).join(''):'<div class="ti-empty">Sector quotes are unavailable from the current sources.</div>';
}
function renderOptions(data){
 const o=data.options||{},meta=$('#ti-options-meta',root);
 if(!o.available){meta.textContent=o.error||'Verified option chain unavailable';['#ti-options-pcr','#ti-options-maxpain','#ti-options-calloi','#ti-options-putoi'].forEach(id=>$(id,root).textContent='—');$('#ti-options-expiry',root).textContent='Expiry —';$('#ti-options-strikes',root).innerHTML=table(['Strike','Call OI','Put OI','Combined OI'],[],'No verified option-chain rows returned.');$('#ti-options-bars',root).textContent='OI distribution unavailable.';return;}
 meta.textContent=(o.source||'Option-chain relay')+' · '+(o.symbol||'NIFTY');
 $('#ti-options-pcr',root).textContent=fmt(o.pcr,3);
 $('#ti-options-maxpain',root).textContent=fmt(o.maxPain,0);
 $('#ti-options-expiry',root).textContent='Expiry '+String(o.expiry||'—');
 $('#ti-options-calloi',root).textContent=fmt(o.totalCallOI,0);
 $('#ti-options-putoi',root).textContent=fmt(o.totalPutOI,0);
 const strikes=(Array.isArray(o.strikes)?o.strikes:[]).map(x=>({...x,combined:combinedOI(x.callOI,x.putOI)})).sort((a,b)=>a.combined==null?(b.combined==null?0:1):b.combined==null?-1:b.combined-a.combined).slice(0,10);
 $('#ti-options-strikes',root).innerHTML=table(['Strike','Call OI','Put OI','Combined OI'],strikes.map(x=>[fmt(x.strike,0),fmt(x.callOI,0),fmt(x.putOI,0),fmt(x.combined,0)]),'No strike data available.');
 const complete=strikes.filter(x=>x.combined!=null),max=Math.max(1,...complete.map(x=>x.combined));
 $('#ti-options-bars',root).innerHTML=complete.slice(0,7).map(x=>'<div class="ti-oi-row"><span>'+fmt(x.strike,0)+'</span><div><i style="width:'+Math.max(2,x.combined/max*100)+'%"></i></div><b>'+fmt(x.combined,0)+'</b></div>').join('')||'OI distribution unavailable: one or both side values are missing.';
}
function renderIntraday(data){
 const intraday=data.intraday||{},series=intraday.series||{},meta=intraday.seriesMeta||{},names={nifty:'NIFTY 50',banknifty:'BANK NIFTY',finnifty:'FINNIFTY',sensex:'SENSEX'};
 let count=0;
 const cards=Object.entries(names).filter(([key])=>Array.isArray(series[key])&&series[key].some(p=>num(p.change)!=null)).map(([key,label])=>{
  const points=series[key].filter(p=>num(p.change)!=null),vals=points.map(p=>num(p.change)),min=Math.min(...vals),max=Math.max(...vals),span=Math.max(.01,max-min);
  const coords=vals.map((v,i)=>(i/(Math.max(1,vals.length-1))*280)+','+(58-((v-min)/span*50))).join(' ');
  const last=vals[vals.length-1];count+=points.length;
  const m=meta[key]||{},fresh=String(m.freshness||'').toUpperCase();
  const statusLabel=({FRESH:'FRESH',DELAYED:'DELAYED',STALE:'STALE',UNAVAILABLE:'UNAVAILABLE','PRE-OPEN':'PRE-OPEN',CLOSED:'CLOSED'})[fresh]||'STATUS UNKNOWN';
  const statusStyle=fresh==='FRESH'?'background:#e8f7ef;color:#137a43;border:1px solid #b9e5cb;':fresh==='DELAYED'?'background:#fff4df;color:#95600b;border:1px solid #f0d49b;':fresh==='STALE'||fresh==='UNAVAILABLE'?'background:#fff0f0;color:#b4232c;border:1px solid #f0c2c4;':'background:#eef2f6;color:#526579;border:1px solid #dbe3eb;';
  const age=m.ageSeconds==null?'':Number(m.ageSeconds)<60?' · '+Math.max(0,Math.round(m.ageSeconds))+'s old':' · '+Math.floor(Number(m.ageSeconds)/60)+'m old';
  const volumeNote=m.volumeAvailable===false?(m.volumeNote||'Volume data unavailable'):m.volumeAvailable===true?'Volume data available':'Volume status not supplied';
  return '<article class="ti-intraday-card"><div><strong>'+label+'</strong><b class="'+(last>0?'ti-positive':last<0?'ti-negative':'')+'">'+(last>0?'+':'')+fmt(last)+'%</b></div><div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:7px"><span style="display:inline-block;padding:3px 7px;border-radius:999px;font-size:9px;font-weight:800;letter-spacing:.04em;'+statusStyle+'">'+statusLabel+'</span><small style="color:#64748b;font-size:9px">'+esc(age.trim().replace(/^· /,''))+'</small></div><svg viewBox="0 0 280 64" role="img" aria-label="'+label+' intraday percentage change"><polyline points="'+coords+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><small>'+points.length+' five-minute points · '+esc(points[0].timestamp?new Date(points[0].timestamp).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'}):'09:15')+' – '+esc(points[points.length-1].timestamp?new Date(points[points.length-1].timestamp).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'}):'latest')+'</small><small style="display:block;margin-top:5px;color:#64748b;font-size:9px;line-height:1.5">'+esc(volumeNote)+'</small></article>';
 });
 $('#ti-intraday-meta',root).textContent=count+' reported five-minute points · '+(intraday.source||'source unavailable')+(intraday.status?' · Overall '+intraday.status:'');
 $('#ti-intraday-grid',root).innerHTML=cards.length?cards.join(''):'<div class="ti-empty">No valid intraday history points returned by the source.</div>';
}


function renderStockInstitutionalOwnership(data){
 const d=data||{},meta=$('#ti-stock-flow-meta',root),box=$('#ti-stock-flow-table',root);
 const rows=Array.isArray(d.rows)?d.rows:[];
 const parsed=rows.filter(x=>x.parsed?.available&&(
  x.parsed?.percentages?.fii!=null||x.parsed?.percentages?.dii!=null||x.parsed?.percentages?.mutualFunds!=null
 ));
 const pct=(v)=>v==null?'—':fmt(v,2)+'%';
 meta.textContent=parsed.length+' filing(s) with explicit institutional holding facts · '+(d.source||'NSE XBRL');
 const display=parsed.map(x=>{
  const p=x.parsed?.percentages||{};
  return [x.symbol||x.company||'—',x.date||'—',pct(p.fii),pct(p.dii),pct(p.mutualFunds)];
 });
 box.innerHTML=table(['Symbol / Company','As on date','FII / FPI %','DII %','Mutual Funds %'],display,
  d.available?'No parsed filing currently contains explicit FII, DII or mutual-fund percentage facts.':'NSE shareholding XBRL data is unavailable; no institutional holdings are estimated.');
}

function renderOwnership(data){
 const d=data||{},meta=$('#ti-ownership-meta',root),rows=Array.isArray(d.rows)?d.rows:[];
 if(!d.available){
  meta.textContent=d.reason||'NSE shareholding filings unavailable';
  $('#ti-ownership-table',root).innerHTML=table(['Symbol / Company','As on','Submitted','Broadcast','Original XBRL'],[],'No verified shareholding filing records returned.');
  $('#ti-ownership-parsed',root).innerHTML='';
  $('#ti-promoter-state',root).textContent='NSE shareholding XBRL is unavailable; no promoter percentage is estimated.';
  $('#ti-mf-state',root).textContent='NSE shareholding XBRL is unavailable; no mutual-fund percentage is estimated.';
  $('#ti-ownership-note',root).textContent='The NSE shareholding-pattern filing source is currently unavailable. No ownership percentages are estimated.';
  return;
 }
 const parsed=rows.filter(x=>x.parsed?.available);
 meta.textContent=(d.source||'NSE India')+' · '+String(d.totalRows??rows.length)+' filings · '+String(d.parsedRows??parsed.length)+' XBRL parsed · '+String(d.from||'')+' to '+String(d.to||'');
 const body=rows.map(x=>{
  const hostOk=/^https:\/\/(?:nsearchives\.nseindia\.(?:in|com)|www\.nseindia\.in)\//i.test(String(x.reportUrl||''));
  const report=hostOk?'<a href="'+esc(x.reportUrl)+'" target="_blank" rel="noopener noreferrer">Open XBRL</a>':'—';
  const state=x.parsed?.available?'Parsed':(x.parsed?.reason||'Not parsed');
  return '<tr><td>'+esc(x.symbol||x.company||'—')+'</td><td>'+esc(x.date||'—')+'</td><td>'+esc(x.submissionDate||'—')+'</td><td>'+esc(x.broadcastDate||'—')+'</td><td>'+report+'</td><td>'+esc(state)+'</td></tr>';
 }).join('');
 $('#ti-ownership-table',root).innerHTML='<div class="ti-table-wrap"><table><thead><tr><th>Symbol / Company</th><th>As on</th><th>Submitted</th><th>Broadcast</th><th>Original XBRL</th><th>Parser</th></tr></thead><tbody>'+(body||'<tr><td colspan="6" class="ti-empty">No shareholding filings found in this report window.</td></tr>')+'</tbody></table></div>';
 const pct=(obj,key)=>obj?.[key]==null?'—':fmt(obj[key],2)+'%';
 const parsedRows=parsed.map(x=>{
  const p=x.parsed||{},v=p.percentages||{};
  return [x.symbol||x.company||'—',x.date||'—',pct(v,'promoter'),pct(v,'public'),pct(v,'fii'),pct(v,'dii'),pct(v,'mutualFunds'),p.totalShares==null?'—':Number(p.totalShares).toLocaleString('en-IN')];
 });
 $('#ti-ownership-parsed',root).innerHTML='<h3>Parsed Shareholding Pattern · Latest NSE XBRL Filings</h3><p class="ti-desc">Aggregate percentages extracted from original filing facts. Blank values mean that category was not present or could not be parsed.</p>'+table(['Symbol','As on','Promoter %','Public %','FII %','DII %','Mutual Funds %','Total Shares'],parsedRows,'No filing in the current batch returned recognized shareholding percentage facts.');
 const promoterCount=parsed.filter(x=>x.parsed?.percentages?.promoter!=null).length;
 const mfCount=parsed.filter(x=>x.parsed?.percentages?.mutualFunds!=null).length;
 $('#ti-promoter-state',root).textContent=promoterCount+' parsed filing(s) contain an explicit promoter-group percentage. This is reported ownership, not a promoter buy/sell transaction.';
 $('#ti-mf-state',root).textContent=mfCount+' parsed filing(s) contain an explicit mutual-fund category percentage; not a monthly portfolio transaction ledger.';
 $('#ti-ownership-note',root).textContent=d.note||'Percentages are taken from recognized NSE XBRL facts. Missing categories are left blank; no values are inferred.';
}


function renderInsiderNotices(data){
 const d=data||{},meta=$('#ti-insider-meta',root),rows=Array.isArray(d.rows)?d.rows:[],tx=d.transactions||{},trades=Array.isArray(tx.rows)?tx.rows:[];
 const numText=v=>v==null?'—':Number(v).toLocaleString('en-IN',{maximumFractionDigits:2});
 const txBody=trades.map(x=>{
  const href=String(x.sourceUrl||'');
  const safe=/^https:\/\/(?:nsearchives\.nseindia\.com|www\.nseindia\.in|www\.nseindia\.com)\//i.test(href);
  const link=safe?'<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">Filing</a>':'—';
  return '<tr><td>'+esc(x.tradeDate||x.broadcastDateTime||'—')+'</td><td><strong>'+esc(x.symbol||'—')+'</strong><br>'+esc(x.company||'')+'</td><td>'+esc(x.person||'—')+'</td><td>'+esc(x.category||'—')+'</td><td>'+esc(x.transactionType||'—')+'</td><td>'+esc(x.mode||'—')+'</td><td>'+esc(numText(x.quantity))+'</td><td>'+esc(numText(x.valueInr))+'</td><td>'+esc(numText(x.heldAfter))+'</td><td>'+link+'</td></tr>';
 }).join('');
 const noticeBody=rows.map(x=>{
  const href=String(x.link||'');
  const safe=/^https:\/\/(?:nsearchives\.nseindia\.com|www\.nseindia\.in|www\.nseindia\.com)\//i.test(href);
  const link=safe?'<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">Open notice</a>':'—';
  return '<tr><td>'+esc(x.date||'—')+'</td><td>'+esc(x.title||x.description||'—')+'</td><td>'+link+'</td></tr>';
 }).join('');
 const hasVerifiedData=d.available===true||tx.available===true||rows.length>0||trades.length>0;
 if(!hasVerifiedData){
  const reason=d.reason||tx.reason||'NSE RSS and XBRL sources are currently unavailable.';
  meta.textContent=reason;
  $('#ti-insider-table',root).innerHTML='<p class="ti-desc">'+esc(reason)+'</p>'+table(['Date','Disclosure','Source'],[],'No verified insider disclosure records returned.');
  $('#ti-insider-state',root).textContent='Insider transaction and notice sources are currently unavailable. No activity is inferred.';
  return;
 }
 meta.textContent=(d.source||'NSE India')+' · RSS '+(d.rssAvailable===false?'unavailable':'available')+' · '+String(tx.filingsFound??0)+' filings checked · '+String(tx.parsedTransactions??trades.length)+' transactions parsed';
 const tradeTable='<h3>Parsed Insider Transactions · NSE XBRL</h3><p class="ti-desc">'+esc(tx.note||tx.reason||'Transaction details are extracted from original exchange filings. Values are shown only when present in the filing.')+'</p><div class="ti-table-wrap"><table><thead><tr><th>Trade Date</th><th>Company</th><th>Person</th><th>Category</th><th>Type</th><th>Mode</th><th>Quantity</th><th>Value (₹)</th><th>Holding After</th><th>Source</th></tr></thead><tbody>'+(txBody||'<tr><td colspan="10" class="ti-empty">'+esc(tx.reason||'No parsed insider transactions returned for this period.')+'</td></tr>')+'</tbody></table></div>';
 const noticesTable='<h3>Latest Exchange Notices</h3><div class="ti-table-wrap"><table><thead><tr><th>Published</th><th>Disclosure</th><th>Source</th></tr></thead><tbody>'+(noticeBody||'<tr><td colspan="3" class="ti-empty">'+esc(d.rssReason||'No insider notices in the current RSS feed.')+'</td></tr>')+'</tbody></table></div>';
 $('#ti-insider-table',root).innerHTML=tradeTable+noticesTable;
 $('#ti-insider-state',root).textContent=tx.available
  ? 'Parsed '+trades.length+' transaction(s) from NSE XBRL filings. Buy, sell and pledge disclosures are shown as reported; revisions are identified separately.'
  : 'Insider RSS notices are available, but transaction parsing is currently unavailable: '+String(tx.reason||'unknown source error');
}
function render(data){
 renderOverview(data);renderSectors(data);renderOptions(data);renderIntraday(data);renderStockInstitutionalOwnership(data.ownership);renderOwnership(data.ownership);renderInsiderNotices(data.insiderNotices);
 const p=data.participants||{},rows=Array.isArray(p.rows)?p.rows:[],find=s=>rows.find(x=>String(x.category||'').toUpperCase().includes(s)),fii=find('FII')||find('FPI'),dii=find('DII');
 setNet('#ti-fii-net',fii);setNet('#ti-dii-net',dii);
 $('#ti-fii-date',root).textContent='Report date: '+String(p.date||fii?.date||'—');
 $('#ti-dii-date',root).textContent='Report date: '+String(p.date||dii?.date||'—');
 $('#ti-inst-meta',root).textContent=(p.source||'NSE India')+(p.provisional?' · Provisional':'')+(p.available?' · Available':' · Unavailable');
 $('#ti-inst-table',root).innerHTML=table(['Category','Gross Buy (₹ Cr)','Gross Sell (₹ Cr)','Net (₹ Cr)'],rows.map(x=>[x.category,fmt(x.buyValue),fmt(x.sellValue),fmt(x.netValue)]),p.reason||'FII/DII report unavailable.');
 const deals=data.largeDeals||{},dealRange=deals.from&&deals.to?deals.from+' to '+deals.to:null;const bulkRows=Array.isArray(deals.bulk?.rows)?deals.bulk.rows:[],blockRows=Array.isArray(deals.block?.rows)?deals.block.rows:[];renderDeals('#ti-bulk-table','#ti-bulk-meta',deals.bulk,dealRange,blockRows,'Block Deals');renderDeals('#ti-block-table','#ti-block-meta',deals.block,dealRange,bulkRows,'Bulk Deals');
 const shortSelling=deals.shortSelling||{},shortRows=Array.isArray(shortSelling.rows)?shortSelling.rows:[];$('#ti-short-selling-table',root).innerHTML=table(['Date','Symbol','Security','Short Selling Qty'],shortRows.map(x=>[x.date,x.symbol,x.securityName,fmt(x.quantity,0)]),shortSelling.reason||'No verified short-selling records available.');$('#ti-short-selling-meta',root).textContent=shortSelling.available?String(shortSelling.totalRows??shortRows.length)+' disclosed records · '+String(dealRange||'report date unavailable')+' · NSE India':(shortSelling.reason||'NSE short-selling report unavailable');
 const delivery=data.delivery||{},top=Array.isArray(delivery.topByDeliveryQty)?delivery.topByDeliveryQty:[],topPercent=Array.isArray(delivery.topByDeliveryPercent)?delivery.topByDeliveryPercent:[];
 $('#ti-delivery-meta',root).textContent=delivery.available?'Report date: '+String(delivery.date||'—')+' · '+String(delivery.qualifiedRows??0)+' qualifying stocks':(delivery.reason||'NSE delivery report unavailable');
 $('#ti-delivery-table',root).innerHTML=table(['Symbol','Traded Qty','Deliverable Qty','Delivery %'],top.map(x=>[x.symbol,fmt(x.tradedQty,0),fmt(x.deliveryQty,0),fmt(x.deliveryPercent)]),delivery.reason||'No verified delivery rows available.');$('#ti-delivery-percent-table',root).innerHTML=table(['Symbol','Traded Qty','Deliverable Qty','Delivery %'],topPercent.map(x=>[x.symbol,fmt(x.tradedQty,0),fmt(x.deliveryQty,0),fmt(x.deliveryPercent)]),delivery.reason||'No verified delivery percentage rankings available.');
 $('#ti-status',root).textContent='Fetched '+new Date(data.generatedAt||Date.now()).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' · Report dates shown per section';
 filterTables($('#ti-search',root).value);
}
async function load(force){
 if(busy)return;busy=true;const btn=$('#ti-refresh',root),status=$('#ti-status',root);
 btn.disabled=true;btn.textContent='Fetching…';status.textContent=force?'Refreshing published sources…':'Loading published sources…';
 try{const url=API+(force?'?refresh=1&t=':'?t=')+Date.now();const res=await fetch(url,{cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(30000)});const data=await res.json();if(!res.ok||data?.success!==true)throw Error(data?.error||('HTTP '+res.status));render(data);lastGood=data;}
 catch(e){status.textContent=lastGood?'Refresh failed · showing previous successful data':'Data unavailable · '+(e.message||'source error');console.error('[Strike Pulse Trading Intelligence]',e);}
 finally{lastMainRefreshAt=Date.now();busy=false;btn.disabled=false;btn.textContent='↻ Refresh All';}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();