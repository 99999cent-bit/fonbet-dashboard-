/* Three separate processes: prepare masked per-day inputs, predict and seal, reveal.
   Usage:
     node scripts/chat-v318-venue-ssis.cjs prepare RAW_CAPTURE_DIR RUN_DIR
     node scripts/chat-v318-venue-ssis.cjs predict RUN_DIR/blind RUN_DIR/sealed.json
     node scripts/chat-v318-venue-ssis.cjs reveal RUN_DIR/sealed.json RUN_DIR/truth.json RUN_DIR/report.json
   Raw snapshots captured from Fonbet seasonInfo and eventReview on 2026-12-18.
   Does not make actual wagers or API calls. Historical tests never enter prospective learning. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const h=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),cut=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);assert(i>=0&&j>i,a);return h.slice(i,j);};
const lib=new Function(cut('function chatCyber(','function chatArchiveMatches(')+cut('function chatOpenLeague(','function chatOpenSeason(')+cut('function chatPastRows(','function chatJointMarket(')+cut('const nmOf =','function ssisLeagueAvg(')+cut('function lamFrom(','function statLambdas(')+'return {ssisPair,stv,ssisVerifiedLeague,chatForecastDist,chatJointThree,chatJoint,chatAdaptiveMetrics,chatMetaPredict,chatRankPredict,chatVenuePredict,lamFrom};')();
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),read=f=>JSON.parse(fs.readFileSync(f,'utf8')),write=(f,v)=>{const b=JSON.stringify(v)+'\n';fs.writeFileSync(f,b,{flag:'wx'});return sha(b);},day=t=>new Date(Number(t)*1000).toISOString().slice(0,10),outcome=f=>f[0]>f[1]?0:f[0]===f[1]?1:2;
const leagues=[['it','Италия. Серия А','it.1'],['en','Англия. Премьер-Лига','en.1'],['de','Германия. Бундеслига','de.1'],['fr','Франция. Лига 1','fr.1'],['es','Испания. Примера дивизион','es.1']],freezeDate='2026-12-18',arg=process.argv.slice(2);
if(arg[0]==='prepare'){
 const [_,raw,run]=arg,blind=path.join(run,'blind');fs.mkdirSync(blind,{recursive:true});
 const manifest=[],truth=[],sources=[];
 for(const [code,label,league] of leagues){
  const dir=code==='it'?raw:path.join(raw,code),rfile=path.join(dir,'eventReview.json'),sfile=path.join(dir,'seasonInfo.json'),R=read(rfile).response,SI=read(sfile).response;
  assert.equal(Number(R.sport),1);assert.equal(Number(SI.sport),1);
  const groups=SI.eventGroupsStats.filter(g=>String(g.eventGroup.iid)===String(R.eventGroup.iid)&&Array.isArray(g.events));assert.equal(groups.length,1);
  const G=groups[0],ev=[],ids=new Map(),bad=new Set();let invalid=0,finished=0;
  for(const e of G.events){
   if(String(e.state)!=='10'||!Number.isFinite(Number(e.startTime))||day(e.startTime)>=freezeDate)continue;
   finished++;const p=lib.ssisPair(e),f=p?.map(x=>lib.stv(x.stats,'30'));
   if(!p||!/^\d+$/.test(String(e.iid))||!f?.every(v=>Number.isInteger(v)&&v>=0&&v<=20)){invalid++;continue;}
   const q={iid:String(e.iid),id:String(e.id||('historical-'+e.iid)),startTime:Number(e.startTime),state:'10',participants:p.map((x,i)=>({id:String(x.id),order:i+1,name:{rus:x.name?.rus||x.name?.eng||String(x.id)},stats:[{kind:'30',value:String(f[i])}]}))};
   const k=q.iid,sig=JSON.stringify(q);if(ids.has(k)&&ids.get(k).sig!==sig)bad.add(k);else if(!ids.has(k))ids.set(k,{q,sig});
  }
  ev.push(...[...ids].filter(([k])=>!bad.has(k)).map(([,v])=>v.q).sort((a,b)=>a.startTime-b.startTime||a.iid.localeCompare(b.iid)));
  sources.push({league,finished,valid:ev.length,invalid,conflicts:bad.size,earliest:day(ev[0].startTime),latest:day(ev.at(-1).startTime),rawSha256:sha(fs.readFileSync(sfile))});
  const dates=[...new Set(ev.map(x=>day(x.startTime)))];
  for(const dt of dates){
   const earlier=ev.filter(x=>day(x.startTime)<dt),targets=ev.filter(x=>day(x.startTime)===dt).map(e=>{
    const f=e.participants.map(x=>lib.stv(x.stats,'30'));
    truth.push({key:league+'|'+e.iid,date:dt,score:f});
    // Copy only schedule identity; no state=finished, score, stats, standings, prices, or future form.
    return {iid:e.iid,id:e.id,startTime:e.startTime,state:'1',participants:e.participants.map(p=>({id:p.id,order:p.order,name:p.name}))};
   });
   const file=code+'-'+dt+'.json',data={league,label,day:dt,group:{id:G.eventGroup.id,iid:G.eventGroup.iid},past:earlier,targets};
   manifest.push({file,sha256:write(path.join(blind,file),data),n:targets.length});
  }
 }
 write(path.join(blind,'manifest.json'),{sources,files:manifest});const truthHash=write(path.join(run,'truth.json'),truth);
 console.log('Prepared',truth.length,'masked targets across',manifest.length,'league-dates. Truth archived separately:',truthHash);
}else if(arg[0]==='predict'){
 const [_,blind,sealed]=arg,manifest=read(path.join(blind,'manifest.json')),records=[];
 // This process never opens the truth file. It receives only isolated date batches.
 for(const box of manifest.files){
  const bytes=fs.readFileSync(path.join(blind,box.file));assert.equal(sha(bytes),box.sha256);
  const b=JSON.parse(bytes);assert.equal(b.targets.length,box.n);assert(b.past.every(e=>day(e.startTime)<b.day));
  for(const t of b.targets){
   assert.equal(day(t.startTime),b.day);assert.equal(t.state,'1');assert(t.participants.every(x=>!Object.hasOwn(x,'stats')));
   const [H,A]=lib.ssisPair(t),m={id:t.id,t1id:H.id,t2id:A.id,team1:H.name.rus,team2:A.name.rus,sport:'Футбол',sportKey:'football',league:b.label,start:t.startTime,status:'upcoming'};
   const R={eventId:t.id,eventIid:t.iid,startTime:t.startTime,sport:1,eventGroup:b.group,participants:t.participants},SI={sport:1,eventGroupsStats:[{eventGroup:b.group,events:[...b.past,t]}]};
   const key=b.league+'|'+t.iid,head={key,league:b.league,date:b.day,start:t.startTime,home:m.team1,away:m.team2,availablePrior:b.past.length};
   const fit=lib.ssisVerifiedLeague(m,R,SI,t.startTime*1000-1),S=fit?.fit;
   if(!S){records.push({...head,skip:'insufficient'});continue;}
   const cutoff=Date.parse(b.day);
   if(S.A.restDays>45||S.B.restDays>45||(cutoff-S.lastLeague)/864e5>35){records.push({...head,skip:'stale'});continue;}
   const F=lib.chatForecastDist(S,m,{rem:1});
   assert(F?.dist);const p=lib.chatJointThree(F.dist),d=F.dist,best=d.reduce((x,y)=>y[2]>x[2]?y:x);
   // Baseline approximates the old 10-game approach using only same-league data:
   // historical SSIS form from other competitions and lineups were not archived for these targets.
   const ten=id=>{const a=fit.rows.filter(r=>r.team1===id||r.team2===id).sort((x,y)=>y.date.localeCompare(x.date)).slice(0,10);return {n:a.length,gf:a.reduce((n,r)=>n+r.score.ft[r.team1===id?0:1],0),ga:a.reduce((n,r)=>n+r.score.ft[r.team1===id?1:0],0)};};
   const q=lib.lamFrom(ten(H.id),ten(A.id),S.avg),baseline10=lib.chatJointThree(lib.chatJoint(q.lh,q.la)),simple=lib.chatJointThree(lib.chatJoint(S.avg.h,S.avg.a));
   records.push({...head,nHome:S.A.n,nAway:S.B.n,nLeague:S.matches,p,baseline10,simple,meta:lib.chatMetaPredict(S.metaFeatures,p)?.p||null,rank:lib.chatRankPredict(S.rankProb,p)?.p||null,venue:lib.chatVenuePredict(S.venueFeatures,p)?.p||p,venueAvailable:!!S.venueFeatures,over:d.reduce((n,[x,y,p])=>n+(x+y>2?p:0),0),btts:d.reduce((n,[x,y,p])=>n+(x>0&&y>0?p:0),0),mode:best.slice(0,2)});
  }
 }
 records.sort((a,b)=>a.start-b.start||a.key.localeCompare(b.key));assert.equal(records.length,manifest.files.reduce((n,x)=>n+x.n,0));assert.equal(new Set(records.map(x=>x.key)).size,records.length);
 const hash=write(sealed,{version:'V3.18',source:'Fonbet SSIS',sourceSnapshots:manifest.sources,inputsSeal:sha(fs.readFileSync(path.join(blind,'manifest.json'))),modelSHA256:sha(h),records});
 console.log('Sealed:',hash,'total:',records.length,'forecasts:',records.filter(r=>!r.skip).length,'skips:',records.filter(r=>r.skip).length);
}else if(arg[0]==='reveal'){
 const [_,sealed,truth,out]=arg,bytes=fs.readFileSync(sealed),snap=JSON.parse(bytes),actual=read(truth),by=new Map(actual.map(r=>[r.key,r]));
 assert.equal(by.size,actual.length);assert.equal(by.size,snap.records.length);
 const rows=snap.records.map(r=>{const t=by.get(r.key);assert(t&&t.date===r.date);return {...r,score:t.score,y:outcome(t.score),correct:r.p?Number(r.p.indexOf(Math.max(...r.p))===outcome(t.score)):null};});
 function calc(list){const xs=list.filter(r=>!r.skip),n=xs.length;
  const metric=k=>lib.chatAdaptiveMetrics(xs.filter(r=>r[k]).map(r=>({...r,p:r[k]})));
  const hits=xs.reduce((a,r)=>a+r.correct,0),p=n?hits/n:null,z=1.959963984540054,lower=n?(p+z*z/(2*n)-z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n)))/(1+z*z/n):null;
  return {available:list.length,n,coverage:list.length?n/list.length:null,correct:hits,accuracy:p,lower95:lower,skips:list.reduce((a,r)=>(r.skip&&(a[r.skip]=(a[r.skip]||0)+1),a),{}),model:metric('p'),venue:metric('venue'),venueAvailable:xs.filter(r=>r.venueAvailable).length,baseline10:metric('baseline10'),simple:metric('simple'),meta:metric('meta'),rank:metric('rank'),homeAlways:xs.filter(r=>r.y===0).length,
   over25:xs.filter(r=>(r.over>=.5)===(r.score[0]+r.score[1]>2)).length,btts:xs.filter(r=>(r.btts>=.5)===(r.score[0]>0&&r.score[1]>0)).length,exactScore:xs.filter(r=>r.mode[0]===r.score[0]&&r.mode[1]===r.score[1]).length,
   outcomeCounts:[0,1,2].map(y=>({y,actual:xs.filter(r=>r.y===y).length,predicted:xs.filter(r=>r.p.indexOf(Math.max(...r.p))===y).length,correct:xs.filter(r=>r.y===y&&r.correct).length}))};
 }
 const eligible=rows.filter(r=>!r.skip),blocks=[];for(let i=0;i<eligible.length;i+=100){const a=eligible.slice(i,i+100);blocks.push({n:a.length,correct:a.reduce((n,r)=>n+r.correct,0),from:a[0].date,to:a.at(-1).date});}
 const result={version:snap.version,source:snap.source,historicalOnly:true,method:'Repeated V3.17 SSIS cohort; V3.18 10% frozen venue blend; target and same-day/future scores absent from model input. Season-only archive, previously trained model, not a prospective test. Ten-game comparator is same-league approximation only.',sealSHA256:sha(bytes),truthSHA256:sha(fs.readFileSync(truth)),inputsSeal:snap.inputsSeal,modelSHA256:snap.modelSHA256,sources:snap.sourceSnapshots,total:calc(rows),byLeague:Object.fromEntries(leagues.map(([,label,k])=>[k,{label,...calc(rows.filter(r=>r.league===k))}])),blocks,examples:eligible.slice(-10).map(r=>({date:r.date,league:r.league,home:r.home,away:r.away,p:r.p,score:r.score,correct:r.correct})),rows};
 const hash=write(out,result);console.log(JSON.stringify({reportSHA256:hash,...result,rows:undefined},null,2));
}else throw Error('prepare / predict / reveal required');
