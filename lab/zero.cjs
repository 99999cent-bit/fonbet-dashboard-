'use strict';
// A separate calibration for 0:0. Historical 2025/26 has already been inspected.
// Freeze before evaluation of ALL available 2026/27 fixtures in the pinned snapshot.
const fs=require('node:fs'),assert=require('node:assert/strict'),G=require('../market-math.js');
const {dataset,baseDist,finish}=require('./score.cjs'),{leagues,digest}=require('./replay.cjs');
const root=process.argv[2]||'sealed';
function train(rows){
 const data=rows.filter(r=>!r.s.skip).map(r=>{
  assert(r.date<'2023-07-01');
  const {prior,x}=G.zeroFeatures(r.s);
  return {x,y:Number(!r.answer[0]&&!r.answer[1]),eta:prior};
 });
 const coef=Array(6).fill(0);
 for(let i=0;i<60;i++)for(let j=0;j<coef.length;j++){
  const alpha=j===0?10:80;
  let grad=-alpha*coef[j],info=alpha;
  for(const z of data){
   const p=1/(1+Math.exp(-z.eta));
   grad+=z.x[j]*(z.y-p);info+=z.x[j]**2*p*(1-p);
  }
  coef[j]+=grad/info;
  for(const z of data)z.eta+=z.x[j]*grad/info;
 }
 return {coef,n:data.length};
}
function assess(rows,model,name){
 const out=rows.filter(r=>!r.s.skip).map(({id,s,freq,n})=>({
  id,program:baseDist(s).find(([i,j])=>i+j===0)[2],zero:G.zero(s,model.coef),
  frequency:((freq.find(([h,a])=>h+a===0)?.[2]||0)*n+.5)/(n+1)
 }));
 const f=root+'/'+name+'.json';
 fs.writeFileSync(f,JSON.stringify(out),{flag:'wx'});
 const seal=digest(fs.readFileSync(f));fs.writeFileSync(f+'.sha256',seal,{flag:'wx'});
 const truth=new Map(rows.map(r=>[r.id,Number(!r.answer[0]&&!r.answer[1])]));
 const report={total:rows.length,n:out.length,seal};
 for(const k of ['program','zero','frequency']){
  const m={n:0,correct:0,brier:0,logLoss:0,actual:0,expected:0,picked:0};
  for(const r of JSON.parse(fs.readFileSync(f))){
   const p=r[k],y=truth.get(r.id);assert(Number.isFinite(p)&&p>0&&p<1&&y!=null);
   m.n++;m.correct+=Number((p>.5)===!!y);m.picked+=Number(p>.5);
   m.actual+=y;m.expected+=p;m.brier+=(p-y)**2;m.logLoss-=Math.log(y?p:1-p);
  }
  finish(m);report[k]=m;
 }
 return report;
}
if(require.main===module){
 const rows=leagues.flatMap(l=>dataset(l)),model=train(rows.filter(r=>r.date<'2023-07-01'));
 const file=root+'/zero-model.json';
 fs.writeFileSync(file,JSON.stringify(model),{flag:'wx'});
 const locked=digest(fs.readFileSync(file));console.log('LOCKED',locked);
 const previous=assess(rows.filter(r=>r.date>='2023-07-01'),model,'zero-reused');
 const next=assess(leagues.flatMap(l=>dataset(l,true)),model,'zero-next');
 fs.writeFileSync(root+'/zero-report.json',JSON.stringify({locked,model,previous,next,active:false}),{flag:'wx'});
 console.log('Used previously',previous.n,previous.program.logLoss,previous.zero.logLoss);
 console.log('New split',next);
}
module.exports={train};
