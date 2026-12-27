'use strict';
const assert=require('node:assert/strict'),G=require('../market-math.js');
const {forecast,lib}=require('./forecast.cjs');
const side=(x,y)=>x>y?0:x===y?1:2;
const diff=(a,b)=>a.map((v,i)=>v-b[i]);
const norm=p=>{const z=p.reduce((a,b)=>a+b,0);assert(z>0);return p.map(x=>x/z);};
const smooth=a=>norm(a.map(x=>x+.5));
const res=['1','X','2'],halves=[];
for(const part of ['HT','ST']){
 halves.push({id:part+'-1X2',labels:res,f:side});
 for(const line of [.5,1.5,2.5])halves.push({id:part+'-T'+line,labels:['over','under'],f:(x,y)=>+(x+y<line)});
 halves.push({id:part+'-BTTS',labels:['yes','no'],f:(x,y)=>+(x*y===0)});
}
halves.push({id:'HTFT',labels:res.flatMap(x=>res.map(y=>x+'/'+y))});
const stats={corners:[8.5,9.5,10.5,11.5],yellow:[2.5,3.5,4.5,5.5],red:[.5],shots:[21.5,24.5,27.5],onTarget:[7.5,8.5,9.5],fouls:[19.5,22.5,25.5],offside:[2.5,3.5,4.5]};
const events=Object.entries(stats).flatMap(([field,lines])=>lines.map(line=>({id:field+'-'+line,field,line,labels:['over','under']})));
const football=[...G.specs,...halves];
function halfTruth(ft,ht){
 if(!ht)return null;
 const st=diff(ft,ht);
 return halves.map(z=>z.id==='HTFT'?side(...ht)*3+side(...ft):z.f(...(z.id.startsWith('HT')?ht:st)));
}
function frequency(specs,observations){
 const counts=specs.map(z=>z.labels.map(()=>0));
 for(const y of observations)y.forEach((v,i)=>counts[i][v]++);
 return counts.map(smooth);
}
function halfForecast(past,t){
 const a=past.filter(r=>r.score.ht);
 if(a.length<80)return null;
 const fits=[0,1].map(k=>lib.chatLeagueFit(a.map(r=>({...r,score:{ft:k?diff(r.score.ft,r.score.ht):r.score.ht}})),[t.h,t.a],t.date,180));
 if(fits.some(s=>!s||s.A.restDays>45||s.B.restDays>45))return null;
 const ds=fits.map(s=>lib.chatJoint(s.lh,s.la,s.rho));
 if(ds.includes(null))return null;
 const margin=d=>{const m=new Map();for(const [x,y,w] of d)m.set(x-y,(m.get(x-y)||0)+w);return m;};
 const p=halves.map(z=>{
  const v=z.labels.map(()=>0);
  if(z.id!=='HTFT'){
   for(const [x,y,w] of ds[z.id.startsWith('HT')?0:1])v[z.f(x,y)]+=w;
  }else{
   const [first,second]=ds.map(margin);
   for(const [i,w] of first)for(const [j,u] of second)v[3*side(i,0)+side(i+j,0)]+=w*u;
  }
  return norm(v);
 });
 return {p,f:frequency(halves,a.map(g=>halfTruth(g.score.ft,g.score.ht)))};
}
function fullForecast(past,t){
 // Second division is an external transfer test with identical model settings.
 const s=forecast(past,{...t,league:'de.1'});
 if(s.skip)return s;
 const d=lib.chatMixDist(s.fit.map(([lh,la,rho])=>({lh,la,rho})),[0,.5,.5],true);
 const p=G.project(d),f=frequency(G.specs,past.map(g=>G.actual(...g.score.ft)));
 assert(p[0].every((v,i)=>Math.abs(v-s.p[i])<1e-10));
 const [h,a,rho]=s.fit[1],ht=halfForecast(past,t);
 if(ht){p.push(...ht.p);f.push(...ht.f);}
 return {p,f,other:{poisson:lib.chatJointThree(lib.chatJoint(h,a)),dixonColes:lib.chatJointThree(lib.chatJoint(h,a,rho)),elo:s.elo,davidson:s.rank}};
}
function eventForecast(past,t){
 // Separate binary distributions on observed totals. The league control gets identical support.
 const p=[],f=[],support={};
 for(const [field,lines] of Object.entries(stats)){
  const rows=past.filter(r=>r.fields[field]),teams=[t.h,t.a].map(k=>rows.filter(r=>r.team1===k||r.team2===k));
  support[field]=[rows.length,...teams.map(a=>a.length)];
  for(const x of lines){
   if(rows.length<80||teams.some(a=>a.length<8)){p.push(null);f.push(null);continue;}
   const count=a=>a.reduce((n,r)=>n+Number(r.fields[field][0]+r.fields[field][1]>x),0);
   const b=(count(rows)+.5)/(rows.length+1);
   const q=teams.reduce((s,a)=>s+(count(a)+20*b)/(a.length+20),0)/2;
   p.push([q,1-q]);f.push([b,1-b]);
  }
 }
 return {p,f,support};
}
const tilt=(p,factor)=>norm(p.map((x,i)=>x*factor[i]));
const mix=(p,q,w)=>p.map((x,i)=>(1-w)*x+w*q[i]);
module.exports={events,football,halfTruth,stats,fullForecast,eventForecast,tilt,mix};
