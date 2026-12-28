'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const source=fs.readFileSync('strike-pulse.js','utf8');
function extractSimple(name){const match=source.match(new RegExp('function '+name+'\\([^)]*\\)\\{[^{}]*\\}'));assert.ok(match,name+' helper must exist');return match[0];}
const numeric=eval('('+extractSimple('numericOrNull')+')');
const formatter=eval('('+extractSimple('num')+')');
const tradeNumber=eval('('+extractSimple('number')+')');

test('home numeric parser keeps absent and blank values unavailable',()=>{for(const v of [null,undefined,'','  ','\\t'])assert.equal(numeric(v),null)});
test('genuine zero and valid formatted numbers are preserved',()=>{assert.equal(numeric(0),0);assert.equal(numeric('0'),0);assert.equal(numeric('1,234'),null);assert.equal(numeric('12.5'),12.5)});
test('home display formatter does not render missing metrics as zero',()=>{assert.equal(formatter(null,2),'—');assert.equal(formatter(undefined,0),'—');assert.equal(formatter('',0),'—');assert.equal(formatter(0,2),'0.00')});
test('trade setup parser preserves null while retaining comma and percent parsing',()=>{for(const v of [null,undefined,'','  '])assert.equal(tradeNumber(v),null);assert.equal(tradeNumber(0),0);assert.equal(tradeNumber('1,234'),1234);assert.equal(tradeNumber('12.5%'),12.5)});
test('home strike selection rejects null strike/ATM instead of coercing to zero',()=>{assert.match(source,/function five\\(rows,atm\\)\\{[^\\n]*numericOrNull\\(x\\.strike\\)!=null/);assert.match(source,/function twelve\\(rows,atm\\)\\{[^\\n]*numericOrNull\\(x\\.strike\\)!=null/);assert.match(source,/z=numericOrNull\\(atm\\)/)});
test('market-card change rendering leaves missing changes unclassified',()=>{assert.match(source,/v=numericOrNull\\(x\\.change\\)/);assert.match(source,/if\\(v!=null\\)ch\\.classList\\.add/)});
