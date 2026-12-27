'use strict';
// A reproducible offline view of the two historical reports. No forecasts, prices or device data.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {hash}=require('./asof-download.cjs'),{events,football}=require('./asof-math.cjs');
const pins={liga:'d65d9f90c69b4a58d3ad085ef6e45cc8dd1d319f840754d4cb1066fa478d8aef',
 csv:'21d87913080fc3990be8939086e8398bac8ec8d69df0fe61555d2a565d429157'};
function pack(){
 const out={};
 for(const [kind,digest] of Object.entries(pins)){
  const body=fs.readFileSync('data/asof-'+kind+'.json');assert.equal(hash(body),digest);
  const a=JSON.parse(body),specs=kind==='csv'?events:football;
  assert(a.historicalOnly&&!a.active);
  assert.deepEqual(a.classes,Object.fromEntries(specs.map(z=>[z.id,z.labels])));
  const groups=Object.entries(a.leagues).map(([id,g])=>[id,[g]]);
  if(kind==='csv')groups.unshift(['csv',Object.values(a.leagues)]);
  for(const [id,gs] of groups){
   const sum=(rows,f)=>rows.reduce((s,r)=>s+f(r),0),g=out[id]={};
   for(const stage of ['train','validation','final']){
    const xs=gs.map(l=>l[stage]);
    const total=sum(xs,v=>v.total);
    function summary(rows){
     const n=sum(rows,v=>v.n);
     for(const r of rows)assert(r.correct+r.errors===r.n&&(!r.n||r.wilson[0]<=r.accuracy&&r.wilson[1]>=r.accuracy));
     return [sum(rows,v=>v.correct),...['brier','logLoss'].map(k=>n?+(sum(rows,v=>v[k]*v.n)/n).toFixed(7):null)];
    }
    const markets={};
    for(const z of specs){
     const ms=xs.map(v=>v.markets[z.id]);
     for(const v of ms)assert(v.model.n===v.frequency.n&&sum(v.counts,x=>x)===v.model.n&&v.model.n<=v.labels&&v.model.n<=v.captured);
     const counts=z.labels.map((_,j)=>sum(ms,v=>v.counts[j]));
     markets[z.id]=[sum(ms,v=>v.captured),sum(ms,v=>v.labels),counts,summary(ms.map(v=>v.model)),summary(ms.map(v=>v.frequency))];
    }
    const other=Object.fromEntries(Object.keys(xs[0].other).map(k=>[k,summary(xs.map(v=>v.other[k]))]));
    g[stage]={total,markets,other};
    if(kind==='liga')g[stage].cm=xs[0].confusion.ensemble;
   }
  }
 }
 return out;
}
if(require.main===module){
 const h=fs.readFileSync('index.html','utf8'),line='const ASOF_EVIDENCE='+JSON.stringify(pack())+';';
 if(process.argv[2]==='--embed'){
  assert(/^const ASOF_EVIDENCE=.*;$/m.test(h));fs.writeFileSync('index.html',h.replace(/^const ASOF_EVIDENCE=.*;$/m,line));
 }else assert(h.includes(line),'historical panel does not match signed-off reports');
 console.log('PASS source checksums, model/frequency parity, group totals and embedded evidence',line.length);
}
module.exports={pack};
