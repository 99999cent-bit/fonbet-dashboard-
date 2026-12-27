'use strict';
const assert=require('node:assert/strict');
const {forecast}=require('./forecast.cjs'),{checkRow}=require('./asof-worker.cjs');
const {features,probability}=require('./draw-model.cjs');
function predict(msg){
 assert.deepEqual(Object.keys(msg).sort(),['date','past','targets','weights']);
 const {date,past,targets,weights}=msg;
 assert(/^\d{4}-\d\d-\d\d$/.test(date));
 past.forEach(r=>checkRow(r,date,'liga'));
 const counts=[.5,.5,.5];for(const g of past){const [a,b]=g.score.ft;counts[a>b?0:a===b?1:2]++;}
 const f=counts.map(v=>v/(past.length+1.5));
 return targets.map(pair=>{
  assert(Array.isArray(pair)&&pair.length===2&&pair.every(s=>typeof s==='string'&&s.length>0&&s.length<100)&&pair[0]!==pair[1]);
  const s=forecast(past,{date,h:pair[0],a:pair[1],league:'de.1'});
  if(s.skip)return s;
  const x=features(s.p,s.rank,s.elo,s.fit[1],f);
  return {p:s.p,f,x,q:weights.map(w=>probability(s.p,x,w))};
 });
}
if(require.main===module){
 assert.equal(process.env.LAB_OFFLINE,'yes');
 for(const k of ['child','worker','fs.write'])assert(!process.permission.has(k));
 for(const k of ['asof-input','draw-input','sealed-draw','data'])assert(!process.permission.has('fs.read',k));
 const lines=require('node:readline').createInterface({input:process.stdin});let last='';
 lines.on('line',line=>{const msg=JSON.parse(line);assert(msg.date>last);last=msg.date;process.stdout.write(JSON.stringify(predict(msg))+'\n');});
}
module.exports={predict};
