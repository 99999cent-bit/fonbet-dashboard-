'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const P=require('../scripts/chat-provenance.cjs');
const t=x=>Date.parse('2026-01-'+x+'T12:00:00Z'),now=t('08');
const r=(key,date='2026-01-03',at=t('01'))=>({key,date,at,league:'en.1',h:'A',a:'B',model:'test',p:[.5,.3,.2],raw:[.5,.3,.2],score:null});
const settled=x=>({...x,score:[1,0],verifiedAt:t('04')});
const st=(rows=[],liga=[],csv=[])=>({rows,alternates:{openligadb:{rows:liga},'football-data-csv':{rows:csv}}});
const scored=x=>x.rows.filter(r=>r.score&&!r.conflict); // production tests separately cover row eligibility
const A=r('A'),B=r('B'),C=r('C'),D=r('D'),L=r('L'),Z=r('Z'),N=r('N','2026-01-10',t('08'));
const h={status:'available',head:'four',commits:4,book:P.bare()};
P.observe(h.book,st([A,B,C,D],[L],[A]),'one',t('01')+1000);
P.observe(h.book,st([A,{...B,p:[.3,.3,.4]},D,D],[L],[A]),'two',t('02'));
P.observe(h.book,st([settled(A),B,C,D,Z],[settled(L)],[settled(A)]),'three',t('04'));
P.observe(h.book,st([settled(A),B,C,D,Z],[settled(L)],[settled(A)]),'four',t('05'));
const result=P.check(h,st([settled(A),settled(B),C,Z,N],[settled(L)],[settled(A)]),now,scored);
assert.equal(result.openfootball.proofPassed,false);
assert.equal(result.openfootball.settled,2);assert.equal(result.openfootball.settledProved,1);
assert.equal(result.openfootball.issues['forecast-changed'],1);
assert.equal(result.openfootball.issues['disappeared-from-history'],1);
assert.equal(result.openfootball.issues['missing-current'],1);
assert.equal(result.openfootball.issues['publication-clock'],1);
assert.equal(result.openfootball.unpublishedPending,1);
assert(result.openligadb.readyForLearning&&result['football-data-csv'].readyForLearning);
const report={goal80:{confirmed:true,n:2,accuracy:.8},metrics:{n:2},active:{id:'candidate'},adaptive:{active:1},race:{active:2}};
P.gate(report,result.openfootball);assert.deepEqual(report.goal80,{confirmed:false,n:2,accuracy:.8});assert.deepEqual(report.metrics,{n:2});assert.equal(report.active,null);
const bad={status:'available',head:'bad',commits:1,book:P.bare()};
P.observe(bad.book,st([settled(A),D,D]),'bad',t('04'));
const b=P.check(bad,st([settled(A),D,D,N,N]),now,scored).openfootball;
assert.equal(b.issues['first-published-with-result'],1);assert.equal(b.issues['duplicate-history'],2);assert.equal(b.issues['duplicate-current'],2);
assert.equal(b.proofPassed,false);
assert.equal(P.check({...h,status:'unavailable'},st(),now,scored).openfootball.readyForLearning,false);
// Test actual first-parent Git snapshots, not only in-memory fixtures. The
// evaluator sees file history before the match, but does not touch the state.
const root=fs.mkdtempSync(path.join(os.tmpdir(),'prediction-provenance-'));
try{
 const git=(args,env={})=>execFileSync('git',['-C',root,...args],{env:{...process.env,...env},stdio:'pipe'}).toString().trim();
 git(['init','-q']);git(['config','user.name','Fixture']);git(['config','user.email','fixture@example.test']);fs.mkdirSync(path.join(root,'data'));
 let first;
 for(const [j,s] of [[1,st([A],[L],[A])],[4,st([settled(A)],[settled(L)],[settled(A)])]]){
  fs.writeFileSync(path.join(root,'data/chat-learning-state.json'),JSON.stringify(s));git(['add','data']);
  const date=new Date(t(String(j).padStart(2,'0'))+1000).toISOString();git(['commit','-qm','Fixture '+j],{GIT_AUTHOR_DATE:date,GIT_COMMITTER_DATE:date});if(j===1)first=git(['rev-parse','HEAD']);
 }
 const history=P.repository(root);assert.equal(history.status,'available');assert.equal(history.commits,2);assert.equal(history.book.openfootball.get('A').commit,first);
 const audit=P.check(history,st([settled(A),N],[settled(L)],[settled(A)]),now,scored);
 assert.equal(audit.openfootball.settledProved,1);assert.equal(audit.openfootball.unpublishedPending,1);assert.equal(audit.openfootball.proofPassed,true);assert.equal(audit.openfootball.readyForLearning,false);assert.equal(audit.openligadb.readyForLearning,true);
 const changed=P.check(history,st([{...settled(A),score:[0,1]}]),now,scored);assert.equal(changed.openfootball.issues['settlement-changed'],1);
 const unsealed=P.check(history,st([settled(A),settled(Z)]),now,scored);assert.equal(unsealed.openfootball.issues['not-published-before-settlement'],1);
}finally{fs.rmSync(root,{recursive:true,force:true});}
console.log('PASS independent Git provenance, first publication before date, immutability, missing/duplicate rows, separate sources, no denominator change');
