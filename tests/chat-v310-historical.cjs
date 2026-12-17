/* Reproduce the 2026-12-17 retrospective audit using frozen OpenFootball blobs.
 * Node 22+, network to api.github.com required. Run node tests/chat-v310-historical.cjs
 */
const fs=require('node:fs'),path=require('node:path');
const s=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const cut=(a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);if(i<0||j<0)throw Error(a);return s.slice(i,j);};
const lib=new Function('setTimeout',cut('function chatOpenName(','function chatOpenSeason(')+cut('function chatPastRows(','function chatJointMarket(')+cut('/* Historical replay:','function chatProspectiveSample(')+'return {chatBlindDataset,chatBlindClean,chatBlindForecastOne,chatBlindForecasts,chatBlindReveal,chatBlindMetrics};')(setTimeout);

const crypto=require('node:crypto');
const sha={
  "2024-25/en.1.json": "504f2e732fbc3c9caeb98e4382b13b094453b840",
  "2024-25/de.1.json": "9921b1d8485429913ff6d161500beb519d8b0e51",
  "2025-26/en.1.json": "41e223ee5954e6b634beb4bc70d7188b3183c665",
  "2026-27/en.1.json": "60e281f0fcc51cfca1a901353666a688cf62a8ba",
  "2025-26/de.1.json": "320994ff4b376c0aa7abe7929f9b9740cfc0eff5",
  "2026-27/de.1.json": "c8696353819299a131f8041513f8c50ee28522a2",
  "2025-26/fr.1.json": "b6eec1251b125725d32efe85c8a969b68765d26a",
  "2026-27/fr.1.json": "ac75f05d04f914b95d2e70d7e267fd43c32e5d4f",
  "2025-26/it.1.json": "00c57db6aa94737d6f965a67d1b89de58fcf3746",
  "2026-27/it.1.json": "6b8e10596db7df51f98cd81bb4ea03304e784a1f",
  "2025-26/es.1.json": "ca95ceb8861f8f1ae876eb066e71148ff773425b",
  "2026-27/es.1.json": "daf0d8a5ff04578b06ca32927bfcb6609e50797c",
  "2024-25/fr.1.json": "8bc6ec90c62fa423386ec60473cfa6236419a636",
  "2024-25/it.1.json": "5c1cb89a7b676eee1db06d79b65773220b599e96",
  "2024-25/es.1.json": "775505b9e30785ecca8a9070345cecaf1bc03660"
};
async function load(file){
 const r=await fetch('https://api.github.com/repos/openfootball/football.json/git/blobs/'+sha[file],{headers:{'Accept':'application/vnd.github+json','User-Agent':'chat-v310-audit'},signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('HTTP '+r.status+' '+file);
 const x=await r.json(),raw=Buffer.from(x.content,'base64');
 if(crypto.createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex')!==sha[file])throw Error('SHA mismatch');
 return JSON.parse(raw.toString()).matches;
}
(async()=>{for(const season of ['2025-26','2026-27']){
 let all=[],completed=0;const year=+season.slice(0,4),prev=(year-1)+'-'+String(year).slice(-2);
 for(const league of ['en.1','de.1','fr.1','it.1','es.1']){
  const [before,current]=await Promise.all([load(prev+'/'+league+'.json'),load(season+'/'+league+'.json')]);
  const d=lib.chatBlindDataset(before,current,'2026-12-17');
  const o=await lib.chatBlindForecasts(d.schedule,d.history,league),rows=lib.chatBlindReveal(o.sealed,d.truth);
  completed+=d.completed;all.push(...rows);console.log(JSON.stringify({season,league,completed:d.completed,last:d.last,...lib.chatBlindMetrics(rows)}));
 }
 console.log(JSON.stringify({season,completed,...lib.chatBlindMetrics(all)}));
}})().catch(e=>{console.error(e);process.exitCode=1;});
