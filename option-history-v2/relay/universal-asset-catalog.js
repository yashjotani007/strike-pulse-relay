'use strict';
// Daily-refreshed, multi-exchange instrument catalogue. Search metadata only;
// historical option snapshots remain available only where a collector/feed exists.
const BASE='https://public.fyers.in/sym_details/';
const MASTERS=[
 {id:'NSE_CM',exchange:'NSE',segment:'CASH',type:'EQUITY'},
 {id:'NSE_FO',exchange:'NSE',segment:'F&O',type:'EQUITY DERIVATIVE'},
 {id:'NSE_CD',exchange:'NSE',segment:'CURRENCY',type:'CURRENCY'},
 {id:'NSE_COM',exchange:'NSE',segment:'COMMODITY',type:'COMMODITY'},
 {id:'BSE_CM',exchange:'BSE',segment:'CASH',type:'EQUITY'},
 {id:'BSE_FO',exchange:'BSE',segment:'F&O',type:'EQUITY DERIVATIVE'},
 {id:'MCX_COM',exchange:'MCX',segment:'COMMODITY',type:'COMMODITY'}
];
const CACHE_MS=4*60*60*1000;
let cache=null,loading=null;
const clean=v=>String(v||'').trim();
const norm=v=>clean(v).toUpperCase().replace(/[^A-Z0-9]/g,'');
function isoExpiry(v){const n=Number(v);if(!Number.isFinite(n)||n<=0)return '';const d=new Date(n>1e12?n:n*1000);return Number.isNaN(d.getTime())?'':d.toISOString().slice(0,10)}
function baseSymbol(key,row,master){
 let raw=clean(row.underSym||row.exSymbol||row.exSymName||row.symDetails||key);
 raw=raw.replace(/^(NSE|BSE|MCX):/i,'').replace(/-(EQ|BE|BZ|A|B|T|INDEX)$/i,'').trim();
 if(master.segment==='F&O'||master.segment==='CURRENCY'||master.segment==='COMMODITY'){
  const under=clean(row.underSym);if(under)raw=under;
  else raw=raw.replace(/\d{2}[A-Z]{3}.*$/i,'').replace(/\d{2}[A-Z]\d{2}.*$/i,'').replace(/FUT$/i,'');
 }
 return raw.toUpperCase().replace(/\s+/g,' ').slice(0,20);
}
function buildItems(all){
 const grouped=new Map();
 for(const master of MASTERS){
  const data=all[master.id]||{};
  for(const [key,row0] of Object.entries(data)){
   if(!row0||typeof row0!=='object')continue;
   const row=row0;
   if(row.tradeStatus!==undefined&&Number(row.tradeStatus)===0)continue;
   let base=baseSymbol(key,row,master);if(!base||base.length<2)continue;
   const descriptor=(key+' '+clean(row.exSymbol)+' '+clean(row.symDetails)+' '+clean(row.symbolDesc)).toUpperCase();
   const isIndex=master.segment==='CASH'&&(/INDEX/i.test(descriptor)||/^(NIFTY|BANKNIFTY|FINNIFTY|MIDCPNIFTY|SENSEX|INDIAVIX)$/.test(base));
   if(isIndex){if(/NIFTY\s*50|NIFTY50/.test(descriptor))base='NIFTY';else if(/NIFTY\s*BANK|NIFTYBANK/.test(descriptor))base='BANKNIFTY';else if(/FINANCIAL SERVICES|FINNIFTY|FIN SERVICE/.test(descriptor))base='FINNIFTY';else if(/MIDCAP SELECT|MIDCPNIFTY/.test(descriptor))base='MIDCPNIFTY';else if(/SENSEX/.test(descriptor))base='SENSEX';}
   const type=isIndex?'INDEX':master.type;
   const symbol=master.exchange==='NSE'&&isIndex?base:(master.exchange==='NSE'&&master.segment==='CASH'?base:master.exchange+':'+base);
   const keyId=master.exchange+'|'+base;
   const name=clean(row.symbolDesc||row.exSymName||row.symDetails||base).replace(/\s+/g,' ');
   let item=grouped.get(keyId);
   if(!item){item={symbol,name,exchange:master.exchange,baseSymbol:base,instrumentType:type,segment:master.segment,contractCount:0,historyStatus:'CHECKING',searchText:''};grouped.set(keyId,item)}
   if(type==='INDEX'||item.instrumentType!=='INDEX'&&type==='EQUITY')item.instrumentType=type;
   if(!item.segments)item.segments=new Set();item.segments.add(master.segment);
   item.contractCount++;
   if(name.length>item.name.length&&master.segment==='CASH')item.name=name;
   item.searchText+=' '+key+' '+name+' '+clean(row.underSym)+' '+clean(row.exSymbol)+' '+clean(row.symDetails);
  }
 }
 return [...grouped.values()].map(x=>{const symbol=x.exchange==='NSE'&&(x.instrumentType==='INDEX'||x.instrumentType==='EQUITY')?x.baseSymbol:x.exchange+':'+x.baseSymbol;const {searchText,segments,baseSymbol,...item}=x;return {...item,symbol,segment:[...segments].join(' + '),searchText:norm(searchText+' '+symbol+' '+x.name)}});
}
async function load(force=false){
 if(!force&&cache&&Date.now()-cache.at<CACHE_MS)return cache;
 if(loading)return loading;
 loading=(async()=>{
  const results=await Promise.all(MASTERS.map(async m=>{
   try{
    const response=await fetch(BASE+m.id+'_sym_master.json',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(25000)});
    if(!response.ok)throw new Error(m.id+' master HTTP '+response.status);
    const data=await response.json();
    if(!data||typeof data!=='object'||Array.isArray(data)||!Object.keys(data).length)throw new Error(m.id+' master is empty or invalid');
    return {id:m.id,data};
   }catch(error){console.warn('[ASSET CATALOG] master unavailable',m.id,error.message);return {id:m.id,error:error.message}}
  }));
  const available=results.filter(x=>x.data),all=Object.fromEntries(available.map(x=>[x.id,x.data])),items=buildItems(all);
  if(!items.length)throw new Error('No exchange symbol masters could be loaded');
  cache={at:Date.now(),items,masters:available.map(x=>x.id),missingMasters:results.filter(x=>!x.data).map(x=>x.id),updatedAt:new Date().toISOString()};
  return cache;
 })().catch(error=>{if(cache){console.warn('[ASSET CATALOG] refresh failed; serving cached master',error.message);return cache}throw error})
 .finally(()=>{loading=null});
 return loading;
}
async function search(query='',limit=50){
 const q=norm(query),data=await load(),max=Math.max(1,Math.min(100,Number.parseInt(limit,10)||50));
 const matches=data.items.filter(item=>!q||item.searchText.includes(q));
 matches.sort((a,b)=>{
  const an=norm(a.name),as=norm(a.symbol),bn=norm(b.name),bs=norm(b.symbol);
  const rank=x=>x===q?0:x.startsWith(q)?1:x.includes(q)?2:3;
  return Math.min(rank(as),rank(an))-Math.min(rank(bs),rank(bn))||a.exchange.localeCompare(b.exchange)||a.name.localeCompare(b.name);
 });
 return {success:true,q:clean(query),catalogue:'FYERS daily symbol masters',masters:data.masters,missingMasters:data.missingMasters||[],updatedAt:data.updatedAt,totalMatches:matches.length,symbols:matches.slice(0,max).map(({searchText,...item})=>item)};
}
module.exports={search,refresh:()=>load(true)};
