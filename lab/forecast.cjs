'use strict';
// A single league per process. stdin is the only feed. No file contains labels here.
const fs=require('node:fs'),assert=require('node:assert/strict');
function extract(){
 const html=fs.readFileSync('index.html','utf8');
 function cut(a,b){
  const i=html.indexOf(a), j=html.indexOf(b,i+1);
  assert(i>=0&&j>i,a); return html.slice(i,j);
 }
 return new Function(cut('function chatOpenName(','function chatOpenSeason(')+
  cut('function chatPastRows(','function chatJointMarket(')+
  'return {chatOpenName,chatLeagueFit,chatModelBundle,chatForecastDist,chatJoint,chatJointThree,chatMixDist}')();
}
const lib=extract();
const day=86400000;
function elo(past,h,a){
 const ratings=new Map(), get=t=>ratings.get(t)||0;
 const name=lib.chatOpenName;
 for(const r of past){
  const x=name(r.team1),y=name(r.team2),[i,j]=r.score.ft;
  const e=1/(1+10**((get(y)-get(x)-55)/400));
  const d=22*((i===j?.5:Number(i>j))-e);
  ratings.set(x,get(x)+d); ratings.set(y,get(y)-d);
 }
 const z=(get(name(h))-get(name(a))+55)/400;
 const t=10**(z/2),s=t+1/t+.7;
 return [t/s,.7/s,1/t/s];
}
function forecast(past,t){
 const {date,h,a,league}=t;
 assert.deepEqual(Object.keys(t).sort(),['a','date','h','league']);
 assert(past.every(r=>Date.parse(r.date)<=Date.parse(date)-2*day));
 const S=lib.chatModelBundle(past,[h,a],date,league);
 if(!S?.variants)return {skip:'insufficient'};
 if(S.A.restDays>45||S.B.restDays>45||Date.parse(date)-S.lastLeague>35*day)return {skip:'stale'};
 const F=lib.chatForecastDist(S,{sportKey:'football',status:'upcoming'},{rem:1});
 if(!F?.dist)return {skip:'insufficient'};
 const p=lib.chatJointThree(F.dist);
 return {p,fit:S.variants.map(f=>[f.lh,f.la,f.rho]),rank:S.rankProb,elo:elo(past,h,a),
   avg:[S.avg.h,S.avg.a],rest:[S.A.restDays,S.B.restDays]};
}
module.exports={forecast,lib};
if(require.main===module){
 assert.equal(process.env.LAB_OFFLINE,'yes');
 assert(!process.permission.has('fs.read','archive')&&!process.permission.has('child'));
 const input=require('node:readline').createInterface({input:process.stdin});
 let past=[],last='';
 input.on('line',line=>{
  const {date,league,previous,targets}=JSON.parse(line);
  assert(date>last);last=date;
  past=past.concat(previous).filter(g=>Date.parse(g.date)>=Date.parse(date)-540*day);
  const out=targets.map(([h,a])=>forecast(past,{date,league,h,a}));
  process.stdout.write(JSON.stringify(out)+'\n');
 });
}
