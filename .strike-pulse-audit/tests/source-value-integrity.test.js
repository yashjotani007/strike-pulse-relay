'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

test('collector preserves crossed quotes as unavailable spread', () => {
  const originalLoad = Module._load;
  Module._load = function(request, parent, isMain) {
    if (request === './option-history-v2-client' && String(parent?.filename || '').endsWith('/option-history-v2-collector.js')) {
      return { enabled: () => false, save: async () => ({ success: true, saved: 0 }) };
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  let makeSnapshotRows;
  try { ({ makeSnapshotRows } = require('../../option-history-v2/relay/option-history-v2-collector')); }
  finally { Module._load = originalLoad; }
  const base = { success:true, symbol:'TEST', expiry:'29-Dec-2026', spot:100, rows:[
    { strike:100, ce:{ bid:11, ask:10, ltp:2, oi:1 }, pe:{ bid:9, ask:10, ltp:3, oi:2 } },
    { strike:110, ce:{ bid:12, ask:13, ltp:1, oi:2 }, pe:{ bid:10, ask:11, ltp:4, oi:3 } }
  ]};
  const rows = makeSnapshotRows(base, 'TEST');
  assert.equal(rows.find(x=>x.option_type==='CE'&&x.strike===100).spread, null);
  assert.equal(rows.find(x=>x.option_type==='PE'&&x.strike===100).spread, 1);
  assert.equal(rows.find(x=>x.option_type==='CE'&&x.strike===110).spread, 1);
});

test('PostgreSQL BIGINT metrics do not silently truncate fractional source quantities', async () => {
  const originalLoad = Module._load;
  const originalDatabaseUrl = process.env.DATABASE_URL;
  const inserted = [];
  const fakeClient = {
    async query(sql, params) {
      if (/^INSERT INTO sp_option_history_v2/i.test(String(sql).trim())) inserted.push(params);
      return { rowCount:1, rows:[] };
    },
    release() {}
  };
  class FakePool {
    constructor() {}
    async query() { return { rowCount:0, rows:[] }; }
    async connect() { return fakeClient; }
  }
  process.env.DATABASE_URL = 'postgres://audit-test';
  Module._load = function(request, parent, isMain) {
    if (request === 'pg') return { Pool:FakePool };
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    const storePath = require.resolve('../../option-history-v2/relay/option-history-v2-store');
    delete require.cache[storePath];
    const store = require('../../option-history-v2/relay/option-history-v2-store');
    await store.save([{symbol:'TEST',expiry:'2026-12-29',strike:100,option_type:'CE',oi:12.75,oi_change:-1.5,volume:'2.25'}]);
    assert.equal(inserted[0][6], null);
    assert.equal(inserted[0][7], null);
    assert.equal(inserted[0][8], null);
    await store.save([{symbol:'TEST',expiry:'2026-12-29',strike:100,option_type:'CE',oi:12,oi_change:-1,volume:'2'}]);
    assert.equal(inserted[1][6], 12);
    assert.equal(inserted[1][7], -1);
    assert.equal(inserted[1][8], 2);
  } finally {
    Module._load = originalLoad;
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
    delete require.cache[require.resolve('../../option-history-v2/relay/option-history-v2-store')];
  }
});
