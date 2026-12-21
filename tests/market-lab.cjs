'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const G=require('../market-math.js'),{lib,forecast}=require('../lab/forecast.cjs'),{lib:app}=require('../scripts/chat-learning.cjs');
const html=fs.readFileSync('index.html','utf8');
assert(html.includes(fs.readFileSync('market-math.js','utf8')));
const data=JSON.parse(html.match(/const MARKET_EVIDENCE=(.*);/)[1]);
assert.equal(G.specs.length,62);assert.equal(new Set(G.specs.map(z=>z.id)).size,62);
for(const period of Object.values(data.periods)){
 assert.equal(period.rows.length,62);
 period.rows.forEach((v,j)=>{
  assert.equal(v[11].reduce((a,b)=>a+b),period.n);
  assert.equal(v[11].length,G.specs[j].labels.length);
  assert(v[9]<=v[0]/period.n&&v[10]>=v[0]/period.n);
 });
}
const ix=id=>G.specs.findIndex(z=>z.id===id);
const v=data.periods.final.rows[ix('T0.5')];
assert.deepEqual(v[11],[1524,102]);assert.deepEqual(v.slice(0,3),[1524,1524,1524]);
const dist=lib.chatJoint(1.6,.93,-.06),all=G.project(dist);
for(let j=0;j<all.length;j++)assert(Math.abs(all[j].reduce((x,y)=>x+y)-1)<1e-10);
const close=(a,b)=>assert(Math.abs(a-b)<1e-10);
close(all[ix('1X')][0],1-all[0][2]);close(all[ix('X2')][0],1-all[0][0]);
close(all[ix('T0.5')][1],all[ix('none')][0]);close(all[ix('bothOver')][0],all[ix('BTTS')][0]-all[ix('score')][10]);
assert.throws(()=>G.project([[1,0,.8]]));
for(const [id,x,y,l] of [['AH0',1,1,2],['AH0.25',0,0,1],['AH-0.25',2,2,3],['AH0.75',0,1,3],['AH-0.75',1,0,1],['T2',1,1,2]]){
 const z=G.specs[ix(id)];assert.equal(z.levels[z.settle(x,y)],l);
}
const target={date:'2024-12-01',league:'en.1',h:'Alpha',a:'Beta'};
const past=Array.from({length:160},(_,i)=>({date:new Date(Date.parse(target.date)-(i+2)*86400000).toISOString().slice(0,10),team1:i%2?'Alpha':'Beta',team2:i%2?'Beta':'Alpha',score:{ft:[i%4,(i%7)%3]}}));
const s=forecast(past,target);
assert.deepEqual(s.p,app.chatBlindForecastOne(past,target,target.league).p);
assert.throws(()=>forecast(past,{...target,score:[3,0]}));
for(const date of ['2024-11-30','2024-12-01','2024-12-02'])assert.throws(()=>forecast([...past,{...past[0],date}],target));
const revised=G.revised(s,data.model,dist,lib.chatJoint);
assert.equal(G.project(revised).length,62);
console.log('62 markets, chronological eligibility, quarter/whole lines, embedded report, parity with chatBlindForecastOne: OK');
const M=require('../scripts/market-forward.cjs'),L=require('../scripts/chat-learning.cjs');
const at=Date.parse('2024-11-30'),future=at+3*864e5;
const state=L.fresh(),record={...target,raw:s.p,p:s.p,at,model:L.MODEL,key:'en.1|case'};
state.rows.push(record);
assert.equal(M.capture(L.lib,past,record,()=>future),null);
record.marketV1=M.capture(L.lib,past,record,()=>at+5000);
assert(record.marketV1);
assert.equal(L.summary(state,at+6000).marketV1.n,0);
record.score=[0,0];record.verifiedAt=future;
const snapshot=JSON.stringify(record),m=L.summary(state,future).marketV1;
assert.equal(JSON.stringify(record),snapshot);
assert.equal(m.n,1);assert.equal(m.recorded,1);
assert.equal(Object.keys(m.lines).length,62);
assert.equal(m.lines['T0.5'].zero.correct,0);
assert.equal(m.active,false);
record.conflict=true;
assert.equal(L.summary(state,future).marketV1.n,0);
console.log('Server records, cutoff, conflict exclusion and frozen snapshots: OK');
