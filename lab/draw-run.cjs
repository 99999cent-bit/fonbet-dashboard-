'use strict';
// New experiment, never overwrite the existing historical report or live journal.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {spawn,execFileSync}=require('node:child_process'),{createInterface}=require('node:readline');
const {hash}=require('./asof-download.cjs'),{history,ligaRow}=require('./asof-source.cjs');
const {read,save,freeze}=require('./asof-run.cjs'),pins=require('./asof-pins.json'),{ridge,fit}=require('./draw-model.cjs');
const root='sealed-draw',input='draw-input',dev=['bl1','bl2'],cut={train:'2022-07-01',validation:'2024-07-01'};
const sort=(a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id);
const truth=g=>{if(!g.score)return null;const [a,b]=g.score.ft;return a>b?0:a===b?1:2;};
const select=(rows,l,stage)=>rows.filter(r=>stage==='final'?r.season>=2024&&r.season<=2025:r.season>=(l==='bl1'?2011:2014)&&r.season>=(stage==='validation'?2022:0)&&r.season<(stage==='train'?2022:2024));
const expectedSeason=l=>l==='bl3'?380:306;
function parseSeason(a,l,y){
 assert(Array.isArray(a),'invalid archive '+l+' '+y);
 const expected=expectedSeason(l),strict=l!=='bl3',quarantine={};
 assert(strict?a.length===expected:a.length<=2*expected,'unexpected raw season size '+l+' '+y+' '+a.length);
 const bad=(kind,n=1)=>{if(strict)throw Error(kind+' '+l+' '+y);quarantine[kind]=(quarantine[kind]||0)+n;};
 let rows=[];
 for(const r of a){
  // Validate fixture identity independently of scores; rows filed under the wrong
  // season cannot contribute either to past form or to the target denominator.
  const date=String(r?.matchDateTimeUTC||'').slice(0,10);
  if(r?.leagueShortcut!==l||+r.leagueSeason!==y){bad('wrongLeagueOrSeason');continue;}
  if(!/^\d{4}-\d\d-\d\d$/.test(date)||date<y+'-07-01'||date>=(y+1)+(strict?'-08-01':'-07-01')){bad('outsideSeason');continue;}
  try{
   if(strict)rows.push(ligaRow(r,l,y));
   else{
    // Missing or malformed scores are unavailable labels, NOT missing fixtures.
    const normalized=r.matchIsFinished===true&&Array.isArray(r.matchResults)?r:{...r,matchIsFinished:true,matchResults:[]};
    const row=ligaRow(normalized,l,y);
    if(!row.score)row.at=null;
    rows.push(row);
   }
  }catch(e){if(strict)throw e;bad('invalidFixture');}
 }
 const cnt=(xs,key)=>{const a=new Map();for(const x of xs){const k=key(x);a.set(k,(a.get(k)||0)+1);}return a;};
 const pair=g=>JSON.stringify([g.team1,g.team2]),ids=cnt(rows,g=>g.id),pairs=cnt(rows,pair);
 rows=rows.filter(g=>{if(ids.get(g.id)>1||pairs.get(pair(g))>1){bad('duplicateFixture');return false;}return true;});
 const roster=new Set(rows.flatMap(r=>[r.team1,r.team2]));
 if(strict)assert.equal(roster.size,18,'incomplete development roster');
 else if(roster.size>20||rows.length>expected){bad('inconsistentRoster',rows.length);rows=[];}
 assert.equal(a.length,rows.length+Object.values(quarantine).reduce((a,b)=>a+b,0));
 return {rows,inventory:{expected,raw:a.length,archived:rows.length,missing:expected-rows.length,teams:roster.size,finished:rows.filter(r=>r.score).length,datedResults:rows.filter(r=>r.score&&r.at).length,quarantine}};
}
async function acquire(l,start,end){
 const rows=[],manifest={};
 for(let y=start;y<=end;y++){
  const key=l+'-'+y,url='https://api.openligadb.de/getmatchdata/'+l+'/'+y;
  let b,e;
  for(let i=0;i<3;i++){try{const r=await fetch(url,{headers:{'User-Agent':'fonbet-dashboard-open-research/3.25'},signal:AbortSignal.timeout(25000)});assert(r.ok,'HTTP '+r.status);b=Buffer.from(await r.arrayBuffer());break;}catch(err){e=err;await new Promise(r=>setTimeout(r,1500));}}
  if(!b)throw e;
  const sha=hash(b),a=JSON.parse(b);
  const {rows:seasonRows,inventory}=parseSeason(a,l,y);
  if(l!=='bl3')assert.equal(sha,pins[key],key+' changed from published snapshot');
  fs.writeFileSync(input+'/'+key+'.json',b,{flag:'wx'});
  rows.push(...seasonRows);
  manifest[key]={sha256:sha,count:a.length,url,...inventory};
  console.log('DRAW SOURCE',key,JSON.stringify(inventory));
 }
 assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
 assert.equal(new Set(rows.map(g=>JSON.stringify([g.date,g.team1,g.team2]))).size,rows.length);
 save(root+'/'+l+'-sources.json',manifest);return rows.sort(sort);
}
async function replay(rows,l,stage,weights){
 const games=select(rows,l,stage),file=root+'/'+l+'-'+stage+'.jsonl',fd=fs.openSync(file,'wx');
 const child=spawn('python3',['lab/offline.py','draw'],{stdio:['pipe','pipe','inherit']});
 const done=new Promise(resolve=>child.once('close',resolve));
 const it=createInterface({input:child.stdout})[Symbol.asyncIterator]();
 try{
  for(let i=0;i<games.length;){
   const {date,season}=games[i],batch=[];while(i<games.length&&games[i].date===date)batch.push(games[i++]);
   const past=history(rows,date,season,'liga'),msg=JSON.stringify({date,past,targets:batch.map(r=>[r.team1,r.team2]),weights});
   child.stdin.write(msg+'\n');
   const line=await it.next();assert(!line.done,'offline model stopped '+l+' '+date);
   const predictions=JSON.parse(line.value);assert.equal(predictions.length,batch.length);
   const latest=past.length?Math.max(...past.map(r=>r.at)):null;assert(latest===null||latest<Date.parse(date));
   const b=Buffer.from(JSON.stringify({date,ids:batch.map(g=>g.id),latest,input:hash(msg),predictions})+'\n');
   assert.equal(fs.writeSync(fd,b),b.length);fs.fsyncSync(fd);
  }
 }finally{child.stdin.end();fs.closeSync(fd);}
 assert.equal(await done,0);freeze(file);
}
function readRows(l){
 const manifest=JSON.parse(read(root+'/'+l+'-sources.json')),rows=[];
 for(const [key,entry] of Object.entries(manifest)){
  const b=fs.readFileSync(input+'/'+key+'.json');assert.equal(hash(b),entry.sha256);
  const a=JSON.parse(b);assert.equal(a.length,entry.count);
  const {rows:seasonRows,inventory}=parseSeason(a,l,+key.slice(-4));
  for(const [k,v] of Object.entries(inventory))assert.deepEqual(entry[k],v,'inventory mismatch '+key);
  rows.push(...seasonRows);
 }
 return rows.sort(sort);
}
function matched(rows,l,stage){
 const games=select(rows,l,stage),file=root+'/'+l+'-'+stage+'.jsonl',out=[],skips={};
 const seasonCounts={};let i=0,captured=0,labels=0;
 if(l==='bl3'&&stage==='final')for(const y of [2024,2025])seasonCounts[y]={expected:380,archived:0,captured:0,labels:0,skips:{}};
 for(const line of read(file).split('\n').filter(Boolean)){
  const b=JSON.parse(line);assert(b.latest===null||b.latest<Date.parse(b.date));assert.equal(b.ids.length,b.predictions.length);
  for(const [j,x] of b.predictions.entries()){
   const g=games[i++];assert(g.date===b.date&&g.id===b.ids[j]);const y=truth(g);
   const season=seasonCounts[g.season]??=( {expected:expectedSeason(l),archived:0,captured:0,labels:0,skips:{}} );
   season.archived++;
   if(y!==null){labels++;season.labels++;}
   if(x.skip){skips[x.skip]=(skips[x.skip]||0)+1;season.skips[x.skip]=(season.skips[x.skip]||0)+1;continue;}
   captured++;season.captured++;
   if(y!==null)out.push({...x,y,date:g.date,season:g.season,known:g.at&&(!cut[stage]||g.at<Date.parse(cut[stage]))});
  }
 }
 assert.equal(i,games.length);
 return {total:l==='bl3'&&stage==='final'?760:games.length,archived:games.length,missing:l==='bl3'&&stage==='final'?760-games.length:0,captured,labels,skips,seasonCounts,out};
}
function evaluate(l,stage){
 execFileSync(process.execPath,['lab/draw-run.cjs','grade',l,stage],{stdio:'inherit'});
 return JSON.parse(read(root+'/'+l+'-'+stage+'.matched.json'));
}
const {add,finish,stats}=require('./asof-grade.cjs');
const best=p=>p.indexOf(Math.max(...p));
function metrics(rows,fn){
 const m=stats(),confusion=Array.from({length:3},()=>[0,0,0]);
 for(const x of rows){const p=fn(x);add(m,p,x.y);confusion[x.y][best(p)]++;}
 return {...finish(m),confusion};
}
function summarize(m,weights){
 const {out,...v}=m,base=metrics(out,x=>x.p),frequency=metrics(out,x=>x.f);
 return {...v,coverage:out.length/v.total,base,frequency,candidates:weights.map((_,i)=>({...metrics(out,x=>x.q[i]),paired:{rescued:out.filter(x=>best(x.p)!==x.y&&best(x.q[i])===x.y).length,lost:out.filter(x=>best(x.p)===x.y&&best(x.q[i])!==x.y).length}}))};
}
function choose(validation){
 // Only pre-cutoff labels. Select by mean log loss on the matched set; accuracy
 // and Brier are checked separately by division and must not regress for promotion.
 const v=validation.flatMap(m=>m.out.filter(x=>x.known));
 assert(v.length>=300);
 const grid=ridge.map((lambda,i)=>({lambda,...metrics(v,x=>x.q[i])}));
 const idx=grid.reduce((a,m,i)=>m.logLoss<grid[a].logLoss?i:a,0);
 const perDivision=validation.map(m=>{
  const rows=m.out.filter(x=>x.known),base=metrics(rows,x=>x.p),candidate=metrics(rows,x=>x.q[idx]);
  return {base,candidate,passed:candidate.correct>=base.correct&&candidate.brier<base.brier&&candidate.logLoss<base.logLoss};
 });
 return {idx,grid,validationPassed:perDivision.every(x=>x.passed),perDivision};
}
async function run(){
 fs.mkdirSync(root);fs.mkdirSync(input);
 save(root+'/design.json',{train:'before 2022-07-01',validation:'before 2024-07-01',holdout:'bl3 seasons 2024/25–2025/26; 760 expected fixtures even if unavailable; no substitution',ridge,code:Object.fromEntries(['index.html','market-math.js','lab/forecast.cjs','lab/asof-worker.cjs','lab/asof-math.cjs','lab/asof-source.cjs','lab/asof-run.cjs','lab/asof-grade.cjs','lab/draw-model.cjs','lab/draw-worker.cjs','lab/draw-run.cjs','lab/offline.py'].map(p=>[p,hash(fs.readFileSync(p))]))});
 const data=await Promise.all([acquire('bl1',2010,2023),acquire('bl2',2013,2023)]);
 await Promise.all(dev.map((l,i)=>replay(data[i],l,'train',[])));
 const train=dev.map(l=>evaluate(l,'train')),training=train.flatMap(m=>m.out.filter(x=>x.known));
 for(const [i,l] of dev.entries()){const n=train[i].out.length;assert.equal(n,JSON.parse(fs.readFileSync('data/asof-liga.json')).leagues[l].train.markets['1X2'].model.n,'base coverage changed');}
 const verify=(m,l,stage)=>{
  const old=JSON.parse(fs.readFileSync('data/asof-liga.json')).leagues[l][stage].markets['1X2'].model;
  const now=metrics(m.out,x=>x.p);
  assert.equal(now.n,old.n,l+' coverage drift');assert.equal(now.correct,old.correct,l+' accuracy drift');
  assert(Math.abs(now.logLoss-old.logLoss)<1e-8&&Math.abs(now.brier-old.brier)<1e-8,l+' probability drift');
 };
 train.forEach((m,i)=>verify(m,dev[i],'train'));
 const weights=ridge.map(lambda=>fit(training,lambda));
 save(root+'/train.lock',{weights,ridge,n:training.length,cutoff:cut.train,source:'OpenLigaDB',leagues:dev});
 await Promise.all(dev.map((l,i)=>replay(data[i],l,'validation',weights)));
 const validation=dev.map(l=>evaluate(l,'validation')),choice=choose(validation);
 validation.forEach((m,i)=>verify(m,dev[i],'validation'));
 const lock={...choice,weights:[weights[choice.idx]],cutoff:cut.validation};
 save(root+'/validation.lock',lock);
 // Keep the exact pre-holdout training and validation locks from the original run.
 assert.equal(fs.readFileSync(root+'/train.lock.sha256','utf8'),'cad1de52af55546e464c2842f6c26532e934c7ea3abfcd6b1d1a4f004da0d718');
 assert.equal(fs.readFileSync(root+'/validation.lock.sha256','utf8'),'c672122250de88f6edb9bbb0568327cc450c3b87e7f245e91d82119bbb9a3454');
 // Held-out division is not downloaded until the experiment's selection is sealed.
 console.log('DRAW LOCK',JSON.stringify({n:training.length,lambda:ridge[choice.idx],validationPassed:choice.validationPassed}));
 const third=await acquire('bl3',2022,2025);
 await replay(third,'bl3','final',lock.weights);
 const holdout=evaluate('bl3','final'),report={historicalOnly:true,active:false,source:'OpenLigaDB (ODbL 1.0)',choice,trainN:training.length,leagues:Object.fromEntries(dev.map((l,i)=>[l,{train:summarize(train[i],[]),validation:summarize(validation[i],weights)}])),external:{bl3:summarize(holdout,lock.weights)}};
 const a=report.external.bl3, c=a.candidates[0];
 report.sourceInventory=Object.fromEntries([...dev,'bl3'].map(l=>[l,JSON.parse(read(root+'/'+l+'-sources.json'))]));
 report.historicalGate=choice.validationPassed&&a.missing===0&&a.labels===a.total&&Object.values(report.sourceInventory?.bl3||{}).every(z=>Object.keys(z.quarantine).length===0)&&a.coverage>=.8&&a.base.n>=300&&c.correct>a.base.correct&&c.brier<a.base.brier&&c.logLoss<a.base.logLoss;
 report.seals={design:fs.readFileSync(root+'/design.json.sha256','utf8'),trainLock:fs.readFileSync(root+'/train.lock.sha256','utf8'),validationLock:fs.readFileSync(root+'/validation.lock.sha256','utf8'),predictions:fs.readdirSync(root).filter(p=>p.endsWith('.jsonl.sha256')).map(p=>[p,fs.readFileSync(root+'/'+p,'utf8')])};
 report.external.bl3.bySeason=Object.fromEntries([2024,2025].map(y=>{
  const subset=holdout.out.filter(x=>x.season===y),counts=holdout.seasonCounts[y];
  return [y,{...counts,total:380,missing:380-counts.archived,coverage:subset.length/380,base:metrics(subset,x=>x.p),candidate:metrics(subset,x=>x.q[0]),frequency:metrics(subset,x=>x.f)}];
 }));
 save(root+'/report.json',report);
 console.log('DRAW SUMMARY',JSON.stringify({trainN:report.trainN,choice:report.choice.idx,validationPassed:choice.validationPassed,external:a,historicalGate:report.historicalGate}));
 const packed=require('node:zlib').gzipSync(fs.readFileSync(root+'/report.json')).toString('base64');
 for(const block of packed.match(/.{1,3000}/g))console.log('DRAWDATA '+block);
}
module.exports={metrics,choose,select,replay,matched,summarize,parseSeason};
if(require.main===module){
 if(process.argv[2]==='grade'){
  const [l,stage]=process.argv.slice(3);assert(['bl1','bl2','bl3'].includes(l)&&['train','validation','final'].includes(stage));
  save(root+'/'+l+'-'+stage+'.matched.json',matched(readRows(l),l,stage));
 }else run().catch(e=>{console.error(e);process.exitCode=1;});
}
