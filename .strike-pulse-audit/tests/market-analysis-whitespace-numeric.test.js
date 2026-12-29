'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const shared=fs.readFileSync('market-analysis/shared.js','utf8');
const frontend=fs.readFileSync('public/market-analysis.js','utf8');
const sharedMatch=shared.match(/function numberOrNull\(v\)\{[^}]+\}/);
assert.ok(sharedMatch,'shared numberOrNull helper must exist');
const numberOrNull=vm.runInNewContext('('+sharedMatch[0]+')');
function arrow(name){
  const start=frontend.indexOf('const '+name+'=v=>');
  assert.ok(start>=0,name+' frontend parser must exist');
  const expressionStart=start+('const '+name+'=').length;
  const end=frontend.indexOf(name==='num'?',fmt=':';',expressionStart);
  assert.ok(end>expressionStart,name+' parser terminator must exist');
  return vm.runInNewContext('('+frontend.slice(expressionStart,end)+')');
}
const n=arrow('n'),num=arrow('num');
for(const [name,fn] of [['shared',numberOrNull],['market-analysis loader',n],['market-analysis runtime',num]]){
  test(name+' rejects null, empty and whitespace-only values',()=>{
    for(const v of [null,undefined,'','  ','\t','\n'])assert.equal(fn(v),null);
  });
  test(name+' preserves genuine zero and valid numbers',()=>{
    assert.equal(fn(0),0);assert.equal(fn('0'),0);assert.equal(fn('12.5'),12.5);
  });
}
