'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {extractSymbolData,normalizeMCXUniverse}=require('./mcx-option-universe');
const records=[
 {InstrumentName:'OPTFUT',SymbolValue:'GOLD',Symbol:'GOLD',ExpiryDate:'31DEC2026'},
 {InstrumentName:'OPTFUT',SymbolValue:'GOLD',Symbol:'GOLD',ExpiryDate:'29JAN2027'},
 {InstrumentName:'OPTFUT',SymbolValue:'COPPER',Symbol:'COPPER',ExpiryDate:'21JAN2027'},
 {InstrumentName:'OPTIDX',SymbolValue:'MCXBULLDEX',Symbol:'MCXBULLDEX',ExpiryDate:'30DEC2026'}
];
test('extracts JSON from hidden input and decodes HTML entities',()=>{
 const encoded=JSON.stringify(records).replace(/"/g,'&quot;');
 const html='<input type="hidden" id="symbol-data" value="'+encoded+'">';
 assert.deepEqual(extractSymbolData(html),records);
});
test('extracts JSON from textarea',()=>{
 const html='<textarea id="symbol-data">'+JSON.stringify(records)+'</textarea>';
 assert.deepEqual(extractSymbolData(html),records);
});
test('returns unique OPTFUT symbols and excludes OPTIDX',()=>{
 const result=normalizeMCXUniverse(records);
 assert.equal(result.totalRecords,3);
 assert.equal(result.totalSymbols,2);
 assert.deepEqual(result.symbols.map(x=>x.symbol),['COPPER','GOLD']);
 assert.deepEqual(result.symbols.find(x=>x.symbol==='GOLD').expiries.map(x=>x.request),['31dec2026','29jan2027']);
 assert.ok(result.symbols.every(x=>x.instrumentType==='optfut'));
});
test('rejects missing, malformed and empty embedded catalogues',()=>{
 assert.throws(()=>extractSymbolData('<html></html>'),/#symbol-data/);
 assert.throws(()=>extractSymbolData('<input id="symbol-data" value="not-json">'),/invalid JSON/);
 assert.throws(()=>normalizeMCXUniverse([{InstrumentName:'OPTIDX',SymbolValue:'MCXBULLDEX',ExpiryDate:'30DEC2026'}]),/no OPTFUT/);
 assert.throws(()=>normalizeMCXUniverse([{InstrumentName:'OPTFUT',SymbolValue:'GOLD',ExpiryDate:'31FEB2027'}]),/Invalid MCX expiry date/);
});
