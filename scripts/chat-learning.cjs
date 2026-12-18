/* Public, prospective football lab. No wagers, credentials, or personal data. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const ROOT=path.join(__dirname,'..'),MODEL='chat-ensemble-180-360-v1',LEAGUES=['en.1','de.1','fr.1','it.1','es.1'];
const HTML=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
const cut=(a,b)=>{const i=HTML.indexOf(a),j=HTML.indexOf(b,i+a.length);if(i<0||j<0)throw Error('Missing model: '+a);return HTML.slice(i,j);};
const lib=new Function(cut('function chatOpenName(','function chatOpenSeason(')+cut('function chatPastRows(','function chatJointMarket(')+cut('/* Historical replay:','function chatProspectiveSample(')+'return {chatBlindKey,chatBlindScore,chatBlindClean,chatBlindDataset,chatBlindForecastOne,chatBlindReveal,chatBlindMetrics,chatMathCandidate,chatMathLabReport};')();
const DAY=864e5,iso=t=>new Date(t).toISOString().slice(0,10),season=d=>{const y=+d.slice(0,4)-(Number(d.slice(5,7))<7);return y+'-'+String(y+1).slice(-2);},prev=s=> (+s.slice(0,4)-1)+'-'+s.slice(2,4);
const dateOK=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&iso(Date.parse(d))===d;
const probOK=p=>Array.isArray(p)&&p.length===3&&p.every(x=>Number.isFinite(x)&&x>0&&x<1)&&Math.abs(p.reduce((a,b)=>a+b,0)-1)<1e-6;
const temps=[.85,.9,.95,1,1.05,1.1,1.15],temp=(p,t)=>{const w=p.map(x=>Math.pow(x,1/t)),s=w.reduce((a,b)=>a+b,0);return w.map(x=>x/s);};
const fresh=()=>({version:1,model:MODEL,rows:[],candidate:null,active:null,lastAttemptCount:0,events:[],retro:{},updatedAt:0,sources:{}});
function validRow(r,now){return r&&LEAGUES.includes(r.league)&&typeof r.key==='string'&&dateOK(r.date)&&Number.isFinite(r.at)&&r.at>0&&iso(r.at)<r.date&&r.at<=now&&probOK(r.raw)&&probOK(r.p)&&r.model===MODEL;}
function scored(st,now){const ids=new Set(),bad=new Set(),out=[];for(const r of st.rows){if(ids.has(r.key))bad.add(r.key);ids.add(r.key);
 if(!validRow(r,now)||r.conflict||!Array.isArray(r.score)||r.score.length!==2||!r.score.every(x=>Number.isInteger(x)&&x>=0&&x<=20)||!Number.isFinite(r.verifiedAt)||r.verifiedAt>now||iso(r.verifiedAt)<=r.date||r.verifiedAt<=r.at)continue;
 out.push({...r,y:r.score[0]>r.score[1]?0:r.score[0]===r.score[1]?1:2});}
 return out.filter(r=>!bad.has(r.key)).sort((a,b)=>a.at-b.at||a.key.localeCompare(b.key));}
function metrics(rows,t=null){let b=0,l=0,correct=0,over=0,btts=0;for(const r of rows){const p=t===null?r.p:temp(r.raw,t);b+=p.reduce((s,x,i)=>s+(x-Number(i===r.y))**2,0)/3;l-=Math.log(Math.max(1e-12,p[r.y]));correct+=Number(p.indexOf(Math.max(...p))===r.y);over+=Number((r.over>=.5)===(r.score[0]+r.score[1]>2));btts+=Number((r.btts>=.5)===(r.score[0]>0&&r.score[1]>0));}
 const n=rows.length;return {n,brier:n?b/n:null,logLoss:n?l/n:null,correct,over,btts};}
function compare(rows,t){return {base:metrics(rows,1),candidate:metrics(rows,t)};}
function passed(x){return x.base.n>=50&&x.candidate.brier<x.base.brier-.001&&x.candidate.logLoss<x.base.logLoss-.002;}
const proof=rows=>rows.map(r=>[r.key,r.score.join(':')]);
const blocks=(rows,t)=>[compare(rows.slice(0,50),t),compare(rows.slice(50,100),t)];
function event(st,now,type,detail){st.events.push({at:now,type,detail});st.events=st.events.slice(-40);}
function evidenceOK(ev,rows){const by=new Map(rows.map(x=>[x.key,x.score.join(':')]));return Array.isArray(ev)&&ev.length&&ev.every(([k,s])=>by.get(k)===s);}
function advance(st,now){
 const rows=scored(st,now);
 for(const key of ['candidate','active'])if(st[key]&&!evidenceOK(st[key].evidence,rows)){event(st,now,'invalidate',key+' — изменились или исчезли проверенные данные');st[key]=null;st.lastAttemptCount=rows.length;}
 if(st.active){
  const a=st.active;
  // Continued monitoring on each completed, non-overlapping 100-match block.
  const all=rows.filter(r=>r.at>a.activatedAt&&r.calibrationId===a.id),k=Math.floor(all.length/100);
  for(let i=(a.monitorBlock||0)+1;i<=k;i++){const c=compare(all.slice((i-1)*100,i*100),a.t);a.monitorBlock=i;a.monitor=c;if(c.candidate.brier>c.base.brier+.001||c.candidate.logLoss>c.base.logLoss+.002){event(st,now,'rollback',{id:a.id,metrics:c});st.active=null;st.lastAttemptCount=rows.length;break;}event(st,now,'monitor',{block:i,metrics:c});}
  return;
 }
 if(st.candidate){
  const c=st.candidate,held=rows.filter(r=>r.at>c.proposedAt).slice(0,100);
  c.progress=held.length;
  if(held.length<100)return;
  const checks=blocks(held,c.t);
  if(checks.every(passed)){st.active={id:c.id,t:c.t,activatedAt:now,proofCount:100,evidence:[...c.evidence,...proof(held)],checks,monitorBlock:0};event(st,now,'activate',{id:c.id,t:c.t,checks});}
  else event(st,now,'reject',{id:c.id,t:c.t,checks});
  st.candidate=null;st.lastAttemptCount=rows.length;return;
 }
 if(rows.length<300||rows.length<st.lastAttemptCount+100&&st.lastAttemptCount>0)return;
 // Train only on results that were already known before the retrospective validation block.
 const held=rows.slice(-100),boundary=held[0].at,train=rows.slice(0,-100).filter(x=>x.verifiedAt<boundary);
 if(train.length<200)return;
 const t=temps.map(t=>({t,loss:metrics(train,t).logLoss})).sort((a,b)=>a.loss-b.loss||Math.abs(a.t-1)-Math.abs(b.t-1))[0].t;
 const checks=blocks(held,t);st.lastAttemptCount=rows.length;
 if(t===1||!checks.every(passed)){event(st,now,'no-change',{t,checks,train:train.length});return;}
 st.candidate={id:'cal-'+now,t,proposedAt:now,progress:0,evidence:proof([...train,...held]),checks,train:train.length};
 event(st,now,'propose',{id:st.candidate.id,t,train:train.length,checks});
}
function ingest(st,league,previous,current,now,runRetro=true){
 const today=iso(now),tomorrow=iso(now+DAY),next=iso(now+2*DAY);
 const rows=lib.chatBlindClean(current),by=new Map(rows.map(r=>[lib.chatBlindKey(r),r])),rawScores=new Map();
 for(const r of current){const k=lib.chatBlindKey(r),s=lib.chatBlindScore(r);if(s){const a=rawScores.get(k)||new Set();a.add(s.join(':'));rawScores.set(k,a);}}
 const journal=new Map(st.rows.filter(r=>r.league===league).map(r=>[r.key,r]));
 for(const r of journal.values()){
  if(r.date>=today)continue;
  const k=r.key.slice(league.length+1),matches=rawScores.get(k);
  if(matches?.size>1){r.conflict=true;continue;}
  const score=lib.chatBlindScore(by.get(k));if(!score)continue;
  if(r.score&&r.score.join(':')!==score.join(':')){r.conflict=true;continue;}
  if(!r.score&&!r.conflict){r.score=score;r.verifiedAt=now;}
 }
 // Never use a target result or a result from the day of this run. Exclude
 // all future, same-day and missing scores even if the source mistakenly exposes them.
 const history=lib.chatBlindClean([...previous,...current]).filter(r=>r.date<today&&lib.chatBlindScore(r));
 for(const r of rows){
  if(r.date<tomorrow||r.date>next||lib.chatBlindScore(r)||rawScores.get(lib.chatBlindKey(r))?.size)continue;
  const key=league+'|'+lib.chatBlindKey(r);if(journal.has(key))continue;
  const p=lib.chatBlindForecastOne(history,{key,date:r.date,h:r.team1,a:r.team2},league);if(p.skip||!probOK(p.p))continue;
  const active=st.active&&st.active.activatedAt<now&&LEAGUES.every(l=>st.sources[l]?.status==='ok'&&now-st.sources[l].at<36*3600e3)?st.active:null;
  const record={key,league,date:r.date,h:r.team1,a:r.team2,model:MODEL,at:now,raw:p.p,p:active?temp(p.p,active.t):p.p,calibrationId:active?.id||null,over:p.over,btts:p.btts,mode:p.mode,score:null};
  record.lab=lib.chatMathCandidate(record.raw,record.over,record.btts);st.rows.push(record);journal.set(key,record);
 }
 const last=rows.filter(r=>r.date<today&&lib.chatBlindScore(r)).at(-1)?.date||null;
 st.sources[league]={at:now,last,status:!last||Date.parse(today)-Date.parse(last)>35*DAY?'stale':'ok',scheduled:rows.filter(r=>r.date>=tomorrow&&r.date<=next&&!lib.chatBlindScore(r)).length};
 // Periodic historical replay is a separate diagnostic, never used for auto-activation.
 if(runRetro&&(!st.retro[league]||now-st.retro[league].at>=7*DAY)){
  const d=lib.chatBlindDataset(previous,current,iso(now-DAY)),schedule=d.schedule.slice(-40),p=schedule.map(r=>lib.chatBlindForecastOne(d.history.filter(x=>x.date<r.date),r,league)).filter(x=>!x.skip),checked=lib.chatBlindReveal(JSON.stringify(p),d.truth);
  st.retro[league]={at:now,last:d.last||null,metrics:lib.chatBlindMetrics(checked),requested:schedule.length};
 }
}
function summary(st,now){const rows=scored(st,now),counts=metrics(rows),byLeague=Object.fromEntries(LEAGUES.map(l=>[l,metrics(rows.filter(r=>r.league===l))]));
 const sourcesReady=LEAGUES.every(l=>st.sources[l]?.status==='ok'&&now-st.sources[l].at<36*3600e3);
 const active=sourcesReady&&st.active&&evidenceOK(st.active.evidence,rows)?{id:st.active.id,t:st.active.t,activatedAt:st.active.activatedAt,proofCount:st.active.proofCount,checks:st.active.checks}:null;
 return {version:1,model:MODEL,updatedAt:now,mathLab:lib.chatMathLabReport(rows),total:st.rows.length,settled:rows.length,pending:st.rows.filter(r=>!r.score&&!r.conflict).length,conflicts:st.rows.filter(r=>r.conflict).length,metrics:counts,baseline:metrics(rows,1),byLeague,sources:st.sources,retro:st.retro,candidate:st.candidate?{id:st.candidate.id,t:st.candidate.t,progress:st.candidate.progress,proposedAt:st.candidate.proposedAt}:null,active,events:st.events.slice(-8)};
}
async function archive(s,l){const u='https://raw.githubusercontent.com/openfootball/football.json/master/'+s+'/'+l+'.json';let err;
 for(let i=0;i<3;i++)try{const r=await fetch(u,{signal:AbortSignal.timeout(20000),headers:{'Cache-Control':'no-cache','User-Agent':'chat-learning-lab'}});if(!r.ok)throw Error('HTTP '+r.status);const j=await r.json();if(!Array.isArray(j.matches)||!j.matches.length)throw Error('invalid archive');return j.matches;}catch(e){err=e;await new Promise(r=>setTimeout(r,500*(i+1)));}throw err;
}
async function run(){
 const now=Date.now(),file=path.join(ROOT,'data/chat-learning-state.json'),out=path.join(ROOT,'data/chat-learning-summary.json');
 const st=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):fresh();
 if(st.version!==1||st.model!==MODEL||!Array.isArray(st.rows)||st.updatedAt>now)throw Error('incompatible or future state');
 const s=season(iso(now));let success=0;
 for(const league of LEAGUES){
  try{const [current,previous]=await Promise.all([archive(s,league),archive(prev(s),league)]);
   // Finalise previous-season events as well, including postponed fixtures.
   if(st.rows.some(r=>r.league===league&&season(r.date)===prev(s))){
    // Previous-season results may be corrected even after settlement.
    ingest(st,league,[],previous,now,false);
   }
   ingest(st,league,previous,current,now);success++;
  }catch(e){st.sources[league]={...st.sources[league],status:'error',attemptAt:now,error:String(e.message).slice(0,160)};}
 }
 // Pause adoption when source coverage is incomplete; never infer missing results.
 if(success===LEAGUES.length)advance(st,now);
 st.updatedAt=now;fs.writeFileSync(file,JSON.stringify(st,null,2)+'\n');fs.writeFileSync(out,JSON.stringify(summary(st,now),null,2)+'\n');
 console.log(JSON.stringify({successfulSources:success,...summary(st,now)}));if(!success)console.error('No archive accessible; safe degraded report saved.');
}
module.exports={MODEL,LEAGUES,fresh,scored,metrics,advance,ingest,summary,temp,season,prev,probOK,lib};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
