'use strict';
const L=require('./chat-learning.cjs'),{codes,parse,download}=require('./chat-csv.cjs'),{features,estimate}=require('./chat-shots.cjs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex'),cache=new Map(),sources={};
async function get(season,code){
 const file='mmz4281/'+season.slice(2,4)+season.slice(-2)+'/'+code+'.csv';
 if(!cache.has(file)){
  const s=await download(file,fetch),a=parse(s,code,season);
  assert(a.length>=280&&a.every(r=>r.score));cache.set(file,a);sources[file]=hash(s);
 }
 return cache.get(file);
}
async function replay(season,weights){
 const rows=[],truth=new Map();let total=0;
 for(const [league,code] of Object.entries(codes)){
  const prior=await get(L.prev(season),code),current=await get(season,code);
  const games=[...prior,...current];total+=current.length;
  for(const r of current){
   const key=league+'|'+L.lib.chatBlindKey(r),t={key,h:r.team1,a:r.team2,date:r.date},past=games.filter(g=>g.date<t.date);
   assert(!truth.has(key));truth.set(key,r.score.ft);
   const z=L.lib.chatBlindForecastOne(past,t,league);if(z.skip)continue;
   const f=features(past,t,t.date);
   rows.push({key,date:r.date,available:!!f,p:z.p,probs:weights.map(w=>estimate(L.lib,f,z.p,w)?.p||z.p)});
  }
 }
 rows.sort((a,b)=>a.date.localeCompare(b.date)||a.key.localeCompare(b.key));
 const bytes=JSON.stringify(rows),seal=hash(bytes);
 console.log('SEALED',season,weights,seal,rows.length);
 const scored=JSON.parse(bytes).map(r=>{const [a,b]=truth.get(r.key);return {...r,y:a>b?0:a===b?1:2};});
 const metric=(a,i)=>{let b=0,l=0,correct=0,won=0,lost=0,draw=0,drawHit=0;
  for(const r of a){const p=i<0?r.p:r.probs[i],hit=p.indexOf(Math.max(...p))===r.y,ref=r.p.indexOf(Math.max(...r.p))===r.y;
   correct+=Number(hit);won+=Number(hit&&!ref);lost+=Number(!hit&&ref);draw+=Number(r.y===1);drawHit+=Number(hit&&r.y===1);
   b+=p.reduce((s,v,j)=>s+(v-Number(j===r.y))**2,0)/3;l-=Math.log(p[r.y]);}
  const n=a.length,accuracy=correct/n,z=1.959963984540054;
  return {n,correct,accuracy,brier:b/n,logLoss:l/n,won,lost,draw,drawHit,lower95:(accuracy+z*z/(2*n)-z*Math.sqrt(accuracy*(1-accuracy)/n+z*z/(4*n*n)))/(1+z*z/n)};
 };
 const out={season,total,seal,eligible:rows.length,available:rows.filter(r=>r.available).length,base:metric(scored,-1),variants:weights.map((weight,i)=>({weight,...metric(scored,i)}))};
 if(weights.length===1){
  out.leagues=Object.keys(codes).map(k=>{const a=scored.filter(r=>r.key.startsWith(k+'|'));return {league:k,n:a.length,base:metric(a,-1),candidate:metric(a,0)};});
  out.blocks=[];for(let i=0;i<scored.length;i+=100){const a=scored.slice(i,i+100);out.blocks.push([a.length,metric(a,-1).correct,metric(a,0).correct]);}
 }
 return out;
}
(async()=>{
 const dev=await replay('2024-25',[.15,.3,.5,.75,1]);
 const best=dev.variants.slice().sort((a,b)=>a.logLoss-b.logLoss||a.brier-b.brier)[0];
 console.log('LOCKED',best.weight,JSON.stringify(dev));
 const test=await replay('2025-26',[best.weight]);
 const report={historicalOnly:true,source:'Football-Data.co.uk',sources,dev,test};
 const previous=require("../data/chat-v321-shots-report.json");assert.equal(test.seal,previous.test.seal);assert.equal(dev.seal,previous.dev.seal);assert.deepEqual(report,previous);
 console.log('REPLAY_RESULT '+JSON.stringify(report));
})().catch(e=>{console.error(e);process.exitCode=1;});
