(()=>{
"use strict";
const ROOT=document.getElementById("sp-option-history")||document;
const $=id=>ROOT.querySelector('[id="'+id+'"]');
const BASE="https://strike-pulse-relay.onrender.com/api";
const API=BASE+"/option-history/snapshots";
const SAVED_EXPIRIES=BASE+"/option-history/expiries";
const INDEXES=[
 {symbol:"NIFTY",name:"NIFTY 50"},
 {symbol:"BANKNIFTY",name:"NIFTY BANK"},
 {symbol:"FINNIFTY",name:"NIFTY FINANCIAL SERVICES"},
 {symbol:"MIDCPNIFTY",name:"NIFTY MIDCAP SELECT"},
 {symbol:"NIFTYNXT50",name:"NIFTY NEXT 50"}
];
const INDEX_SYMBOLS=new Set(INDEXES.map(x=>x.symbol));
const state={points:[],busy:false,searchTimer:null,searchItems:[],activeSymbol:"NIFTY"};
const labels={premium:"Premium",oi:"Open Interest",oi_change:"OI Change",volume:"Volume",iv:"Implied Volatility"};
const number=v=>{if(v===null||v===undefined||v==="")return null;const n=Number(v);return Number.isFinite(n)?n:null};
const fmt=v=>v==null?"—":Number(v).toLocaleString("en-IN",{maximumFractionDigits:2});
function setStatus(s){const el=$("status");if(el)el.textContent=s}
function setLoading(on,message){
 const loader=$("sp-history-loader");
 if(loader)loader.hidden=!on;
 if(message)setStatus(message);
}
async function get(url){
 const r=await fetch(url,{cache:"no-store"});
 let j;try{j=await r.json()}catch{throw Error("API returned invalid JSON (HTTP "+r.status+")")}
 if(!r.ok)throw Error(j.error||("API HTTP "+r.status));
 if(j.success===false)throw Error(j.error||"API error");
 return j;
}
function metric(p){return number(p[$("metric").value])}
function draw(points){
 const svg=$("chart"),W=900,H=300,L=58,R=18,T=18,B=45,iw=W-L-R,ih=H-T-B;
 if(!svg)return;
 const data=points.map(p=>({p,v:metric(p)})).filter(x=>x.v!=null);
 if(!data.length){svg.innerHTML='<text x="450" y="150" text-anchor="middle" class="empty">No saved snapshots for this selection</text>';return}
 const vals=data.map(x=>x.v),min=Math.min(...vals),max=Math.max(...vals);
 const pad=(max-min)*.12||Math.max(Math.abs(max)*.08,1),lo=min-pad,hi=max+pad;
 const x=i=>L+(data.length<2?iw/2:i/(data.length-1)*iw);
 const y=v=>T+(hi-v)/(hi-lo)*ih;
 const poly=data.map((d,i)=>x(i).toFixed(1)+","+y(d.v).toFixed(1)).join(" ");
 const area="M "+x(0)+" "+(T+ih)+" L "+data.map((d,i)=>x(i)+" "+y(d.v)).join(" L ")+" L "+x(data.length-1)+" "+(T+ih)+" Z";
 let grid="";
 for(let i=0;i<=5;i++){
  const v=hi-(hi-lo)*i/5,yy=T+ih*i/5;
  grid+='<line x1="'+L+'" y1="'+yy+'" x2="'+(W-R)+'" y2="'+yy+'" class="gridline"/><text x="'+(L-9)+'" y="'+(yy+4)+'" text-anchor="end" class="tick">'+fmt(v)+'</text>';
 }
 const dt=d=>Number.isNaN(d.getTime())?"":d.toLocaleString("en-IN",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"});
 const marks='<text x="'+L+'" y="'+(H-12)+'" class="tick">'+dt(new Date(data[0].p.observed_at))+'</text><text x="'+(W-R)+'" y="'+(H-12)+'" text-anchor="end" class="tick">'+dt(new Date(data[data.length-1].p.observed_at))+'</text>';
 svg.innerHTML='<defs><linearGradient id="sp-history-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#42a5ff" stop-opacity=".25"/><stop offset="100%" stop-color="#42a5ff" stop-opacity="0"/></linearGradient></defs>'+grid+'<path d="'+area+'" class="area"/><polyline points="'+poly+'" class="series"/><circle cx="'+x(data.length-1)+'" cy="'+y(data[data.length-1].v)+'" r="4.5" class="point"/>'+marks;
}
function render(){
 const strike=number($("strike")?.value),symbol=state.activeSymbol||$("symbol")?.value||"NIFTY";
 const type=$("type")?.value||"CE";
 const points=state.points.filter(p=>strike==null||number(p.strike)===strike)
  .slice().sort((a,b)=>new Date(a.observed_at)-new Date(b.observed_at));
 const last=points[points.length-1],m=$("metric")?.value||"premium";
 if($("count"))$("count").textContent=String(points.length);
 if($("latest"))$("latest").textContent=last?fmt(metric(last)):"—";
 if($("updated"))$("updated").textContent=last?new Date(last.observed_at).toLocaleString("en-IN",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",second:"2-digit"}):"—";
 if($("chartTitle"))$("chartTitle").textContent=(labels[m]||m)+" · "+symbol+" "+type+" · "+($("strike")?.value||"—");
 if($("range"))$("range").textContent=points.length?new Date(points[0].observed_at).toLocaleString("en-IN")+" — "+new Date(points[points.length-1].observed_at).toLocaleString("en-IN"):"No stored snapshots";
 draw(points);
}
function fillSymbols(){
 const sel=$("symbol");if(!sel)return;
 const current=sel.value||"NIFTY";sel.innerHTML="";
 const group=document.createElement("optgroup");group.label="INDICES";
 INDEXES.forEach(item=>group.append(new Option(item.name+" · "+item.symbol,item.symbol)));
 sel.append(group);
 sel.value=INDEX_SYMBOLS.has(current)?current:"NIFTY";
 state.activeSymbol=sel.value;
}
function assetGroup(item){return INDEX_SYMBOLS.has(String(item?.symbol||"").toUpperCase())?"INDICES":"STOCKS"}
function showSearch(items,query){
 const box=$("searchResults");if(!box)return;
 box.innerHTML="";
 if(!query){box.classList.remove("open");return}
 const qn=String(query).toLowerCase();
 const commodities=[
  {symbol:"GOLD",name:"Gold",terms:["gold"]},
  {symbol:"SILVER",name:"Silver",terms:["silver"]},
  {symbol:"CRUDE OIL",name:"Crude Oil",terms:["crude","oil"]}
 ].filter(x=>x.terms.some(t=>qn.includes(t)));
 function heading(label){const h=document.createElement("div");h.className="search-group-title";h.textContent=label;box.append(h)}
 function addAsset(item){
  const b=document.createElement("button");b.type="button";b.className="search-option";b.setAttribute("role","option");
  const name=document.createElement("strong");name.textContent=item.name||item.symbol;
  const ticker=document.createElement("span");ticker.textContent=item.symbol;
  b.append(name,ticker);
  b.addEventListener("click",()=>{
   state.activeSymbol=item.symbol;
   $("assetSearch").value=(item.name&&item.name!==item.symbol?item.name+" · ":"")+item.symbol;
   box.classList.remove("open");
   loadExpiries().then(()=>load()).catch(e=>setStatus(e.message));
  });
  box.append(b);
 }
 const indices=items.filter(x=>assetGroup(x)==="INDICES"),stocks=items.filter(x=>assetGroup(x)==="STOCKS");
 if(indices.length){heading("INDICES");indices.forEach(addAsset)}
 if(stocks.length){heading("STOCKS");stocks.forEach(addAsset)}
 if(commodities.length){
  heading("COMMODITIES");
  commodities.forEach(item=>{
   const row=document.createElement("div");row.className="search-option commodity-pending";
   const name=document.createElement("strong");name.textContent=item.name;
   const status=document.createElement("span");status.textContent="FEED PENDING";
   row.append(name,status);box.append(row);
  });
 }
 if(!indices.length&&!stocks.length&&!commodities.length)box.innerHTML='<div class="search-empty">No matching supported NSE instrument</div>';
 box.classList.add("open");
}
async function searchAssets(query){
 try{
  const j=await get(BASE+"/option-symbols?q="+encodeURIComponent(query));
  state.searchItems=Array.isArray(j.symbols)?j.symbols:[];
  showSearch(state.searchItems,query);
 }catch(e){state.searchItems=[];showSearch([],query);setStatus("Search unavailable: "+e.message)}
}
async function loadExpiries(){
 const symbol=state.activeSymbol||$("symbol").value;
 setLoading(true,"Checking saved expiries for "+symbol+"…");
 const sel=$("expiry");sel.innerHTML="";
 try{
  const j=await get(SAVED_EXPIRIES+"?symbol="+encodeURIComponent(symbol));
  const expiries=[...new Set((j.expiries||[]).map(v=>String(v||"").slice(0,10)).filter(v=>/^\\d{4}-\\d{2}-\\d{2}$/.test(v)))].sort().reverse();
  if(!expiries.length){
   sel.add(new Option("No saved expiry",""));sel.disabled=true;
   $("strike").disabled=true;$("strike").innerHTML='<option value="">No saved strikes</option>';
   state.points=[];render();
   setLoading(false,"No saved option history for "+symbol+".");
   return false;
  }
  expiries.forEach(v=>sel.add(new Option(new Date(v+"T00:00:00").toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"}),v)));
  sel.disabled=false;
  setLoading(false,"Saved expiries loaded · "+symbol);
  return true;
 }catch(e){
  sel.add(new Option("Expiry data unavailable",""));sel.disabled=true;
  state.points=[];render();
  setLoading(false,"Saved expiry API unavailable: "+e.message);
  throw e;
 }
}
async function load(){
 if(state.busy)return;
 state.busy=true;
 const symbol=state.activeSymbol||$("symbol").value,type=$("type").value,expiry=$("expiry").value;
 setLoading(true,"Loading "+symbol+" snapshots…");
 try{
  if(!expiry){state.points=[];render();setLoading(false,"No saved option history for "+symbol+".");return}
  const j=await get(API+"?symbol="+encodeURIComponent(symbol)+"&expiry="+encodeURIComponent(expiry)+"&option_type="+encodeURIComponent(type)+"&limit=1000");
  state.points=Array.isArray(j.points)?j.points:[];
  const strikes=[...new Set(state.points.map(p=>number(p.strike)).filter(v=>v!=null))].sort((a,b)=>a-b);
  const ss=$("strike"),prev=number(ss.value);ss.innerHTML="";
  strikes.forEach(v=>ss.add(new Option(fmt(v),String(v))));
  if(strikes.length){ss.disabled=false;ss.value=strikes.includes(prev)?String(prev):String(strikes[0])}
  else{ss.disabled=true;ss.add(new Option("No saved strikes",""))}
  render();
  setLoading(false,state.points.length?"History updated · "+new Date().toLocaleTimeString("en-IN"):"No snapshots saved for this expiry and option type.");
 }catch(e){
  state.points=[];render();setLoading(false,e.message||"History unavailable");
  console.error("Option History UI:",e);
 }finally{state.busy=false}
}
async function refreshAll(){try{await loadExpiries();await load()}catch(e){console.error(e)}}
function init(){
 const required=["assetSearch","searchResults","symbol","expiry","type","strike","metric","refresh","latest","count","updated","chartTitle","status","chart","range"];
 const missing=required.filter(id=>!$(id));
 if(missing.length){console.error("[Option History] Missing HTML IDs:",missing);return}
 fillSymbols();
 $("assetSearch").addEventListener("input",()=>{
  const q=$("assetSearch").value.trim();clearTimeout(state.searchTimer);
  if(!q){state.searchItems=[];showSearch([],"");return}
  state.searchTimer=setTimeout(()=>searchAssets(q),180);
 });
 $("assetSearch").addEventListener("keydown",e=>{
  if(e.key==="Escape")showSearch([],"");
  if(e.key==="Enter"&&state.searchItems[0]){
   e.preventDefault();const item=state.searchItems[0];
   state.activeSymbol=item.symbol;
   $("assetSearch").value=(item.name&&item.name!==item.symbol?item.name+" · ":"")+item.symbol;
   showSearch([],"");refreshAll();
  }
 });
 const searchWrapper=$("assetSearch").closest(".asset-search, .sp-history-asset-search")||$("assetSearch").parentElement;
 document.addEventListener("click",e=>{if(searchWrapper&&!searchWrapper.contains(e.target))showSearch([],"")});
 $("symbol").addEventListener("change",()=>{
  state.activeSymbol=$("symbol").value;$("assetSearch").value="";refreshAll();
 });
 $("expiry").addEventListener("change",load);
 $("type").addEventListener("change",load);
 $("strike").addEventListener("change",render);
 $("metric").addEventListener("change",render);
 $("refresh").addEventListener("click",refreshAll);
 refreshAll();
 setInterval(()=>{if($("expiry").value&&!state.busy)load()},60000);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();