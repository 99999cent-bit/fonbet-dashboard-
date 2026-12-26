'use strict';
// A separate source. A match date alone is not evidence that the file existed then.
const fs=require('node:fs'),{hash}=require('./asof-download.cjs'),{codes}=require('../scripts/chat-csv.cjs');
async function collect(code,year){
 const file=String(year).slice(-2)+String(year+1).slice(-2)+'/'+code+'.csv';
 const url='https://www.football-data.co.uk/mmz4281/'+file;
 const r=await fetch(url,{headers:{'User-Agent':'fonbet-dashboard-open-research/3.24'},signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 const b=Buffer.from(await r.arrayBuffer());
 if(!b.length||b.length>6000000)throw Error('Unexpected size');
 const stamp=r.headers.get('last-modified'),date=Date.parse(stamp);
 const at=Number.isFinite(date)&&date<=Date.now()&&date>Date.UTC(year,6,1)?date:null;
 const k=code+'-'+year;
 fs.writeFileSync('csv-input/'+k+'.csv',b,{flag:'wx'});
 console.log('CSV-STAMP',k,b.length,stamp,b.toString('latin1').split('\n')[0].split(',').filter(x=>['HO','AO','HF','AF','HC','AC','HS','AS','HY','AY','HR','AR','HST','AST'].includes(x)).length);
 return {file,at,sha256:hash(b)};
}
async function main(){
 fs.mkdirSync('csv-input');
 const sources={};
 for(const c of Object.values(codes)){
  for(let y=2018;y<=2025;y++){
   try{sources[c+'-'+y]=await collect(c,y);}catch(e){console.error(c,y,e.message);sources[c+'-'+y]={error:e.message};}
   await new Promise(r=>setTimeout(r,450));
  }
 }
 fs.writeFileSync('csv-input/manifest.json',JSON.stringify(sources),{flag:'wx'});
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
