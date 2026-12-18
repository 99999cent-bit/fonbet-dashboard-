'use strict';
// node scripts/chat-v320-replay.cjs predict .v317-data .v319-data/sealed.json OUTPUT
// node scripts/chat-v320-replay.cjs reveal OUTPUT .v319-data/truth.json REPORT
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{lib,metrics}=require('./chat-learning.cjs'),halves=require('./chat-halves.cjs');
const [mode,src,other,out]=process.argv.slice(2),read=f=>JSON.parse(fs.readFileSync(f)),sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'),save=x=>fs.writeFileSync(out,JSON.stringify(x)+'\n',{flag:'wx'});
if(mode==='predict'){
 const ref=read(other),snapshots={},records=[];
 for(const meta of ref.sourceSnapshots){
  const league=meta.league,code=league.slice(0,2),file=path.join(src,code==='it'?'':code,'seasonInfo.json');
  assert.equal(sha(file),meta.rawSha256);snapshots[league]=sha(file);
  const games=read(file).response.eventGroupsStats.filter(g=>Array.isArray(g.events));assert.equal(games.length,1);
  const events=games[0].events;
  const ids=e=>[1,2].map(n=>String(e.participants.find(x=>+x.order===n).id));
  for(const r of ref.records.filter(x=>x.league===league&&x.p)){
   const targets=events.filter(e=>league+'|'+e.iid===r.key);assert.equal(targets.length,1);
   const [h,a]=ids(targets[0]),prior=[];
   for(const e of events){
    if(+e.startTime*1000>=Date.parse(r.date)||+e.state!==10||e.iid===targets[0].iid)continue;
    const [team1,team2]=ids(e),goals=k=>[1,2].map(n=>{const values=e.participants.find(p=>+p.order===n).stats.filter(x=>+x.kind===30&&Number(x.stage||0)===k);return values.length===1&&/^\d+$/.test(String(values[0].value))?Number(values[0].value):null;});
    const ft=goals(0),ht=goals(1),second=goals(2);if(!ft.every((v,i)=>[v,ht[i],second[i]].every(Number.isInteger)&&ht[i]+second[i]===v))continue;
    prior.push({date:new Date(e.startTime*1000).toISOString().slice(0,10),team1,team2,score:{ht,ft}});
   }
   const q=halves(lib,prior,{date:r.date,h,a},r.p);
   records.push({key:r.key,start:r.start,date:r.date,p:r.p,candidate:q?.p||r.p,available:!!q});
  }
 }
 records.sort((a,b)=>a.start-b.start||a.key.localeCompare(b.key));assert.equal(records.length,303);
 save({snapshots,baseline:sha(other),model:sha(path.join(__dirname,'chat-halves.cjs')),records});
}else if(mode==='reveal'){
 const sealed=read(src),truth=read(other),by=new Map(truth.map(r=>[r.key,r]));assert.equal(by.size,truth.length);
 const rows=sealed.records.map(r=>{const t=by.get(r.key);assert.equal(t.date,r.date);const [x,y]=t.score;return {...r,score:t.score,y:x>y?0:x===y?1:2};});
 const calc=(a,key)=>{const b=a.map(r=>({...r,p:r[key]})),m=metrics(b),p=m.correct/m.n,z=1.959963984540054;
 return {n:m.n,correct:m.correct,accuracy:p,brier:m.brier,logLoss:m.logLoss,lower95:(p+z*z/(2*m.n)-z*Math.sqrt(p*(1-p)/m.n+z*z/(4*m.n*m.n)))/(1+z*z/m.n),draws:b.filter(r=>r.y===1).length,drawHits:b.filter(r=>r.y===1&&r.p.indexOf(Math.max(...r.p))===1).length,expectedDraws:b.reduce((n,r)=>n+r.p[1],0)};};
 const pair=a=>({base:calc(a,'p'),candidate:calc(a,'candidate')});
 const report={historicalOnly:true,source:'Fonbet SSIS',scheme:'halves-60-40-v1',sealSHA256:sha(src),truthSHA256:sha(other),total:truth.length,eligible:rows.length,available:rows.filter(r=>r.available).length,...pair(rows),blocks:Array.from({length:Math.ceil(rows.length/100)},(_,i)=>pair(rows.slice(100*i,100*i+100)))};
 save(report);console.log(report);
}else throw Error('predict or reveal');
