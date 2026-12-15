/* Node 18+, run: node tests/chat-backtest.cjs. Public historical data pinned by Git blob SHA. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const s=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const cut=(a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);if(i<0||j<0)throw Error('Missing function '+a);return s.slice(i,j);};
const f=new Function(cut('function chatOpenName(','function chatOpenSeason(')+cut('function lamFrom(','function statLambdas(')+cut('// v3: date-safe','const chatLigaCache=')+'return {chatOpenName,lamFrom,chatLeagueFit,chatThreeWay};')();
const specs=[
 ['en.1','504f2e732fbc3c9caeb98e4382b13b094453b840','41e223ee5954e6b634beb4bc70d7188b3183c665'],
 ['de.1','9921b1d8485429913ff6d161500beb519d8b0e51','320994ff4b376c0aa7abe7929f9b9740cfc0eff5'],
 ['fr.1','8bc6ec90c62fa423386ec60473cfa6236419a636','b6eec1251b125725d32efe85c8a969b68765d26a']
];
async function load(sha){
 const res=await fetch('https://api.github.com/repos/openfootball/football.json/git/blobs/'+sha,{headers:{Accept:'application/vnd.github+json','User-Agent':'chat-model-backtest'}});
 if(!res.ok)throw Error('OpenFootball HTTP '+res.status);
 const d=await res.json(),buf=Buffer.from(d.content,'base64');
 const got=crypto.createHash('sha1').update('blob '+buf.length+'\0').update(buf).digest('hex');
 if(got!==sha)throw Error('Blob integrity mismatch');return JSON.parse(buf.toString('utf8')).matches;
}
function oldFit(rows,names,day){
 const h=f.chatOpenName(names[0]),a=f.chatOpenName(names[1]);if(!h||!a||h===a)return null;
 if(rows.filter(x=>x.date===day&&f.chatOpenName(x.team1)===h&&f.chatOpenName(x.team2)===a).length!==1)return null;
 const seen=new Set(),past=rows.filter(x=>{if(x.date>=day||!Array.isArray(x.score?.ft)||x.score.ft.length!==2||!x.score.ft.every(n=>Number.isInteger(n)&&n>=0&&n<=20))return false;
 const k=x.date+'|'+x.team1+'|'+x.team2;if(seen.has(k))return false;seen.add(k);return true;}).sort((x,y)=>y.date.localeCompare(x.date));
 const form=n=>{const z={n:0,gf:0,ga:0};for(const x of past){const home=f.chatOpenName(x.team1)===n,away=f.chatOpenName(x.team2)===n;if(!home&&!away)continue;z.n++;z.gf+=x.score.ft[home?0:1];z.ga+=x.score.ft[home?1:0];if(z.n===10)break;}return z;};
 const A=form(h),B=form(a);if(A.n<5||B.n<5||past.length<20)return null;
 const avg={h:past.reduce((v,x)=>v+x.score.ft[0],0)/past.length,a:past.reduce((v,x)=>v+x.score.ft[1],0)/past.length};
 return avg.h>0&&avg.a>0?f.lamFrom(A,B,avg):null;
}
(async()=>{for(const [league,prevSha,curSha] of specs){
 const [prev,cur]=await Promise.all([load(prevSha),load(curSha)]);let n=0,bs=0,bo=0,ls=0,lo=0;
 for(const m of cur.filter(x=>x.score?.ft&&x.date>='2025-10-01')){
  const names=[m.team1,m.team2],nm=f.chatLeagueFit([...prev,...cur],names,m.date),om=oldFit(cur,names,m.date);if(!nm||!om)continue;
  const p=f.chatThreeWay(nm.lh,nm.la),q=f.chatThreeWay(om.lh,om.la),[x,y]=m.score.ft,z=x>y?0:x===y?1:2;
  n++;bs+=p.reduce((v,k,i)=>v+(k-(i===z?1:0))**2,0)/3;bo+=q.reduce((v,k,i)=>v+(k-(i===z?1:0))**2,0)/3;ls-=Math.log(p[z]);lo-=Math.log(q[z]);
 }
 console.log(JSON.stringify({league,n,newBrier:bs/n,oldBrier:bo/n,newLogLoss:ls/n,oldLogLoss:lo/n}));
}})().catch(e=>{console.error(e);process.exitCode=1;});
