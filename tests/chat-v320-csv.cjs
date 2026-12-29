'use strict';
const assert=require('node:assert/strict'),L=require('../scripts/chat-learning.cjs'),{parse,runCsv,codes,source,schedule}=require('../scripts/chat-csv.cjs');
const head='Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,FTR,HTHG,HTAG,B365H\r\n',line='E0,28/12/26,"City, FC",United,2,1,H,0,1,1.9';
const one=parse(head+line,'E0','2026-27');assert.deepEqual(one,[{date:'2026-12-28',team1:'City, FC',team2:'United',score:{ft:[2,1],ht:[0,1]}}]);
assert.throws(()=>parse(head+line.replace('28/12','31/02'),'E0','2026-27'));
assert.throws(()=>parse(head+line+'\n'+line.replace('2,1,H','3,1,H'),'E0','2026-27'));
assert.equal(parse(head+line,'E0','2026-27',true).length,0);
const day=864e5,now=Date.UTC(2026,11,18,12),date=t=>new Date(t).toISOString().slice(0,10).split('-').reverse().join('/');
let final=false,offline=false,missingArchive=false;
const fetcher=async url=>{
 if(url.endsWith('fixtures.csv'))return offline?new Response('',{status:503}):new Response('Div,Date,HomeTeam,AwayTeam,B365H\nE0,19/12/2026,T0,T1,2.1\nE0,18/12/2026,T2,T3,1.3');
 const code=url.split('/').pop().split('.')[0],prev=url.includes('2526');
 if(missingArchive&&code==='F1'&&!prev)return new Response('',{status:503});
 const rows=Array.from({length:120},(_,i)=>[code,date(now-day*(121-i+(prev?365:0))),'T'+i%8,'T'+(i+1+Math.floor(i/8)%7)%8,2,1,'H',1,i%2,1.5].join(','));
 if(final&&!prev&&code==='E0')rows.push('E0,19/12/2026,T0,T1,0,0,D,0,0,2.1','E0,19/12/2026,T2,T3,1,1,D,1,0,2.1');
 return new Response(head+rows.join('\n'));
};
(async()=>{
 let tries=0;
 const t=await schedule(async url=>{if(++tries===1)throw new TypeError('fetch failed');return fetcher(url);},async()=>{});
 assert.equal(t.attempts,2);assert(t.csv.includes('E0'));
 for(const status of [403,404,429])assert.equal((await schedule(async()=>new Response('',{status}))).attempts,1);
 const st={alternates:{}},run=t=>runCsv(L,st,'2026-27',t,fetcher,()=>t);
 let r=await run(now);assert.equal(r.total,1);assert.equal(r.observed,1);assert(r.scheduleAvailable&&r.learningReady);assert.equal(r.coverage,1);assert.equal(r.recordedObserved,1);assert.equal(r.fixtureFeed.state,'future-listed');assert.equal(r.fixtureFeed.through,'2026-12-19');assert.equal(r.backlog.future,1);assert.equal(r.newVerified,0);assert.equal(r.settled,0);assert.equal(Object.keys(r.sources).length,5);
 assert.equal(r.resultCoverage.since,'2026-12-19');assert.equal(r.resultCoverage.published,0);assert.equal(r.resultCoverage.coverage,null);
 const record=st.alternates[source].rows[0];assert(record.halves&&L.probOK(record.halves.p));const locked=JSON.stringify(record);
 await run(now+1);assert.equal(JSON.stringify(record),locked);
 final=true;r=await run(now+day);assert.equal(r.settled,0);assert.equal(r.backlog.today,1);assert.equal(r.fixtureFeed.state,'no-future-dates');assert(!r.learningReady);
 assert.equal(r.resultCoverage.published,0); // Same-day results are excluded.
 offline=true;r=await run(now+day*2);assert.equal(r.settled,1);assert.equal(r.halves.available,1);assert.equal(r.sources['en.1'].fixtures,'error');assert.equal(r.goal80.n,1);assert.deepEqual(record.p,JSON.parse(locked).p);
 assert.equal(r.backlog.pastDate,0);assert.equal(r.newVerified,1);assert.equal(r.fixtureFeed.state,'unavailable');
 assert.equal(r.resultCoverage.published,2);assert.equal(r.resultCoverage.verified,1);assert.equal(r.resultCoverage.observed,1);assert.equal(r.resultCoverage.missing,1);assert.equal(r.resultCoverage.coverage,.5);assert.equal(r.goal80.n,1);assert.equal(r.coverage,1);
 assert.equal(r.halves.active,false);assert.equal(r.attempts,3);assert.equal(r.scheduleAvailable,false);assert.equal(r.learningReady,false);assert.equal(r.sources['en.1'].scheduled,null);assert.equal(st.rows,undefined);assert.equal(Object.keys(codes).length,5);
 // The server can return a valid CSV with no future dates. Report uncertainty,
 // pause adoption, and do not inflate coverage with a legacy unobserved record.
 offline=false;st.alternates[source].rows.push({...record,key:'en.1|legacy',date:'2026-12-30',score:null});
 r=await run(now+day*3);
 assert(r.scheduleAvailable&&!r.learningReady);assert.equal(r.fixtureFeed.state,'no-future-dates');assert.equal(r.fixtureFeed.futureRows,0);
 assert.equal(r.coverage,1);assert.equal(r.recordedObserved,1);assert.equal(r.unobservedRecords,1);
 assert.equal(r.newVerified,0);assert.equal(r.backlog.future,1);
 assert.equal(r.active,null);assert.equal(r.adaptive.active,null);assert.equal(r.race.active,null);
 assert.deepEqual(record.p,JSON.parse(locked).p);
 missingArchive=true;r=await run(now+day*4);
 assert.equal(r.resultCoverage.complete,false);assert.equal(r.resultCoverage.coverage,null);assert.equal(r.resultCoverage.published,null);assert.equal(r.resultCoverage.byLeague['fr.1'].status,'unavailable');assert.equal(r.resultCoverage.byLeague['en.1'].published,2);assert.equal(r.resultCoverage.byLeague['en.1'].coverage,.5);assert.equal(r.goal80.n,1);
 assert.deepEqual(record.p,JSON.parse(locked).p);
 console.log('PASS published-result coverage, missing predictions, no future or same-day results, incomplete archive');
 console.log('PASS source inventory and age, missing future schedule, unmatched journal records');
 console.log('PASS CSV isolation, pre-day capture, no prices, score validation, snapshot immutability, settlement during fixture outage');
})().catch(e=>{console.error(e);process.exitCode=1;});
