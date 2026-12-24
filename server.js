// One-time startup diagnostic for the fixed public WordPress PHP test file.
// Never include credentials or HTML response bodies in logs.
setTimeout(async()=>{
 try {
  const r=await fetch('https://yashjotani.free.nf/wordpress/test.php',{headers:{Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(15000)});
  const type=r.headers.get('content-type')||'unknown';
  let valid=false;
  if(type.includes('json')){const d=await r.json();valid=d?.success===true&&d?.message==='PHP file is reachable';}
  console.log('[WP PHP CONNECTIVITY]',JSON.stringify({httpStatus:r.status,contentType:type,jsonValid:valid}));
 }catch(e){console.log('[WP PHP CONNECTIVITY]',e.name+': '+e.message);}
},12000);
require("./market-terminal-loader-route.js");
require("./stock-search-api.js");
require("./market-intelligence-api.js");
require("./market-intelligence-loader-route.js");
require("./market-intelligence-page-route.js");
require("./trading-intelligence-page-route.js");
require("./oi-analysis-route.js");
require("./oi-analysis-loader-route.js");
require("./market-analysis");
require("./server-original.js");
// Start isolated V2 collector after the existing NSE loader. NSE F&O stocks are discovered from the daily exchange master.
const optionHistoryCollector = require("./option-history-v2/relay/option-history-v2-collector.js");
const universalAssetCatalog = require("./option-history-v2/relay/universal-asset-catalog.js");
const optionHistoryIndexes = ["NIFTY", "BANKNIFTY", "FINNIFTY", "MIDCPNIFTY", "NIFTYNXT50"];
const optionHistoryState = optionHistoryCollector.start(global.__SP_LOAD_CHAIN__, optionHistoryIndexes);
async function refreshOptionHistoryUniverse() {
  try {
    const result = await universalAssetCatalog.optionHistoryUniverse();
    if (!result.success || !Array.isArray(result.symbols) || !result.symbols.length) {
      throw new Error("NSE F&O master returned no verified option underlyings");
    }
    const updated = optionHistoryState.updateUniverse([...optionHistoryIndexes, ...result.symbols]);
    if (!updated.success) throw new Error(updated.error || "collector universe update failed");
    console.log("[OPTION HISTORY V2] NSE F&O universe loaded", JSON.stringify({
      indexSymbols: optionHistoryIndexes.length,
      equityOptionUnderlyings: result.symbols.length,
      totalSymbols: updated.symbols,
      source: result.source,
      missingMasters: result.missingMasters
    }));
  } catch (error) {
    console.warn("[OPTION HISTORY V2] retaining last known collector universe:", error.message);
  }
}
if (optionHistoryState.enabled) {
  refreshOptionHistoryUniverse();
  setInterval(refreshOptionHistoryUniverse, 4 * 60 * 60 * 1000);
} else {
  console.log("[OPTION HISTORY V2] skipping NSE F&O universe refresh: collector storage disabled");
}
