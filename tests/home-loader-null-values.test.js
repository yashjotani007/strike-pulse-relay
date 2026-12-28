'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('strike-pulse.js','utf8');
function extractFunction(name){
  const start=source.indexOf('function '+name+'(');
  assert.ok(start>=0,name+' helper must exist');
  const open=source.indexOf('{',start);
  let depth=0,quote=null,escaped=false;
  for(let i=open;i<source.length;i++){
    const ch=source[i];
    if(quote){if(escaped)escaped=false;else if(ch==='\\')escaped=true;else if(ch===quote)quote=null;continue;}
    if(ch==="'"||ch==='"'||ch===String.fromCharCode(96)){quote=ch;continue;}
    if(ch==='{')depth++;
    else if(ch==='}'&&--depth===0)return source.slice(start,i+1);
  }
  throw new Error('unterminated function '+name);
}
const api=vm.runInNewContext('('+extractFunction('numericOrNull')+')');
const formatter=vm.runInNewContext('('+extractFunction('num')+')',{numericOrNull:api});
const tradeNumber=vm.runInNewContext('('+extractFunction('number')+')');
const five=vm.runInNewContext('('+extractFunction('five')+')',{numericOrNull:api});
const twelve=vm.runInNewContext('('+extractFunction('twelve')+')',{numericOrNull:api});

test('home numeric parser keeps absent and blank values unavailable',()=>{
  for(const v of [null,undefined,'','  ','\t'])assert.equal(api(v),null);
});
test('genuine zero and valid numeric values are preserved',()=>{
  assert.equal(api(0),0);assert.equal(api('0'),0);assert.equal(api('12.5'),12.5);
});
test('home display formatter does not render missing metrics as zero',()=>{
  assert.equal(formatter(null,2),'—');assert.equal(formatter(undefined,0),'—');assert.equal(formatter('',0),'—');assert.equal(formatter(0,2),'0.00');
});
test('trade setup parser preserves missing values while retaining comma and percent parsing',()=>{
  for(const v of [null,undefined,'','  '])assert.equal(tradeNumber(v),null);
  assert.equal(tradeNumber(0),0);assert.equal(tradeNumber('1,234'),1234);assert.equal(tradeNumber('12.5%'),12.5);
});
test('five-strike window filters missing strikes and uses a valid ATM fallback',()=>{
  const rows=[{strike:null},{strike:100},{strike:110},{strike:120},{strike:130},{strike:140}];
  const result=five(rows,null);assert.equal(result.length,5);assert.equal(result[0].strike,100);
});
test('twelve-strike window filters missing strikes',()=>{
  const rows=[{strike:''},...Array.from({length:13},(_,i)=>({strike:100+i*10}))];
  const result=twelve(rows,null);assert.equal(result.length,12);assert.ok(result.every(x=>Number.isFinite(x.strike)));
});
test('market-card change renderer does not classify unavailable change as flat',()=>{
  assert.match(source,/v=numericOrNull\(x\.change\)/);
  assert.match(source,/if\(v!=null\)ch\.classList\.add/);
});
