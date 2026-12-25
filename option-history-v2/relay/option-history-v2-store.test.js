'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {validSymbol}=require('./option-history-v2-store');
test('accepts MCX-prefixed symbols for isolated option history',()=>{
 assert.equal(validSymbol('MCX:GOLD'),'MCX:GOLD');
 assert.equal(validSymbol('MCX:CRUDEOILM'),'MCX:CRUDEOILM');
});
test('retains ordinary symbols and rejects malformed exchange prefixes',()=>{
 assert.equal(validSymbol('NIFTY'),'NIFTY');
 assert.throws(()=>validSymbol('MCX:../GOLD'),/Invalid symbol/);
 assert.throws(()=>validSymbol('UNKNOWN:GOLD'),/Invalid symbol/);
});
