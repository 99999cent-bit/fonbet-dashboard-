'use strict';
// A separate journal extension, no activation path. Older rows never receive it.
const fs=require('node:fs'),path=require('node:path'),G=require('../market-math.js');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const data=JSON.parse(html.match(/const MARKET_EVIDENCE=(.*);/)[1]);
const iso=t=>new Date(t).toISOString().slice(0,10);
function capture(lib,history,record,clock=Date.now){
 if(!Number.isFinite(record.at))return null;
 const cutoff=iso(record.at);
 const prior=lib.chatBlindClean(history).filter(g=>g.date<cutoff&&g.date<record.date&&Date.parse(record.date)-Date.parse(g.date)<=540*864e5&&g.score?.ft);
 const S=lib.chatModelBundle(prior,[record.h,record.a],record.date,record.league);
 const hist=new Map();
 for(const r of prior){
  const key=r.score.ft.join(':');hist.set(key,(hist.get(key)||0)+1);
 }
 const freq=[...hist].map(([key,n])=>[...key.split(':').map(Number),n]);
 const s=G.inputs(S),at=clock();
 if(!s||!Number.isFinite(at)||at<record.at||iso(at)>=record.date)return null;
 return {v:data.id,at,s,freq,zero:G.zero(s,data.zero.coef)};
}
function reference(hist){
 if(!Array.isArray(hist)||!hist.length||!hist.every(a=>Array.isArray(a)&&a.length===3&&a.every(Number.isSafeInteger)&&a[0]>=0&&a[1]>=0&&a[0]<=20&&a[1]<=20&&a[2]>0))return null;
 const n=hist.reduce((n,r)=>n+r[2],0);
 if(!Number.isSafeInteger(n)||n<80||new Set(hist.map(([h,a])=>h+':'+a)).size!==hist.length)return null;
 const cells=G.specs.map(z=>z.labels.map(()=>0));
 for(const [h,a,v] of hist)G.actual(h,a).forEach((y,j)=>cells[j][y]+=v);
 return cells.map(row=>row.map(v=>(v+.5)/(n+row.length*.5)));
}
function report(lib,state,scored,now){
 const stored=state.rows.filter(r=>r.marketV1?.v===data.id);
 const out={id:data.id,recorded:stored.length,settled:scored.length,matched:0,n:0,active:false,lines:{}};
 const metric=()=>({n:0,correct:0,brier:0,loss:0});
 function add(m,p,y){
  m.n++;m.correct+=Number(G.best(p)===y);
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
   const y=G.actual(...r.score),f=reference(z.freq);
   if(f)out.matched++;
   out.n++;
   G.specs.forEach(({id,labels},i)=>{
    const line=out.lines[id]??={base:metric(),trained:metric(),counts:labels.map(()=>0)};
    line.counts[y[i]]++;
    if(f){
     add(line.frequency??=metric(),f[i],y[i]);
     add(line.paired??=metric(),p[i],y[i]);
    }
    add(line.base,p[i],y[i]);add(line.trained,q[i],y[i]);
    if(id==='T0.5')add(line.zero??=metric(),[1-z.zero,z.zero],y[i]);
   });
  }catch{continue;}
 }
 out.coverage=out.settled?out.n/out.settled:null;
 for(const {counts,...line} of Object.values(out.lines))for(const m of Object.values(line)){
  const n=m.n,p=m.correct/n,z=1.959964;
  m.brier/=n;m.logLoss=m.loss/n;delete m.loss;
  m.accuracy=p;m.errors=n-m.correct;
  m.upper95=(p+z*z/(2*n)+z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n)))/(1+z*z/n);
  m.lower95=(p+z*z/(2*n)-z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n)))/(1+z*z/n);
 }
 return out;
}
module.exports={capture,report};
