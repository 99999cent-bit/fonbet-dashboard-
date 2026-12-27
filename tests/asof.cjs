'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {predict}=require('../lab/asof-worker.cjs'),{history,stamp}=require('../lab/asof-source.cjs');
const {events,football,halfTruth}=require('../lab/asof-math.cjs');
const {lib}=require('../scripts/chat-learning.cjs');
const {grade,finish,stats}=require('../lab/asof-grade.cjs');
const {replay}=require('../lab/asof-run.cjs');
const D=86400000,date='2024-12-01',day=Date.parse(date);
const rows=Array.from({length:160},(_,i)=>({date:new Date(day-(161-i)*D).toISOString().slice(0,10),at:day-(160-i)*D,team1:i%2?'A':'B',team2:i%2?'B':'A',score:{ft:[i%4,1],ht:[i%2,i%3?0:1]}}));
assert.equal(stamp('2024-12-01T00:00:00'),day+D);assert.equal(stamp(null),null);
const future={...rows[0],at:day},target={...rows[0],id:'one',date,season:2024,at:day+D,score:{ft:[1,1],ht:[0,1]}};
const past=history([...rows,target,future,{...future,at:null}],date,2024,'liga');assert.deepEqual(past,rows);
const packet={kind:'liga',date,targets:[['A','B']],past,lock:null};
const a=predict(packet)[0];
assert(a.p.length===73&&a.f.length===73);
assert.deepEqual(a.p[0].map(x=>x.toFixed(9)),lib.chatBlindForecastOne(past,{date,h:'A',a:'B'},'de.1').p.map(x=>x.toFixed(9)));
assert.deepEqual(halfTruth([1,1],[0,1]).at(-1),7);
for(const v of [...a.p,...a.f,...Object.values(a.other)])assert(Math.abs(v.reduce((a,b)=>a+b)-1)<1e-8);
assert.throws(()=>predict({...packet,score:[1,0]}));assert.throws(()=>predict({...packet,targets:[['A','B',[2,0]]]}));
for(const bad of [future,{...future,at:null},{...future,at:day-1,date},{...rows[0],table:1}])assert.throws(()=>predict({...packet,past:[bad]}));
const csv={...packet,kind:'csv',past:rows.map(r=>({...r,season:2023,fields:{corners:[3,7]},date:new Date(Date.parse(r.date)-365*D).toISOString().slice(0,10)}))};
csv.past.forEach(r=>delete r.score);
csv.past=csv.past.filter(r=>r.date>='2023-07-01');
const e=predict(csv)[0];
assert(e.p.length===events.length&&e.p[0][0]>.95&&e.p.at(-1)===null);
assert.throws(()=>predict({...csv,past:[{...csv.past[0],season:2024}]}));
assert.equal(finish(stats()).accuracy,null);
async function test(){
 const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'asof-'));
 try{
  const path=dir+'/bl1-final.jsonl',games=[target];
  await replay('csv','E0',[{...target,fields:{corners:[2,4]}}],'final',dir);
  const c=grade('csv',events,'final',games.map(r=>({...r,fields:{corners:[2,4]}})),dir+'/E0-final.jsonl').results;
  assert.equal(c.markets['corners-9.5'].labels,1);assert.equal(c.markets['corners-9.5'].model.n,0);
  require('../lab/asof-run.cjs').save(dir+'/bl1-validation.lock',{factor:[1,1,1],weight:0});
  await replay('liga','bl1',[...rows,...games],'final',dir);
  const v=grade('liga',football,'final',games,path).results;
  assert.equal(v.markets['1X2'].model.n,1);assert.equal(v.markets.HTFT.counts[7],1);
  assert.equal(v.markets['AH0.25'].counts[1],1);assert.equal(v.markets.T2.counts[1],1);
  const s=fs.readFileSync(path,'utf8');
  assert(!s.includes('"score"'));
  fs.appendFileSync(path,'\n');assert.throws(()=>grade('liga',football,'final',games,path));
  console.log('PASS isolated model, timing, same-day embargo, truth-free inputs, market support, settlement, tamper detection');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
test().catch(e=>{console.error(e);process.exitCode=1;});
