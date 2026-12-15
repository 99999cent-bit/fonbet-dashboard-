/* Node >=18. Run from repository root: node tests/chat-v32-backtest.cjs
   Chronological development and next-season test, OpenFootball public domain.
   All five candidate methods are recorded; no future match results enter a fit. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const s=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const cut=(a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);if(i<0||j<0)throw Error('Missing function '+a);return s.slice(i,j);};
const f=new Function(cut('function chatOpenName(','function chatOpenSeason(')+cut('// v3: date-safe','const chatLigaCache=')+'return {chatLeagueFit,chatJoint,chatMixDist,chatJointThree};')();
const specs=[
  [
    "en.1",
    "f62b11dfaf06cffd1236c2777caebb880a0cfea1",
    "504f2e732fbc3c9caeb98e4382b13b094453b840",
    "41e223ee5954e6b634beb4bc70d7188b3183c665"
  ],
  [
    "de.1",
    "2c41078e751d914f24bfe7e55c5567cea70a4aee",
    "9921b1d8485429913ff6d161500beb519d8b0e51",
    "320994ff4b376c0aa7abe7929f9b9740cfc0eff5"
  ],
  [
    "fr.1",
    "a5c5c479bd14c4581931219a41687d9938e4dc1e",
    "8bc6ec90c62fa423386ec60473cfa6236419a636",
    "b6eec1251b125725d32efe85c8a969b68765d26a"
  ],
  [
    "it.1",
    "674079696d1298ce45abab6a1f8953d0675b995f",
    "5c1cb89a7b676eee1db06d79b65773220b599e96",
    "00c57db6aa94737d6f965a67d1b89de58fcf3746"
  ],
  [
    "es.1",
    "a9d391f61af872bb9f456951d2f71f10d9e10704",
    "775505b9e30785ecca8a9070345cecaf1bc03660",
    "ca95ceb8861f8f1ae876eb066e71148ff773425b"
  ]
];
const seasons=['2023-24','2024-25','2025-26'];
async function load(sha){
  const res=await fetch('https://api.github.com/repos/openfootball/football.json/git/blobs/'+sha,{headers:{Accept:'application/vnd.github+json','User-Agent':'chat-v32-backtest'}});
  if(!res.ok)throw Error('OpenFootball HTTP '+res.status);
  const d=await res.json(),buf=Buffer.from(d.content,'base64');
  if(crypto.createHash('sha1').update('blob '+buf.length+'\0').update(buf).digest('hex')!==sha)throw Error('Blob integrity mismatch');
  return JSON.parse(buf.toString('utf8')).matches;
}
(async()=>{for(const [league,...shas] of specs){
  const rows=await Promise.all(shas.map(load));
  for(let t=1;t<=2;t++){
    const all=[...rows[t-1],...rows[t]],metrics=Array.from({length:5},()=>({b:0,l:0,g:0}));let n=0;
    for(const m of rows[t].filter(x=>x.score?.ft&&x.date>=(t===1?'2024-10-01':'2025-10-01'))){
      const fits=[90,180,360].map(h=>f.chatLeagueFit(all,[m.team1,m.team2],m.date,h));if(fits.some(x=>!x))continue;
      const ds=[f.chatJoint(fits[1].lh,fits[1].la),f.chatJoint(fits[1].lh,fits[1].la,fits[1].rho),f.chatMixDist(fits,[.25,.5,.25],false),f.chatMixDist(fits,[.25,.5,.25],true),f.chatMixDist(fits,[0,.5,.5],true)];
      const [x,y]=m.score.ft,z=x>y?0:x===y?1:2;n++;
      ds.forEach((v,i)=>{const p=f.chatJointThree(v);metrics[i].b+=p.reduce((a,q,j)=>a+(q-(j===z?1:0))**2,0)/3;metrics[i].l-=Math.log(p[z]);metrics[i].g-=Math.log(Math.max(1e-12,v.find(c=>c[0]===x&&c[1]===y)?.[2]||0));});
    }
    console.log(JSON.stringify({league,season:seasons[t],n,metrics:metrics.map(m=>({b:m.b/n,l:m.l/n,g:m.g/n})),shas}));
  }
}})().catch(e=>{console.error(e);process.exitCode=1;});
