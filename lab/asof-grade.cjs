'use strict';
// A separate evaluator joins sealed outputs with outcomes. Train and validation
// locks can only depend on labels known before the start of the next phase.
const fs=require('node:fs'),assert=require('node:assert/strict');
const G=require('../market-math.js'),{football,events,halfTruth,mix}=require('./asof-math.cjs');
const {select,read,save,stages}=require('./asof-run.cjs');
const {load,groups}=require('./asof-source.cjs');
const stats=()=>({n:0,correct:0,brier:0,logLoss:0});
const loss=x=>-Math.log(Math.max(x,1e-12));
function add(m,p,y){
 assert(Number.isInteger(y)&&y>=0&&y<p.length&&p.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&Math.abs(p.reduce((a,b)=>a+b)-1)<1e-8);
 m.n++;m.correct+=+(G.best(p)===y);m.logLoss+=loss(p[y]);m.brier+=p.reduce((s,v,j)=>s+(v-Number(j===y))**2,0)/p.length;
}
function finish(m){
 const n=m.n;
 if(!n)return {n:0,correct:0,errors:0,accuracy:null,brier:null,logLoss:null,wilson:null};
 const z=1.959963984540054,p=m.correct/n,a=p+z*z/(2*n),d=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n),k=1+z*z/n;
 return {n,correct:m.correct,errors:n-m.correct,accuracy:p,brier:m.brier/n,logLoss:m.logLoss/n,wilson:[Math.max(0,(a-d)/k),Math.min(1,(a+d)/k)]};
}
function truth(g,kind){
 if(kind==='csv')return events.map(z=>g.fields[z.field]?+(g.fields[z.field][0]+g.fields[z.field][1]<z.line):null);
 if(!g.score)return [];
 return [...G.actual(...g.score.ft),...halfTruth(g.score.ft,g.score.ht)||[]];
}
function grade(kind,specs,stage,games,path,train){
 const lines=read(path).trim().split('\n'),results={total:games.length,skips:{},markets:{},other:{},confusion:{},seal:fs.readFileSync(path+'.sha256','utf8')};
 const cells=specs.map(z=>results.markets[z.id]={captured:0,labels:0,counts:z.labels.map(()=>0),model:stats(),frequency:stats()});
 const weights=[0,.25,.5,.75,1],grid=weights.map(()=>stats());
 const expected=[0,0,0],actual=[0,0,0],cutoff=Date.parse(stage==='train'?'2022-07-01':'2024-07-01');
 let i=0;
 for(const s of lines){
  const b=JSON.parse(s);assert(b.latest===null||b.latest<Date.parse(b.date));
  assert.equal(b.ids.length,b.predictions.length);
  for(const [j,x] of b.predictions.entries()){
   const g=games[i++];assert(g.date===b.date&&g.id===b.ids[j]);
   const y=truth(g,kind);
   if(x.skip)results.skips[x.skip]=(results.skips[x.skip]||0)+1;
   cells.forEach((v,k)=>{
    if(y[k]!=null)v.labels++;
    if(x.p?.[k]==null){assert(x.f?.[k]==null);return;}
    v.captured++;assert(x.p[k].length===v.counts.length&&x.f[k].length===v.counts.length);
    if(y[k]==null)return;
    v.counts[y[k]]++;add(v.model,x.p[k],y[k]);add(v.frequency,x.f[k],y[k]);
   });
   if(kind==='csv'||x.skip||y[0]==null)continue;
   for(const [key,p] of Object.entries({ensemble:x.p[0],...x.other})){
    if(key!=='ensemble')add(results.other[key]??=stats(),p,y[0]);
    const cm=results.confusion[key]??=Array.from({length:3},()=>[0,0,0]);
    cm[y[0]][G.best(p)]++;
   }
   if(stage!=='final'&&g.at&&g.at<cutoff){
    actual[y[0]]++;expected.forEach((v,k)=>expected[k]+=x.p[0][k]);
    if(stage==='validation')weights.forEach((w,k)=>add(grid[k],mix(x.p[0],x.other.calibrated,w),y[0]));
   }
  }
 }
 assert.equal(i,games.length);
 for(const v of cells){
  v.coverage=v.model.n/games.length;v.model=finish(v.model);v.frequency=finish(v.frequency);
  assert.equal(v.counts.reduce((a,b)=>a+b),v.model.n);assert.equal(v.model.n,v.frequency.n);
 }
 for(const [k,v] of Object.entries(results.other)){assert.equal(v.n,cells[0].model.n);results.other[k]=finish(v);}
 let lock=null;
 if(kind==='liga'&&stage!=='final'){
  const n=actual.reduce((a,b)=>a+b);assert(n>=100);
  if(stage==='train')lock={n,cutoff,actual,expected,factor:actual.map((x,k)=>(x+40)/(expected[k]+40)),weight:1};
  else{
   const scores=grid.map(finish);
   const best=scores.reduce((k,v,j)=>v.logLoss<scores[k].logLoss?j:k,0);
   lock={n,cutoff,factor:train.factor,weights,scores,weight:weights[best]};
  }
 }
 return {results,lock};
}
function main(kind,stage){
 const dir='sealed-'+kind,specs=kind==='csv'?events:football;
 if(stage==='report'){
  const report={kind,historicalOnly:true,active:false,source:kind==='csv'?'Football-Data.co.uk':'OpenLigaDB · ODbL 1.0',
   design:JSON.parse(read(dir+'/design.json')),sources:JSON.parse(read(dir+'/sources.json')),
   classes:Object.fromEntries(specs.map(z=>[z.id,z.labels])),leagues:{}};
  for(const l of groups(kind)){
   const a=report.leagues[l]={};
   for(const key of stages)a[key]=JSON.parse(read(dir+'/'+l+'-'+key+'.json'));
   if(kind==='liga')a.locks=['train','validation'].map(k=>JSON.parse(read(dir+'/'+l+'-'+k+'.lock')));
  }
  const file=dir+'/report.json';
  save(file,JSON.parse(JSON.stringify(report,(k,v)=>typeof v==='number'?+v.toFixed(9):v)));
  // A compact copy allows extraction from text-only CI clients.
  const blob=require('node:zlib').gzipSync(fs.readFileSync(file)).toString('base64');
  for(const part of blob.match(/.{1,3000}/g))console.log('ASOFDATA '+part);
  return;
 }
 assert(stages.includes(stage));
 for(const l of groups(kind)){
  const games=select(load(kind,l),kind,l,stage),base=dir+'/'+l+'-';
  const train=stage==='validation'&&kind==='liga'?JSON.parse(read(base+'train.lock')):null;
  const {results,lock}=grade(kind,specs,stage,games,base+stage+'.jsonl',train);
  if(lock)save(base+stage+'.lock',lock);
  save(base+stage+'.json',results);
  console.log('SUMMARY',l,stage,results.total,JSON.stringify(results.markets[specs[0].id].model),lock?.weight);
 }
}
module.exports={grade,finish,add,stats,truth};
if(require.main===module)main(process.argv[2],process.argv[3]);
