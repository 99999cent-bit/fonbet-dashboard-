'use strict';
// Separate acquisition. The model never reads the archive or receives this code.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const plan={bl1:[2010,2025],bl2:[2013,2025]};
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
async function get(league,season){
 const url='https://api.openligadb.de/getmatchdata/'+league+'/'+season;
 let last;
 for(let i=0;i<3;i++){
  try{
   const r=await fetch(url,{headers:{'User-Agent':'fonbet-dashboard-open-research/3.24'},signal:AbortSignal.timeout(25000)});
   if(!r.ok)throw Error('HTTP '+r.status);
   const b=Buffer.from(await r.arrayBuffer()),a=JSON.parse(b);
   assert(b.length<=8000000&&Array.isArray(a)&&a.length, 'missing season '+league+' '+season);
   return b;
  }catch(e){last=e;await new Promise(r=>setTimeout(r,1500*(i+1)));}
 }
 throw last;
}
async function main(){
 fs.mkdirSync('asof-input');
 const sources={};
 for(const [l,[start,end]] of Object.entries(plan)){
  for(let y=start;y<=end;y++){
   const k=l+'-'+y,b=await get(l,y),a=JSON.parse(b);
   sources[k]=hash(b);
   fs.writeFileSync('asof-input/'+k+'.json',b,{flag:'wx'});
   console.log('INVENTORY',k,a.length,a.filter(r=>r.matchIsFinished).length,a.filter(r=>r.lastUpdateDateTime).length,a[0].lastUpdateDateTime,a[0].matchDateTimeUTC,[...new Set(a.flatMap(r=>r.matchResults?.map(g=>g.resultTypeID)))],sources[k]);
   await new Promise(r=>setTimeout(r,500));
  }
 }
 fs.writeFileSync('asof-input/manifest.json',JSON.stringify(sources),{flag:'wx'});
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={hash,plan};
