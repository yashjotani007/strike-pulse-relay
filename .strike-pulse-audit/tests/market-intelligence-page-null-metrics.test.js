'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('public/market-intelligence-page.js','utf8');
const nMatch=source.match(/const n = v => \{[^}]+\};/);
const scoreMatch=source.match(/function regimeScore\(value\) \{[^}]+\}/);
const numMatch=source.match(/const num=v=>[^;]+;/);
assert.ok(nMatch,'Market Intelligence parser must exist');
assert.ok(scoreMatch,'regime score helper must exist');
assert.ok(numMatch,'Trading Intelligence parser must exist');
const n=vm.runInNewContext('('+nMatch[0].replace(/^const n = /,'').replace(/;$/,'')+')');
const regimeScore=vm.runInNewContext('('+scoreMatch[0]+')',{n});
const num=vm.runInNewContext('('+numMatch[0].replace(/^const num=/,'').replace(/;$/,'')+')');
test('both page parsers keep null, empty and whitespace unavailable',()=>{
 for(const v of [null,undefined,'','  ','\t','\n']){assert.equal(n(v),null);assert.equal(num(v),null);}
});
test('genuine zero and valid numeric values remain numeric',()=>{
 assert.equal(n(0),0);assert.equal(n('0'),0);assert.equal(num(0),0);assert.equal(num('12.5'),12.5);
});
test('missing regime score remains unavailable instead of neutral 50',()=>{
 assert.equal(regimeScore(null),null);assert.equal(regimeScore('  '),null);
 assert.match(source,/setText\('spmi-regime-score',\s*score\s*==\s*null\s*\?\s*'—'\s*:\s*Math\.round\(score\)\)/);
 assert.match(source,/setText\('spmi-regime-label',\s*raw\s*==\s*null\s*\?\s*'Unavailable'\s*:\s*label\)/);
});
test('valid regime score retains existing bounded formula',()=>{
 assert.equal(regimeScore(0),50);assert.equal(regimeScore(-100),0);assert.equal(regimeScore(100),100);
});

test('summary panel does not substitute neutral 50 when regime score is missing',()=>{
 const start=source.indexOf('function updateSummary(');
 const end=source.indexOf('\n  }',start);
 const match=start>=0&&end>=0?source.slice(start,end+4):null;
 assert.ok(match,'updateSummary must exist');
 const values={};
 const updateSummary=vm.runInNewContext('('+match[0].replace(/^function updateSummary/,'function updateSummary')+'; updateSummary)',{n,setText:(id,value)=>{values[id]=value}});
 updateSummary({label:'MIXED',score:null},{valid:false,a:null,d:null}, {condition:'Loading...'});
 assert.equal(values['spmi-final-bias'],'UNAVAILABLE');
 assert.equal(values['spmi-final-score'],'Unavailable');
});
test('summary panel preserves the original valid score formula and label',()=>{
 const start=source.indexOf('function updateSummary(');
 const end=source.indexOf('\n  }',start);
 const match=start>=0&&end>=0?source.slice(start,end+4):null;
 const values={};
 const updateSummary=vm.runInNewContext('('+match[0].replace(/^function updateSummary/,'function updateSummary')+'; updateSummary)',{n,setText:(id,value)=>{values[id]=value}});
 updateSummary({label:'BULLISH',score:0},{valid:false,a:null,d:null}, {condition:'Loading...'});
 assert.equal(values['spmi-final-bias'],'BULLISH');
 assert.equal(values['spmi-final-score'],50);
});
