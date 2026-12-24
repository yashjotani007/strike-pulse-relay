'use strict';
// Memory-bounded multi-exchange symbol catalogue. Keep only compact search rows in memory.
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
function baseSymbol(key,row,master){
 let raw=clean(row.underSym||row.exSymbol||row.symbol||row.exSymName||row.symDetails||key);
 if(master.segment==='F&O'||master.segment==='CURRENCY'||master.segment==='COMMODITY'){
  const under=clean(row.underSym);
  if(under)raw=under;
  else raw=raw.replace(/\d{2}[A-Z]{3}.*$/i,'').replace(/\d{2}[A-Z]\d{2}.*$/i,'').replace(/FUT$/i,'');
 }
 return raw.replace(/^(NSE|BSE|MCX):/i,'')
  .replace(/-(EQ|BE|BZ|A|B|T|INDEX)$/i,'')
  .replace(/\s+/g,' ').trim().toUpperCase().slice(0,20);
}
function isOptionContract(key,row={}){
 const explicit=[row.optType,row.optionType,row.option_type,row.cpType,row.optionTypeName,row.option_type_name,row.right]
  .map(value=>clean(value).toUpperCase());
 if(explicit.some(value=>['CE','PE','CALL','PUT'].includes(value)))return true;
 const descriptors=[key,row.symbol,row.exSymbol,row.exSymName,row.symDetails,row.symbolDesc,row.tradingSymbol]
  .map(value=>clean(value).toUpperCase()).filter(Boolean);
 return descriptors.some(value=>
  /(?:^|[\s_-])(CE|PE)(?:$|[\s_-])/.test(value)||
  /\d+(?:\.\d+)?(?:CE|PE)$/.test(value.replace(/\s+/g,''))
 );
}
function addMaster(data,master,grouped){
 let scanned=0;
 for(const key in data){
  const row=data[key];scanned++;
  if(!row||typeof row!=='object')continue;
  if(row.tradeStatus!==undefined&&Number(row.tradeStatus)===0)continue;
  let base=baseSymbol(key,row,master);if(!base||base.length<2)continue;
  const descriptor=(key+' '+clean(row.exSymbol)+' '+clean(row.symDetails)+' '+clean(row.symbolDesc)).toUpperCase();
  const isIndex=master.segment==='CASH'&&(/INDEX/i.test(descriptor)||/^(NIFTY|BANKNIFTY|FINNIFTY|MIDCPNIFTY|SENSEX|INDIAVIX)$/.test(base));
  if(isIndex){
   if(/NIFTY\s*50|NIFTY50/.test(descriptor))base='NIFTY';
   else if(/NIFTY\s*BANK|NIFTYBANK/.test(descriptor))base='BANKNIFTY';
   else if(/FINANCIAL SERVICES|FINNIFTY|FIN SERVICE/.test(descriptor))base='FINNIFTY';
   else if(/MIDCAP SELECT|MIDCPNIFTY/.test(descriptor))base='MIDCPNIFTY';
   else if(/SENSEX/.test(descriptor))base='SENSEX';
  }
  const type=isIndex?'INDEX':master.type;
  const keyId=master.exchange+'|'+base;
  const isOption=isOptionContract(key,row);
  const name=clean(row.symbolDesc||row.exSymName||row.symDetails||base).replace(/\s+/g,' ').slice(0,100);
  let item=grouped.get(keyId);
  if(!item){item={symbol:master.exchange==='NSE'&&(isIndex||master.segment==='CASH')?base:master.exchange+':'+base,name,exchange:master.exchange,baseSymbol:base,instrumentType:type,segments:new Set(),contractCount:0,hasOptions:false,aliases:new Set()};grouped.set(keyId,item);}
  if(type==='INDEX'||(item.instrumentType!=='INDEX'&&type==='EQUITY'))item.instrumentType=type;
  item.segments.add(master.segment);item.contractCount++;if(master.segment==='F&O'&&isOption)item.hasOptions=true;
  if(name.length>item.name.length&&master.segment==='CASH')item.name=name;
  if(item.aliases.size<12){item.aliases.add(key);if(row.underSym)item.aliases.add(clean(row.underSym));if(row.exSymbol)item.aliases.add(clean(row.exSymbol));}
 }
 return scanned;
}
function compactItems(grouped){
 const items=[];
 for(const x of grouped.values()){
  const symbol=x.exchange==='NSE'&&(x.instrumentType==='INDEX'||x.instrumentType==='EQUITY')?x.baseSymbol:x.exchange+':'+x.baseSymbol;
  const segment=[...x.segments].join(' + ');
  const searchText=norm([symbol,x.name,x.baseSymbol,...x.aliases].join(' '));
  items.push({symbol,name:x.name,exchange:x.exchange,instrumentType:x.instrumentType,segment,contractCount:x.contractCount,hasOptions:x.hasOptions,historyStatus:'CHECKING',searchText});
 }
 return items;
}
function optionUnderlyingsFromItems(items){
 const indexSymbols=new Set(['NIFTY','BANKNIFTY','FINNIFTY','MIDCPNIFTY','NIFTYNXT50','SENSEX','INDIAVIX']);
 return [...new Set(items
  .filter(item=>item.exchange==='NSE'&&item.hasOptions===true&&String(item.segment||'').split(' + ').includes('F&O'))
  .map(item=>String(item.symbol||'').replace(/^NSE:/i,'').replace(/-(EQ|BE|BZ|A|B|T|INDEX)$/i,'').trim().toUpperCase())
  .filter(symbol=>/^[A-Z0-9&.-]{1,24}$/.test(symbol)&&!indexSymbols.has(symbol)))].sort();
}
function optionUnderlyingsFromFnoMaster(data){
 const master=MASTERS.find(item=>item.id==='NSE_FO');
 const grouped=new Map();
 const scannedContracts=addMaster(data,master,grouped);
 const items=compactItems(grouped);
 return {symbols:optionUnderlyingsFromItems(items),scannedContracts,optionContractUnderlyings:items.filter(item=>item.hasOptions===true).length};
}
async function load(force=false){
 if(!force&&cache&&Date.now()-cache.at<CACHE_MS)return cache;
 if(loading)return loading;
 loading=(async()=>{
  const grouped=new Map(),available=[],missing=[];
  // Fetch and process one master at a time: never retain seven large JSON masters together.
  for(const master of MASTERS){
   try{
    const response=await fetch(BASE+master.id+'_sym_master.json',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(18000)});
    if(!response.ok)throw new Error('HTTP '+response.status);
    const data=await response.json();
    if(!data||typeof data!=='object'||Array.isArray(data)||!Object.keys(data).length)throw new Error('empty or invalid master');
    const scanned=addMaster(data,master,grouped);
    available.push(master.id);
    console.log('[ASSET CATALOG] processed',master.id,'rows',scanned,'unique',grouped.size);
   }catch(error){missing.push(master.id);console.warn('[ASSET CATALOG] master unavailable',master.id,error.message);}
  }
  const items=compactItems(grouped);
  if(!items.length)throw new Error('No exchange symbol masters could be loaded');
  cache={at:Date.now(),items,masters:available,missingMasters:missing,updatedAt:new Date().toISOString()};
  return cache;
 })().catch(error=>{if(cache){console.warn('[ASSET CATALOG] refresh failed; serving cached master',error.message);return cache;}throw error;})
 .finally(()=>{loading=null;});
 return loading;
}
async function search(query='',limit=50){
 const q=norm(query),data=await load(),max=Math.max(1,Math.min(100,Number.parseInt(limit,10)||50));
 const matches=data.items.filter(item=>!q||item.searchText.includes(q));
 matches.sort((a,b)=>{
  const rank=item=>{const s=norm(item.symbol),n=norm(item.name);return s===q||n===q?0:s.startsWith(q)||n.startsWith(q)?1:s.includes(q)||n.includes(q)?2:3;};
  return rank(a)-rank(b)||a.exchange.localeCompare(b.exchange)||a.name.localeCompare(b.name);
 });
 return {success:true,q:clean(query),catalogue:'FYERS daily symbol masters (memory-bounded)',masters:data.masters,missingMasters:data.missingMasters,updatedAt:data.updatedAt,totalMatches:matches.length,symbols:matches.slice(0,max).map(({searchText,...item})=>item)};
}
async function optionHistoryUniverse(){
 const data=await load();
 if(!data.masters.includes('NSE_FO'))throw new Error('NSE F&O symbol master unavailable; retaining last known collector universe');
 const symbols=optionUnderlyingsFromItems(data.items);
 if(!symbols.length)throw new Error('NSE F&O option contracts were not identified; retaining last known collector universe');
 return {success:true,symbols,source:'FYERS NSE_FO master',catalogueUpdatedAt:data.updatedAt,masters:data.masters,missingMasters:data.missingMasters};
}
module.exports={search,refresh:()=>load(true),optionHistoryUniverse,isOptionContract,optionUnderlyingsFromFnoMaster};
