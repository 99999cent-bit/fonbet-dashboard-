/* Offline regression checks: node tests/chat-v36-regression.cjs */
const fs=require('node:fs'),path=require('node:path');
function run36(s){
const checks=[],check=(v,n)=>{if(!v)throw Error(n);checks.push(n)},cut=(a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);if(i<0||j<0)throw Error(a);return s.slice(i,j)};
const name=cut('function chatOpenName(','function chatOpenSeason('),day=cut('function chatMatchDay(','function chatArchiveMatches(');
const age=new Function(day+cut('function chatDataAge(','function chatFormatIssue(')+'return chatDataAge')();
const m={start:Date.parse('2026-12-16T18:00Z')/1000,team1:'Alpha FC',team2:'Beta'};
const old=Date.parse('2026-09-20T00:00Z'),fresh=Date.parse('2026-12-10T00:00Z');
check(age(m,{A:{last:old},B:{last:old},lastLeague:old}).stale,'stale historical scores');
check(!age(m,{A:{last:fresh/1000},B:{last:fresh},lastLeague:fresh}).stale,'seconds and millis age');
const api=new Function(name+cut('function chatApiStrictMatch(','async function chatApiContext(')+'return {chatApiStrictMatch,chatApiRows,chatApiRecent,chatApiXg,chatApiXgSummary,chatApiLineupText};')();
const f={id:1,hid:11,aid:12,lid:99,season:2026,ts:m.start,h:'Alpha',a:'Beta'};
check(api.chatApiStrictMatch(m,f,null),'strict exact fixture');
check(!api.chatApiStrictMatch({...m,team2:'Beta U21'},f,null),'youth mismatch rejected');
check(!api.chatApiStrictMatch({...m,start:m.start+3600},f,null),'kickoff mismatch rejected');
const raw=[{fixture:{id:5,timestamp:m.start-86400,status:{short:'FT'}},teams:{home:{id:11,name:'Alpha'},away:{id:12,name:'Beta'}},league:{id:99,season:2026},score:{fulltime:{home:2,away:1}}},{fixture:{id:6,timestamp:m.start-172800,status:{short:'AET'}},teams:{home:{id:11,name:'Alpha'},away:{id:12,name:'Beta'}},league:{id:99,season:2026},score:{fulltime:{home:3,away:2}}}];
const rs=api.chatApiRows(raw,99,2026);
check(rs.length===2&&rs[0].score.ft[0]===2&&!rs[1].score,'exclude extra time results');
check(api.chatApiRows(raw,98,2026).length===0,'wrong league rejected');
check(api.chatApiRecent(rs,11,m.start).length===1,'only completed pre-match records');
const xg=(h,a)=>[{team:{id:11},statistics:[{type:'expected_goals',value:h}]},{team:{id:12},statistics:[{type:'expected_goals',value:a}]}];
check(api.chatApiXg(xg('1.50',.7),11,12).h===1.5,'xG parsed');
check(api.chatApiXg(xg(null,0),11,12)===null,'missing xG not converted to zero');
check(api.chatApiXg(xg(0,0),11,12).a===0,'real zero xG retained');
check(api.chatApiXg(xg('abc',2),11,12)===null,'invalid xG rejected');
const q=api.chatApiXgSummary([rs[0]],12,new Map([[5,{h:1.5,a:.7}]]));check(q.n===1&&q.xgf===.7&&q.gf===1,'away xG correctly oriented');
const pr=new Function(cut('function chatProspectiveSample(','function chatProspectiveHtml(')+'return {chatProspectiveSample,chatProspectiveMetrics};')();
const a={mid:'1',prov:'chat',sk:'football',via:'fonbet',resultVerified:true,verifiedAt:300,final:'2:1',snapshot:{at:100,evaluation:{v:1,identity:'fixture-1',start:200,prob:[.5,.3,.2]}}};
check(pr.chatProspectiveSample([a,{...a,snapshot:{...a.snapshot,at:110}}]).length===1,'one pre-match prediction per event');
check(pr.chatProspectiveSample([{...a,via:'manual'}]).length===0,'manual results excluded');
check(pr.chatProspectiveSample([{...a,snapshot:{...a.snapshot,at:200}}]).length===0,'post-start forecast excluded');
check(pr.chatProspectiveMetrics(pr.chatProspectiveSample([a])).n===1,'1X2 scoring');
check(pr.chatProspectiveMetrics([]).brier===null,'empty prospective history');
return checks;
}
const s=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'),checks=run36(s);console.log(checks.join('\n')+'\n'+checks.length+' checks passed');
