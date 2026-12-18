'use strict';
// Fixed challenger. Estimate each half separately, combining independent goal counts.
// Scale by league scoring rates to avoid penalising the lower-scoring half.
function halves(lib,history,t,base){
 const rows=history.filter(r=>r.date<t.date&&[r.score?.ht,r.score?.ft].every(s=>Array.isArray(s)&&s.length===2&&s.every(v=>Number.isInteger(v)&&v>=0&&v<=20))&&r.score.ht.every((v,i)=>v<=r.score.ft[i]));
 const fits=[0,1].map(k=>lib.chatLeagueFit(rows.map(r=>({date:r.date,team1:r.team1,team2:r.team2,score:{ft:k?r.score.ft.map((v,i)=>v-r.score.ht[i]):r.score.ht}})),[t.h,t.a],t.date,180));
 if(fits.some(x=>!x||x.A.restDays>45||x.B.restDays>45))return null;
 const [a,b]=fits,rate=(key,side)=>(a.avg[side]+b.avg[side])*(.6*a[key]/a.avg[side]+.4*b[key]/b.avg[side]);
 const q=lib.chatThreeWay(rate('lh','h'),rate('la','a'));if(!q)return null;
 return {v:'halves-60-40-v1',n:rows.length,p:q.map((v,i)=>(v+base[i])/2)};
}
module.exports=halves;
