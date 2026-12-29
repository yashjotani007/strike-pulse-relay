'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../../strike-pulse.js'), 'utf8');
const match = source.match(/function deriveHomeSummary\(p\)\{[^\n]*/);
assert.ok(match, 'deriveHomeSummary must exist');
const prelude = "function val(o,ks){for(var i=0;i<ks.length;i++)if(o&&o[ks[i]]!==undefined&&o[ks[i]]!==null&&o[ks[i]]!=='')return o[ks[i]];return null}\nfunction cepe(x){return[x.ce||x.call||x.CE||{},x.pe||x.put||x.PE||{}]}";
const fn = match[0].trim();
const derive = vm.runInNewContext(prelude + '\n' + fn + '\nderiveHomeSummary;');
test('missing OI remains null instead of being counted as zero', () => {
  const result = derive({rows:[{strike:100,ce:{oi:10},pe:{oi:null}},{strike:110,ce:{oi:5},pe:{oi:7}}]});
  assert.equal(result.callOI, null);
  assert.equal(result.putOI, null);
  assert.equal(result.pcr, null);
  assert.equal(result.maxPain, null);
});
test('complete source rows still produce exact aggregate and max pain', () => {
  const result = derive({rows:[{strike:100,ce:{oi:10},pe:{oi:20}},{strike:110,ce:{oi:30},pe:{oi:40}}]});
  assert.equal(result.callOI, 40);
  assert.equal(result.putOI, 60);
  assert.equal(result.pcr, 1.5);
  assert.equal(result.maxPain, 110);
});
test('verified API aggregates are preserved without recomputation', () => {
  const result = derive({callOI:123,putOI:456,pcr:3.707,maxPain:22000,rows:[]});
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {callOI:123,putOI:456,pcr:3.707,maxPain:22000});
});
test('a supplied API aggregate remains authoritative when the other side is missing', () => {
  const result = derive({callOI:123,putOI:null,rows:[{strike:100,ce:{oi:10},pe:{oi:20}},{strike:110,ce:{oi:30},pe:{oi:40}}]});
  assert.equal(result.callOI, 123);
  assert.equal(result.putOI, 60);
  assert.equal(result.pcr, 60 / 123);
});

test('whitespace-only OI and aggregate values remain unavailable', () => {
  const result = derive({callOI:'  ',putOI:'\t',pcr:'\n',maxPain:' ',rows:[
    {strike:100,ce:{oi:10},pe:{oi:'  '}},
    {strike:110,ce:{oi:5},pe:{oi:7}}
  ]});
  assert.equal(result.callOI, null);
  assert.equal(result.putOI, null);
  assert.equal(result.pcr, null);
  assert.equal(result.maxPain, null);
});
test('explicit numeric zero remains a valid OI value', () => {
  const result = derive({rows:[
    {strike:100,ce:{oi:0},pe:{oi:0}},
    {strike:110,ce:{oi:0},pe:{oi:0}}
  ]});
  assert.equal(result.callOI, 0);
  assert.equal(result.putOI, 0);
  assert.equal(result.pcr, null);
  assert.equal(result.maxPain, 100);
});
