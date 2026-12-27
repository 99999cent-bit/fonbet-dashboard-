'use strict';
// A separate child with only model source readable. No answer file or network.
const assert=require('node:assert/strict');
const {stats,fullForecast,eventForecast,tilt,mix}=require('./asof-math.cjs');
const day=86400000;
function checkRow(r,date,kind){
 const csv=kind==='csv';
 assert.deepEqual(Object.keys(r).sort(),csv?['at','date','fields','season','team1','team2']:['at','date','score','team1','team2']);
 const gap=Date.parse(date)-Date.parse(r.date);
 assert(gap>=day*2&&gap<=day*(csv?1095:540));
 assert(Number.isSafeInteger(r.at)&&r.at>Date.parse(r.date)&&r.at<Date.parse(date));
 assert(r.team1&&r.team2&&r.team1!==r.team2);
 if(csv){
  assert(Number.isInteger(r.season)&&r.season<+date.slice(0,4)-(+date.slice(5,7)<7));
  assert(r.date>=r.season+'-07-01'&&r.date<(r.season+1)+(r.season===2019?'-09-01':'-07-01'));
 }
 const x=csv?r.fields:r.score;
 for(const [k,v] of Object.entries(x)){
  assert(csv?Object.hasOwn(stats,k):k==='ft'||k==='ht');
  assert(Array.isArray(v)&&v.length===2&&v.every(z=>Number.isInteger(z)&&z>=0&&z<=(csv?80:20)));
 }
 if(!csv)assert(x.ft&&(!x.ht||x.ht.every((a,i)=>a<=x.ft[i])));
}
function predict(msg){
 assert.deepEqual(Object.keys(msg).sort(),['date','kind','lock','past','targets']);
 const {date,kind,past,targets,lock}=msg;
 assert(['csv','liga'].includes(kind)&&/^\d{4}-\d\d-\d\d$/.test(date));
 past.forEach(r=>checkRow(r,date,kind));
 return targets.map(pair=>{
  assert(Array.isArray(pair)&&pair.length===2&&pair.every(s=>typeof s==='string'&&s.length>0&&s.length<100)&&pair[0]!==pair[1]);
  const t={date,h:pair[0],a:pair[1]};
  if(kind==='csv')return eventForecast(past,t);
  const x=fullForecast(past,t);
  if(!x.skip&&lock){
   const q=tilt(x.p[0],lock.factor);
   x.other.calibrated=mix(x.p[0],q,lock.weight);
  }
  return x;
 });
}
if(require.main===module){
 assert.equal(process.env.LAB_OFFLINE,'yes');
 for(const k of ['child','worker','fs.write'])assert(!process.permission.has(k));
 for(const k of ['asof-input','csv-input','data','sealed'])assert(!process.permission.has('fs.read',k));
 const lines=require('node:readline').createInterface({input:process.stdin});
 let last='';
 lines.on('line',line=>{
  const msg=JSON.parse(line);
  assert(msg.date>last);last=msg.date;
  process.stdout.write(JSON.stringify(predict(msg))+'\n');
 });
}
module.exports={predict,checkRow};
