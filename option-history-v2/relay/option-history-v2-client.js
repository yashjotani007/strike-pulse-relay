'use strict';
// Render PostgreSQL storage for Strike Pulse option history. No WordPress calls.
const { Pool } = require('pg');
const connectionString = String(process.env.DATABASE_URL || '');
const pool = connectionString ? new Pool({ connectionString, ssl:{rejectUnauthorized:false}, max:5, idleTimeoutMillis:30000, connectionTimeoutMillis:15000 }) : null;
let schemaReady=false;
async function init(){
 if(!pool)throw new Error('DATABASE_URL is not configured');
 if(schemaReady)return;
 await pool.query(`CREATE TABLE IF NOT EXISTS sp_option_history_v2 (
 id BIGSERIAL PRIMARY KEY, observed_at TIMESTAMPTZ NOT NULL, symbol TEXT NOT NULL, expiry DATE NOT NULL,
 strike NUMERIC(14,2) NOT NULL, option_type TEXT NOT NULL CHECK(option_type IN ('CE','PE')),
 premium NUMERIC(18,4), oi BIGINT, oi_change BIGINT, volume BIGINT, iv NUMERIC(12,4),
 bid NUMERIC(18,4), ask NUMERIC(18,4), spread NUMERIC(18,4), spot NUMERIC(18,4),
 source TEXT NOT NULL DEFAULT 'nse', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(observed_at,symbol,expiry,strike,option_type))`);
 await pool.query('CREATE INDEX IF NOT EXISTS sp_option_history_v2_lookup_idx ON sp_option_history_v2(symbol,expiry,option_type,observed_at DESC)');
 schemaReady=true;
}
const enabled=()=>!!pool;
async function save(rows,observedAt=new Date().toISOString()){
 if(!pool)throw new Error('Render PostgreSQL DATABASE_URL is not configured');
 if(!Array.isArray(rows)||!rows.length)return {success:true,saved:0,received:0};
 await init();const db=await pool.connect();
 try{
  await db.query('BEGIN');let saved=0;
  const cols=['observed_at','symbol','expiry','strike','option_type','premium','oi','oi_change','volume','iv','bid','ask','spread','spot','source'];
  for(let offset=0;offset<rows.length;offset+=250){
   const batch=rows.slice(offset,offset+250),values=[];
   const tuples=batch.map((row,index)=>{const base=index*cols.length;values.push(observedAt,row.symbol,row.expiry,row.strike,row.option_type,row.premium,row.oi,row.oi_change,row.volume,row.iv,row.bid,row.ask,row.spread,row.spot,row.source||'nse');return '('+cols.map((_,i)=>'$'+(base+i+1)).join(',')+')';});
   const sql='INSERT INTO sp_option_history_v2('+cols.join(',')+') VALUES '+tuples.join(',')+
    ' ON CONFLICT(observed_at,symbol,expiry,strike,option_type) DO UPDATE SET premium=EXCLUDED.premium,oi=EXCLUDED.oi,oi_change=EXCLUDED.oi_change,volume=EXCLUDED.volume,iv=EXCLUDED.iv,bid=EXCLUDED.bid,ask=EXCLUDED.ask,spread=EXCLUDED.spread,spot=EXCLUDED.spot,source=EXCLUDED.source';
   const result=await db.query(sql,values);saved+=result.rowCount||0;
  }
  await db.query('COMMIT');return {success:true,saved,received:rows.length,observedAt};
 }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}
async function history(filters={}){
 if(!pool)throw new Error('Render PostgreSQL DATABASE_URL is not configured');await init();
 const symbol=String(filters.symbol||'NIFTY').toUpperCase(),expiry=filters.expiry?String(filters.expiry):null,type=filters.option_type?String(filters.option_type).toUpperCase():null;
 const limit=Math.min(1000,Math.max(1,Number.parseInt(filters.limit,10)||500));
 if(type&&!['CE','PE'].includes(type))throw new Error('option_type must be CE or PE');
 const params=[symbol],where=['symbol=$1'];if(expiry){params.push(expiry);where.push('expiry=$'+params.length);}if(type){params.push(type);where.push('option_type=$'+params.length);}params.push(limit);
 const result=await pool.query('SELECT observed_at,symbol,expiry,strike,option_type,premium,oi,oi_change,volume,iv,bid,ask,spread,spot,source FROM sp_option_history_v2 WHERE '+where.join(' AND ')+' ORDER BY observed_at DESC,strike ASC,option_type ASC LIMIT $'+params.length,params);
 return {success:true,count:result.rowCount,points:result.rows};
}
async function health(){
 if(!pool)return {success:false,databaseConfigured:false};await init();
 const r=await pool.query('SELECT COUNT(*)::int AS rows,MAX(observed_at) AS latest FROM sp_option_history_v2');
 return {success:true,databaseConfigured:true,tableReady:true,rows:r.rows[0].rows,latest:r.rows[0].latest};
}
module.exports={enabled,init,save,history,health,pool};
