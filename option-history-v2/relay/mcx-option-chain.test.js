'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {normalizeMCXChain,normalizeExpiry}=require('./mcx-option-chain');
const fixture={Summary:{Count:2,AsOn:'/Date(1798084679000)/'},Data:[
{CE_StrikePrice:100000,PE_StrikePrice:100000,CE_OpenInterest:0,CE_ChangeInOI:0,CE_Volume:0,CE_LTP:0,CE_BidQty:2,CE_BidPrice:10,CE_AskPrice:11,CE_AskQty:3,CE_AbsoluteChange:0.5,CE_NetChange:5,PE_OpenInterest:15,PE_ChangeInOI:2,PE_Volume:7,PE_LTP:12.5,PE_BidQty:4,PE_BidPrice:12,PE_AskPrice:13,PE_AskQty:5,PE_AbsoluteChange:-0.5,PE_NetChange:-4,UnderlyingValue:125200,CE_LTT:'/Date(-62135596800000)/',PE_LTT:'/Date(1798084568000)/'},
{CE_StrikePrice:100500,PE_StrikePrice:100500,CE_OpenInterest:3,CE_ChangeInOI:1,CE_Volume:4,CE_LTP:2.5,CE_BidQty:1,CE_BidPrice:2,CE_AskPrice:3,CE_AskQty:2,PE_OpenInterest:0,PE_ChangeInOI:0,PE_Volume:0,PE_LTP:0,PE_BidQty:0,PE_BidPrice:0,PE_AskPrice:0,PE_AskQty:0,UnderlyingValue:125200}
]};
test('normalizes expiry and rejects invalid calendar dates',()=>{assert.deepEqual(normalizeExpiry('31dec2026'),{request:'31dec2026',iso:'2026-12-31'});assert.throws(()=>normalizeExpiry('2026-12-31'),/DDmmmYYYY/);assert.throws(()=>normalizeExpiry('31feb2026'),/Invalid MCX expiry/);});
test('maps CE/PE fields and preserves zero values',()=>{const r=normalizeMCXChain(fixture,'GOLD','31dec2026');assert.equal(r.symbol,'MCX:GOLD');assert.equal(r.expiry,'2026-12-31');assert.equal(r.spot,125200);assert.equal(r.totalStrikes,2);assert.equal(r.rows[0].ce.oi,0);assert.equal(r.rows[0].pe.oi,15);assert.equal(r.rows[0].pe.volume,7);assert.equal(r.rows[0].pe.ltp,12.5);assert.equal(r.rows[0].ce.spread,1);assert.equal(r.rows[0].ce.lastTradeAt,null);});
test('supports ASMX JSON envelope',()=>assert.equal(normalizeMCXChain({d:JSON.stringify(fixture)},'GOLD','31dec2026').totalStrikes,2));
test('rejects malformed chain and symbols',()=>{assert.throws(()=>normalizeMCXChain({Data:[]},'GOLD','31dec2026'),/invalid strike count/);assert.throws(()=>normalizeMCXChain(fixture,'../GOLD','31dec2026'),/Invalid MCX symbol/);assert.throws(()=>normalizeMCXChain(fixture,'GOLD','31dec2026x'),/DDmmmYYYY/);});
