'use strict';
const halves=require('./chat-halves.cjs'),shots=require('./chat-shots.cjs');
const codes={'en.1':'E0','de.1':'D1','fr.1':'F1','es.1':'SP1','it.1':'I1'};
const origin='https://www.football-data.co.uk/',source='football-data-csv';
// First full UTC match date after this source started recording forecasts
// (2026-12-18). Do not move the start to the first successful prediction.
const auditStart='2026-12-19';
function resultCoverage(L,season,today,archives,rows,observed){
 // Independent coverage diagnostic, not the accuracy denominator. A published
 // result missing from the journal is never reconstructed as a prediction.
 const since=[auditStart,season.slice(0,4)+'-07-01'].sort().at(-1);
 const through=new Date(Date.parse(today)-864e5).toISOString().slice(0,10);
 const verified=new Map(rows.map(r=>[r.key,r.score.join(':')])),byLeague={};
 for(const league of Object.keys(codes)){
  const archive=archives[league];
  if(!archive){byLeague[league]={status:'unavailable',published:null,verified:null,observed:null,coverage:null};continue;}
  const actual=new Map(),duplicates=new Set();
  for(const r of archive){
   if(r.date<since||r.date>through)continue;
   const score=L.lib.chatBlindScore(r);if(!score)continue;
   const key=league+'|'+L.lib.chatBlindKey(r);
   if(actual.has(key))duplicates.add(key);
   actual.set(key,score.join(':'));
  }
  if(duplicates.size){byLeague[league]={status:'ambiguous-keys',published:null,verified:null,observed:null,coverage:null};continue;}
  const published=actual.size,matched=[...actual].filter(([k,s])=>verified.get(k)===s).length,seen=[...actual.keys()].filter(k=>Object.hasOwn(observed,k)).length;
  byLeague[league]={status:'available',published,verified:matched,observed:seen,missing:published-matched,coverage:published?matched/published:null};
 }
 const available=Object.values(byLeague).filter(r=>r.status==='available'),complete=available.length===Object.keys(codes).length;
 const sum=k=>available.reduce((s,r)=>s+r[k],0),published=sum('published'),matched=sum('verified');
 return {kind:'published-results-current-season-v1',since,through,complete,byLeague,published:complete?published:null,verified:complete?matched:null,observed:complete?sum('observed'):null,missing:complete?published-matched:null,coverage:complete&&published?matched/published:null};
}
function split(line){
 const fields=[];let s='',quote=false;
 for(let i=0;i<line.length;i++){
  const c=line[i];if(c==='"'){if(quote&&line[i+1]==='"'){s+='"';i++;}else quote=!quote;}
  else if(c===','&&!quote){fields.push(s.trim());s='';}else s+=c;
 }
 if(quote)throw Error('CSV quoting');fields.push(s.trim());return fields;
}
function parse(csv,code,season,fixtures=false){
 const lines=csv.replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x.trim()),header=split(lines.shift()||'');
 const required=['Div','Date','HomeTeam','AwayTeam',...(fixtures?[]:['FTHG','FTAG','FTR'])];
 if(required.some(k=>header.filter(x=>x===k).length!==1))throw Error('Invalid CSV header');
 const by=new Map(),year=Number(season.slice(0,4));
 for(const line of lines){
  const cells=split(line),get=k=>cells[header.indexOf(k)]||'';
  if(get('Div')!==code)continue;
  const match=get('Date').match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if(!match)throw Error('Invalid CSV date');
  const [,d,m,y]=match,date=[y.length===2?'20'+y:y,m.padStart(2,'0'),d.padStart(2,'0')].join('-');
  if(!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)throw Error('Invalid calendar date');
  if(date<year+'-07-01'||date>=(year+1)+'-07-01')continue;
  const team1=get('HomeTeam'),team2=get('AwayTeam');if(!team1||!team2||team1===team2||[team1,team2].some(x=>x.length>90||x.includes('\uFFFD')))throw Error('Invalid team');
  const row={date,team1,team2,score:null},pair=(a,b)=>[get(a),get(b)].map(v=>/^\d{1,2}$/.test(v)&&+v<=20?+v:null);
  if(fixtures){
   if(['FTHG','FTAG','FTR','HTHG','HTAG','HTR','HG','AG','Res'].some(k=>get(k)))continue;
  }else{
   const ft=pair('FTHG','FTAG'),ht=pair('HTHG','HTAG');
   if(!ft.every(Number.isInteger)||get('FTR')!==(ft[0]>ft[1]?'H':ft[0]===ft[1]?'D':'A'))throw Error('Incomplete or conflicting score');
   row.score={ft};if(ht.every((v,i)=>Number.isInteger(v)&&v<=ft[i]))row.score.ht=ht;
  }
  if(!fixtures){
   const stats=(a,b)=>[get(a),get(b)].map(v=>/^\d{1,2}$/.test(v)&&+v<=80?+v:null);
   const fields={on:stats('HST','AST'),all:stats('HS','AS'),corners:stats('HC','AC'),red:stats('HR','AR')};
   if(Object.values(fields).flat().every(Number.isInteger)&&fields.on.every((z,i)=>z<=fields.all[i])&&fields.red.every(z=>z<=5))row.shots=fields;
  }
  const key=JSON.stringify([date,team1,team2]);if(by.has(key)&&JSON.stringify(by.get(key))!==JSON.stringify(row))throw Error('Conflicting duplicate');
  by.set(key,row);
 }
 return [...by.values()];
}
async function download(file,fetcher){
 const response=await fetcher(origin+file,{signal:AbortSignal.timeout(18000),headers:{'User-Agent':'fonbet-dashboard-research/3.20','Cache-Control':'no-cache'}});
 if(!response.ok)throw Object.assign(Error('CSV HTTP '+response.status),{status:response.status});
 const b=await response.arrayBuffer();if(b.byteLength>6000000)throw Error('Unexpected size');
 try{return new TextDecoder('utf-8',{fatal:true}).decode(b);}catch{return new TextDecoder('windows-1252').decode(b);}
}
// One shared schedule request for all leagues. Retry transient transport
// failures only. Do not retry rate limits, credentials, or an invalid file.
async function schedule(fetcher,sleep=ms=>new Promise(r=>setTimeout(r,ms))){
 for(let i=1;i<=3;i++){
  try{
   const csv=await download('fixtures.csv',fetcher);
   if(!csv.trim())throw Error('Empty fixture list');
   return {csv,attempts:i};
  }catch(e){
   if(i===3||!(e instanceof TypeError||['TimeoutError','AbortError'].includes(e.name)||[502,503,504].includes(e.status)))return {error:e.message||'Fixture request failed',attempts:i};
   await sleep(i*600);
  }
 }
}
async function runCsv(L,st,season,now,fetcher=fetch,clock=Date.now,integrityReady=true){
 const today=new Date(now).toISOString().slice(0,10),iso=t=>new Date(t).toISOString().slice(0,10);
 const x=st.alternates[source] ||= {...L.fresh(),source,observed:{}};
 if(x.source!==source||x.model!==L.MODEL||x.updatedAt>now||!Array.isArray(x.rows))throw Error('CSV journal incompatible');
 const previouslyVerified=new Set(L.scored(x,now).map(r=>r.key));
 const {csv:fixtures,error:fixtureError,attempts}=await schedule(fetcher);
 const schedules={},scheduleErrors={},archives={};
 // The horizon is verified from the received file, not guessed from a successful HTTP response.
 for(const [league,code] of Object.entries(codes)){
  try{if(!fixtures)throw Error(fixtureError||'Fixture request failed');schedules[league]=parse(fixtures,code,season,true);}
  catch(e){scheduleErrors[league]=e.message;schedules[league]=[];}
 }
 const allDates=Object.values(schedules).flat().map(r=>r.date).sort();
 const futureDates=allDates.filter(d=>d>today),scheduleValid=Object.keys(scheduleErrors).length===0;
 const fixtureFeed={state:!scheduleValid?'unavailable':futureDates.length?'future-listed':'no-future-dates',first:allDates[0]||null,through:allDates.at(-1)||null,futureRows:futureDates.length,rows:allDates.length};
 const allowCalibration=integrityReady&&fixtureFeed.state==='future-listed';
 for(const [league,code] of Object.entries(codes)){
  try{
   const key=r=>league+'|'+L.lib.chatBlindKey(r);
   let upcoming=schedules[league].filter(r=>r.date>today&&r.date<=iso(now+2*864e5)),error=scheduleErrors[league];
   // Count the observed schedule even if downloading a result archive subsequently fails.
   const seenAt=clock();if(iso(seenAt)!==today||seenAt<now)throw Error('Clock crossed UTC boundary');
   for(const r of upcoming)x.observed[key(r)]??={at:seenAt,league,date:r.date};
   const get=async s=>parse(await download('mmz4281/'+s.slice(2,4)+s.slice(-2)+'/'+code+'.csv',fetcher),code,s);
   const current=await get(season);archives[league]=current;
   const before=L.prev(season),previous=await get(before);
   const at=clock();if(iso(at)!==today||at<now)throw Error('Clock crossed UTC boundary');
   const results=new Set(current.map(key)),past=current.filter(r=>r.date<today),last=past.map(r=>r.date).sort().at(-1);
   upcoming=upcoming.filter(r=>!results.has(key(r)));
   const ready=!!last&&Date.parse(today)-Date.parse(last)<=35*864e5&&previous.length>=80;
   const start=x.rows.length;
   if(x.rows.some(r=>r.league===league&&L.season(r.date)===before))L.ingest(x,league,[],previous,at,false,undefined,allowCalibration);
   L.ingest(x,league,previous,[...current,...(ready?upcoming:[])],at,false,undefined,allowCalibration);
   const history=[...previous,...past].filter(r=>r.date<today);
   for(const r of x.rows.slice(start)){
    r.halves=halves(L.lib,history,r,r.raw);
    r.shotsTrial=shots.snapshot(L,history,r,today);
    r.at=clock();
    if(iso(r.at)!==today||r.at<at){x.rows.splice(start);throw Error('Clock changed during capture');}
   }
   const dates=schedules[league].map(r=>r.date).sort();
   Object.assign(x.sources[league],{last:last||null,resultAgeDays:last?(Date.parse(today)-Date.parse(last))/864e5:null,status:ready?'ok':'stale',scheduled:error?null:upcoming.length,fixtures:error?'error':'ok',fixtureError:error||null,fixtureThrough:dates.at(-1)||null,prior:previous.length});
  }catch(e){x.sources[league]={status:'error',attemptAt:clock(),error:String(e.message).slice(0,140)};}
 }
 const end=clock();x.updatedAt=end;
 const rows=L.scored(x,end);
 const scheduleAvailable=Object.keys(codes).every(k=>x.sources[k]?.fixtures==='ok');
 const learningReady=scheduleAvailable&&allowCalibration&&Object.keys(codes).every(k=>x.sources[k]?.status==='ok');
 if(learningReady){
  L.advance(x,end);L.lib.chatAdaptiveAdvance(x,rows,end);L.lib.chatRaceAdvance(x,rows,end);
 }
 const alt=rows.map(r=>({...r,p:r.halves?.v==='halves-60-40-v1'&&L.probOK(r.halves.p)?r.halves.p:r.p}));
 const observedKeys=new Set(Object.keys(x.observed)),observed=observedKeys.size;
 const recordedKeys=new Set(x.rows.map(r=>r.key)),recordedObserved=[...observedKeys].filter(k=>recordedKeys.has(k)).length;
 const pending=x.rows.filter(r=>!r.score&&!r.conflict),backlog={pastDate:pending.filter(r=>r.date<today).length,today:pending.filter(r=>r.date===today).length,future:pending.filter(r=>r.date>today).length,oldestPast:pending.filter(r=>r.date<today).map(r=>r.date).sort()[0]||null};
 const report=L.summary(x,end);
 // A temporary source problem hides approvals and pauses adoption, not settlement
 // or the immutable forecasts. The stored approval can be rechecked after recovery.
 if(!learningReady){report.active=null;report.adaptive.active=null;report.race.active=null;}
 return {...report,shots:shots.report(L,rows),source,observed,recordedObserved,unobservedRecords:[...recordedKeys].filter(k=>!observedKeys.has(k)).length,scheduleAvailable,fixtureFeed,backlog,newVerified:rows.filter(r=>!previouslyVerified.has(r.key)).length,attempts,learningReady,coverage:observed?recordedObserved/observed:null,resultCoverage:resultCoverage(L,season,today,archives,rows,x.observed),halves:{available:rows.filter(r=>L.probOK(r.halves?.p)).length,metrics:L.metrics(alt),goal80:L.lib.chatGoal80(alt),active:false}};
}
module.exports={parse,download,runCsv,codes,source,split,schedule};
