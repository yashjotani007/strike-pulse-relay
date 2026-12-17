(()=>{
"use strict";
const API="https://strike-pulse-relay.onrender.com/api/option-history/snapshots";
const $=id=>document.getElementById(id);
const state={points:[],busy:false,timer:null};
const labels={premium:"Premium",oi:"Open Interest",oi_change:"OI Change",volume:"Volume",iv:"Implied Volatility"};
const number=v=>{const n=Number(v);return Number.isFinite(n)?n:null};
const dateKey=v=>String(v||"").slice(0,10);
const fmt=v=>v==null?"—":Number(v).toLocaleString("en-IN",{maximumFractionDigits:2});
function setStatus(s){$("status").textContent=s}
async function get(url){const r=await fetch(url,{cache:"no-store"});if(!r.ok)throw Error("API HTTP "+r.status);const j=await r.json();if(!j.success)throw Error(j.error||"History API error");return j}
function selectedMetric(p){return number(p[$("metric").value])}
function draw(points){
 const svg=$("chart"),W=900,H=300,L=58,R=18,T=18,B=45,innerW=W-L-R,innerH=H-T-B;
 const vals=points.map(selectedMetric).filter(v=>v!=null);
 if(!vals.length){svg.innerHTML='<text x="450" y="150" text-anchor="middle" class="empty">No values available for this metric</text>';return}
 const min=Math.min(...vals),max=Math.max(...vals),pad=(max-min)*.12||Math.max(Math.abs(max)*.08,1),lo=min-pad,hi=max+pad;
 const data=points.map((p,i)=>({p,i,v:selectedMetric(p)})).filter(x=>x.v!=null);
 const x=i=>L+(data.length<2?innerW/2:i/(data.length-1)*innerW);
 const y=v=>T+(hi-v)/(hi-lo)*innerH;
 const poly=data.map((d,i)=>x(i).toFixed(1)+","+y(d.v).toFixed(1)).join(" ");
 const area="M "+x(0)+" "+(T+innerH)+" L "+data.map((d,i)=>x(i)+" "+y(d.v)).join(" L ")+" L "+x(data.length-1)+" "+(T+innerH)+" Z";
 const ticks=5;let grid="";
 for(let i=0;i<=ticks;i++){const v=hi-(hi-lo)*i/ticks,yy=T+innerH*i/ticks;grid+='<line x1="'+L+'" y1="'+yy+'" x2="'+(W-R)+'" y2="'+yy+'" class="gridline"/><text x="'+(L-9)+'" y="'+(yy+4)+'" text-anchor="end" class="tick">'+fmt(v)+'</text>'}
 const first=new Date(data[0].p.observed_at),last=new Date(data[data.length-1].p.observed_at);
 const dateText=d=>Number.isNaN(d.getTime())?"":d.toLocaleString("en-IN",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"});
 const marks='<text x="'+L+'" y="'+(H-12)+'" class="tick">'+dateText(first)+'</text><text x="'+(W-R)+'" y="'+(H-12)+'" text-anchor="end" class="tick">'+dateText(last)+'</text>';
 const defs='<defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#42a5ff" stop-opacity=".25"/><stop offset="100%" stop-color="#42a5ff" stop-opacity="0"/></linearGradient></defs>';
 const lastPt=data[data.length-1];
 svg.innerHTML=defs+grid+'<path d="'+area+'" class="area"/><polyline points="'+poly+'" class="series"/><circle cx="'+x(data.length-1)+'" cy="'+y(lastPt.v)+'" r="4.5" class="point"/>'+marks;
}
function render(){
 const selectedStrike=number($("strike").value); const points=state.points.filter(p=>selectedStrike==null||number(p.strike)===selectedStrike).slice().sort((a,b)=>new Date(a.observed_at)-new Date(b.observed_at));
 $("count").textContent=String(points.length);
 const last=points[points.length-1],metric=$("metric").value;
 $("latest").textContent=last?fmt(selectedMetric(last)):"—";
 $("updated").textContent=last?new Date(last.observed_at).toLocaleString("en-IN",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",second:"2-digit"}):"—";
 $("chartTitle").textContent=labels[metric]+" · NIFTY "+$("type").value+" · "+($("strike").value||"—");
 $("range").textContent=points.length?new Date(points[0].observed_at).toLocaleString("en-IN")+" — "+new Date(points[points.length-1].observed_at).toLocaleString("en-IN"):"No stored snapshots";
 draw(points);
}
async function loadExpiries(){
 setStatus("Loading expiry list…");
 let j=await get(API+"?symbol=NIFTY&limit=1000");
 let expiries=[...new Set((j.points||[]).map(p=>dateKey(p.expiry)).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)))].sort().reverse();
 if(!expiries.length){const fallback=await fetch("https://strike-pulse-relay.onrender.com/api/option-expiries?symbol=NIFTY",{cache:"no-store"});if(fallback.ok){const data=await fallback.json();expiries=(data.expiries||[]).map(v=>{const s=String(v);if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;const d=new Date(s);return Number.isNaN(d.getTime())?null:d.toISOString().slice(0,10)}).filter(Boolean)}}
 const sel=$("expiry");sel.innerHTML="";
 if(!expiries.length){sel.add(new Option("No saved expiry",""));setStatus("No stored history");return false}
 expiries.forEach(v=>sel.add(new Option(v,v)));
 return true;
}
async function load(){
 if(state.busy)return;state.busy=true;setStatus("Loading snapshots…");
 try{
  const expiry=$("expiry").value,type=$("type").value;
  if(!expiry){state.points=[];render();setStatus("Select an expiry");return}
  const j=await get(API+"?symbol=NIFTY&expiry="+encodeURIComponent(expiry)+"&option_type="+encodeURIComponent(type)+"&limit=1000");
  const points=Array.isArray(j.points)?j.points:[];
  state.points=points;
  const strikes=[...new Set(points.map(p=>number(p.strike)).filter(v=>v!=null))].sort((a,b)=>a-b);
  const strikeSel=$("strike"),previous=number(strikeSel.value);
  strikeSel.innerHTML="";
  strikes.forEach(v=>strikeSel.add(new Option(fmt(v),String(v))));
  if(strikes.length){strikeSel.disabled=false;strikeSel.value=strikes.includes(previous)?String(previous):String(strikes.reduce((a,b)=>Math.abs(b-number(points.at(-1)?.spot)||0)<Math.abs(a-number(points.at(-1)?.spot)||0)?b:a,strikes[0]))}
  else{strikeSel.disabled=true;strikeSel.add(new Option("No strikes",""))}
  render();
  if(!points.length)setStatus("No stored snapshots for this selection");
  else setStatus("Updated · "+new Date().toLocaleTimeString("en-IN"));
 }catch(e){setStatus(e.message||"History unavailable");$("latest").textContent="—";$("count").textContent="—";$("updated").textContent="—";console.error("Option History UI:",e)}
 finally{state.busy=false}
}
function applyStrike(){const s=number($("strike").value);state.points=state.points.filter(p=>number(p.strike)===s);render()}
function reloadAll(){if(state.points.length)load();else load()}
$("expiry").addEventListener("change",load);
$("type").addEventListener("change",load);
$("strike").addEventListener("change",load);
$("metric").addEventListener("change",render);
$("refresh").addEventListener("click",load);
(async()=>{try{if(await loadExpiries())await load()}catch(e){setStatus(e.message||"Could not connect to history API")}state.timer=setInterval(load,60000)})();
})();