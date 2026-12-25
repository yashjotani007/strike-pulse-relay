(()=>{if(window.__SP_OI)return;window.__SP_OI=1;
const A='https://strike-pulse-relay.onrender.com/api';
const Q=(s,r=document)=>r.querySelector(s),QA=(s,r=document)=>[...r.querySelectorAll(s)],R=()=>Q('.sp-oi-intel');
const N=v=>{if(v==null||String(v).trim()==='')return null;v=Number(String(v).replace(/,/g,''));return Number.isFinite(v)?v:null};
function sumComplete(rows,side,key){const values=rows.map(x=>x[side][key]);if(!values.length||values.some(v=>v==null))return null;return values.reduce((a,v)=>a+v,0);}
const F=(v,d=0)=>{v=N(v);return v==null?'--':v.toLocaleString('en-IN',{minimumFractionDigits:d,maximumFractionDigits:d})};
const S=(v,d=0)=>{v=N(v);return v==null?'--':(v>0?'+':'')+F(v,d)};
const P=(s,v)=>{const r=R(),e=r?Q(s,r):null;if(e)e.textContent=v??'--'};
const U=(o,k)=>{for(const x of k)if(o?.[x]!=null&&o[x]!=='')return o[x];return null};
let sym='NIFTY',timer=null,controller=null,requestId=0;const cache={};
function parse(b){const r=b?.data&&typeof b.data==='object'&&!Array.isArray(b.data)?b.data:(b||{});const a=Array.isArray(r.rows)?r.rows:Array.isArray(b.rows)?b.rows:Array.isArray(r.data)?r.data:Array.isArray(r.optionChain)?r.optionChain:Array.isArray(r.options)?r.options:Array.isArray(b.records?.data)?b.records.data:[];const rows=a.map(x=>{const c=x.CE||x.ce||x.call||{},p=x.PE||x.pe||x.put||{};return{strike:N(U(x,['strike','strikePrice','strike_price'])),ce:{oi:N(U(c,['oi','openInterest','OI'])),oiC:N(U(c,['oiChange','changeinOpenInterest','changeOI','OIChange','changeInOI'])),ltp:N(U(c,['ltp','lastPrice','LTP','last_price','price'])),ch:N(U(c,['change','pChange','percentChange','changePercent','pChangePercent']))},pe:{oi:N(U(p,['oi','openInterest','OI'])),oiC:N(U(p,['oiChange','changeinOpenInterest','changeOI','OIChange','changeInOI'])),ltp:N(U(p,['ltp','lastPrice','LTP','last_price','price'])),ch:N(U(p,['change','pChange','percentChange','changePercent','pChangePercent']))}}}).filter(x=>x.strike!=null).sort((a,b)=>a.strike-b.strike);const spot=N(U(r,['spot','spotPrice','underlyingValue','underlying','indexPrice']))??N(b.spot);let atm=N(b.atmStrike??b.atm??r.atmStrike??r.atm);if(atm==null&&spot!=null&&rows.length)atm=rows.reduce((a,x)=>Math.abs(x.strike-spot)<Math.abs(a.strike-spot)?x:a,rows[0]).strike;const sum=(s,k)=>sumComplete(rows,s,k),co=N(b.callOI??r.callOI)??sum('ce','oi'),po=N(b.putOI??r.putOI)??sum('pe','oi'),cc=N(b.callOIChange??r.callOIChange)??sum('ce','oiC'),pc=N(b.putOIChange??r.putOIChange)??sum('pe','oiC'),pcr=N(b.pcr??r.pcr)??(co!=null&&co>0&&po!=null?po/co:null);return{rows,spot,atm,co,po,cc,pc,pcr,max:N(b.maxPain??r.maxPain),exp:b.expiry??r.expiry??b.expiries?.[0]??'--'}}
function T(x,s){const o=x[s].oiC,p=x[s].ch;if(o==null||p==null)return'NEUTRAL';if(o>0&&p<0)return s==='ce'?'CALL WRITING':'PUT WRITING';if(o<0&&p>0)return s==='ce'?'CALL COVERING':'PUT COVERING';if(o>0&&p>0)return s==='ce'?'LONG BUILDUP':'LONG BUILDUP';if(o<0&&p<0)return'LONG UNWINDING';return'NEUTRAL'}
function oiFlow(rows,s){let up=0,down=0,missing=0;rows.forEach(x=>{const v=x[s].oiC;if(v==null||x[s].ch==null){missing++;return}if(v>0)up+=Math.abs(v);if(v<0)down+=Math.abs(v)});return{up,down,complete:rows.length>0&&missing===0}}
function pct(v,total){return total?Math.round(v/total*100):0}
function ensureLoader(){
  const root=R();
  if(!root)return null;
  let l=Q('.sp-oi-loader',root);
  if(!l){
    l=document.createElement('div');
    l.className='sp-oi-loader';
    l.innerHTML='<div class="sp-oi-loader-box"><div class="sp-oi-loader-ring"></div><strong>Loading OI Analysis</strong><span>Fetching live option-chain data...</span></div>';
    root.insertBefore(l,root.firstChild);
    if(!document.getElementById('spOiLoaderStyles')){
      const st=document.createElement('style');
      st.id='spOiLoaderStyles';
      st.textContent='.sp-oi-intel .sp-oi-loader{position:absolute;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;background:transparent;border-radius:inherit;pointer-events:auto}.sp-oi-intel .sp-oi-loader-box{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-width:190px;padding:24px 30px;border:1px solid #e0e9f2;border-radius:18px;background:rgba(255,255,255,.96);box-shadow:0 20px 60px rgba(20,60,100,.16);text-align:center}.sp-oi-intel .sp-oi-loader-ring{width:42px;height:42px;margin-bottom:3px;border:4px solid #dce8f5;border-top-color:#1677ff;border-right-color:#16a873;border-radius:50%;animation:spOiGlobalSpin .8s linear infinite}.sp-oi-intel .sp-oi-loader-box strong{font-size:13px;font-weight:900;color:#102a43}.sp-oi-intel .sp-oi-loader-box span{font-size:10px;font-weight:600;color:#536b82}@keyframes spOiGlobalSpin{to{transform:rotate(360deg)}}';
      document.head.appendChild(st);
    }
  }
  l.classList.remove('is-hidden');
  return l;
}
function hideLoader(){
  const root=R();
  const l=root?Q('.sp-oi-loader',root):null;
  if(l){l.classList.add('is-hidden');l.style.opacity='0';l.style.visibility='hidden';l.style.pointerEvents='none'}
}
function draw(d){const r=R();if(!r||!d.rows.length)throw Error('No option-chain rows');const near=d.rows.filter(x=>d.atm==null||Math.abs(x.strike-d.atm)<=200),ceFlow=oiFlow(near,'ce'),peFlow=oiFlow(near,'pe'),classified=d.rows.filter(x=>T(x,'ce')!=='NEUTRAL'||T(x,'pe')!=='NEUTRAL'),cnt=(s,t)=>classified.filter(x=>T(x,s)===t).length,cw=cnt('ce','WRITING'),cu=cnt('ce','LONG UNWINDING'),pw=cnt('pe','WRITING'),pu=cnt('pe','LONG UNWINDING');let side=d.pcr==null?(ceFlow.complete&&peFlow.complete?'BALANCED':'UNAVAILABLE'):'BALANCED';if(d.pcr!=null){if(d.pcr>1.05)side='PUT';else if(d.pcr<0.95)side='CALL'}if(ceFlow.complete&&peFlow.complete&&Math.abs(peFlow.up-peFlow.down)>Math.max(ceFlow.up,ceFlow.down)*0.15&&peFlow.up>peFlow.down&&peFlow.up>ceFlow.up)side='PUT';if(ceFlow.complete&&peFlow.complete&&Math.abs(ceFlow.up-ceFlow.down)>Math.max(peFlow.up,peFlow.down)*0.15&&ceFlow.up>ceFlow.down&&ceFlow.up>peFlow.up)side='CALL';const structure=side==='PUT'?'PUT DOMINANCE':side==='CALL'?'CALL DOMINANCE':side==='UNAVAILABLE'?'DATA UNAVAILABLE':'BALANCED STRUCTURE';P('[data-oi-structure]',structure);P('[data-oi-structure-text]',`Spot ${F(d.spot,2)} • ATM ${F(d.atm)} • PCR ${d.pcr==null?'--':d.pcr.toFixed(2)} • Expiry ${d.exp}`);P('[data-oi-strength]',d.pcr==null?'--':Math.abs(d.pcr-1)>=.2?'HIGH':'MODERATE');P('[data-oi-side]',side);P('[data-oi-activity]',near.length?'ACTIVE':'QUIET');P('[data-oi-score]',d.pcr==null?'--':d.pcr===0?100:Math.min(100,Math.round(Math.max(d.pcr,1/d.pcr)*50)));
  /* Keep the live CE/PE values inside the orbit badges.
     The change sign alone is color-coded: + = green, - = red. */
  const orbit=(selector,label,total,change)=>{
    const e=Q(selector,r);if(!e)return;
    const n=N(change),sign=n==null?'':n>0?'+':n<0?'-':'';
    const value=n==null?F(total):F(Math.abs(n));
    e.innerHTML='<span>'+label+'</span><strong>'+sign+value+'</strong>';
    e.style.width='74px';
    e.style.height='74px';
    e.style.display='flex';
    e.style.flexDirection='column';
    e.style.alignItems='center';
    e.style.justifyContent='center';
    e.style.gap='2px';
    e.style.padding='5px';
    e.style.overflow='hidden';
    e.style.textAlign='center';
    e.style.lineHeight='1.05';
    const l=Q('span',e),v=Q('strong',e);
    if(l){l.style.fontSize='9px';l.style.fontWeight='900';l.style.color='#1677ff';l.style.whiteSpace='nowrap'}
    if(v){v.style.fontSize='9px';v.style.fontWeight='900';v.style.color=n==null?'#17385e':n>0?'#16a873':n<0?'#e85b70':'#536b82';v.style.whiteSpace='nowrap'}
  };
  orbit('.orbit-ce','CE',d.co,d.cc);
  orbit('.orbit-pe','PE',d.po,d.pc);
  P('[data-oi-updated]',new Date().toLocaleTimeString('en-IN'));
  const ceTotal=ceFlow.complete?d.rows.length:0,peTotal=peFlow.complete?d.rows.length:0,ceWriting=ceTotal?pct(cw,ceTotal):null,ceUnwind=ceTotal?pct(cu,ceTotal):null,peWriting=peTotal?pct(pw,peTotal):null,peUnwind=peTotal?pct(pu,peTotal):null;
  [['[data-call-writing]',ceWriting],['[data-call-writing-value]',ceWriting],['[data-call-unwinding]',ceUnwind],['[data-call-unwinding-value]',ceUnwind],['[data-put-writing]',peWriting],['[data-put-writing-value]',peWriting],['[data-put-unwinding]',peUnwind],['[data-put-unwinding-value]',peUnwind]].forEach(x=>P(x[0],x[1]==null?'--':x[1]+'%'));
  const ceBehaviour=!ceFlow.complete?'OI CHANGE UNAVAILABLE':classified.length?(cw>cu?'CALL WRITING':cu>cw?'CALL UNWINDING':'CALL MIXED'):(ceFlow.up>ceFlow.down?'CALL OI BUILDUP':ceFlow.down>ceFlow.up?'CALL OI UNWINDING':'CALL OI MIXED'),peBehaviour=!peFlow.complete?'OI CHANGE UNAVAILABLE':classified.length?(pw>pu?'PUT WRITING':pu>0&&pu>pw?'PUT UNWINDING':'PUT MIXED'):(peFlow.up>peFlow.down?'PUT OI BUILDUP':peFlow.down>peFlow.up?'PUT OI UNWINDING':'PUT OI MIXED');P('[data-call-behaviour]',ceBehaviour);P('[data-put-behaviour]',peBehaviour);P('[data-dominant-behaviour]',side==='UNAVAILABLE'?'OI DATA UNAVAILABLE':side==='PUT'?peBehaviour:side==='CALL'?ceBehaviour:'BALANCED OI');const wc=d.rows.reduce((a,x)=>x.ce.oi==null?a:!a||x.ce.oi>a.ce.oi?x:a,null),wp=d.rows.reduce((a,x)=>x.pe.oi==null?a:!a||x.pe.oi>a.pe.oi?x:a,null);P('[data-call-wall]',F(wc?.strike));P('[data-put-wall]',F(wp?.strike));P('[data-oi-shift-text]',`CE OI change ${S(d.cc)} vs PE OI change ${S(d.pc)} near ATM.`);P('[data-oi-shift-side]',d.pc==null||d.cc==null?'UNAVAILABLE':Math.abs(d.pc)>Math.abs(d.cc)?'PUT DOMINANCE':Math.abs(d.cc)>Math.abs(d.pc)?'CALL DOMINANCE':'BALANCED');const z=Q('[data-oi-shift]',r);if(z){const total=Math.abs(d.cc)+Math.abs(d.pc)||1;z.style.left=Math.round(Math.abs(d.cc)/total*100)+'%'}P('[data-atm-zone]',F(d.atm));P('[data-expiry-spot]',F(d.spot,2));P('[data-expiry-maxpain]',F(d.max));P('[data-oi-story-title]',`${sym}: ${structure}`);P('[data-oi-story]',side==='UNAVAILABLE'?'Complete near-ATM OI change and price-change data is unavailable; no directional positioning is inferred.':`Calls show ${ceBehaviour.toLowerCase()} while puts show ${peBehaviour.toLowerCase()}. Near-ATM positioning is ${side==='PUT'?'more put-side':side==='CALL'?'more call-side':'balanced'}, with PCR ${d.pcr==null?'--':d.pcr.toFixed(2)}.`);const types=['LONG BUILDUP','SHORT COVERING','SHORT BUILDUP','LONG UNWINDING'];QA('.sp-matrix-cell',r).forEach((e,i)=>{const k=types[i],norm=v=>String(v).replace(/^CALL |^PUT /,''),v=near.reduce((a,x)=>a+(norm(T(x,'ce'))===k)+(norm(T(x,'pe'))===k),0),st=Q('strong',e),sm=Q('small',e);if(st)st.textContent=k;if(sm)sm.textContent=v+' signals near ATM'});QA('.sp-pressure-row',r).forEach((e,i)=>{const x=near[i];if(!x)return;const sp=Q('span',e);if(sp)sp.textContent=F(x.strike);const bars=QA('i',e),m=Math.max(1,...near.map(q=>Math.abs(q.ce.oiC||0)+Math.abs(q.pe.oiC||0)));if(bars[0])bars[0].style.width=Math.max(3,Math.abs(x.ce.oiC||0)/m*100)+'%';if(bars[1])bars[1].style.width=Math.max(3,Math.abs(x.pe.oiC||0)/m*100)+'%'});const ev=near.flatMap(x=>[{s:'CE',x,t:T(x,'ce'),o:x.ce.oiC,p:x.ce.ch},{s:'PE',x,t:T(x,'pe'),o:x.pe.oiC,p:x.pe.ch}]).filter(x=>x.o!=null).sort((a,b)=>Math.abs(b.o)-Math.abs(a.o));QA('.sp-activity-item',r).forEach((e,i)=>{const x=ev[i];if(!x)return;const span=Q('span',e),strong=Q('strong',e),p=Q('p',e),b=Q('b',e);if(span)span.textContent=x.t;if(strong)strong.textContent=F(x.x.strike)+' '+x.s;if(p)p.textContent=x.p==null?'OI change '+S(x.o):`OI change ${S(x.o)} • Price ${S(x.p,2)}%`;if(b)b.textContent=i?'MODERATE':'HIGH'});if(ev[0])P('[data-anomaly-strike]',F(ev[0].x.strike)+' '+ev[0].s+' • OI SPIKE');else P('[data-anomaly-strike]',side==='UNAVAILABLE'?'OI DATA UNAVAILABLE':'NO OI SPIKE');P('[data-anomaly-shift]',side+' SIDE');P('[data-anomaly-shift] + p',side==='PUT'?'Recent positioning is favouring the Put side.':side==='CALL'?'Recent positioning is favouring the Call side.':side==='UNAVAILABLE'?'Complete OI data is unavailable; no side is inferred.':'Recent positioning is balanced between Call and Put sides.');const uw=ev.find(x=>x.t==='LONG UNWINDING');P('[data-anomaly-unwind]',uw?F(uw.x.strike)+' '+uw.s:side==='UNAVAILABLE'?'OI DATA UNAVAILABLE':'NO UNWINDING DETECTED');document.documentElement.dataset.spOiReady='1';hideLoader();cache[sym]={...d,loadedAt:Date.now()};window.__SP_OI_ANALYSIS_CACHE__=cache;window.__SP_OI_ANALYSIS_LAST__={symbol:sym,...d}}
async function load(force=false){ensureLoader();const myId=++requestId,wanted=sym;if(!R())return;if(controller)controller.abort();controller=new AbortController();try{const q=await fetch(A+'/option-chain?symbol='+encodeURIComponent(wanted)+'&_='+Date.now(),{cache:'no-store',signal:controller.signal}),b=await q.json();if(myId!==requestId||wanted!==sym)return;if(!q.ok||b.success===false)throw Error(b.error||('HTTP '+q.status));draw(parse(b));console.log('[OI Analysis] LIVE',wanted,window.__SP_OI_ANALYSIS_LAST__)}catch(e){if(e?.name!=='AbortError'){hideLoader();console.error('[OI Analysis] ERROR',wanted,e)}}}
function start(){const r=R();if(!r)return setTimeout(start,300);QA('.sp-oi-market-switch button[data-oi-index]',r).forEach(b=>{if(b.dataset.bound)return;b.dataset.bound='1';b.addEventListener('click',()=>{const next=(b.dataset.oiIndex||'').toUpperCase();if(!next)return;sym=next;QA('.sp-oi-market-switch button[data-oi-index]',r).forEach(x=>x.classList.toggle('active',x===b));load(true)})});load(true);if(timer)clearInterval(timer);timer=setInterval(()=>load(false),15000)}
document.readyState==='loading'?document.addEventListener('DOMContentLoaded',start,{once:true}):start();})();