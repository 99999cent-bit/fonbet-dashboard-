'use strict';
// Frozen formula. No prices or target match statistics.
const version='shots-180-v1';
function features(history,t,cutoff){
 const day=Math.min(Date.parse(t.date),Date.parse(cutoff));
 if(!Number.isFinite(day)||!t.h||!t.a||t.h===t.a)return null;
 const games=[],seen=new Set(),teams=new Map(),add=k=>{if(!teams.has(k))teams.set(k,{n:0,w:0,s:0});return teams.get(k);};
 let sum=0,w=0;
 for(const r of history){
  const age=(day-Date.parse(r.date))/864e5;
  if(!(age>0&&age<=540)||!r.score?.ft||!r.shots)continue;
  const {on,all,corners,red}=r.shots;
  if(![on,all,corners,red].every(a=>Array.isArray(a)&&a.length===2&&a.every(z=>Number.isInteger(z)&&z>=0&&z<=80))||on.some((z,i)=>z>all[i])||red.some(z=>z>5))continue;
  const key=JSON.stringify([r.date,r.team1,r.team2]);if(seen.has(key))return null;seen.add(key);
  const a=add(r.team1),b=add(r.team2),weight=2**(-age/180)*(red[0]+red[1] ? .5 : 1);
  const delta=v=>v[0]-v[1],margin=Math.max(-4,Math.min(4,.21*delta(on)+.032*(delta(all)-delta(on))+.025*delta(corners)));
  a.n++;b.n++;a.w+=weight;b.w+=weight;w+=weight;sum+=weight*margin;
  games.push({a,b,weight,margin});
 }
 const h=teams.get(t.h),a=teams.get(t.a);
 if(games.length<80||!h||!a||Math.min(h.n,a.n)<8||Math.min(h.w,a.w)<4)return null;
 const home=sum/w;
 for(let i=0;i<16;i++){
  for(const z of teams.values())z.next=0;
  for(const g of games){
   g.a.next+=g.weight*(g.margin-home+g.b.s);
   g.b.next+=g.weight*(home-g.margin+g.a.s);
  }
  for(const z of teams.values())z.s=.5*z.s+.5*z.next/(z.w+5);
 }
 return {n:games.length,margin:home+h.s-a.s};
}
function estimate(lib,f,p,weight){
 if(!f)return null;
 const margin=Math.max(-2.5,Math.min(2.5,f.margin)),sum=2.7;
 const q=lib.chatThreeWay((sum+margin)/2,(sum-margin)/2);
 return {v:version,n:f.n,weight,p:p.map((z,i)=>z*(1-weight)+q[i]*weight)};
}
module.exports={features,estimate,version};
function snapshot(L,history,r,cutoff){
 const q=estimate(L.lib,features(history,r,cutoff),r.raw,weight);
 return {v:version,weight,available:!!q,n:q?.n||0,p:q?.p||r.p.slice()};
}
function report(L,rows){
 const a=rows.filter(r=>r.shotsTrial?.v===version&&r.shotsTrial.weight===weight);
 const usable=r=>r.shotsTrial.available===true&&L.probOK(r.shotsTrial.p);
 const b=a.map(r=>({...r,p:usable(r)?r.shotsTrial.p:r.p}));
 return {v:version,weight,n:a.length,available:a.filter(usable).length,active:false,base:L.metrics(a),candidate:L.metrics(b),goal80:L.lib.chatGoal80(b)};
}
module.exports.snapshot=snapshot;
module.exports.report=report;
// Minimum validation log loss in 2024/25, fixed before scoring the next season.
const weight=.15;
