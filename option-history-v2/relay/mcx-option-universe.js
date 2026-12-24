'use strict';
const PAGE='https://www.mcxindia.com/market-data/option-chain';
const HEADERS={
  'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept':'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language':'en-US,en;q=0.9',
  'Referer':'https://www.mcxindia.com/'
};
const TTL=5*60*1000;
let cached=null, cachedAt=0, pending=null;
function decodeHTML(value){
  return String(value||'').replace(/&quot;/gi,'"').replace(/&#0*34;/gi,'"').replace(/&#x0*22;/gi,'"').replace(/&apos;|&#0*39;|&#x0*27;/gi,"'").replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&amp;/gi,'&');
}
function attr(tag,name){
  const escaped=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const match=String(tag).match(new RegExp('\\b'+escaped+'\\s*=\\s*(?:"([^"]*)"|\\'([^\\']*)\\'|([^\\s>]+))','i'));
  return match?(match[1]??match[2]??match[3]??''):null;
}
function extractSymbolData(html){
  const tags=String(html||'').match(/<(?:input|textarea)\\b[^>]*>/gi)||[];
  const tag=tags.find(item=>String(attr(item,'id')||'').toLowerCase()==='symbol-data');
  if(!tag)throw new Error('MCX option page does not contain #symbol-data');
  let raw=attr(tag,'value');
  if(/^<textarea\\b/i.test(tag)){
    const close=String(html).slice(String(html).indexOf(tag)+tag.length).match(/^([\\s\\S]*?)<\\/textarea\\s*>/i);
    raw=close?close[1]:raw;
  }
  if(raw===null||raw===undefined||raw==='')throw new Error('MCX #symbol-data is empty');
  let data;
  try{data=JSON.parse(decodeHTML(raw));}catch{throw new Error('MCX #symbol-data contains invalid JSON');}
  if(!Array.isArray(data))throw new Error('MCX #symbol-data is not an array');
  return data;
}
function normalizeExpiry(value){
  const raw=String(value||'').trim();
  const match=raw.match(/^(\\d{1,2})(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(\\d{4})$/i);
  if(!match)throw new Error('Invalid MCX expiry in embedded catalogue');
  const months={jan:'01',feb:'02',mar:'03',apr:'04',may:'05',jun:'06',jul:'07',aug:'08',sep:'09',oct:'10',nov:'11',dec:'12'};
  const day=match[1].padStart(2,'0'),month=months[match[2].toLowerCase()],year=match[3],iso=year+'-'+month+'-'+day;
  const date=new Date(iso+'T00:00:00Z');
  if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==iso)throw new Error('Invalid MCX expiry date in embedded catalogue');
  return {expiry:day+match[2].toUpperCase()+year,request:day+match[2].toLowerCase()+year,iso};
}
function normalizeMCXUniverse(data){
  if(!Array.isArray(data))throw new Error('MCX universe must be an array');
  const symbols=new Map();
  for(const item of data){
    if(String(item?.InstrumentName||'').toUpperCase()!=='OPTFUT')continue;
    const symbol=String(item?.SymbolValue||item?.Symbol||'').trim().toUpperCase();
    if(!/^[A-Z0-9]{2,24}$/.test(symbol))continue;
    if(!item?.ExpiryDate)continue;
    const expiry=normalizeExpiry(item.ExpiryDate);
    if(!symbols.has(symbol))symbols.set(symbol,new Map());
    symbols.get(symbol).set(expiry.iso,expiry);
  }
  const result=[...symbols.entries()].map(([symbol,expiries])=>({
    symbol,
    name:symbol,
    exchange:'MCX',
    instrumentType:'optfut',
    expiries:[...expiries.values()].sort((a,b)=>a.iso.localeCompare(b.iso))
  })).sort((a,b)=>a.symbol.localeCompare(b.symbol));
  if(!result.length)throw new Error('MCX embedded catalogue contains no OPTFUT option instruments');
  return {
    success:true,
    source:'mcx',
    instrumentTypes:['optfut'],
    totalRecords:result.reduce((sum,item)=>sum+item.expiries.length,0),
    totalSymbols:result.length,
    symbols:result,
    updated:new Date().toISOString()
  };
}
async function fetchMCXUniverse({force=false}={}){
  if(!force&&cached&&Date.now()-cachedAt<TTL)return {...cached,cached:true};
  if(pending)return pending;
  pending=(async()=>{
    const response=await fetch(PAGE,{headers:HEADERS,signal:AbortSignal.timeout(15000)});
    const html=await response.text();
    if(!response.ok)throw new Error('MCX option page HTTP '+response.status);
    if(html.length>5_000_000)throw new Error('MCX option page response is unexpectedly large');
    const result=normalizeMCXUniverse(extractSymbolData(html));
    cached=result;cachedAt=Date.now();
    return {...result,cached:false};
  })();
  try{return await pending;}finally{pending=null;}
}
module.exports={extractSymbolData,normalizeMCXUniverse,fetchMCXUniverse};
