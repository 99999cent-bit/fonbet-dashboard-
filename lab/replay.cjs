'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{createInterface}=require('node:readline');
const archive=require('./archives.json');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const leagues=['en.1','de.1','fr.1','it.1','es.1'];
function matches(league,extension=false){
 const rows=[],ids=new Set();
 for(const [path,sha] of Object.entries(extension?{...archive.files,...require('./extension.json')}:archive.files).filter(([p])=>p.endsWith('/'+league+'.json'))){
  const raw=fs.readFileSync('archive/'+path);
  assert.equal(crypto.createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex'),sha,path);
  const season=+path.slice(0,4);let n=0;
  for(const g of JSON.parse(raw).matches){
   if(!g.score||!Object.keys(g.score).length)continue;
   const ft=Array.isArray(g.score)?g.score:g.score.ft;
   assert(Array.isArray(ft)&&ft.length===2&&ft.every(x=>Number.isInteger(x)&&x>=0&&x<=20));
   const {date,team1,team2}=g;
   assert(team1&&team2&&team1!==team2&&new Date(date).toISOString().slice(0,10)===date);
   const id=JSON.stringify([date,team1,team2]);
   assert(!ids.has(id));ids.add(id);n++;
   rows.push({date,team1,team2,score:{ft},season});
  }
  const expected=season===2026?({de:36,en:50,it:50,es:69,fr:45})[league.slice(0,2)]:league==='fr.1'&&season===2025?305:league==='fr.1'&&season===2019?279:league==='de.1'||(league==='fr.1'&&season>=2023)?306:league==='it.1'&&season===2024?370:380;
  assert.equal(n,expected,path);
 }
 return rows.sort((a,b)=>a.date.localeCompare(b.date)||a.team1.localeCompare(b.team1));
}
async function replay(league,dir,extension=false){
 const games=matches(league,extension);
 const child=spawn('python3',['lab/offline.py'],{stdio:['pipe','pipe','inherit']});
 const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
 const done=new Promise(resolve=>child.once('close',code=>resolve(code)));
 const file=dir+'/'+league+'.jsonl',fd=fs.openSync(file,'wx');
 let cursor=0,total=0;
 try{
  for(let i=0;i<games.length;){
   const date=games[i].date, batch=[];
   while(i<games.length&&games[i].date===date)batch.push(games[i++]);
   if(date<(extension?'2026-07-01':'2016-07-01'))continue;
   const previous=[];
   while(cursor<games.length&&Date.parse(games[cursor].date)<=Date.parse(date)-172800000){
    const {date:d,team1,team2,score}=games[cursor++];
    previous.push({date:d,team1,team2,score});
   }
   const targets=batch.map(r=>[r.team1,r.team2]);
   child.stdin.write(JSON.stringify({date,league,previous,targets})+'\n');
   const line=await lines.next();assert(!line.done,'forecast failed');
   const predictions=JSON.parse(line.value);
   assert.equal(predictions.length,targets.length);
   fs.writeSync(fd,JSON.stringify({date,league,targets,predictions})+'\n');
   fs.fsyncSync(fd);total+=predictions.length;
  }
 }finally{child.stdin.end();fs.closeSync(fd);}
 const code=await done;
 assert.equal(code,0);
 const seal=digest(fs.readFileSync(file));
 fs.writeFileSync(file+'.sha256',seal,{flag:'wx'});
 console.log(league,total,seal);
}
module.exports={matches,leagues,digest,replay};
if(require.main===module){
 const dir=process.argv[2]||'sealed';fs.mkdirSync(dir,{recursive:true});
 Promise.all(leagues.map(l=>replay(l,dir,process.argv[3]==='next'))).catch(e=>{console.error(e);process.exitCode=1;});
}
