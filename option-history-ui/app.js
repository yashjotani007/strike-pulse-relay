(()=>{
"use strict";
const BASE="https://strike-pulse-relay.onrender.com/api";
const API=BASE+"/option-history/snapshots";
const $=id=>document.getElementById(id);
const state={points:[],symbols:[],busy:false,searchTimer:null,searchItems:[],activeSymbol:"NIFTY",loadedKey:null};
const labels={premium:"Premium",oi:"Open Interest",oi_change:"OI Change",volume:"Volume",iv:"Implied Volatility"};
const number=v=>{if(v===null||v===undefined||v==="")return null;const n=Number(v);return Number.isFinite(n)?n:null};
const fmt=v=>v==null?"—":Number(v).toLocaleString("en-IN",{maximumFractionDigits:2});
const dateKey=v=>String(v||"").slice(0,10);
function setStatus(s){$("status").textContent=s}
async function get(url){const r=await fetch(url,{cache:"no-store"});if(!r.ok)throw Error("API HTTP "+r.status);const j=await r.json();if(!j.success)throw Error(j.error||"API error");return j}
function metric(p){return number(p[$("metric").value])}
function draw(points){
 const svg=$("chart"),W=900,H=300,L=58,R=18,T=18,B=45,iw=W-L-R,ih=H-T-B;
 const vals=points.map(metric).filter(v=>v!=null);
 if(!vals.length){svg.innerHTML='<text x="450" y="150" text-anchor="middle" class="empty">No values available for this metric</text>';return}
 const min=Math.min(...vals),max=Math.max(...vals),pad=(max-min)*.12||Math.max(Math.abs(max)*.08,1),lo=min-pad,hi=max+pad;
 const data=points.map(p=>({p,v:metric(p)})).filter(x=>x.v!=null);
 const x=i=>L+(data.length<2?iw/2:i/(data.length-1)*iw),y=v=>T+(hi-v)/(hi-lo)*ih;
 const poly=data.map((d,i)=>x(i).toFixed(1)+","+y(d.v).toFixed(1)).join(" ");
 const area="M "+x(0)+" "+(T+ih)+" L "+data.map((d,i)=>x(i)+" "+y(d.v)).join(" L ")+" L "+x(data.length-1)+" "+(T+ih)+" Z";
 let grid="";for(let i=0;i<=5;i++){const v=hi-(hi-lo)*i/5,yy=T+ih*i/5;grid+='<line x1="'+L+'" y1="'+yy+'" x2="'+(W-R)+'" y2="'+yy+'" class="gridline"/><text x="'+(L-9)+'" y="'+(yy+4)+'" text-anchor="end" class="tick">'+fmt(v)+'</text>'}
 const dt=d=>Number.isNaN(d.getTime())?"":d.toLocaleString("en-IN",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"});
 const marks='<text x="'+L+'" y="'+(H-12)+'" class="tick">'+dt(new Date(data[0].p.observed_at))+'</text><text x="'+(W-R)+'" y="'+(H-12)+'" text-anchor="end" class="tick">'+dt(new Date(data.at(-1).p.observed_at))+'</text>';
 svg.innerHTML='<defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#42a5ff" stop-opacity=".25"/><stop offset="100%" stop-color="#42a5ff" stop-opacity="0"/></linearGradient></defs>'+grid+'<path d="'+area+'" class="area"/><polyline points="'+poly+'" class="series"/><circle cx="'+x(data.length-1)+'" cy="'+y(data.at(-1).v)+'" r="4.5" class="point"/>'+marks;
}
function render(){
 const strike=number($("strike").value),symbol=state.activeSymbol||$("symbol").value,type=$("type").value;
 const points=state.points.filter(p=>strike==null||number(p.strike)===strike).slice().sort((a,b)=>new Date(a.observed_at)-new Date(b.observed_at));
 $("count").textContent=String(points.length);const last=points.at(-1),m=$("metric").value;
 $("latest").textContent=last?fmt(metric(last)):"—";
 $("updated").textContent=last?new Date(last.observed_at).toLocaleString("en-IN",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",second:"2-digit"}):"—";
 $("chartTitle").textContent=labels[m]+" · "+symbol+" "+type+" · "+($("strike").value||"—");
 $("range").textContent=points.length?new Date(points[0].observed_at).toLocaleString("en-IN")+" — "+new Date(points.at(-1).observed_at).toLocaleString("en-IN"):"No stored snapshots";
 draw(points);
}
const RECENT_ASSETS_KEY="sp_option_history_recent_assets_v1";
let recentFingerprint="";
function istParts(date=new Date()){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(date);
 return Object.fromEntries(parts.filter(p=>p.type!=="literal").map(p=>[p.type,p.value]));
}
const NSE_TRADING_HOLIDAYS=new Set([
 "2026-01-15","2026-01-26","2026-03-03","2026-03-26","2026-03-31","2026-04-03","2026-04-14","2026-05-01","2026-05-28","2026-06-26","2026-09-14","2026-10-02","2026-10-20","2026-11-10","2026-11-24","2026-12-25",
 "2027-01-26","2027-03-10","2027-03-22","2027-03-26","2027-04-14","2027-04-15","2027-04-19","2027-05-17","2027-06-16","2027-10-29"
]);
function weekdayKey(key){
 const [y,m,d]=key.split("-").map(Number),day=new Date(Date.UTC(y,m-1,d)).getUTCDay();
 return day!==0&&day!==6&&!NSE_TRADING_HOLIDAYS.has(key);
}
function recentAssets(){
 try{const v=JSON.parse(localStorage.getItem(RECENT_ASSETS_KEY)||"[]");return Array.isArray(v)?v:[]}catch(_){return []}
}
function saveRecentAssets(items){try{localStorage.setItem(RECENT_ASSETS_KEY,JSON.stringify(items))}catch(e){console.warn("Recent symbols could not be saved",e)}}
function resetExpiredRecentAssets(){
 const now=istParts(),today=now.year+"-"+now.month+"-"+now.day,items=recentAssets();
 const keep=items.filter(item=>{
  const selected=String(item.selectedOn||"");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(selected))return false;
  const [y,m,d]=selected.split("-").map(Number);
  const cursor=new Date(Date.UTC(y,m-1,d+1));
  let next=cursor;
  while(!weekdayKey(next.toISOString().slice(0,10)))next=new Date(next.getTime()+86400000);
  const nextKey=next.toISOString().slice(0,10);
  return !(today>nextKey||(today===nextKey&&(Number(now.hour)>9||(Number(now.hour)===9&&Number(now.minute)>=15))));
 });
 if(keep.length!==items.length)saveRecentAssets(keep);
 return keep;
}
const INDEX_SYMBOLS=new Set(["NIFTY","BANKNIFTY","FINNIFTY","MIDCPNIFTY","NIFTYNXT50"]);
function assetGroup(item){return INDEX_SYMBOLS.has(String(item.symbol||"").toUpperCase())?"INDICES":"STOCKS"}
const INDEX_UNIVERSE=[
 {symbol:"NIFTY",name:"NIFTY 50"},
 {symbol:"BANKNIFTY",name:"NIFTY Bank"},
 {symbol:"FINNIFTY",name:"NIFTY Financial Services"},
 {symbol:"MIDCPNIFTY",name:"NIFTY Midcap Select"},
 {symbol:"NIFTYNXT50",name:"NIFTY Next 50"}
];
function fillSymbols(list){
 const sel=$("symbol"),current=sel.value;sel.innerHTML="";
 const indices=[...INDEX_UNIVERSE,...list.filter(x=>assetGroup(x)==="INDICES")];
 const unique=[...new Map(indices.map(x=>[String(x.symbol).toUpperCase(),x])).values()];
 const optgroup=document.createElement("optgroup");optgroup.label="INDICES";
 unique.forEach(item=>optgroup.append(new Option(item.name&&item.name!==item.symbol?item.name+" · "+item.symbol:item.symbol,item.symbol)));
 if(unique.length)sel.append(optgroup);
 const recent=resetExpiredRecentAssets(),bySymbol=new Map(recent.map(x=>[String(x.symbol).toUpperCase(),x]));
 recentFingerprint=JSON.stringify(recent.map(x=>[x.symbol,x.selectedOn]));
 if(bySymbol.size){
  const group=document.createElement("optgroup");group.label="RECENTLY SEARCHED";
  bySymbol.forEach(item=>group.append(new Option(item.name&&item.name!==item.symbol?item.name+" · "+item.symbol:item.symbol,item.symbol)));
  sel.append(group);
 }
 const available=[...unique,...bySymbol.values()];
 sel.value=available.some(x=>String(x.symbol).toUpperCase()===String(current).toUpperCase())?current:"NIFTY";
}
function selectAsset(item){
 const sel=$("symbol"),symbol=String(item.symbol||"").toUpperCase();
 if(!symbol)return;
 const name=String(item.name||symbol);
 const now=istParts(),selectedOn=now.year+"-"+now.month+"-"+now.day;
 if(!INDEX_SYMBOLS.has(symbol)){
  const recent=resetExpiredRecentAssets().filter(x=>String(x.symbol).toUpperCase()!==symbol);
  recent.unshift({symbol,name,selectedOn});
  saveRecentAssets(recent.slice(0,30));
 }
 let option=[...sel.options].find(o=>String(o.value).toUpperCase()===symbol);
 if(!option){
  let group=[...sel.querySelectorAll("optgroup")].find(g=>g.label==="RECENTLY SEARCHED");
  if(!group){group=document.createElement("optgroup");group.label="RECENTLY SEARCHED";sel.append(group)}
  const label=name!==symbol?name+" · "+symbol:symbol;
  option=new Option(label,symbol);group.append(option);
 }else if(!INDEX_SYMBOLS.has(symbol)&&option.parentElement?.label!=="RECENTLY SEARCHED"){
  let group=[...sel.querySelectorAll("optgroup")].find(g=>g.label==="RECENTLY SEARCHED");
  if(!group){group=document.createElement("optgroup");group.label="RECENTLY SEARCHED";sel.append(group)}
  option.remove();group.append(option);
 }
 state.activeSymbol=symbol;
 sel.value=symbol;
}
function showSearch(items,query){
 const box=$("searchResults");box.innerHTML="";
 if(!query){box.classList.remove("open");return}
 const groups=new Map();
 const normalized=v=>String(v||"").toUpperCase().replace(/^[A-Z]+:/,"").replace(/[^A-Z0-9]/g,"");
 const needle=normalized(query);
 const relevance=item=>{
  const symbol=normalized(item.symbol),name=normalized(item.name);
  if(symbol===needle)return 0;
  if(symbol.startsWith(needle))return 1;
  if(name.startsWith(needle))return 2;
  if(symbol.includes(needle))return 3;
  if(name.includes(needle))return 4;
  return 5;
 };
 const groupName=item=>{
  const t=String(item.instrumentType||"EQUITY").toUpperCase();
  const segment=String(item.segment||"").toUpperCase();
  const name=String(item.name||"").toUpperCase();
  if(t==="INDEX")return "INDICES";
  if(t==="COMMODITY")return "COMMODITIES";
  if(t==="CURRENCY")return "CURRENCIES";
  if(t==="EQUITY DERIVATIVE"||segment==="DERIVATIVE")return "EQUITY FUTURES & OPTIONS";
  if(t==="ETF"||/\bETF\b/.test(name))return "ETFS";
  return "STOCKS";
 };
 function heading(label){const h=document.createElement("div");h.className="search-group-title";h.textContent=label;box.append(h)}
 function addAsset(item){
  const b=document.createElement("button");b.type="button";b.className="search-option";b.setAttribute("role","option");
  const name=document.createElement("strong");name.textContent=item.name||item.symbol;
  const ticker=document.createElement("span");ticker.textContent=[item.symbol,item.exchange,item.segment].filter(Boolean).join(" · ");
  b.append(name,ticker);b.addEventListener("click",()=>{
   selectAsset(item);$("assetSearch").value=(item.name&&item.name!==item.symbol?item.name+" · ":"")+item.symbol;
   box.classList.remove("open");
   loadExpiries().then(hasExpiry=>hasExpiry?load():null).catch(e=>setStatus(e.message));
  });box.append(b);
 }
 items.slice().sort((a,b)=>relevance(a)-relevance(b)).forEach(item=>{const group=groupName(item);if(!groups.has(group))groups.set(group,[]);groups.get(group).push(item)});
 const order=["INDICES","STOCKS","ETFS","EQUITY FUTURES & OPTIONS","CURRENCIES","COMMODITIES"];
 order.forEach(group=>{const list=groups.get(group)||[];if(list.length){heading(group);list.slice(0,50).forEach(addAsset)}});
 if(!groups.size||!items.length)box.innerHTML='<div class="search-empty">No matching instrument in the exchange catalogue</div>';
 box.classList.add("open");
}
async function searchAssets(query){
 try{const j=await get(BASE+"/option-symbols?q="+encodeURIComponent(query));state.searchItems=j.symbols||[];showSearch(state.searchItems,query)}
 catch(e){showSearch([],query);setStatus("Search unavailable: "+e.message)}
}
async function loadExpiries(){
 const symbol=state.activeSymbol||$("symbol").value;
 setStatus("Loading saved expiries for "+symbol+"…");
 // Use the dedicated database endpoint so older expiries are not hidden by the 1000-row snapshot limit.
 const j=await get(BASE+"/option-history/expiries?symbol="+encodeURIComponent(symbol));
 const expiries=[...new Set((Array.isArray(j.expiries)?j.expiries:[]).map(v=>{
  const raw=String(v||"").trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(raw))return raw;
  const parsed=new Date(raw);
  return Number.isNaN(parsed.getTime())?"":parsed.toISOString().slice(0,10);
 }).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)))].sort().reverse();
 const sel=$("expiry"),previous=sel.value;sel.innerHTML="";
 if(!expiries.length){
  sel.add(new Option("No saved expiry",""));
  $("strike").disabled=true;
  $("strike").innerHTML='<option value="">No saved strikes</option>';
  state.points=[];render();setStatus("No saved option history for "+symbol+".");return false;
 }
 expiries.forEach(v=>sel.add(new Option(v,v)));
 sel.value=expiries.includes(previous)?previous:expiries[0];
 return true;
}
async function load(){
 if(state.busy)return;
 const symbol=state.activeSymbol||$("symbol").value,expiry=$("expiry").value,type=$("type").value;
 if(!expiry){state.points=[];state.loadedKey=null;render();setStatus("No saved option history for "+symbol+".");return}
 const key=[symbol,expiry,type].join("|"),sameSelection=state.loadedKey===key;
 state.busy=true;setStatus("Loading "+symbol+" snapshots…");
 try{
  const fetchPage=offset=>get(API+"?symbol="+encodeURIComponent(symbol)+"&expiry="+encodeURIComponent(expiry)+"&option_type="+encodeURIComponent(type)+"&limit=1000&offset="+offset);
  const first=await fetchPage(0);
  let points=Array.isArray(first.points)?first.points.slice():[];
  if(sameSelection&&state.points.length){
   // Refresh the newest page, while retaining older pages already loaded for this contract.
   const byKey=new Map();
   for(const p of state.points)byKey.set(p.id!=null?"id:"+p.id:[p.observed_at,p.strike,p.option_type].join("|"),p);
   for(const p of points)byKey.set(p.id!=null?"id:"+p.id:[p.observed_at,p.strike,p.option_type].join("|"),p);
   points=[...byKey.values()];
  }else{
   // Initial load or a contract change: follow the relay's pagination until the full history is fetched.
   let next=first.nextOffset;
   let hasMore=first.hasMore===true;
   while(hasMore&&Number.isSafeInteger(Number(next))&&Number(next)>0){
    const page=await fetchPage(Number(next));
    const batch=Array.isArray(page.points)?page.points:[];
    if(!batch.length)break;
    points.push(...batch);
    hasMore=page.hasMore===true;
    next=page.nextOffset;
   }
  }
  state.points=points;
  state.loadedKey=key;
  const strikes=[...new Set(points.map(p=>number(p.strike)).filter(v=>v!=null))].sort((a,b)=>a-b),ss=$("strike"),prev=number(ss.value);
  ss.innerHTML="";
  strikes.forEach(v=>ss.add(new Option(fmt(v),String(v))));
  if(strikes.length){ss.disabled=false;ss.value=strikes.includes(prev)?String(prev):String(strikes[0])}else{ss.disabled=true;ss.add(new Option("No strikes",""))}
  render();setStatus(points.length?"Updated · "+new Date().toLocaleTimeString("en-IN")+" · "+points.length.toLocaleString("en-IN")+" records":"No saved snapshots for this selection");
 }catch(e){
  setStatus((sameSelection?"Refresh failed; showing last loaded history: ":"History unavailable: ")+(e.message||"Unknown error"));
  if(!sameSelection){state.points=[];state.loadedKey=null;render()}
  console.error("Option History UI:",e)
 }finally{state.busy=false}
}
async function init(){
 try{
  resetExpiredRecentAssets();
  const universe=await get(BASE+"/option-symbols");
  // Keep indices and recent user-selected assets selectable; data availability is shown separately.
  const all=universe.symbols||[];fillSymbols(all);
  if(!$("symbol").value)$("symbol").value="NIFTY";
  state.activeSymbol=$("symbol").value||"NIFTY";
  await loadExpiries();await load();
 }catch(e){setStatus("Connection error: "+e.message);console.error(e)}
}
$("assetSearch").addEventListener("input",()=>{
 const q=$("assetSearch").value.trim();clearTimeout(state.searchTimer);
 if(!q){showSearch([],"");return}
 state.searchTimer=setTimeout(()=>searchAssets(q),180);
});
$("assetSearch").addEventListener("keydown",e=>{if(e.key==="Escape")showSearch([],"");if(e.key==="Enter"&&state.searchItems[0]){e.preventDefault();const item=state.searchItems[0];selectAsset(item);$("assetSearch").value=(item.name&&item.name!==item.symbol?item.name+" · ":"")+item.symbol;showSearch([],"");loadExpiries().then(hasExpiry=>hasExpiry?load():null).catch(e=>setStatus(e.message))}});
document.addEventListener("click",e=>{if(!e.target.closest(".asset-search"))showSearch([],"")});
$("symbol").addEventListener("change",()=>{state.activeSymbol=$("symbol").value;$("assetSearch").value="";loadExpiries().then(hasExpiry=>hasExpiry?load():null).catch(e=>setStatus(e.message))});
$("expiry").addEventListener("change",load);$("type").addEventListener("change",load);
$("strike").addEventListener("change",render);$("metric").addEventListener("change",render);$("refresh").addEventListener("click",()=>loadExpiries().then(hasExpiry=>hasExpiry?load():null).catch(e=>setStatus(e.message)));
init();
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&$("expiry").value)load()});
setInterval(()=>{
 const recent=resetExpiredRecentAssets();
 const fingerprint=JSON.stringify(recent.map(x=>[x.symbol,x.selectedOn]));
 if(fingerprint!==recentFingerprint){
  const sel=$("symbol"),active=state.activeSymbol||sel.value;
  fillSymbols([]);
  if(![...sel.options].some(o=>o.value===active)){
   state.activeSymbol="NIFTY";sel.value="NIFTY";
   loadExpiries().then(hasExpiry=>hasExpiry?load():null).catch(e=>setStatus(e.message));
  }
 }
 if(document.visibilityState==="visible"&&$("expiry").value)load();
},15000);
})();