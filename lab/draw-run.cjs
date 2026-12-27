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
async function acquire(l,start,end){
 const rows=[],manifest={};
 for(let y=start;y<=end;y++){
  const key=l+'-'+y,url='https://api.openligadb.de/getmatchdata/'+l+'/'+y;
  let b,e;
  for(let i=0;i<3;i++){try{const r=await fetch(url,{headers:{'User-Agent':'fonbet-dashboard-open-research/3.25'},signal:AbortSignal.timeout(25000)});assert(r.ok,'HTTP '+r.status);b=Buffer.from(await r.arrayBuffer());break;}catch(err){e=err;await new Promise(r=>setTimeout(r,1500));}}
  if(!b)throw e;
  const sha=hash(b),a=JSON.parse(b);
  assert(Array.isArray(a)&&a.length===(l==='bl3'?380:306),key+' unexpected season size '+a.length);
  if(l!=='bl3')assert.equal(sha,pins[key],key+' changed from published snapshot');
  fs.writeFileSync(input+'/'+key+'.json',b,{flag:'wx'});
  rows.push(...a.map(r=>ligaRow(r,l,y)));
  manifest[key]={sha256:sha,count:a.length,url};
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
  rows.push(...a.map(r=>ligaRow(r,l,+key.slice(-4))));
 }
 return rows.sort(sort);
}
function matched(rows,l,stage){
 const games=select(rows,l,stage),file=root+'/'+l+'-'+stage+'.jsonl',out=[],skips={};let i=0,captured=0,labels=0;
 for(const line of read(file).trim().split('\n')){
  const b=JSON.parse(line);assert(b.latest===null||b.latest<Date.parse(b.date));assert.equal(b.ids.length,b.predictions.length);
  for(const [j,x] of b.predictions.entries()){
   const g=games[i++];assert(g.date===b.date&&g.id===b.ids[j]);const y=truth(g);
   if(y!==null)labels++;
   if(x.skip){skips[x.skip]=(skips[x.skip]||0)+1;continue;}
   captured++;
   if(y!==null)out.push({...x,y,date:g.date,known:g.at&&(!cut[stage]||g.at<Date.parse(cut[stage]))});
  }
 }
 assert.equal(i,games.length);
 return {total:games.length,captured,labels,skips,out};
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
 save(root+'/design.json',{train:'before 2022-07-01',validation:'before 2024-07-01',holdout:'bl3 seasons 2024/25–2025/26',ridge,code:Object.fromEntries(['index.html','market-math.js','lab/forecast.cjs','lab/asof-worker.cjs','lab/asof-math.cjs','lab/asof-source.cjs','lab/asof-run.cjs','lab/asof-grade.cjs','lab/draw-model.cjs','lab/draw-worker.cjs','lab/draw-run.cjs','lab/offline.py'].map(p=>[p,hash(fs.readFileSync(p))]))});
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
 // Held-out division is not downloaded until the experiment's selection is sealed.
 console.log('DRAW LOCK',JSON.stringify({n:training.length,lambda:ridge[choice.idx],validationPassed:choice.validationPassed}));
 const third=await acquire('bl3',2022,2025);
 await replay(third,'bl3','final',lock.weights);
 const holdout=evaluate('bl3','final'),report={historicalOnly:true,active:false,source:'OpenLigaDB (ODbL 1.0)',choice,trainN:training.length,leagues:Object.fromEntries(dev.map((l,i)=>[l,{train:summarize(train[i],[]),validation:summarize(validation[i],weights)}])),external:{bl3:summarize(holdout,lock.weights)}};
 const a=report.external.bl3, c=a.candidates[0];
 report.historicalGate=choice.validationPassed&&c.correct>a.base.correct&&c.brier<a.base.brier&&c.logLoss<a.base.logLoss;
 report.external.bl3.bySeason=Object.fromEntries([2024,2025].map(y=>{
  const subset=holdout.out.filter(x=>x.date>=y+'-07-01'&&x.date<(y+1)+'-07-01');
  return [y,{total:380,coverage:subset.length/380,base:metrics(subset,x=>x.p),candidate:metrics(subset,x=>x.q[0]),frequency:metrics(subset,x=>x.f)}];
 }));
 save(root+'/report.json',report);
 console.log('DRAW SUMMARY',JSON.stringify({trainN:report.trainN,choice:report.choice.idx,validationPassed:choice.validationPassed,external:a,historicalGate:report.historicalGate}));
 const packed=require('node:zlib').gzipSync(fs.readFileSync(root+'/report.json')).toString('base64');
 for(const block of packed.match(/.{1,3000}/g))console.log('DRAWDATA '+block);
}
module.exports={metrics,choose,select,replay,matched,summarize};
if(require.main===module){
 if(process.argv[2]==='grade'){
  const [l,stage]=process.argv.slice(3);assert(['bl1','bl2','bl3'].includes(l)&&['train','validation','final'].includes(stage));
  save(root+'/'+l+'-'+stage+'.matched.json',matched(readRows(l),l,stage));
 }else run().catch(e=>{console.error(e);process.exitCode=1;});
}
