/* Three separate processes: prepare masked per-day inputs, predict and seal, reveal.
   Usage:
     node scripts/chat-v319-hybrid-ssis.cjs prepare RAW_CAPTURE_DIR RUN_DIR
     node scripts/chat-v319-hybrid-ssis.cjs predict RUN_DIR/blind RUN_DIR/sealed.json
     node scripts/chat-v319-hybrid-ssis.cjs reveal RUN_DIR/sealed.json RUN_DIR/truth.json RUN_DIR/report.json
   Raw snapshots captured from Fonbet seasonInfo and eventReview on 2026-12-18.
   Does not make actual wagers or API calls. Historical tests never enter prospective learning. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const h=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),cut=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);assert(i>=0&&j>i,a);return h.slice(i,j);};
const lib=new Function(cut('function chatCyber(','function chatArchiveMatches(')+cut('function chatOpenLeague(','async function chatOpenFile(')+cut('function chatPastRows(','function chatJointMarket(')+cut('const nmOf =','function ssisLeagueAvg(')+cut('function lamFrom(','function statLambdas(')+'return {ssisPair,stv,ssisVerifiedLeague,chatForecastDist,chatJointThree,chatJoint,chatAdaptiveMetrics,chatMetaPredict,chatRankPredict,chatVenuePredict,chatHybridModel,lamFrom};')();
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
   const q={iid:String(e.iid),id:String(e.id||('historical-'+e.iid)),startTime:Number(e.startTime),state:'10',participants:p.map((x,i)=>({id:String(x.id),order:i+1,name:{rus:x.name?.rus||x.name?.eng||String(x.id),eng:x.name?.eng||''},stats:[{kind:'30',value:String(f[i])}]}))};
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
 const [_,blind,sealed,archive]=arg,manifest=read(path.join(blind,'manifest.json')),records=[];
 if(!archive)throw Error('archive directory required');
 const files=new Map(),archiveSHA256={},get=(season,league)=>{const k=season+'_'+league;if(!files.has(k)){const bytes=fs.readFileSync(path.join(archive,k+'.json'));archiveSHA256[k]=sha(bytes);files.set(k,JSON.parse(bytes).matches);}return files.get(k);};
 for(const box of manifest.files){
  const bytes=fs.readFileSync(path.join(blind,box.file));assert.equal(sha(bytes),box.sha256);
  const b=JSON.parse(bytes);assert.equal(b.targets.length,box.n);assert(b.past.every(e=>day(e.startTime)<b.day));
  const y=Number(b.day.slice(0,4))-(Number(b.day.slice(5,7))<7),s=y+'-'+String(y+1).slice(-2),prev=(y-1)+'-'+String(y).slice(-2);
  // Archive contains historical labels, but only strict previous-day rows are passed to model/audit.
  const earlier=x=>x.filter(r=>r.date<b.day),prior=earlier(get(prev,b.league)),cur=earlier(get(s,b.league));
  for(const t of b.targets){
   assert.equal(day(t.startTime),b.day);assert.equal(t.state,'1');assert(t.participants.every(x=>!Object.hasOwn(x,'stats')));
   const [H,A]=lib.ssisPair(t),m={id:t.id,t1id:H.id,t2id:A.id,team1:H.name.rus,team2:A.name.rus,sport:'Футбол',sportKey:'football',league:b.label,start:t.startTime,status:'upcoming'};
   const R={eventId:t.id,eventIid:t.iid,startTime:t.startTime,sport:1,eventGroup:b.group,participants:t.participants},SI={sport:1,eventGroupsStats:[{eventGroup:b.group,events:[...b.past,t]}]};
   const key=b.league+'|'+t.iid,head={key,league:b.league,date:b.day,start:t.startTime,home:m.team1,away:m.team2,availablePrior:b.past.length};
   const verified=lib.ssisVerifiedLeague(m,R,SI,t.startTime*1000-1),S=verified?.fit,hybrid=lib.chatHybridModel(m,R,verified,prior,cur,t.startTime*1000-1),cutoff=Date.parse(b.day);
   const p=S&&!(S.A.restDays>45||S.B.restDays>45||(cutoff-S.lastLeague)/864e5>35)?lib.chatJointThree(lib.chatForecastDist(S,m,{rem:1}).dist):null;
   const q=hybrid?lib.chatJointThree(lib.chatForecastDist(hybrid,m,{rem:1}).dist):null;
   records.push({...head,p,q,hybrid:hybrid?.hybrid||null});
  }
 }
 records.sort((a,b)=>a.start-b.start||a.key.localeCompare(b.key));assert.equal(records.length,manifest.files.reduce((n,x)=>n+x.n,0));assert.equal(new Set(records.map(x=>x.key)).size,records.length);
 const hash=write(sealed,{version:'V3.19',source:'Fonbet SSIS + OpenFootball previous season',sourceSnapshots:manifest.sources,inputsSeal:sha(fs.readFileSync(path.join(blind,'manifest.json'))),modelSHA256:sha(h),archiveSHA256,records});
 console.log('Sealed:',hash,'total:',records.length,'direct:',records.filter(r=>r.p).length,'hybrid:',records.filter(r=>r.q).length,'both:',records.filter(r=>r.p&&r.q).length);
}else if(arg[0]==='reveal'){
 const [_,sealed,truth,out]=arg,bytes=fs.readFileSync(sealed),snap=JSON.parse(bytes),actual=read(truth),by=new Map(actual.map(r=>[r.key,r]));
 assert.equal(by.size,actual.length);assert.equal(by.size,snap.records.length);
 const rs=snap.records.map(r=>{const t=by.get(r.key);assert(t&&t.date===r.date);return {...r,score:t.score,y:outcome(t.score)};});
 const calc=a=>{
  const metric=(rows,k)=>{const m=lib.chatAdaptiveMetrics(rows.map(r=>({...r,p:r[k]}))),n=m.n,acc=n?m.correct/n:null,z=1.959963984540054;return {...m,accuracy:acc,lower95:n?(acc+z*z/(2*n)-z*Math.sqrt(acc*(1-acc)/n+z*z/(4*n*n)))/(1+z*z/n):null,drawActual:rows.filter(r=>r.y===1).length,drawCorrect:rows.filter(r=>r.y===1&&r[k].indexOf(Math.max(...r[k]))===1).length};};
  const direct=a.filter(r=>r.p),hybrid=a.filter(r=>r.q),both=a.filter(r=>r.p&&r.q),extra=a.filter(r=>!r.p&&r.q),all=a.filter(r=>r.p||r.q).map(r=>({...r,fallback:r.p||r.q}));
  return {available:a.length,direct:metric(direct,'p'),hybrid:metric(hybrid,'q'),paired:{direct:metric(both,'p'),hybrid:metric(both,'q')},extra:metric(extra,'q'),fallback:metric(all,'fallback'),coverage:{direct:direct.length/a.length,hybrid:hybrid.length/a.length,fallback:all.length/a.length},neither:a.length-all.length};
 };
 const r={version:snap.version,source:snap.source,historicalOnly:true,method:'Previous season OpenFootball + same-league Fonbet SSIS past scores; current OpenFootball audit only. Exact aliases with at least five matching scores and zero conflicts, strict predate mask, fixed 705 fixture denominator. Repeat retrospective, not prospective proof.',sealSHA256:sha(bytes),truthSHA256:sha(fs.readFileSync(truth)),inputsSeal:snap.inputsSeal,modelSHA256:snap.modelSHA256,archiveSHA256:snap.archiveSHA256,sources:snap.sourceSnapshots,total:calc(rs),byLeague:Object.fromEntries(leagues.map(([,label,k])=>[k,{label,...calc(rs.filter(r=>r.league===k))}])),blocks:[],rows:rs};
 const eligible=rs.filter(r=>r.p||r.q);for(let i=0;i<eligible.length;i+=100)r.blocks.push(calc(eligible.slice(i,i+100)));
 const hash=write(out,r);console.log(JSON.stringify({reportSHA256:hash,...r,rows:undefined},null,2));
}else throw Error('prepare / predict / reveal required');
