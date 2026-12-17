/* Reproduce the frozen OpenFootball audit. Node 22+, network to api.github.com required.
 * Archive files are fetched by immutable Git blob SHA, not the current branch.
 * Run: node tests/chat-v39-historical.cjs
 */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const s=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const cut=(a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);if(i<0||j<0)throw Error(a);return s.slice(i,j);};
const lib=new Function(cut('function chatOpenName(','function chatOpenSeason(')+cut('function chatPastRows(','function chatJointMarket(')+'return {chatPastRows,chatModelBundle,chatForecastDist,chatJointThree,chatJoint};')();
const sha={
  "2025-26/en.1.json": "41e223ee5954e6b634beb4bc70d7188b3183c665",
  "2026-27/en.1.json": "60e281f0fcc51cfca1a901353666a688cf62a8ba",
  "2025-26/de.1.json": "320994ff4b376c0aa7abe7929f9b9740cfc0eff5",
  "2026-27/de.1.json": "c8696353819299a131f8041513f8c50ee28522a2",
  "2025-26/fr.1.json": "b6eec1251b125725d32efe85c8a969b68765d26a",
  "2026-27/fr.1.json": "ac75f05d04f914b95d2e70d7e267fd43c32e5d4f",
  "2025-26/it.1.json": "00c57db6aa94737d6f965a67d1b89de58fcf3746",
  "2026-27/it.1.json": "6b8e10596db7df51f98cd81bb4ea03304e784a1f",
  "2025-26/es.1.json": "ca95ceb8861f8f1ae876eb066e71148ff773425b",
  "2026-27/es.1.json": "daf0d8a5ff04578b06ca32927bfcb6609e50797c"
};
async function load(file){
  const r=await fetch('https://api.github.com/repos/openfootball/football.json/git/blobs/'+sha[file],{headers:{'Accept':'application/vnd.github+json','User-Agent':'chat-v39-audit'},signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('HTTP '+r.status+' '+file);
  const x=await r.json(),raw=Buffer.from(x.content,'base64');
  if(crypto.createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex')!==sha[file])throw Error('SHA mismatch');
  return JSON.parse(raw.toString()).matches;
}
async function run(){
 const result=[];
 for(const league of ['en.1','de.1','fr.1','it.1','es.1']){
  const [prev,cur]=await Promise.all([load('2025-26/'+league+'.json'),load('2026-27/'+league+'.json')]),rows=[...prev,...cur];
  const done=cur.filter(r=>r.score?.ft&&r.date<='2026-12-17'),all=[];
  for(const r of done){
    const S=lib.chatModelBundle(rows,[r.team1,r.team2],r.date,league);
    if(!S||!S.variants||S.A.restDays>45||S.B.restDays>45||(Date.parse(r.date)-S.lastLeague)/864e5>35)continue;
    const F=lib.chatForecastDist(S,{sportKey:'football',status:'upcoming'},{rem:1});
    const y=r.score.ft[0]>r.score.ft[1]?0:r.score.ft[0]===r.score.ft[1]?1:2;
    all.push({date:r.date,p:lib.chatJointThree(F.dist),q:lib.chatJointThree(lib.chatJoint(S.avg.h,S.avg.a)),b:lib.chatJointThree(lib.chatJoint(S.lh,S.la)),y});
  }
  const metrics=k=>({brier:all.reduce((a,r)=>a+r[k].reduce((z,p,i)=>z+(p-(i===r.y?1:0))**2,0)/3,0)/all.length,logLoss:all.reduce((a,r)=>a-Math.log(r[k][r.y]),0)/all.length});
  result.push({league,finished:done.length,eligible:all.length,from:all[0]?.date,to:all.at(-1)?.date,ensemble:metrics('p'),baseline:metrics('q'),poisson:metrics('b')});
 }
 console.log(JSON.stringify(result,null,2));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
