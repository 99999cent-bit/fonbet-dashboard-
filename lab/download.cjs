'use strict';
// Separate setup step. Pinned public CC0 snapshot. replay.cjs checks Git blob IDs.
const fs=require('node:fs');
const {files,ref}=require('./archives.json');
async function load(path){
 const url='https://raw.githubusercontent.com/openfootball/football.json/'+ref+'/'+path;
 for(let i=0;i<3;i++){
  try{
   const r=await fetch(url,{signal:AbortSignal.timeout(25000)});
   if(!r.ok)throw Error('HTTP '+r.status);
   const raw=Buffer.from(await r.arrayBuffer());
   if(raw.length>1000000||!Array.isArray(JSON.parse(raw).matches))throw Error('archive format');
   fs.mkdirSync('archive/'+path.split('/')[0],{recursive:true});
   fs.writeFileSync('archive/'+path,raw,{flag:'wx'});
   return;
  }catch(e){if(i===2)throw Error(path+' '+e.message);await new Promise(r=>setTimeout(r,1500));}
 }
}
(async()=>{
 const paths=Object.keys({...files,...require('./extension.json')});
 for(let i=0;i<paths.length;i+=3)await Promise.all(paths.slice(i,i+3).map(load));
 console.log(paths.length,'pinned archives');
})().catch(e=>{console.error(e);process.exitCode=1;});
