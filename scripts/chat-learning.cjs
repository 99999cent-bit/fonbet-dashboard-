/* Public, prospective football lab. No wagers, credentials, or personal data. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),forward=require('./market-forward.cjs'),provenance=require('./chat-provenance.cjs');
const ROOT=path.join(__dirname,'..'),MODEL='chat-ensemble-180-360-v1',LEAGUES=['en.1','de.1','fr.1','it.1','es.1'];
const HTML=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
const cut=(a,b)=>{const i=HTML.indexOf(a),j=HTML.indexOf(b,i+a.length);if(i<0||j<0)throw Error('Missing model: '+a);return HTML.slice(i,j);};
const lib=new Function(cut('function chatOpenName(','function chatOpenSeason(')+cut('function chatPastRows(','function chatJointMarket(')+cut('/* Historical replay:','function chatProspectiveSample(')+'return {chatModelBundle,chatJoint,chatMixDist,chatLeagueFit,chatThreeWay,chatBlindKey,chatBlindScore,chatBlindClean,chatBlindDataset,chatBlindForecastOne,chatBlindReveal,chatBlindMetrics,chatMathCandidate,chatMathLabReport,chatMetaReport,chatConfidenceReport,chatGoal80,chatRankReport,chatVenueSnapshot,chatVenueReport,chatRaceSnapshot,chatRaceAdvance,chatRaceStatus,chatRaceApproved,chatAdaptiveAdvance,chatAdaptiveStatus,chatAdaptiveApproved,chatAdaptiveApply};')();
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
function ingest(st,league,previous,current,now,runRetro=true,coverage=LEAGUES,allowCalibration=true){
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
  const ready=allowCalibration&&coverage.every(l=>st.sources[l]?.status==='ok'&&now-st.sources[l].at<36*3600e3),active=st.active&&st.active.activatedAt<now&&ready?st.active:null;
  const adaptive=ready?lib.chatAdaptiveApproved(lib.chatAdaptiveStatus(st,scored(st,now)),now):null,reference=active?temp(p.p,active.t):p.p,corrected=adaptive?lib.chatAdaptiveApply(p.p,adaptive.params):null;
  const record={key,league,date:r.date,h:r.team1,a:r.team2,model:MODEL,at:now,raw:p.p,p:corrected||reference,calibrationId:corrected?null:active?.id||null,over:p.over,btts:p.btts,mode:p.mode,score:null,meta:p.meta||null,rank:p.rank||null};
  if(corrected){record.adaptiveId=adaptive.id;record.adaptiveReference=reference;}
  record.race=lib.chatRaceSnapshot(record.p,record.meta,record.rank);
  const winner=ready?lib.chatRaceApproved(lib.chatRaceStatus(st,scored(st,now)),now):null;
  if(winner&&record.race){record.race.applied=winner.id;record.p=record.race[winner.kind];record.calibrationId=null;delete record.adaptiveId;delete record.adaptiveReference;}
  record.venue=lib.chatVenueSnapshot(record.p,p.venue);record.lab=lib.chatMathCandidate(record.raw,record.over,record.btts);// This helper cannot update any production probability.
  try{const market=forward.capture(lib,history,record);if(market)record.marketV1=market;}catch(e){console.warn('Market snapshot skipped',e.message);}
  st.rows.push(record);journal.set(key,record);
 }
 const last=rows.filter(r=>r.date<today&&lib.chatBlindScore(r)).at(-1)?.date||null;
 st.sources[league]={at:now,last,status:!last||Date.parse(today)-Date.parse(last)>35*DAY?'stale':'ok',scheduled:rows.filter(r=>r.date>=tomorrow&&r.date<=next&&!lib.chatBlindScore(r)).length};
 // Periodic historical replay is a separate diagnostic, never used for auto-activation.
 if(runRetro&&(!st.retro[league]||now-st.retro[league].at>=7*DAY)){
  const d=lib.chatBlindDataset(previous,current,iso(now-DAY)),schedule=d.schedule.slice(-40),p=schedule.map(r=>lib.chatBlindForecastOne(d.history.filter(x=>x.date<r.date),r,league)).filter(x=>!x.skip),checked=lib.chatBlindReveal(JSON.stringify(p),d.truth);
  st.retro[league]={at:now,last:d.last||null,metrics:lib.chatBlindMetrics(checked),requested:schedule.length};
 }
}
function summary(st,now,coverage=LEAGUES){const rows=scored(st,now),counts=metrics(rows),byLeague=Object.fromEntries(coverage.map(l=>[l,metrics(rows.filter(r=>r.league===l))]));
 const sourcesReady=coverage.every(l=>st.sources[l]?.status==='ok'&&now-st.sources[l].at<36*3600e3);
 const active=sourcesReady&&st.active&&evidenceOK(st.active.evidence,rows)?{id:st.active.id,t:st.active.t,activatedAt:st.active.activatedAt,proofCount:st.active.proofCount,checks:st.active.checks}:null;
 const adaptive=lib.chatAdaptiveStatus(st,rows),race=lib.chatRaceStatus(st,rows);if(!sourcesReady){adaptive.active=null;race.active=null;}
 return {version:1,model:MODEL,updatedAt:now,marketV1:forward.report(lib,st,rows,now),adaptive,meta:lib.chatMetaReport(rows),goal80:lib.chatGoal80(rows),rank:lib.chatRankReport(rows),venue:lib.chatVenueReport(rows),race,confidence:lib.chatConfidenceReport(rows),mathLab:lib.chatMathLabReport(rows),total:st.rows.length,settled:rows.length,pending:st.rows.filter(r=>!r.score&&!r.conflict).length,conflicts:st.rows.filter(r=>r.conflict).length,metrics:counts,baseline:metrics(rows,1),byLeague,sources:st.sources,retro:st.retro,candidate:st.candidate?{id:st.candidate.id,t:st.candidate.t,progress:st.candidate.progress,proposedAt:st.candidate.proposedAt}:null,active,events:st.events.slice(-8)};
}
async function archive(s,l){const u='https://raw.githubusercontent.com/openfootball/football.json/master/'+s+'/'+l+'.json';let err;
 for(let i=0;i<3;i++)try{const r=await fetch(u,{signal:AbortSignal.timeout(20000),headers:{'Cache-Control':'no-cache','User-Agent':'chat-learning-lab'}});if(!r.ok)throw Error('HTTP '+r.status);const j=await r.json();if(!Array.isArray(j.matches)||!j.matches.length)throw Error('invalid archive');return j.matches.map(x=>Array.isArray(x?.score)&&x.score.length===2&&x.score.every(z=>Number.isInteger(z)&&z>=0&&z<=20)&&!x.status?{...x,score:{ft:x.score}}:x);}catch(e){err=e;await new Promise(r=>setTimeout(r,500*(i+1)));}throw err;
}
// OpenLigaDB: independently sourced, ODbL 1.0; do not combine result archives.
const LIGA_LICENSE='Data from OpenLigaDB (www.openligadb.de), licensed under ODbL 1.0';
function ligaRows(data,year){
 if(!Array.isArray(data)||!data.length)throw Error('OpenLigaDB empty response');
 const ids=new Map(),bad=new Set();
 for(const x of data){
  if(x?.leagueShortcut!=='bl1'||Number(x.leagueSeason)!==year||!Number.isInteger(x.matchID)||x.matchID<=0||typeof x.team1?.teamName!=='string'||!x.team1.teamName.trim()||typeof x.team2?.teamName!=='string'||!x.team2.teamName.trim()||!Number.isInteger(x.team1?.teamId)||!Number.isInteger(x.team2?.teamId)||x.team1.teamId===x.team2.teamId||typeof x.matchIsFinished!=='boolean')continue;
  const ms=Date.parse(x.matchDateTimeUTC),date=String(x.matchDateTime||'').slice(0,10),team1=x.team1.teamName,team2=x.team2.teamName;
  if(!Number.isFinite(ms)||!dateOK(date)||Math.abs(Date.parse(date)-ms)>36*3600e3||!lib.chatBlindKey({date,team1,team2})||season(date).slice(0,4)!==String(year))continue;
  let ft=null;
  if(x.matchIsFinished===true){
    const zz=(Array.isArray(x.matchResults)?x.matchResults:[]).filter(z=>Number(z.resultTypeID)===2);
    if(zz.length!==1||![zz[0].pointsTeam1,zz[0].pointsTeam2].every(v=>Number.isInteger(v)&&v>=0&&v<=20))continue;
    ft=[zz[0].pointsTeam1,zz[0].pointsTeam2];
  }else if((Array.isArray(x.matchResults)?x.matchResults:[]).some(z=>Number(z.resultTypeID)===2))continue;
  const r={date,team1,team2,score:ft?{ft}:null},sig=JSON.stringify(r),old=ids.get(x.matchID);if(old&&old.sig!==sig)bad.add(x.matchID);else ids.set(x.matchID,{r,sig});
 }
 if(bad.size)throw Error('OpenLigaDB conflicting match IDs');
 const rows=[...ids].map(([,v])=>v.r);if(rows.length<80)throw Error('OpenLigaDB insufficient or invalid league coverage');
 return rows;
}
async function ligaArchive(s,fetcher=fetch){
 const year=Number(s.slice(0,4)),url='https://api.openligadb.de/getmatchdata/bl1/'+year;
 const res=await fetcher(url,{signal:AbortSignal.timeout(20000),headers:{'Cache-Control':'no-cache','User-Agent':'fonbet-dashboard-chat-lab/3.15 (+https://github.com/99999cent-bit/fonbet-dashboard-/issues)'}});
 if(!res.ok)throw Error('OpenLigaDB HTTP '+res.status);return ligaRows(await res.json(),year);
}
async function runLiga(st,s,now,fetcher=fetch,integrityReady=true){
 const league='de.1',cov=[league];
 if(!st.alternates)st.alternates={};
 const x=st.alternates.openligadb||(st.alternates.openligadb={...fresh(),source:'openligadb',license:LIGA_LICENSE});
 if(x.version!==1||x.model!==MODEL||x.source!=='openligadb'||!Array.isArray(x.rows)||x.updatedAt>now)throw Error('incompatible OpenLigaDB state');
 try{
   const [current,previous]=await Promise.all([ligaArchive(s,fetcher),ligaArchive(prev(s),fetcher)]);
   if(x.rows.some(r=>season(r.date)===prev(s)))ingest(x,league,[],previous,now,false,cov,integrityReady);
   ingest(x,league,previous,current,now,true,cov,integrityReady);
   // Frozen calendar window, independent archive; never enters the prospective ledger.
   if(!x.rankRetro){
    const d=lib.chatBlindDataset(previous,current,'2026-12-13'),targets=d.schedule.filter(r=>r.date>='2026-09-21'&&r.date<='2026-12-13'),predictions=targets.map(r=>lib.chatBlindForecastOne(d.history.filter(h=>h.date<r.date),r,league)).filter(r=>!r.skip&&r.rank);
    const sealed=JSON.stringify(predictions),digest=require('node:crypto').createHash('sha256').update(sealed).digest('hex');
    const paired=JSON.parse(sealed).flatMap(r=>{const f=d.truth.get(r.key);return f?[{raw:r.p,p:r.p,rank:r.rank,y:f[0]>f[1]?0:f[0]===f[1]?1:2}]:[];});
    if(paired.length>=20)x.rankRetro={from:'2026-09-21',until:'2026-12-13',requested:targets.length,seal:digest,...lib.chatRankReport(paired)};
   }
   if(integrityReady){advance(x,now);lib.chatAdaptiveAdvance(x,scored(x,now),now);lib.chatRaceAdvance(x,scored(x,now),now);}
 }catch(e){x.sources[league]={...x.sources[league],status:'error',attemptAt:now,error:String(e.message).slice(0,160)};}
 x.updatedAt=now;return {...summary(x,now,cov),source:'openligadb',license:LIGA_LICENSE,rankRetro:x.rankRetro||null};
}
async function run(){
 const now=Date.now(),file=path.join(ROOT,'data/chat-learning-state.json'),out=path.join(ROOT,'data/chat-learning-summary.json');
 const st=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):fresh();
 if(st.version!==1||st.model!==MODEL||!Array.isArray(st.rows)||st.updatedAt>now)throw Error('incompatible or future state');
 const history=provenance.repository(ROOT),prior=provenance.check(history,st,now,scored);
 const integrity=prior.openfootball.readyForLearning;
 const s=season(iso(now));let success=0;
 for(const league of LEAGUES){
  try{const [current,previous]=await Promise.all([archive(s,league),archive(prev(s),league)]);
   // Finalise previous-season events as well, including postponed fixtures.
   if(st.rows.some(r=>r.league===league&&season(r.date)===prev(s))){
    // Previous-season results may be corrected even after settlement.
    ingest(st,league,[],previous,now,false,LEAGUES,integrity);
   }
   ingest(st,league,previous,current,now,true,LEAGUES,integrity);success++;
  }catch(e){st.sources[league]={...st.sources[league],status:'error',attemptAt:now,error:String(e.message).slice(0,160)};}
 }
 // Pause adoption when source coverage is incomplete; never infer missing results.
 if(success===LEAGUES.length&&integrity){advance(st,now);lib.chatAdaptiveAdvance(st,scored(st,now),now);lib.chatRaceAdvance(st,scored(st,now),now);}
 const liga=await runLiga(st,s,now,fetch,prior.openligadb.readyForLearning);
 const csv=await require('./chat-csv.cjs').runCsv(module.exports,st,s,Date.now(),fetch,Date.now,prior['football-data-csv'].readyForLearning);
 const finished=Date.now();st.updatedAt=finished;const report={...summary(st,finished),alternates:{openligadb:liga,footballDataCsv:csv}};
 const checked=provenance.check(history,st,finished,scored);
 provenance.gate(report,checked.openfootball);provenance.gate(liga,checked.openligadb);provenance.gate(csv,checked['football-data-csv']);
 fs.writeFileSync(file,JSON.stringify(st,null,2)+'\n');fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({successfulSources:success,...report}));if(!success)console.error('No archive accessible; safe degraded report saved.');
}
module.exports={MODEL,LEAGUES,fresh,scored,metrics,advance,ingest,summary,temp,season,prev,probOK,lib,ligaRows,ligaArchive,runLiga};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
