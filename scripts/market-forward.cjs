'use strict';
// A separate journal extension, no activation path. Older rows never receive it.
const fs=require('node:fs'),path=require('node:path'),G=require('../market-math.js');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const data=JSON.parse(html.match(/const MARKET_EVIDENCE=(.*);/)[1]);
const iso=t=>new Date(t).toISOString().slice(0,10);
function capture(lib,history,record,clock=Date.now){
 const S=lib.chatModelBundle(history,[record.h,record.a],record.date,record.league);
 const s=G.inputs(S),at=clock();
 if(!s||!Number.isFinite(at)||at<record.at||iso(at)>=record.date)return null;
 return {v:data.id,at,s,zero:G.zero(s,data.zero.coef)};
}
function report(lib,state,scored,now){
 const stored=state.rows.filter(r=>r.marketV1?.v===data.id);
 const out={id:data.id,recorded:stored.length,n:0,active:false,lines:{}};
 const metric=()=>({correct:0,brier:0,loss:0});
 function add(m,p,y){
  m.correct+=Number(G.best(p)===y);
  m.loss-=Math.log(Math.max(p[y],1e-12));
  m.brier+=p.reduce((a,v,i)=>a+(v-Number(i===y))**2,0)/p.length;
 }
 for(const r of scored){
  const z=r.marketV1;
  if(z?.v!==data.id||!Number.isFinite(z.at)||iso(z.at)>=r.date||z.at>=r.verifiedAt||r.verifiedAt>now)continue;
  const s=z.s;
  try{
   const dist=lib.chatMixDist(s.fit.map(([lh,la,rho])=>({lh,la,rho})),[0,.5,.5],true);
   const p=G.project(dist),q=G.project(G.revised(s,data.model,dist,lib.chatJoint));
   if(!p[0].every((v,i)=>Math.abs(v-r.raw[i])<1e-8)||!(z.zero>0&&z.zero<1))continue;
   const y=G.actual(...r.score);
   out.n++;
   G.specs.forEach(({id},i)=>{
    const line=out.lines[id]??={base:metric(),trained:metric()};
    add(line.base,p[i],y[i]);add(line.trained,q[i],y[i]);
    if(id==='T0.5')add(line.zero??=metric(),[1-z.zero,z.zero],y[i]);
   });
  }catch{continue;}
 }
 for(const line of Object.values(out.lines))for(const m of Object.values(line)){
  m.brier/=out.n;m.logLoss=m.loss/out.n;delete m.loss;
  const n=out.n,p=m.correct/n,z=1.959964;
  m.lower95=(p+z*z/(2*n)-z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n)))/(1+z*z/n);
 }
 return out;
}
module.exports={capture,report};
