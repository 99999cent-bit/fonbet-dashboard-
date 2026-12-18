'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const L=require('../scripts/chat-learning.cjs'),D=864e5,origin=Date.UTC(2023,0,1),iso=t=>new Date(t).toISOString().slice(0,10);
let count=0;function check(msg,v){assert.ok(v,msg);count++;console.log(msg);}
function record(i,y,at=origin+i*3*D,raw=[.85,.1,.05],cal=null,t=1){return {key:'en.1|'+i,league:'en.1',date:iso(at+D),at,verifiedAt:at+2*D,model:L.MODEL,raw,p:L.temp(raw,t),score:y===0?[2,0]:y===1?[1,1]:[0,2],over:.5,btts:.5,calibrationId:cal};}
let st=L.fresh(),now=origin+1200*D;
for(let i=0;i<300;i++)st.rows.push(record(i,i%3===0?0:i%3===1?1:2));
L.advance(st,now);check('overconfident base yields frozen candidate',st.candidate&&st.candidate.t>1);check('candidate not active on retrospective data',!st.active);
const c=st.candidate;L.advance(st,now+1);check('same data cannot activate',!st.active&&st.candidate.id===c.id);
for(let i=0;i<99;i++)st.rows.push(record(300+i,i%3,now+(i+1)*3*D));
let now2=now+303*D;L.advance(st,now2);check('99 matches insufficient',st.candidate.progress===99&&!st.active);
st.rows.push(record(399,0,now+300*D));L.advance(st,now2);check('100 genuinely later matches activate',st.active?.id===c.id&&st.active.proofCount===100);
const active=st.active;
for(let i=0;i<100;i++)st.rows.push(record(400+i,0,now2+(i+1)*3*D,[.85,.1,.05],active.id,active.t));
L.advance(st,now2+303*D);check('forward monitoring rolls back degraded model',!st.active&&st.events.at(-1).type==='rollback');
let bad=L.fresh();bad.rows=[record(1,0),record(1,1),{...record(2,0),verifiedAt:origin}, {...record(3,0),date:iso(origin)},record(4,0)];
check('duplicate, pre-start, impossible timing not counted',L.scored(bad,now).length===1);
let mismatch=L.fresh();mismatch.rows=Array.from({length:300},(_,i)=>record(i,i%3));L.advance(mismatch,now);mismatch.rows[0].conflict=true;L.advance(mismatch,now+1);check('changed evidence invalidates candidate',!mismatch.candidate&&mismatch.events.at(-1).type==='invalidate');
let past=[],teams=['Alpha','Beta','Gamma','Delta','Epsilon','Zeta'];let today=Date.UTC(2026,5,1);
for(let i=0;i<120;i++){let h=i%6,g=(h+1+Math.floor(i/6)%5)%6;past.push({date:iso(today-(122-i)*D),team1:teams[h],team2:teams[g],score:{ft:[i%4,(i+2)%3]}});}
let target={date:iso(today+D),team1:'Alpha',team2:'Beta',score:null},known={date:iso(today+D),team1:'Gamma',team2:'Delta',score:{ft:[4,2]}};
let j=L.fresh();L.ingest(j,'en.1',past,[target,known],today,false);
check('only future unknown result sealed',j.rows.length===1&&j.rows[0].score===null&&j.rows[0].date===target.date);
let raw=JSON.stringify(j.rows[0].raw);L.ingest(j,'en.1',past,[target,known],today+1,false);check('duplicate wakeup cannot rewrite forecast',j.rows.length===1&&JSON.stringify(j.rows[0].raw)===raw);
L.ingest(j,'en.1',past,[{...target,score:{ft:[3,1]}},known],today+D,false);check('same-day final held until next day',j.rows[0].score===null);
L.ingest(j,'en.1',past,[{...target,score:{ft:[3,1]}},known],today+2*D,false);check('archive confirms only exact later match',j.rows[0].score.join(':')==='3:1'&&JSON.stringify(j.rows[0].raw)===raw);
L.ingest(j,'en.1',past,[{...target,score:{ft:[0,1]}},known],today+3*D,false);check('conflicting corrected result excluded',j.rows[0].conflict&&L.scored(j,today+3*D).length===0);
const h=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'),code=h.slice(h.indexOf('const CHAT_LEARN_MODEL='),h.indexOf('async function chatLearnRefresh(')),ui=new Function(code+'return {chatLearnReportValid,chatLearnApproved};')();
let x={version:1,model:L.MODEL,updatedAt:now2,total:400,settled:400,pending:0,conflicts:0,metrics:{n:400,brier:.2,logLoss:1},active:{id:active.id,t:active.t,activatedAt:active.activatedAt,proofCount:100,checks:active.checks},sources:Object.fromEntries(L.LEAGUES.map(l=>[l,{status:'ok',at:now2}]))};
check('browser accepts independently proven fresh report',ui.chatLearnApproved(x,now2)?.id===active.id);
check('browser refuses stale report',!ui.chatLearnApproved(x,now2+2*D));check('browser refuses source outage',!ui.chatLearnApproved({...x,sources:{}},now2));check('browser refuses unvalidated temperatures',!ui.chatLearnApproved({...x,active:{...x.active,t:4}},now2));
console.log(count+' learning checks passed');
