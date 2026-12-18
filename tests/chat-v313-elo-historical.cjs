const fs=require('fs'),path=require('path');const {lib}=require('../scripts/chat-learning.cjs');
const directory=process.env.CHAT_ARCHIVE_DIR;if(!directory)throw Error('Set CHAT_ARCHIVE_DIR to a separate archive directory');
const leagues=['en.1','de.1','fr.1','it.1','es.1'];
const load=(season,league)=>JSON.parse(fs.readFileSync(path.join(directory,season+'_'+league+'.json'))).matches;
const prev=s=>(+s.slice(0,4)-1)+'-'+s.slice(2,4);
function elo(past,h,a,date){
  const cutoff=Date.parse(date),scores={},get=t=>scores[t]??1500,names=new Set(),games=past.filter(r=>Date.parse(r.date)<cutoff&&cutoff-Date.parse(r.date)<=540*864e5&&lib.chatBlindScore(r)),groups=new Map();
  let sw=0,sd=0;
  for(const g of games){const arr=groups.get(g.date)||[];arr.push(g);groups.set(g.date,arr);let w=Math.pow(2,-(cutoff-Date.parse(g.date))/(240*864e5));sw+=w;sd+=w*(g.score.ft[0]===g.score.ft[1]);}
  const E=x=>1/(1+Math.pow(10,-x/400));
  for(const [d,rs] of [...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){
    const changes={};for(const r of rs){const [x,y]=r.score.ft;names.add(r.team1);names.add(r.team2);const delta=(x>y?1:x<y?0:.5)-E(get(r.team1)-get(r.team2)+65);
      const margin=Math.min(1.7,1+.12*Math.max(0,Math.abs(x-y)-1)),change=24*margin*delta;changes[r.team1]=(changes[r.team1]||0)+change;changes[r.team2]=(changes[r.team2]||0)-change;}
    for(const [t,x] of Object.entries(changes))scores[t]=get(t)+x;
  }
  if(!names.has(h)||!names.has(a)||games.length<80)return null;
  const z=get(h)-get(a)+65,win=E(z),draw=Math.max(.12,Math.min(.36,((sd+10*.25)/(sw+10))*Math.exp(-Math.abs(z)/800)));
  return [(1-draw)*win,draw,(1-draw)*(1-win)];
}
const metrics=(r,weight)=>{let b=0,l=0,c=0;for(const x of r){const p=x.p.map((p,i)=>(1-weight)*p+weight*x.elo[i]),y=x.y;c+=+(p.indexOf(Math.max(...p))===y);b+=p.reduce((s,v,i)=>s+(v-+(i===y))**2,0)/3;l-=Math.log(p[y]);}return{n:r.length,correct:c,accuracy:c/r.length,brier:b/r.length,logLoss:l/r.length};};
function collect(season){let all=[];
 for(const league of leagues){const d=lib.chatBlindDataset(load(prev(season),league),load(season,league),'2026-12-17');let n=0;
 for(const target of d.schedule){const truth=d.truth.get(target.key);if(!truth)continue;const past=d.history.filter(x=>x.date<target.date),f=lib.chatBlindForecastOne(past,target,league);if(f.skip)continue;const ep=elo(past,target.h,target.a,target.date);if(!ep)continue;let [x,y]=truth;
 all.push({p:f.p,elo:ep,y:x>y?0:x===y?1:2,league});n++;}
 console.log(season,league,n);}
 return all;}
const action=process.argv[2];if(action==='train'){const a=collect('2024-25'),weights=[0,.1,.2,.3,.4,.5,.6,.7,.8,.9,1],w=weights.map(w=>({w,...metrics(a,w)})).sort((a,b)=>a.logLoss-b.logLoss)[0].w;fs.writeFileSync(path.join(directory,'frozen-elo.json'),JSON.stringify({w,metrics:metrics(a,w),baseline:metrics(a,0)},null,2),{flag:'wx'});console.log('RESULT',JSON.stringify({w,metrics:metrics(a,w),baseline:metrics(a,0)}));}
else if(action==='test'){const {w}=JSON.parse(fs.readFileSync(path.join(directory,'frozen-elo.json')));for(const season of ['2025-26','2026-27']){const a=collect(season);console.log('RESULT',JSON.stringify({season,w,base:metrics(a,0),candidate:metrics(a,w),byLeague:Object.fromEntries(leagues.map(l=>[l,{base:metrics(a.filter(x=>x.league===l),0),candidate:metrics(a.filter(x=>x.league===l),w)}]))}));}}
