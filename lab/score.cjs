'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {digest,matches,leagues}=require('./replay.cjs'),{lib}=require('./forecast.cjs');
const G=require('../market-math.js');
const root=process.argv[2]||'sealed';
const phase=d=>d<'2021-07-01'?'development':d<'2023-07-01'?'validation':d<'2025-07-01'?'repeat':'final';
const wgrid=[0,.25,.5,.75,1];
const log=p=>-Math.log(Math.max(p,1e-12));
const freeze=(key,s)=>{
 const f=root+'/'+key;
 fs.writeFileSync(f,s,{flag:'wx'});
 const hash=digest(s);fs.writeFileSync(f+'.sha256',hash,{flag:'wx'});
 return hash;
};
function read(f){
 const b=fs.readFileSync(f);
 assert.equal(digest(b),fs.readFileSync(f+'.sha256','utf8').trim());
 return b.toString().trim().split('\n').map(s=>JSON.parse(s));
}
// Variables supplied to the statistical learner are all in the immutable replay.
// The frequency control sees the same dates as the program, not the current season table.
function dataset(league,extension=false){
 const days=read((extension?root+'/next':root)+'/'+league+'.jsonl'), games=matches(league,extension);
 const rows=[],history=new Map();
 let lo=0,hi=0,i=games.findIndex(g=>g.date>=(extension?'2026-07-01':'2016-07-01'));
 function update(g,n){
  const k=g.score.ft.join(':');history.set(k,(history.get(k)||0)+n);
  if(!history.get(k))history.delete(k);
 }
 for(const d of days){
  const t=Date.parse(d.date);
  while(hi<games.length&&Date.parse(games[hi].date)<=t-172800000)update(games[hi++],1);
  while(lo<hi&&Date.parse(games[lo].date)<t-540*86400000)update(games[lo++],-1);
  assert(hi>lo);
  const freq=[...history].map(([k,n])=>[...k.split(':').map(Number),n/(hi-lo)]);
  assert.equal(d.targets.length,d.predictions.length);assert.equal(d.league,league);
  for(const [j,[h,a]] of d.targets.entries()){
   const r=games[i++];assert.deepEqual([h,a,d.date],[r.team1,r.team2,r.date]);
   const id=JSON.stringify([league,r.date,h,a]);
   rows.push({id,date:r.date,league,freq,n:hi-lo,s:d.predictions[j],answer:r.score.ft});
  }
 }
 assert.equal(i,games.length);
 return rows;
}
// Penalised Poisson GLMs with log link, penalised towards the unmodified scoring rates.
// Coordinate Newton iterations, identical design matrix for each side.
function learn(rows,side){
 const a=rows.filter(r=>!r.s.skip).map(r=>{
  assert.equal(phase(r.date),'development');
  const x=G.features(r.s,side);
  return {x,y:r.answer[side],eta:x[1]};
 });
 const prior=[0,1,0,0,0,0,0,0,0,0],coef=prior.slice();
 for(let epoch=0;epoch<80;epoch++)for(let j=0;j<coef.length;j++){
  const penalty=j===0?1:80;
  let grad=penalty*(prior[j]-coef[j]),info=penalty;
  for(const r of a){const mu=Math.exp(r.eta);grad+=r.x[j]*(r.y-mu);info+=mu*r.x[j]**2;}
  const step=Math.max(-.25,Math.min(.25,grad/info));
  for(const r of a)r.eta+=step*r.x[j];
  coef[j]+=step;
 }
 return coef;
}
const baseDist=s=>lib.chatMixDist(s.fit.map(([lh,la,rho])=>({lh,la,rho})),[0,.5,.5],true);
function validate(rows,coef){
 const candidates=rows.filter(r=>!r.s.skip).map(({s,id,date})=>{
  assert.equal(phase(date),'validation');
  const [h,a]=G.rates(s,coef);
  return [id,s.p,lib.chatJointThree(lib.chatJoint(h,a,s.fit[1][2]))];
 });
 const seal=freeze('validation-grid.json',JSON.stringify(candidates));
 const truth=new Map(rows.map(r=>[r.id,G.actual(...r.answer)[0]]));
 const grid=wgrid.map(weight=>{
  let loss=0;
  for(const [id,p,q] of candidates){
   const y=truth.get(id);loss+=log((1-weight)*p[y]+weight*q[y]);
  }
  return {weight,logLoss:loss/candidates.length};
 });
 const pick=grid.reduce((a,b)=>a.logLoss<=b.logLoss?a:b);
 return {version:G.version,coef,weight:pick.weight,grid,seal};
}
function project({id,n,freq,s},model){
 if(s.skip)return {id,skip:s.skip};
 const d=baseDist(s),p=G.project(d);
 assert(s.p.every((x,j)=>Math.abs(x-p[0][j])<1e-10));
 const q=G.project(G.revised(s,model,d,lib.chatJoint));
 const f=G.project(freq).map(a=>a.map(x=>(x*n+.5)/(n+a.length*.5)));
 const [h,a,rho]=s.fit[1];
 return {id,p,q,f,other:{poisson:lib.chatJointThree(lib.chatJoint(h,a)),dixonColes:lib.chatJointThree(lib.chatJoint(h,a,rho)),elo:s.elo,davidson:s.rank}};
}
const metric=()=>({n:0,correct:0,brier:0,logLoss:0});
function add(m,p,y){
 assert(p.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&Math.abs(p.reduce((a,b)=>a+b,0)-1)<1e-7);
 m.n++;m.correct+=Number(G.best(p)===y);
 const b=p.reduce((s,x,i)=>s+(x-Number(i===y))**2,0)/p.length,l=log(p[y]);
 m.brier+=b;m.logLoss+=l;return l;
}
function finish(m){
 const z=1.959964,n=m.n,p=m.correct/n;
 assert(n>0);m.accuracy=p;m.brier/=n;m.logLoss/=n;
 const c=p+z*z/(2*n),d=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n)),k=1+z*z/n;
 m.wilson=[(c-d)/k,(c+d)/k];m.errors=n-m.correct;
}
function group(){
 const markets=Object.fromEntries(G.specs.map(z=>[z.id,{program:metric(),frequency:metric(),trained:metric(),
  counts:z.labels.map(()=>0),week:{},winVsBase:0,lostVsBase:0}]));
 return {total:0,stale:0,insufficient:0,n:0,markets,other:Object.fromEntries(['poisson','dixonColes','elo','davidson'].map(k=>[k,metric()]))};
}
function grade(g,r,answer,date){
 g.total++;
 if(r.skip){assert(['insufficient','stale'].includes(r.skip));g[r.skip]++;return;}
 g.n++;const y=G.actual(...answer),w=Math.floor(Date.parse(date)/604800000);
 for(const [k,p] of Object.entries(r.other))add(g.other[k],p,y[0]);
 G.specs.forEach(({id},j)=>{
  const m=g.markets[id],k=y[j];m.counts[k]++;
  const a=add(m.program,r.p[j],k),b=add(m.frequency,r.f[j],k),c=add(m.trained,r.q[j],k);
  const win=G.best(r.p[j])===k,ref=G.best(r.f[j])===k;
  if(win!==ref){if(win)m.winVsBase++;else m.lostVsBase++;}
  const v=m.week[w]??=[0,0,0];v[0]++;v[1]+=a-b;v[2]+=c-a;
 });
}
function summary(g){
 assert.equal(g.n+g.stale+g.insufficient,g.total);g.coverage=g.n/g.total;
 for(const m of Object.values(g.other))finish(m);
 for(const m of Object.values(g.markets)){
  [m.program,m.frequency,m.trained].forEach(finish);
  const ws=Object.values(m.week);
  // Approximate cluster interval on paired log losses. Exploratory, not an activation test.
  m.deltas=[1,2].map(j=>{
   const mean=ws.reduce((a,w)=>a+w[j],0)/g.n;
   const se=Math.sqrt(ws.reduce((a,w)=>a+(w[j]-w[0]*mean)**2,0)*ws.length/(ws.length-1))/g.n;
   return [mean,mean-1.96*se,mean+1.96*se];
  });
  delete m.week;
 }
 return g;
}
function main(){
 const all=leagues.flatMap(l=>dataset(l)).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 assert.equal(new Set(all.map(x=>x.id)).size,all.length);
 const stage=k=>all.filter(r=>phase(r.date)===k);
 const train=stage('development'),validation=stage('validation');
 const coef=[learn(train,0),learn(train,1)];
 const model=validate(validation,coef);
 const locked=freeze('locked.json',JSON.stringify(model));
 console.log('LOCKED',locked,model.grid,'weight',model.weight);
 const report={version:G.version,source:'OpenFootball',ref:archiveRef(),locked,model,historicalOnly:true,active:false,
  notes:['2-day date gap, not verified publication timestamps','2023-25 repeat','2025-26 held out for this design only','market accuracy uses most likely class incl. returns; no profit calculation','development trained scores in-sample'],periods:{}};
 for(const k of ['development','validation','repeat','final']){
  const rows=stage(k),predictions=rows.map(({id,s,freq,n})=>project({id,s,freq,n},model));
  const name=k+'.markets.jsonl',seal=freeze(name,predictions.map(r=>JSON.stringify(r)).join('\n')+'\n');
  const g=group(),byLeague=Object.fromEntries(leagues.map(l=>[l,group()]));
  const sealed=read(root+'/'+name);
  assert.equal(rows.length,sealed.length);
  sealed.forEach((p,i)=>{
   const {id,league,date,answer}=rows[i];assert.equal(id,p.id);
   for(const v of [g,byLeague[league]])grade(v,p,answer,date);
  });
  report.periods[k]={...summary(g),seal,leagues:Object.fromEntries(leagues.map(l=>[l,summary(byLeague[l])]))};
  console.log(k,g.n,g.total,seal);
 }
 const body=JSON.stringify(report,(k,v)=>typeof v==='number'?+v.toFixed(9):v);
 freeze('market-report.json',body);
}
function archiveRef(){return require('./archives.json').ref;}
if(require.main===module)main();
module.exports={dataset,phase,learn,project,grade,finish,baseDist};
