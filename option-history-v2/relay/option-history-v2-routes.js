'use strict';
const history=require('./option-history-v2-client');
module.exports=function registerOptionHistoryRoutes(app){
 app.get('/api/option-history/health',async(req,res)=>{try{res.json(await history.health());}catch(e){res.status(503).json({success:false,error:'Option history database unavailable'});}});
 app.get('/api/option-history',async(req,res)=>{try{res.json(await history.history(req.query));}catch(e){res.status(400).json({success:false,error:e.message||'History query failed'});}});
};
