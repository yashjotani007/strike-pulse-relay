'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('public/market-intelligence-page.js','utf8');
const nMatch=source.match(/const n = v => \{[^}]+\};/);
const regimeMatch=source.match(/function updateRegime\(regime\) \{[^}]+\}/);
const numMatch=source.match(/const num=v=>[^;]+;/);
assert.ok(nMatch,'Market Intelligence parser must exist');
assert.ok(regimeMatch,'regime renderer must exist');
assert.ok(numMatch,'Trading Intelligence parser must exist');
const n=vm.runInNewContext('('+nMatch[0].replace(/^const n = /,'') .replace(/;$/,'')+')');
const num=vm.runInNewContext('('+numMatch[0].replace(/^const num=/,'').replace(/;$/,'')+')');
function runRegime(regime){
 const values={},meter={style:{}};
 const context={n,setText:(id,v)=>{values[id]=v},document:{querySelector:()=>meter},Math,String};
 vm.runInNewContext(regimeMatch[0]+';updateRegime',context)(regime);
 return {values,meter};
}
test('both page parsers keep null, empty and whitespace unavailable',()=>{
 for(const v of [null,undefined,'','  ','\t','\n']){assert.equal(n(v),null);assert.equal(num(v),null);}
});
test('genuine zero and valid numeric values remain numeric',()=>{
 assert.equal(n(0),0);assert.equal(n('0'),0);assert.equal(num(0),0);assert.equal(num('12.5'),12.5);
});
test('missing regime score is not replaced with neutral 50',()=>{
 const {values,meter}=runRegime({score:null,label:'MIXED'});
 assert.equal(values['spmi-regime-score'],'—');
 assert.equal(values['spmi-regime-label'],'Unavailable');
 assert.equal(meter.style.display,'none');
});
test('valid regime score retains existing bounded formula',()=>{
 const zero=runRegime({score:0,label:'MIXED'}),low=runRegime({score:-100}),high=runRegime({score:100});
 assert.equal(zero.values['spmi-regime-score'],50);
 assert.equal(zero.meter.style.width,'50%');
 assert.equal(low.values['spmi-regime-score'],0);
 assert.equal(high.values['spmi-regime-score'],100);
});
