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
// Start isolated V2 collector only after the existing NSE loader is initialized.
// Start the isolated NSE option-history collector for index options plus a small, liquid F&O equity pilot.
// Expand the equity universe only after live expiry/chain validation; never infer history coverage from catalogue matches.
require("./option-history-v2/relay/option-history-v2-collector.js").start(global.__SP_LOAD_CHAIN__, [
  "NIFTY", "BANKNIFTY", "FINNIFTY", "MIDCPNIFTY", "NIFTYNXT50",
  "RELIANCE", "INFY", "TCS", "HDFCBANK", "SBIN"
]);
