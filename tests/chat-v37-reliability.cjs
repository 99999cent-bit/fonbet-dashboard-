/* Offline regression checks: node tests/chat-v37-reliability.cjs */
const fs=require('node:fs'),path=require('node:path');
async function run37(s){
  const checks=[],check=(v,n)=>{if(!v)throw Error(n);checks.push(n)},cut=(a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);if(i<0||j<0)throw Error(a);return s.slice(i,j)};
  const cache=new Function(cut('const memo =','const WCODE')+'return {cached,memo,memoPending,boundedRequest};')();
  let called=0;
  const [a,b]=await Promise.all([cache.cached('same',500,async()=>++called),cache.cached('same',500,async()=>++called)]);
  check(a===1&&b===1&&called===1,'concurrent API requests deduplicated');
  check(await cache.cached('same',500,async()=>++called)===1,'valid cached result reused');
  cache.memo.set('future',{at:Date.now()+10000,v:99});
  check(await cache.cached('future',500,async()=>3)===3,'future cache timestamp rejected');
  try{await cache.cached('failure',500,async()=>{throw Error('offline')});}catch(e){}
  check(await cache.cached('failure',500,async()=>4)===4&&cache.memoPending.size===0,'failed API request retried, pending entry cleared');
  await Promise.all(Array.from({length:450},(_,i)=>cache.cached('item'+i,500,async()=>i)));
  check(cache.memo.size===400,'cache memory bounded');
  let aborted=false;
  try{await cache.boundedRequest(signal=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(Error('timeout'));},{once:true})),5);}catch(e){}
  check(aborted,'request timeout aborts network operation');
  const parse=new Function(cut('function afbResponse(','async function afbGet(')+cut('function afbFixtureRows(','async function afbDayList(')+cut('function afbFixtureDays(','async function afbFind(')+'return {afbResponse,afbFixtureRows,afbFixtureDays};')();
  const throws=fn=>{try{fn();return false;}catch(e){return true;}};
  check(throws(()=>parse.afbResponse({response:[]},503)),'HTTP outage rejected');
  check(throws(()=>parse.afbResponse({errors:{limit:'limit'},response:[]},200)),'provider error rejected');
  check(throws(()=>parse.afbResponse({_raw:'bad'},200)),'malformed provider payload rejected');
  check(parse.afbResponse({errors:[],response:[]},200).length===0,'valid empty result accepted');
  const m={team1:'Alpha FC',team2:'Beta',start:Date.parse('2026-12-16T00:10Z')/1000},f={id:1,hid:11,aid:12,lid:99,season:2026,ts:m.start,h:'Alpha',a:'Beta'};
  check(parse.afbFixtureDays(m.start).join(',')==='2026-12-15,2026-12-16','midnight UTC boundary checked');
  check(parse.afbFixtureDays(m.start+3600).length===1,'single date away from midnight');
  check(parse.afbFixtureRows([null,{}, {fixture:{id:0,timestamp:m.start},teams:{home:{id:11,name:'Alpha'},away:{id:12,name:'Beta'}},league:{id:99,season:2026}}]).length===0,'invalid fixture rows rejected');
  const pick=new Function(cut('function chatOpenName(','function chatOpenSeason(')+cut('function chatApiStrictMatch(','function chatApiRows(')+'return chatApiFindStrict;')();
  check(pick(m,[f],null)?.id===1,'unique fixture matched');
  check(pick(m,[f,{...f,id:2}],null)===null,'ambiguous fixture rejected');
  check(pick(m,[f,{...f}],null)?.id===1,'identical duplicate fixture collapsed');
  check(pick(m,[f,{...f,lid:88}],null)===null,'conflicting duplicate fixture rejected');
  check(pick(m,[{...f,a:'Beta U21'}],null)===null,'youth/reserve confusion rejected');
  const audit=new Function(cut('function chatSourceAudit(','function chatCompareSources(')+cut('function chatMergeSourceEvidence(','function chatIndependentStats(')+'return chatMergeSourceEvidence;')();
  const base={src:'openfootball',league:'x',lh:1.6,la:1.1,checkedSources:['OpenFootball'],auditRows:[{t:1,h:'alpha',a:'beta',x:2,y:1}]};
  const api={...base,src:'apifb'};
  const ok=audit(base,api);
  check(ok.checkedSources.length===2&&ok.sourceAudits[0].overlap===1&&!ok.sourceConflict,'matching sources recorded');
  check(audit(base,{...api,auditRows:[{...api.auditRows[0],x:3}]}).sourceConflict,'score conflict blocks model');
  check(audit(base,{...api,lh:3}).sourceConflict,'large parameter discrepancy recorded');
  check(audit(base,{...api,cupPreview:true})===base,'cup and league not mixed');
  check(audit(base,{...api,league:'y'})===base,'different leagues not mixed');
  check(audit(base,{...api,auditRows:[]}).sourceAudits[0].overlap===0,'no overlap explicitly recorded');
  check(audit({...base,sourceConflict:true},api).sourceConflict,'existing conflict preserved');
  return checks;
}
run37(fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8')).then(checks=>console.log(checks.join('\n')+'\n'+checks.length+' checks passed')).catch(e=>{console.error(e);process.exitCode=1;});
