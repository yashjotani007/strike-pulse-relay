'use strict';
// Rotating, rate-limited NSE option-history collector. Existing live-chain routes are untouched.
const history = require('./option-history-v2-client');
const INTERVAL_MS = 60 * 1000;
const BATCH_SIZE = 2;
const BATCH_GAP_MS = 1800;
let running=false, cursor=0, lastAttemptAt=null, lastSuccessAt=null, lastSaved=0, lastSymbol=null, lastError=null;
function n(value){if(value===null||value===undefined||value==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function normalizeExpiry(value){
 const raw=String(value||'').trim(); if(/^\d{4}-\d{2}-\d{2}$/.test(raw))return raw;
 const match=raw.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
 if(!match)throw new Error('NSE expiry format is not recognized');
 const months={Jan:'01',Feb:'02',Mar:'03',Apr:'04',May:'05',Jun:'06',Jul:'07',Aug:'08',Sep:'09',Oct:'10',Nov:'11',Dec:'12'};
 if(!months[match[2]])throw new Error('NSE expiry month is not recognized');
 return match[3]+'-'+months[match[2]]+'-'+match[1].padStart(2,'0');
}
// NSE Futures & Options holidays: circulars NSE/FAOP/71777 (2026) and NSE/FAOP/78112 (2027).
// The 2026-01-15 Maharashtra municipal-election closure was added separately by NSE.
const TRADING_HOLIDAYS = new Set([
 '2026-01-15','2026-01-26','2026-03-03','2026-03-26','2026-03-31','2026-04-03',
 '2026-04-14','2026-05-01','2026-05-28','2026-06-26','2026-09-14','2026-10-02',
 '2026-10-20','2026-11-10','2026-11-24','2026-12-25',
 '2027-01-26','2027-03-10','2027-03-22','2027-03-26','2027-04-14','2027-04-15',
 '2027-04-19','2027-05-17','2027-06-16','2027-10-29'
]);
function marketIsOpen(now=new Date()){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const get=t=>parts.find(p=>p.type===t)?.value;
 const minutes=Number(get('hour'))*60+Number(get('minute'));
 const dateKey=get('year')+'-'+get('month')+'-'+get('day');
 return ['Mon','Tue','Wed','Thu','Fri'].includes(get('weekday'))&&!TRADING_HOLIDAYS.has(dateKey)&&minutes>=555&&minutes<945;
}
function makeSnapshotRows(chain, expectedSymbol){
 const symbol=String(expectedSymbol||'').toUpperCase();
 if(!chain||chain.success!==true||String(chain.symbol||'').toUpperCase()!==symbol)throw new Error(symbol+' option-chain response failed validation');
 const expiry=normalizeExpiry(chain.expiry);
 if(!Array.isArray(chain.rows)||chain.rows.length<2||chain.rows.length>750)throw new Error(symbol+' strike count outside expected range');
 const output=[];
 for(const strikeRow of chain.rows){
  const strike=n(strikeRow?.strike); if(strike===null||strike<=0)continue;
  for(const [optionType,side] of [['CE',strikeRow.ce],['PE',strikeRow.pe]]){
   const bid=n(side?.bid),ask=n(side?.ask);
   // A crossed quote is not a zero spread; preserve the derived metric as unavailable.
   const spread=bid!==null&&ask!==null&&ask>=bid?ask-bid:null;
   const values={premium:n(side?.ltp),oi:n(side?.oi),oi_change:n(side?.oiChange),volume:n(side?.volume),iv:n(side?.iv),bid,ask,spread};
   if(!Object.values(values).some(v=>v!==null))continue;
   output.push({symbol,expiry,strike,option_type:optionType,...values,spot:n(chain.spot),source:'nse'});
  }
 }
 if(!output.length)throw new Error(symbol+' chain contained no usable CE/PE values');
 if(output.length>1500)throw new Error(symbol+' snapshot exceeds 1500-record database batch');
 return output;
}
async function collect(loadChain,symbols){
 if(running||!history.enabled()||!marketIsOpen())return;
 if(typeof loadChain!=='function'||!Array.isArray(symbols)||!symbols.length){lastError='Option-chain loader or supported symbol list unavailable';return;}
 running=true;lastAttemptAt=new Date().toISOString();
 const batch=[];
 for(let i=0;i<Math.min(BATCH_SIZE,symbols.length);i++){batch.push(symbols[cursor%symbols.length]);cursor=(cursor+1)%symbols.length;}
 try{
  for(const symbol of batch){
   lastSymbol=symbol;
   try{
    const chain=await loadChain(symbol,null,true);
    const rows=makeSnapshotRows(chain,symbol);
    const result=await history.save(rows,new Date().toISOString());
    if(!result||result.success!==true||Number(result.saved)<1)throw new Error('PostgreSQL did not confirm saved rows');
    lastSaved=Number(result.saved);lastSuccessAt=new Date().toISOString();lastError=null;
    console.log('[OPTION HISTORY V2] snapshot saved',JSON.stringify({symbol,expiry:rows[0].expiry,strikes:chain.rows.length,recordsSaved:lastSaved,observedAt:result.observedAt||lastSuccessAt}));
   }catch(error){lastError=symbol+': '+(error?.message||'collector failed');console.error('[OPTION HISTORY V2] symbol failed:',lastError);}
   await new Promise(resolve=>setTimeout(resolve,BATCH_GAP_MS));
  }
 }finally{running=false;}
}
function start(loadChain,symbols){
 if(global.__SP_OPTION_HISTORY_V2_COLLECTOR__)return global.__SP_OPTION_HISTORY_V2_COLLECTOR__;
 let universe=[...new Set((symbols||[]).map(x=>String(x).toUpperCase()).filter(x=>/^[A-Z0-9&.-]{1,24}$/.test(x)&&x!=='SENSEX'))];
 const state={
  enabled:history.enabled(),intervalMs:INTERVAL_MS,batchSize:BATCH_SIZE,excluded:['SENSEX'],
  get symbolCount(){return universe.length;},
  updateUniverse(next){
   if(!Array.isArray(next))return {success:false,error:'Universe must be an array'};
   const clean=[...new Set(next.map(x=>String(x).toUpperCase()).filter(x=>/^[A-Z0-9&.-]{1,24}$/.test(x)&&x!=='SENSEX'))];
   if(!clean.length)return {success:false,error:'Refusing to replace collector universe with an empty list'};
   universe=clean;cursor=cursor%universe.length;
   console.log('[OPTION HISTORY V2] collector universe refreshed',JSON.stringify({symbols:universe.length}));
   return {success:true,symbols:universe.length};
  },
  get status(){return {running,cursor,lastAttemptAt,lastSuccessAt,lastSaved,lastSymbol,lastError,universeCount:universe.length};}
 };
 global.__SP_OPTION_HISTORY_V2_COLLECTOR__=state;
 if(!state.enabled){console.log('[OPTION HISTORY V2] collector disabled: DATABASE_URL not configured');return state;}
 console.log('[OPTION HISTORY V2] rotating NSE collector enabled',JSON.stringify({symbols:universe.length,batchSize:BATCH_SIZE,intervalMs:INTERVAL_MS,marketHoursOnly:true}));
 const retentionDays=typeof history.configuredRetentionDays==='function'?history.configuredRetentionDays():null;
 if(retentionDays){
  const prune=async()=>{
   try{
    const result=await history.pruneExpired(retentionDays);
    console.log('[OPTION HISTORY V2] retention cleanup completed',JSON.stringify(result));
   }catch(error){console.error('[OPTION HISTORY V2] retention cleanup failed:',error?.message||error);}
  };
  prune();
  const retentionTimer=setInterval(prune,24*60*60*1000);
  if(typeof retentionTimer.unref==='function')retentionTimer.unref();
 }else{
  console.log('[OPTION HISTORY V2] retention cleanup disabled; set OPTION_HISTORY_RETENTION_ENABLED=true and OPTION_HISTORY_RETENTION_DAYS to opt in');
 }
 collect(loadChain,universe);setInterval(()=>collect(loadChain,universe),INTERVAL_MS);return state;
}
module.exports={start,makeSnapshotRows,marketIsOpen,normalizeExpiry};
