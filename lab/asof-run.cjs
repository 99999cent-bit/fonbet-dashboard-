'use strict';
// A controller sends time-filtered rows to the sandbox. Never give it a path
// or a handle to the archive. Persist each batch before advancing the date.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {spawn,execFileSync}=require('node:child_process'),{createInterface}=require('node:readline');
const {load,history,groups}=require('./asof-source.cjs'),{hash,plan}=require('./asof-download.cjs');
const stages=['train','validation','final'];
function partition(year){return year<2022?'train':year<2024?'validation':'final';}
function select(rows,kind,l,stage){
 const begin=kind==='csv'?2020:plan[l][0]+1;
 return rows.filter(r=>r.season>=begin&&partition(r.season)===stage);
}
function freeze(path){
 const digest=hash(fs.readFileSync(path));
 fs.writeFileSync(path+'.sha256',digest,{flag:'wx'});
 console.log('SEALED',path,digest);
 return digest;
}
function read(path){
 const bytes=fs.readFileSync(path);
 assert.equal(hash(bytes),fs.readFileSync(path+'.sha256','utf8'));
 return bytes.toString();
}
function save(path,o){
 fs.writeFileSync(path,JSON.stringify(o),{flag:'wx'});freeze(path);
}
async function replay(kind,l,rows,stage,dir){
 const base=dir+'/'+l+'-',file=base+stage+'.jsonl',fd=fs.openSync(file,'wx');
 const lock=kind==='csv'||stage==='train'?null:JSON.parse(read(base+(stage==='validation'?'train':'validation')+'.lock'));
 const child=spawn('python3',['lab/offline.py','asof'],{stdio:['pipe','pipe','inherit']});
 const done=new Promise(resolve=>child.once('close',code=>resolve(code)));
 const it=createInterface({input:child.stdout})[Symbol.asyncIterator]();
 const games=select(rows,kind,l,stage);assert(games.length);
 try{
  for(let i=0;i<games.length;){
   const {date,season}=games[i],batch=[];
   while(i<games.length&&games[i].date===date)batch.push(games[i++]);
   const past=history(rows,date,season,kind),targets=batch.map(g=>[g.team1,g.team2]);
   const input=JSON.stringify({date,kind,past,targets,lock:lock&&{factor:lock.factor,weight:lock.weight}});
   child.stdin.write(input+'\n');
   const line=await it.next();assert(!line.done,'offline model stopped: '+l+' '+date);
   const predictions=JSON.parse(line.value);assert.equal(predictions.length,targets.length);
   const latest=past.length?Math.max(...past.map(r=>r.at)):null;
   assert(latest===null||latest<Date.parse(date));
   const b=Buffer.from(JSON.stringify({date,ids:batch.map(r=>r.id),n:past.length,latest,input:hash(input),predictions})+'\n');
   assert.equal(fs.writeSync(fd,b),b.length);
   fs.fsyncSync(fd);
  }
 }finally{child.stdin.end();fs.closeSync(fd);}
 assert.equal(await done,0);freeze(file);
}
async function run(kind){
 assert(['csv','liga'].includes(kind));
 const dir='sealed-'+kind;fs.mkdirSync(dir);
 const manifest=JSON.parse(fs.readFileSync((kind==='csv'?'csv':'asof')+'-input/manifest.json'));
 save(dir+'/sources.json',manifest);
 const leagues=groups(kind),rows=leagues.map(l=>load(kind,l));
 const keys=['index.html','market-math.js','lab/forecast.cjs','lab/offline.py',...fs.readdirSync('lab').filter(k=>k.startsWith('asof-')).sort().map(k=>'lab/'+k)];
 save(dir+'/design.json',{stages,leagues,code:Object.fromEntries(keys.map(k=>[k,hash(fs.readFileSync(k))]))});
 for(const stage of stages){
  for(let i=0;i<leagues.length;i+=2)await Promise.all(leagues.slice(i,i+2).map((l,j)=>replay(kind,l,rows[i+j],stage,dir)));
  execFileSync(process.execPath,['lab/asof-grade.cjs',kind,stage],{stdio:'inherit'});
 }
 execFileSync(process.execPath,['lab/asof-grade.cjs',kind,'report'],{stdio:'inherit'});
}
module.exports={select,read,save,freeze,stages,replay};
if(require.main===module)run(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1;});
