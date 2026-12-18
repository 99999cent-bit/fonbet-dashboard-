/* Date-separated outcome-only rating benchmark. Usage: node scripts/chat-rank-replay.cjs RAW_DIR FEATURE_DIR OUTPUT_DIR */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const [raw,features,out]=process.argv.slice(2);if(!out)throw Error('Provide raw, feature and output directories');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i);return html.slice(i,j);};
const lib=new Function(cut('function chatOpenName(','function chatOpenSeason(')+cut('function chatPastRows(','function chatJointMarket(')+cut('/* Historical replay:','function chatProspectiveSample(')+'return {chatBlindDataset,chatDavidsonFit,chatRankPredict,chatAdaptiveMetrics};')();
const seasons=['2024-25','2025-26','2026-27'],leagues=['en.1','de.1','fr.1','it.1','es.1'],prev=s=>(+s.slice(0,4)-1)+'-'+s.slice(2,4),load=(s,l)=>JSON.parse(fs.readFileSync(path.join(raw,s+'_'+l+'.json'))).matches;
const read=(s,k)=>JSON.parse(fs.readFileSync(path.join(features,s+'-'+k+'.json')));
const seal=(file,data)=>{const b=JSON.stringify(data)+'\n';fs.writeFileSync(path.join(out,file),b);return crypto.createHash('sha256').update(b).digest('hex');};
fs.mkdirSync(out,{recursive:true});
const snaps={},sha={};
for(const s of seasons){
 const base=read(s,'features'),records=[];
 for(const league of leagues){
  const d=lib.chatBlindDataset(load(prev(s),league),load(s,league),'2026-12-17'),by=new Map(d.schedule.map(t=>[league+'|'+t.key,t]));
  for(const t of base.filter(x=>x.league===league)){
   const r=by.get(t.id);assert(r,'schedule missing '+t.id);
   const q=lib.chatDavidsonFit(d.history.filter(x=>x.date<r.date),[r.h,r.a],r.date);
   records.push({id:t.id,date:t.date,league,p:t.p,q:q||null});
  }
 }
 snaps[s]=records;sha[s]=seal(s+'-rank-sealed.json',records);console.log('sealed',s,records.length,sha[s]);
}
const compare=(s,w)=>{const truth=new Map(read(s,'truth').map(r=>[r.id,r.y]));const rows=snaps[s].map(r=>({p:lib.chatRankPredict(r.q,r.p,w)?.p||r.p,y:truth.get(r.id)}));assert(rows.every(r=>Number.isInteger(r.y)));return lib.chatAdaptiveMetrics(rows);};
const grid=[0,.1,.2,.3,.4,.5,.75,1].map(w=>({w,...compare('2024-25',w)}));
const base=grid[0],best=grid.filter(x=>x.w>0&&x.correct>=base.correct-Math.floor(base.n*.01)).sort((a,b)=>a.logLoss-b.logLoss||b.correct-a.correct||a.w-b.w)[0]||grid[1];
const frozen=seal('frozen-weight.json',{w:best.w,development:'2024-25',method:'lowest log loss among nonzero weights with accuracy within 1 percentage point'});
const evals=Object.fromEntries(seasons.map(s=>[s,{base:compare(s,0),candidate:compare(s,best.w),rankOnly:compare(s,1),available:snaps[s].filter(r=>r.q).length}]));
const report={version:'v3.16',method:'Date-separated Davidson rating; previous seasons already accessed during development, not new prospective evidence; odds not used; no result from target date or later used in rating. Existing base feature snapshots reused, new probabilities sealed before truth comparison.',development:grid,chosen:best.w,sealed:sha,frozen,evals,adopted:false};
seal('report.json',report);console.log(JSON.stringify(report,null,2));
