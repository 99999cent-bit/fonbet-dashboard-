'use strict';
// Repository-history audit, independent of the model and of the source scores.
// Git commit time is a repository clock, not a trusted external timestamp.
const {execFileSync}=require('node:child_process'),{createHash}=require('node:crypto');
const FILE='data/chat-learning-state.json';
const names=['openfootball','openligadb','football-data-csv'];
const sources=s=>({openfootball:s,openligadb:s.alternates?.openligadb||{rows:[]},'football-data-csv':s.alternates?.['football-data-csv']||{rows:[]}});
const stable=x=>x===null||typeof x!=='object'?x:Array.isArray(x)?x.map(stable):Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])]));
const digest=x=>createHash('sha256').update(JSON.stringify(stable(x))).digest('hex');
const signature=r=>digest(Object.fromEntries(Object.entries(r).filter(([k])=>!['score','verifiedAt','conflict'].includes(k))));
const outcome=r=>r.score==null?null:digest([r.score,r.verifiedAt]);
const bare=()=>Object.fromEntries(names.map(k=>[k,new Map()]));
function observe(book,s,commit,at){
 if(!Number.isFinite(at)||typeof commit!=='string')throw Error('Invalid git evidence');
 for(const [name,state] of Object.entries(sources(s))){
  if(!Array.isArray(state.rows))throw Error('Invalid journal in '+commit+' '+name);
  const seen=new Set(),m=book[name];
  for(const row of state.rows){
   if(!row||typeof row.key!=='string'||!row.key)throw Error('Invalid forecast key in '+commit);
   const key=row.key,sha=signature(row),score=outcome(row),old=m.get(key);
   if(old){
    if(seen.has(key))old.duplicate=true;
    if(old.signature!==sha)old.changed=true;
    if(old.score!==null&&old.score!==score)old.settlementChanged=true;
    if(score!==null&&old.score===null)old.score=score;
   }else m.set(key,{commit,at,signature:sha,score,alreadySettled:score!==null||row.verifiedAt!=null,duplicate:false,changed:false,gap:false,settlementChanged:false});
   seen.add(key);
  }
  for(const [key,r] of m)if(!seen.has(key))r.gap=true;
 }
}
function repository(root){
 const git=args=>execFileSync('git',['-C',root,...args],{encoding:'utf8',maxBuffer:128*1024*1024});
 try{
  if(git(['rev-parse','--is-shallow-repository']).trim()!=='false')throw Error('Full git history required');
  const head=git(['rev-parse','HEAD']).trim(),book=bare();
  const log=git(['log','--first-parent','--reverse','--format=%H%x09%ct',head,'--',FILE]).trim();
  if(!log)throw Error('No recorded forecast history');
  const commits=log.split('\n');
  for(const line of commits){const [sha,t]=line.split('\t');if(!/^[a-f0-9]{40,64}$/.test(sha)||!/^\d+$/.test(t))throw Error('Invalid git log');observe(book,JSON.parse(git(['show',sha+':'+FILE])),sha,Number(t)*1000);}
  return {status:'available',head,commits:commits.length,book};
 }catch(e){return {status:'unavailable',error:String(e.message||e).slice(0,200),head:null,commits:0,book:bare()};}
}
function check(history,st,now,scored){
 const reports={};
 for(const [name,state] of Object.entries(sources(st))){
  const valid=scored(state,now),settled=new Set(valid.map(r=>r.key)),seen=new Set(),m=history.book[name],rows=state.rows;
  const issues={},examples=[],evidence=[],count=(reason,key,commit=null)=>{issues[reason]=(issues[reason]||0)+1;if(examples.length<12)examples.push({reason,key,commit});};
  let proved=0,settledProved=0,unpublishedPending=0;
  for(const r of rows){
   const key=r.key,old=m.get(key),reasons=[];
   if(seen.has(key))reasons.push('duplicate-current');seen.add(key);
   if(history.status!=='available')reasons.push('history-unavailable');
   else if(!old){
    if(!reasons.length&&r.score==null&&r.verifiedAt==null&&!settled.has(key)&&Date.parse(r.date)>now&&Number.isFinite(r.at)&&r.at<=now){unpublishedPending++;evidence.push([key,null,null,signature(r),'pending-new']);continue;}
    reasons.push('not-published-before-settlement');
   }else{
    const kickoffDay=Date.parse(r.date);
    if(!Number.isFinite(kickoffDay)||!Number.isFinite(r.at)||old.at>now||old.at>=kickoffDay||Math.floor(r.at/1000)*1000>old.at)reasons.push('publication-clock');
    if(old.alreadySettled)reasons.push('first-published-with-result');
    if(old.changed||old.signature!==signature(r))reasons.push('forecast-changed');
    if(old.duplicate)reasons.push('duplicate-history');
    if(old.gap)reasons.push('disappeared-from-history');
    if(old.settlementChanged||old.score!==null&&old.score!==outcome(r))reasons.push('settlement-changed');
   }
   if(!reasons.length){proved++;if(settled.has(key))settledProved++;}
   for(const reason of reasons)count(reason,key,old?.commit||null);
   evidence.push([key,old?.commit||null,old?.at||null,signature(r),reasons]);
  }
  for(const [key,r] of m)if(!seen.has(key))count('missing-current',key,r.commit);
  const passed=history.status==='available'&&!Object.keys(issues).length&&settledProved===settled.size;
  reports[name]={v:'git-provenance-v1',status:history.status==='unavailable'?'unavailable':passed?'ok':'issues',head:history.head,commits:history.commits,recorded:rows.length,proved,settled:settled.size,settledProved,unpublishedPending,issues,examples,evidenceDigest:digest(evidence.sort((a,b)=>a[0].localeCompare(b[0]))),proofPassed:passed,readyForLearning:passed&&unpublishedPending===0,limitation:'First-parent Git snapshots and committer UTC clock; not a cryptographically trusted publication timestamp. New pending records are checked after the next commit.'};
  if(history.error)reports[name].error=history.error;
 }
 return reports;
}
function gate(report,proof){
 report.provenance=proof;
 // Preserve the full denominator and all metrics. A missing or altered prior
 // record blocks a declaration of success, rather than disappearing from it.
 report.goal80.confirmed=report.goal80.confirmed&&proof.proofPassed;
 if(!proof.proofPassed){report.active=null;if(report.adaptive)report.adaptive.active=null;if(report.race)report.race.active=null;if('learningReady' in report)report.learningReady=false;}
 return report;
}
module.exports={repository,check,gate,observe,bare,signature};
if(require.main===module){
 const path=require('node:path'),fs=require('node:fs'),root=path.join(__dirname,'..'),L=require('./chat-learning.cjs');
 const s=JSON.parse(fs.readFileSync(path.join(root,FILE),'utf8')),audit=check(repository(root),s,Date.now(),L.scored);
 console.log(JSON.stringify(audit));
 if(process.argv.includes('--require-clean')&&Object.values(audit).some(x=>!x.readyForLearning))process.exitCode=1;
}
